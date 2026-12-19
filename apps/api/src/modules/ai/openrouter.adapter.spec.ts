import { openRouterAdapter, resolveApiKey, AiBudgetCeilingError, AiProviderError } from './openrouter.adapter';

function mockFetchSequence(handlers: Array<(url: string, init: any) => { status: number; body: unknown }>) {
  const calls: Array<{ url: string; init: any }> = [];
  let i = 0;
  (global as any).fetch = jest.fn(async (url: string, init: any) => {
    calls.push({ url, init });
    const handler = handlers[Math.min(i++, handlers.length - 1)];
    const r = handler(url, init);
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      json: async () => r.body,
      text: async () => JSON.stringify(r.body),
    } as any;
  });
  return calls;
}

afterEach(() => jest.restoreAllMocks());

describe('openrouter adapter: text', () => {
  it('returns text with cost and tokens', async () => {
    mockFetchSequence([() => ({
      status: 200,
      body: {
        id: 'gen-1',
        model: 'google/gemini-2.5-flash',
        choices: [{ message: { content: 'halo dunia' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0.0004 },
      },
    })]);
    const r = await openRouterAdapter.generateText('key', {
      model: 'google/gemini-2.5-flash', prompt: 'hai', zdr: false,
    });
    expect(r.text).toBe('halo dunia');
    expect(r.costUsd).toBe(0.0004);
    expect(r.promptTokens).toBe(10);
    expect(r.openrouterId).toBe('gen-1');
  });

  it('sends fallback models as an array and zdr controls', async () => {
    const calls = mockFetchSequence([() => ({
      status: 200,
      body: { choices: [{ message: { content: 'ok' } }], usage: {} },
    })]);
    await openRouterAdapter.generateText('key', {
      model: 'a', fallbackModels: ['b', 'c'], prompt: 'x', zdr: true,
    });
    const body = JSON.parse(calls[0].init.body);
    // OpenRouter menolak array di `model` (400) — fallback memakai kunci
    // `models` urut prioritas; `model` tidak boleh array. Bug lama di sini
    // membuat semua generate teks berfallback gagal total (2026-12).
    expect(body.models).toEqual(['a', 'b', 'c']);
    expect(typeof body.model).not.toBe('object');
    expect(body.provider).toMatchObject({ zdr: true, data_collection: 'deny' });
    expect(calls[0].init.headers['X-Data-Collection']).toBe('deny');
  });

  it('sends a single model as a string without fallback', async () => {
    const calls = mockFetchSequence([() => ({
      status: 200, body: { choices: [{ message: { content: 'ok' } }] },
    })]);
    await openRouterAdapter.generateText('key', { model: 'a', prompt: 'x', zdr: false });
    expect(JSON.parse(calls[0].init.body).model).toBe('a');
    expect(JSON.parse(calls[0].init.body).provider).toBeUndefined();
  });

  it('throws AiBudgetCeilingError on 402', async () => {
    mockFetchSequence([() => ({ status: 402, body: { error: 'limit exceeded' } })]);
    await expect(openRouterAdapter.generateText('key', { model: 'a', prompt: 'x', zdr: false }))
      .rejects.toBeInstanceOf(AiBudgetCeilingError);
  });

  it('throws AiProviderError on other failures', async () => {
    mockFetchSequence([() => ({ status: 500, body: 'boom' })]);
    await expect(openRouterAdapter.generateText('key', { model: 'a', prompt: 'x', zdr: false }))
      .rejects.toBeInstanceOf(AiProviderError);
  });

  it('throws when no text content returned', async () => {
    mockFetchSequence([() => ({ status: 200, body: { choices: [{ message: {} }] } })]);
    await expect(openRouterAdapter.generateText('key', { model: 'a', prompt: 'x', zdr: false }))
      .rejects.toBeInstanceOf(AiProviderError);
  });
});

describe('openrouter adapter: image', () => {
  const pngB64 = Buffer.from('png-bytes').toString('base64');

  it('succeeds via the /images endpoint', async () => {
    mockFetchSequence([() => ({
      status: 200,
      body: { data: [{ b64_json: pngB64, media_type: 'image/png' }], usage: { cost: 0.02 } },
    })]);
    const r = await openRouterAdapter.generateImage('key', { model: 'm', prompt: 'p', zdr: false });
    expect(r.buffer.toString()).toBe('png-bytes');
    expect(r.mediaType).toBe('image/png');
    expect(r.costUsd).toBe(0.02);
  });

  it('falls back to chat completions when /images fails', async () => {
    const dataUrl = `data:image/webp;base64,${pngB64}`;
    mockFetchSequence([
      () => ({ status: 404, body: {} }),
      () => ({ status: 200, body: { choices: [{ message: { images: [{ image_url: { url: dataUrl } }] } }], model: 'm' } }),
    ]);
    const r = await openRouterAdapter.generateImage('key', { model: 'm', prompt: 'p', zdr: false });
    expect(r.buffer.toString()).toBe('png-bytes');
    expect(r.mediaType).toBe('image/webp');
  });

  it('tries the fallback model when the primary fails totally', async () => {
    const dataUrl = `data:image/png;base64,${pngB64}`;
    const calls = mockFetchSequence([
      () => ({ status: 500, body: {} }), // primary /images fails
      () => ({ status: 500, body: {} }), // primary chat fails
      () => ({ status: 200, body: { data: [{ b64_json: pngB64 }] } }), // fallback /images works
    ]);
    const r = await openRouterAdapter.generateImage('key', { model: 'bad', fallbackModels: ['good'], prompt: 'p', zdr: false });
    expect(r.buffer.toString()).toBe('png-bytes');
    expect(calls.length).toBe(3);
  });

  it('does NOT try fallbacks when the key ceiling is hit', async () => {
    const calls = mockFetchSequence([() => ({ status: 402, body: {} })]);
    await expect(openRouterAdapter.generateImage('key', { model: 'a', fallbackModels: ['b'], prompt: 'p', zdr: false }))
      .rejects.toBeInstanceOf(AiBudgetCeilingError);
    expect(calls.length).toBeLessThanOrEqual(2); // stops after the first model's attempts
  });

  it('throws when all models fail', async () => {
    mockFetchSequence([() => ({ status: 500, body: {} })]);
    await expect(openRouterAdapter.generateImage('key', { model: 'a', prompt: 'p', zdr: false }))
      .rejects.toBeInstanceOf(AiProviderError);
  });
});

describe('resolveApiKey: audience separation', () => {
  it('admin uses the admin key with legacy fallback', () => {
    expect(resolveApiKey({ OPENROUTER_API_KEY_ADMIN: 'adm', OPENROUTER_API_KEY: 'legacy' } as any, 'admin')).toBe('adm');
    expect(resolveApiKey({ OPENROUTER_API_KEY: 'legacy' } as any, 'admin')).toBe('legacy');
  });
  it('member uses only the member key — never the admin key', () => {
    expect(resolveApiKey({ OPENROUTER_API_KEY_MEMBER: 'mem' } as any, 'member')).toBe('mem');
    expect(resolveApiKey({ OPENROUTER_API_KEY_ADMIN: 'adm', OPENROUTER_API_KEY: 'legacy' } as any, 'member')).toBeNull();
  });
});
