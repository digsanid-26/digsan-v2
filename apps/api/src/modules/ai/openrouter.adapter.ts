/**
 * OpenRouter adapter (AI-03, rancangan §3.1/§8). The ONLY place in the
 * codebase allowed to call openrouter.ai. Returns raw results — persistence,
 * budget logging and asset storage belong to the gateway.
 *
 * Key separation: admin tasks use OPENROUTER_API_KEY_ADMIN (falling back to
 * the legacy OPENROUTER_API_KEY so the Ads Builder never breaks), member
 * tasks use OPENROUTER_API_KEY_MEMBER. A member task must never touch the
 * admin key (and vice versa) — the gateway passes the audience and this
 * adapter resolves exactly one key.
 */

export interface AiTextRequest {
  model: string;
  fallbackModels?: string[];
  system?: string;
  prompt: string;
  params?: { temperature?: number; max_tokens?: number; response_format?: unknown } | null;
  zdr: boolean;
  /** Percakapan sebelum `prompt` (asisten) — termasuk pesan assistant/tool dari putaran alat. */
  history?: AiChatTurn[];
  /** Definisi alat OpenAI-compatible (tool calling). */
  tools?: AiToolDef[];
}

export type AiChatTurn =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: AiToolCallRaw[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface AiToolDef {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface AiToolCallRaw { id: string; type: 'function'; function: { name: string; arguments: string } }

export interface AiImageRequest {
  model: string;
  fallbackModels?: string[];
  prompt: string;
  aspectRatio?: string;
  inputReferences?: string[]; // absolute image URLs for image-to-image
  zdr: boolean;
}

export interface AiTextResult {
  text: string;
  modelUsed: string;
  promptTokens: number | null;
  completionTokens: number | null;
  costUsd: number | null;
  openrouterId: string | null;
  /** Panggilan alat yang diminta model — teks bisa kosong bila ada. */
  toolCalls?: AiToolCallRaw[];
}

export interface AiImageResult {
  /** Raw image bytes; the caller decides where to store them. */
  buffer: Buffer;
  mediaType: string;
  modelUsed: string;
  costUsd: number | null;
  openrouterId: string | null;
}

/** Thrown when OpenRouter rejects the key's spending ceiling (402/403). */
export class AiBudgetCeilingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiBudgetCeilingError';
  }
}

export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}

export interface AiProviderAdapter {
  generateText(apiKey: string, req: AiTextRequest): Promise<AiTextResult>;
  generateImage(apiKey: string, req: AiImageRequest): Promise<AiImageResult>;
}

// Bisa diarahkan ke server tiruan untuk uji ujung-ke-ujung (hanya lewat env).
const BASE = process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1';

function zdrHeaders(zdr: boolean): Record<string, string> {
  // Zero data retention: never let the provider store/train on this request.
  return zdr ? { 'X-Data-Collection': 'deny' } : {};
}

function providerBody(zdr: boolean): Record<string, unknown> {
  return zdr ? { provider: { zdr: true, data_collection: 'deny' } } : {};
}

async function readError(res: Response): Promise<never> {
  const text = await res.text().catch(() => '');
  if (res.status === 402 || res.status === 403) {
    throw new AiBudgetCeilingError(
      `Plafon key OpenRouter tercapai (${res.status}): ${text.substring(0, 200)}`,
    );
  }
  throw new AiProviderError(`OpenRouter ${res.status}: ${text.substring(0, 300)}`, res.status);
}

function extractCost(data: any): number | null {
  const cost = data?.usage?.cost;
  return typeof cost === 'number' && Number.isFinite(cost) ? cost : null;
}

/** Bidang model yang benar untuk chat completions (diverifikasi ke dokumentasi
    OpenRouter 2026-12): `model` HARUS string; fallback memakai kunci `models`
    (array urut prioritas). Mengirim array ke `model` membuat OpenRouter
    menolak dengan 400 — inilah akar kegagalan semua generate teks yang
    memiliki fallbackModels. */
function modelFields(primary: string, fallback?: string[]): { model?: string; models?: string[] } {
  const all = [primary, ...(fallback ?? [])].filter(Boolean);
  if (all.length > 1) return { models: all };
  return { model: primary };
}

export const openRouterAdapter: AiProviderAdapter = {
  async generateText(apiKey, req) {
    const messages: any[] = [];
    if (req.system) messages.push({ role: 'system', content: req.system });
    messages.push(...(req.history ?? []));
    if (req.prompt) messages.push({ role: 'user', content: req.prompt });

    const body: any = {
      ...modelFields(req.model, req.fallbackModels),
      messages,
      usage: { include: true },
      ...providerBody(req.zdr),
    };
    if (req.params?.temperature != null) body.temperature = req.params.temperature;
    if (req.params?.max_tokens != null) body.max_tokens = req.params.max_tokens;
    if (req.params?.response_format) body.response_format = req.params.response_format;
    if (req.tools?.length) body.tools = req.tools;

    const res = await fetch(`${BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'Digsan AI',
        ...zdrHeaders(req.zdr),
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) await readError(res);
    const data = await res.json() as any;
    const msg = data?.choices?.[0]?.message;
    const toolCalls: AiToolCallRaw[] | undefined = Array.isArray(msg?.tool_calls) && msg.tool_calls.length ? msg.tool_calls : undefined;
    const text = typeof msg?.content === 'string' ? msg.content : toolCalls ? '' : msg?.content;
    if (typeof text !== 'string' || (!text.trim() && !toolCalls)) {
      throw new AiProviderError('OpenRouter returned no text content', null);
    }
    return {
      text,
      modelUsed: data?.model ?? req.model,
      promptTokens: data?.usage?.prompt_tokens ?? null,
      completionTokens: data?.usage?.completion_tokens ?? null,
      costUsd: extractCost(data),
      openrouterId: data?.id ?? null,
      toolCalls,
    };
  },

  async generateImage(apiKey, req) {
    const models = [req.model, ...(req.fallbackModels ?? [])].filter(Boolean);
    let lastError: Error | null = null;

    for (const model of models) {
      try {
        return await generateImageWithModel(apiKey, model, req);
      } catch (err) {
        // Spending ceilings are terminal — trying the next model would hit
        // the same key ceiling and waste time.
        if (err instanceof AiBudgetCeilingError) throw err;
        lastError = err as Error;
      }
    }
    throw lastError ?? new AiProviderError('Semua model gambar gagal', null);
  },
};

async function generateImageWithModel(apiKey: string, model: string, req: AiImageRequest): Promise<AiImageResult> {
  // Strategy 1: dedicated /images endpoint (moved from the Ads Builder).
  const inputRefs = (req.inputReferences ?? []).filter(Boolean).map((url) => ({
    type: 'image_url',
    image_url: { url },
  }));
  try {
    const imagesBody: any = {
      model,
      prompt: req.prompt,
      aspect_ratio: req.aspectRatio || '1:1',
      n: 1,
      ...providerBody(req.zdr),
    };
    if (inputRefs.length > 0) imagesBody.input_references = inputRefs;

    const res = await fetch(`${BASE}/images`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...zdrHeaders(req.zdr),
      },
      body: JSON.stringify(imagesBody),
    });
    if (res.ok) {
      const data = await res.json() as any;
      const first = data?.data?.[0];
      if (first?.b64_json) {
        return {
          buffer: Buffer.from(first.b64_json, 'base64'),
          mediaType: first.media_type || 'image/png',
          modelUsed: model,
          costUsd: extractCost(data),
          openrouterId: data?.id ?? null,
        };
      }
    } else if (res.status === 402 || res.status === 403) {
      await readError(res);
    }
    // Any other failure falls through to the chat-completions strategy.
  } catch (err) {
    if (err instanceof AiBudgetCeilingError) throw err;
    // network/parse errors fall through to strategy 2
  }

  // Strategy 2: chat completions with image modality (Gemini-style).
  const content: any[] = [{ type: 'text', text: req.prompt }, ...inputRefs];
  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'Digsan AI',
      ...zdrHeaders(req.zdr),
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content }],
      modalities: ['image', 'text'],
      usage: { include: true },
      ...providerBody(req.zdr),
    }),
  });
  if (!res.ok) await readError(res);
  const data = await res.json() as any;
  const message = data?.choices?.[0]?.message;

  let dataUrl: string | null = null;
  if (Array.isArray(message?.images)) {
    for (const img of message.images) {
      if (img?.image_url?.url) { dataUrl = img.image_url.url; break; }
    }
  }
  if (!dataUrl && Array.isArray(message?.content)) {
    for (const part of message.content) {
      if (part?.type === 'image_url' && part?.image_url?.url) { dataUrl = part.image_url.url; break; }
    }
  }
  if (!dataUrl && typeof message?.content === 'string' && message.content.startsWith('data:image/')) {
    dataUrl = message.content;
  }
  if (!dataUrl) throw new AiProviderError('OpenRouter returned no image', null);

  const match = dataUrl.match(/^data:(image\/[a-z+]+);base64,(.+)$/);
  if (!match) throw new AiProviderError('Image data URL malformed', null);
  return {
    buffer: Buffer.from(match[2], 'base64'),
    mediaType: match[1],
    modelUsed: data?.model ?? model,
    costUsd: extractCost(data),
    openrouterId: data?.id ?? null,
  };
}

/**
 * Resolve the API key for an audience from the environment.
 * Admin falls back to the legacy OPENROUTER_API_KEY so existing setups keep
 * working; member tasks have NO fallback — without the member key they must
 * never silently spend on the admin key (rancangan §3.1).
 */
export function resolveApiKey(env: NodeJS.ProcessEnv, audience: string): string | null {
  if (audience === 'member') {
    return env.OPENROUTER_API_KEY_MEMBER || null;
  }
  return env.OPENROUTER_API_KEY_ADMIN || env.OPENROUTER_API_KEY || null;
}

// ─── Video + speech (AI-12) ─────────────────────────────────────
// Video is async: submit, poll, download. Response shapes are read
// defensively — OpenRouter normalizes several upstream video providers.

export interface AiVideoJob {
  providerJobId: string;
}

export interface AiVideoStatus {
  state: 'pending' | 'done' | 'failed';
  videoUrl: string | null; // url to download once done
  error: string | null;
}

export async function submitVideoJob(
  apiKey: string,
  req: { model: string; prompt: string; seconds?: number; aspectRatio?: string; referenceImageUrl?: string; zdr: boolean },
): Promise<AiVideoJob> {
  const body: any = {
    model: req.model,
    prompt: req.prompt,
    ...providerBody(req.zdr),
  };
  if (req.seconds) body.seconds = req.seconds;
  if (req.aspectRatio) body.aspect_ratio = req.aspectRatio;
  if (req.referenceImageUrl) body.input_references = [{ type: 'image_url', image_url: { url: req.referenceImageUrl } }];

  const res = await fetch(`${BASE}/videos`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...zdrHeaders(req.zdr),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) await readError(res);
  const data = await res.json() as any;
  const id = data?.id ?? data?.job_id ?? data?.data?.id;
  if (!id) throw new AiProviderError('Video submit returned no job id', null);
  return { providerJobId: String(id) };
}

export async function pollVideoJob(apiKey: string, providerJobId: string, zdr: boolean): Promise<AiVideoStatus> {
  const res = await fetch(`${BASE}/videos/${encodeURIComponent(providerJobId)}`, {
    headers: { Authorization: `Bearer ${apiKey}`, ...zdrHeaders(zdr) },
  });
  if (!res.ok) await readError(res);
  const data = await res.json() as any;
  const status = String(data?.status ?? data?.state ?? '').toLowerCase();
  if (status === 'failed' || status === 'error' || data?.error) {
    return { state: 'failed', videoUrl: null, error: data?.error?.message ?? data?.error ?? 'video generation failed' };
  }
  const url = data?.video_url ?? data?.url ?? data?.data?.video_url ?? data?.output?.url ?? null;
  if (status === 'succeeded' || status === 'completed' || status === 'done' || url) {
    return { state: 'done', videoUrl: url, error: null };
  }
  return { state: 'pending', videoUrl: null, error: null };
}

export interface AiSpeechResult {
  buffer: Buffer;
  mediaType: string;
  costUsd: number | null;
}

export async function generateSpeech(
  apiKey: string,
  req: { model: string; text: string; voice?: string; zdr: boolean },
): Promise<AiSpeechResult> {
  const res = await fetch(`${BASE}/audio/speech`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...zdrHeaders(req.zdr),
    },
    body: JSON.stringify({
      model: req.model,
      input: req.text,
      ...(req.voice ? { voice: req.voice } : {}),
      usage: { include: true },
      ...providerBody(req.zdr),
    }),
  });
  if (!res.ok) await readError(res);
  const contentType = res.headers.get('content-type') || 'audio/mpeg';
  // Some providers answer with JSON wrapping base64 instead of raw audio.
  if (contentType.includes('json')) {
    const data = await res.json() as any;
    const b64 = data?.audio ?? data?.data?.[0]?.b64 ?? data?.audio_base64;
    if (!b64) throw new AiProviderError('Speech response had no audio', null);
    return { buffer: Buffer.from(String(b64), 'base64'), mediaType: 'audio/mpeg', costUsd: extractCost(data) };
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0) throw new AiProviderError('Speech response empty', null);
  return { buffer: buf, mediaType: contentType.split(';')[0], costUsd: null };
}

// ─── Transkripsi (AI-21): audio → teks, /audio/transcriptions ─────────
export interface AiTranscriptionResult {
  text: string;
  costUsd: number | null;
}

export async function transcribeAudio(
  apiKey: string,
  req: { model: string; file: Buffer; fileName: string; mimeType: string; zdr: boolean },
): Promise<AiTranscriptionResult> {
  const form = new FormData();
  form.append('model', req.model);
  form.append('file', new Blob([new Uint8Array(req.file)], { type: req.mimeType }), req.fileName);
  if (req.zdr) form.append('provider', JSON.stringify({ data_collection: 'deny' }));
  const res = await fetch(`${BASE}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, ...zdrHeaders(req.zdr) },
    body: form,
  });
  if (!res.ok) await readError(res);
  const data = await res.json() as { text?: string };
  if (!data.text) throw new AiProviderError('Transcription response had no text', null);
  return { text: data.text, costUsd: extractCost(data) };
}

// ─── Embeddings (AI-23 RAG): teks → vektor, /embeddings ───────────────
export const EMBEDDING_MODEL = 'cohere/embed-multilingual-v3.0';

export async function embedTexts(
  apiKey: string,
  req: { model?: string; input: string[]; zdr: boolean },
): Promise<{ vectors: number[][]; costUsd: number | null }> {
  const res = await fetch(`${BASE}/embeddings`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'X-Title': 'Digsan AI', ...zdrHeaders(req.zdr) },
    body: JSON.stringify({ model: req.model ?? EMBEDDING_MODEL, input: req.input, usage: { include: true }, ...providerBody(req.zdr) }),
  });
  if (!res.ok) await readError(res);
  const data = await res.json() as { data?: { embedding?: number[]; index?: number }[] };
  const rows = [...(data.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  if (rows.length !== req.input.length || rows.some((r) => !Array.isArray(r.embedding))) {
    throw new AiProviderError('Embeddings response incomplete', null);
  }
  return { vectors: rows.map((r) => r.embedding!), costUsd: extractCost(data) };
}
