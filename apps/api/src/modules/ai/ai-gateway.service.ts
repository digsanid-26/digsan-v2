import { Injectable, Logger, BadRequestException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { writeFileSync, mkdirSync } from 'fs';
import { PrismaService } from '../../common/database/prisma.service';
import { openRouterAdapter, resolveApiKey, AiBudgetCeilingError, AiProviderError, AiProviderAdapter, AiChatTurn, AiToolDef, AiTextResult } from './openrouter.adapter';
import { mayRunTask, effectivePrivacy, checkRateLimit, PolicyActor } from './ai-policy.util';
import { validateOutput, assertNoInventedNumbers } from './ai-output.util';
import { checkBudget, monthStartUtc } from './ai-budget.util';
import { renderTemplate, brandVars } from './ai-prompt.util';
import { AiCreditService, InsufficientCreditsError } from './ai-credit.service';
import { estimateCostUsd, priceForTask } from './ai-credit.util';

/**
 * AiGateway (AI-04, rancangan §3.6) — the single door for every AI call.
 * Feature code asks for a TASK, never a model. The fixed pipeline:
 *
 *   1. policy (enabled, kill switch, audience, tier, rate limits)
 *   2. budgets (global / task / audience — soft stop before the key ceiling)
 *   3. render prompt (template + brand kit + input), enforce privacy
 *   4. call the provider adapter with model fallbacks
 *   5. validate output (schema, no invented numbers for invest tasks)
 *   6. persist media to the library (MediaAsset + AiAsset)
 *   7. record the generation with its real cost
 *
 * Member credits (step 2/7 of the full design) arrive in Tahap 3 — the
 * credit service hooks into the marked seams without changing this flow.
 */
/** Pesan kegagalan yang jujur kepada pemakai. Admin (pemilik konfigurasi)
 *  mendapat diagnosis mentah agar bisa memperbaiki slug/kunci; anggota
 *  mendapat kategori umum tanpa detail teknis — detail lengkap selalu ada
 *  di kolom error AiGeneration. */
function providerErrorMessage(err: unknown, actor: AiActor): string {
  if (err instanceof AiProviderError) {
    const detail = err.message?.substring(0, 200) ?? '';
    if (actor.isAdmin) {
      return `Penyedia AI menolak (HTTP ${err.status ?? '?'}): ${detail} — periksa slug model & kunci OpenRouter di Pengaturan AI`;
    }
    if (err.status === 402) return 'Kredit penyedia AI habis — admin telah diberitahu lewat log, coba lagi nanti';
    if (err.status === 429) return 'Penyedia AI sedang sibuk — coba beberapa saat lagi';
  }
  return 'AI sedang tidak dapat dijangkau — coba lagi nanti';
}

export interface AiActor {
  userId: string | null;
  isAdmin: boolean;
  tier: string | null;
}

export interface AiRunInput {
  vars?: Record<string, unknown>;
  /** Extra instruction appended to the rendered user prompt. */
  instruction?: string;
  /** Admin-picked model — must be catalog-enabled with the right output kind. */
  modelOverride?: string;
  /** Absolute image URLs for image-to-image tasks. */
  inputReferences?: string[];
  params?: Record<string, unknown>;
  /** Biaya nyata langkah lain yang sudah terjadi (mis. transkripsi) — ikut dipotong saat settle. */
  extraCostUsd?: number;
  /** Percakapan sebelumnya (asisten). Prompt hasil templat menjadi pesan user terakhir. */
  history?: AiChatTurn[];
  /** Alat baca-saja; pelaksananya selalu memeriksa hak akses di server. */
  tools?: AiToolDef[];
  executeTool?: (name: string, args: Record<string, unknown>) => Promise<unknown>;
}

/** Putaran alat maksimum per pesan — mencegah loop mahal. */
const MAX_TOOL_ROUNDS = 3;

export type AiRunResult =
  | { kind: 'text'; text: string; generationId: string; modelUsed: string; costUsd: number | null }
  | { kind: 'image'; mediaAssetId: string; url: string; generationId: string; modelUsed: string; costUsd: number | null };

const KILL_SWITCH_KEY = 'memberAiKillSwitch';
const PUBLIC_KILL_KEY = 'publicAiKillSwitch';

@Injectable()
export class AiGatewayService {
  private readonly logger = new Logger(AiGatewayService.name);

  // The adapter is a plain object, not a DI token — swapping providers later
  // happens here in one place (rancangan: antarmuka AiProviderAdapter).
  private readonly adapter: AiProviderAdapter = openRouterAdapter;

  constructor(
    private readonly prisma: PrismaService,
    
    private readonly credits: AiCreditService,
  private readonly config: ConfigService,
  ) {}

  async isMemberAiKilled(): Promise<boolean> {
    const row = await this.prisma.aiSetting.findUnique({ where: { key: KILL_SWITCH_KEY } });
    return row?.value === true;
  }

  async setMemberAiKilled(killed: boolean): Promise<void> {
    await this.prisma.aiSetting.upsert({
      where: { key: KILL_SWITCH_KEY },
      update: { value: killed },
      create: { key: KILL_SWITCH_KEY, value: killed },
    });
  }

  /** Kedua saklar sekaligus — hemat satu query di tiap panggilan model. */
  async killFlags(): Promise<{ memberAiKilled: boolean; publicAiKilled: boolean }> {
    const rows = await this.prisma.aiSetting.findMany({ where: { key: { in: [KILL_SWITCH_KEY, PUBLIC_KILL_KEY] } } });
    const v = new Map(rows.map((r) => [r.key, r.value === true]));
    return { memberAiKilled: v.get(KILL_SWITCH_KEY) ?? false, publicAiKilled: v.get(PUBLIC_KILL_KEY) ?? false };
  }

  async isPublicAiKilled(): Promise<boolean> {
    const row = await this.prisma.aiSetting.findUnique({ where: { key: PUBLIC_KILL_KEY } });
    return row?.value === true;
  }

  async setPublicAiKilled(killed: boolean): Promise<void> {
    await this.prisma.aiSetting.upsert({
      where: { key: PUBLIC_KILL_KEY },
      update: { value: killed },
      create: { key: PUBLIC_KILL_KEY, value: killed },
    });
  }

  /** Spend of the current UTC month, optionally filtered. */
  private async monthSpend(where: Record<string, unknown>): Promise<number> {
    const agg = await this.prisma.aiGeneration.aggregate({
      _sum: { costUsd: true },
      where: { createdAt: { gte: monthStartUtc(new Date()) }, status: 'success', ...where },
    });
    return agg._sum.costUsd ?? 0;
  }

  private async checkBudgets(task: { id: string; key: string; audience: string; budgetMonthlyUsd: number | null }): Promise<void> {
    const budgets = await this.prisma.aiBudget.findMany({
      where: {
        OR: [
          { scope: 'global' },
          { scope: 'task', scopeKey: task.key },
          { scope: 'audience', scopeKey: task.audience },
        ],
      },
    });
    for (const b of budgets) {
      const where =
        b.scope === 'task' ? { taskId: task.id } :
        b.scope === 'audience' ? { audience: task.audience } : {};
      const spent = await this.monthSpend(where);
      const check = checkBudget(spent, b.monthlyLimitUsd);
      if (check.status === 'exhausted') {
        throw new ServiceUnavailableException(check.message);
      }
      if (check.status === 'warn' && !b.warnNotifiedAt) {
        this.logger.warn(`AI budget ${b.scope}/${b.scopeKey || '-'} at ${check.percentUsed.toFixed(0)}% of monthly limit`);
        await this.prisma.aiBudget.update({ where: { id: b.id }, data: { warnNotifiedAt: new Date() } });
      }
    }
    // Per-task budget column on the task itself.
    if (task.budgetMonthlyUsd != null) {
      const spent = await this.monthSpend({ taskId: task.id });
      const check = checkBudget(spent, task.budgetMonthlyUsd);
      if (check.status === 'exhausted') throw new ServiceUnavailableException(check.message);
    }
  }

  /**
   * Pemeriksaan tanpa biaya sebelum langkah mahal di luar gateway (mis.
   * transkripsi audio): kebijakan, saklar, batas laju, anggaran, persetujuan,
   * kunci, dan kecukupan saldo. Tidak mencadangkan apa pun — `run` tetap
   * memeriksa ulang dan mencadangkan secara atomik.
   */
  async preflight(taskKey: string, actor: AiActor): Promise<void> {
    const task = await this.prisma.aiTask.findUnique({ where: { key: taskKey } });
    if (!task) throw new BadRequestException(`Tugas AI tidak dikenal: ${taskKey}`);
    const limits = (task.limits as { perMinute?: number; perDayPerUser?: number } | null) ?? null;
    const policy = mayRunTask(
      { key: task.key, audience: task.audience, isEnabled: task.isEnabled, privacy: task.privacy, minTier: task.minTier, limits },
      actor as PolicyActor, await this.killFlags(),
    );
    if (!policy.ok) throw new ForbiddenException(policy.message);
    await this.assertRateLimit(taskKey, limits, actor);
    await this.checkBudgets(task);
    const member = task.audience === 'member' && !actor.isAdmin && actor.userId;
    if (member) await this.assertConsent(task.key, actor.userId!);
    if (!resolveApiKey(process.env, task.audience)) {
      throw new ServiceUnavailableException(`Kunci AI belum diatur (${task.audience === 'member' ? 'OPENROUTER_API_KEY_MEMBER' : 'OPENROUTER_API_KEY_ADMIN'}) — hubungi pengelola`);
    }
    if (member) {
      await this.credits.ensureQuota(actor.userId!);
      const [modelRow, cfg, balance] = await Promise.all([
        this.prisma.aiModel.findFirst({ where: { slug: task.primaryModelSlug }, select: { pricing: true } }),
        this.credits.creditConfig(),
        this.credits.balance(actor.userId!),
      ]);
      const needed = priceForTask(task, estimateCostUsd(task.modality, modelRow?.pricing), cfg);
      if (balance < needed) throw new InsufficientCreditsError(balance, needed);
    }
  }

  private async assertRateLimit(taskKey: string, limits: { perMinute?: number; perDayPerUser?: number } | null, actor: AiActor) {
    if ((limits?.perMinute == null && limits?.perDayPerUser == null) || !actor.userId) return;
    const [lastMinute, today] = await Promise.all([
      this.prisma.aiGeneration.count({ where: { actorUserId: actor.userId, taskKey, createdAt: { gte: new Date(Date.now() - 60_000) } } }),
      this.prisma.aiGeneration.count({ where: { actorUserId: actor.userId, taskKey, createdAt: { gte: new Date(Date.now() - 86_400_000) } } }),
    ]);
    const rl = checkRateLimit(limits, { lastMinute, today });
    if (!rl.ok) throw new ForbiddenException(rl.message);
  }

  private async assertConsent(taskKey: string, userId: string) {
    const memberRow = await this.prisma.user.findUnique({ where: { id: userId }, select: { aiConsents: true } });
    const consents = (memberRow?.aiConsents as Record<string, string> | null) ?? {};
    if (!consents[taskKey]) {
      throw new ForbiddenException('Fitur ini memproses data Anda dengan AI pihak ketiga — berikan persetujuan lebih dulu di halaman dompet Kredit AI');
    }
  }

  async run(taskKey: string, input: AiRunInput, actor: AiActor): Promise<AiRunResult> {
    const started = Date.now();
    const task = await this.prisma.aiTask.findUnique({
      where: { key: taskKey },
      include: { activePrompt: true },
    });
    if (!task) throw new BadRequestException(`Tugas AI tidak dikenal: ${taskKey}`);

    // ── 1. Policy ────────────────────────────────────────────────
    const policyTask = {
      key: task.key, audience: task.audience, isEnabled: task.isEnabled,
      privacy: task.privacy, minTier: task.minTier,
      limits: task.limits as { perMinute?: number; perDayPerUser?: number } | null,
    };
    const policy = mayRunTask(policyTask, actor as PolicyActor, await this.killFlags());
    if (!policy.ok) throw new ForbiddenException(policy.message);

    await this.assertRateLimit(taskKey, policyTask.limits, actor);

    // ── 2. Budgets ───────────────────────────────────────────────
    await this.checkBudgets(task);

    // ── 3. Prompt + privacy ──────────────────────────────────────
    const privacy = effectivePrivacy(policyTask);
    if (!privacy) {
      // Unsafe configuration — never let member data reach the provider.
      await this.record(task, actor, 'rejected', { error: 'member task tanpa zdr' });
      throw new ServiceUnavailableException('Konfigurasi privasi tugas ini belum aman — hubungi pengelola');
    }
    const kit = await this.prisma.aiBrandKit.findUnique({ where: { key: 'default' } });
    const vars = { ...(input.vars ?? {}), brand: brandVars(kit) };
    let prompt = task.activePrompt
      ? renderTemplate(task.activePrompt.userTemplate, vars)
      : String(input.vars?.prompt ?? '');
    if (input.instruction) prompt = `${prompt}\n\n${input.instruction}`;
    const system = task.activePrompt ? renderTemplate(task.activePrompt.systemTemplate, vars) : undefined;
    if (!prompt.trim()) throw new BadRequestException('Prompt kosong — periksa templat tugas');

    // ── 4. Provider call ─────────────────────────────────────────
    // Input validation comes before any infrastructure check: a client-
    // supplied model outside the enabled catalog is a 400 even when the
    // provider key is missing (AI-07 DoD).
    let model = task.primaryModelSlug;
    if (input.modelOverride && input.modelOverride !== model) {
      const allowed = await this.prisma.aiModel.findFirst({
        where: { slug: input.modelOverride, isEnabled: true, isStale: false, outputKind: task.modality === 'speech' ? 'audio' : task.modality },
      });
      if (!allowed) throw new BadRequestException(`Model tidak diizinkan untuk tugas ini: ${input.modelOverride}`);
      model = input.modelOverride;
    }
    // Persetujuan PDP adalah validasi input — harus mendahului pemeriksaan
    // infrastruktur (kunci), sama seperti validasi model di atas.
    if (task.audience === 'member' && !actor.isAdmin && actor.userId) await this.assertConsent(task.key, actor.userId);

    const apiKey = resolveApiKey(process.env, task.audience);
    if (!apiKey) {
      const which = task.audience === 'member' ? 'OPENROUTER_API_KEY_MEMBER' : 'OPENROUTER_API_KEY_ADMIN';
      throw new ServiceUnavailableException(`Kunci AI belum diatur (${which}) — hubungi pengelola`);
    }
    // ── 3b. Kredit anggota: persetujuan PDP → kuota → cadangkan ──
    // Hanya untuk tugas audience member yang dijalankan non-admin. Admin yang
    // menguji lewat panel tidak pernah dipotong kredit.
    let creditRef: string | null = null;
    let creditUserId: string | null = null;
    let successCost: number | null = null;
    const billedMember = task.audience === 'member' && !actor.isAdmin && actor.userId;
    if (billedMember) {
      await this.credits.ensureQuota(actor.userId!);
      const modelRow = await this.prisma.aiModel.findFirst({ where: { slug: model }, select: { pricing: true } });
      const cfg = await this.credits.creditConfig();
      const estimated = estimateCostUsd(task.modality, modelRow?.pricing);
      const creditsNeeded = priceForTask(task, estimated, cfg);
      creditRef = `run:${Date.now()}:${Math.round(Math.random() * 1e9)}`;
      creditUserId = actor.userId!;
      await this.credits.reserve(creditUserId, creditRef, task.key, creditsNeeded);
    }

    const zdr = privacy === 'zdr';
    const fallbackModels = (task.fallbackModels as string[] | null) ?? [];
    const params = { ...(task.params as object | null), ...(input.params ?? {}) } as any;

    try {
      if (task.modality === 'text') {
        const r = await this.generateWithTools(apiKey, { model, fallbackModels, system, prompt, params, zdr }, input);
        // ── 5. Validate ──────────────────────────────────────────
        const numbersCheck = assertNoInventedNumbers(task.key, r.text);
        if (!numbersCheck.ok) {
          await this.record(task, actor, 'rejected', {
            error: numbersCheck.errors.join('; '), modelUsed: r.modelUsed, costUsd: r.costUsd, durationMs: Date.now() - started,
          });
          throw new ServiceUnavailableException('Keluaran AI tidak memenuhi aturan — coba lagi atau hubungi pengelola');
        }
        if (task.outputSchema) {
          let parsed: unknown = null;
          try { parsed = JSON.parse(r.text); } catch { /* plain text stays */ }
          if (parsed !== null) {
            const v = validateOutput(task.outputSchema, parsed);
            if (!v.ok) {
              await this.record(task, actor, 'rejected', {
                error: `skema: ${v.errors.join('; ')}`, modelUsed: r.modelUsed, costUsd: r.costUsd, durationMs: Date.now() - started,
              });
              throw new ServiceUnavailableException('Keluaran AI tidak sesuai format — coba lagi');
            }
          }
        }
        const generationId = await this.record(task, actor, 'success', {
          modelUsed: r.modelUsed, costUsd: r.costUsd, promptTokens: r.promptTokens,
          completionTokens: r.completionTokens, openrouterId: r.openrouterId,
          durationMs: Date.now() - started, inputSummary: this.summarize(task, prompt),
        });
        successCost = (r.costUsd ?? 0) + (input.extraCostUsd ?? 0);
        return { kind: 'text', text: r.text, generationId, modelUsed: r.modelUsed, costUsd: r.costUsd };
      }

      if (task.modality === 'image') {
        const r = await this.adapter.generateImage(apiKey, {
          model, fallbackModels, prompt,
          aspectRatio: (params as any)?.aspect_ratio ?? (params as any)?.aspectRatio,
          inputReferences: input.inputReferences, zdr,
        });
        // ── 6. Persist media ─────────────────────────────────────
        const ext = r.mediaType.includes('jpeg') || r.mediaType.includes('jpg') ? 'jpg'
          : r.mediaType.includes('webp') ? 'webp' : 'png';
        const fileName = `ai-${Date.now()}-${Math.round(Math.random() * 1e9)}.${ext}`;
        mkdirSync(`${process.cwd()}/public/uploads/media`, { recursive: true });
        writeFileSync(`${process.cwd()}/public/uploads/media/${fileName}`, r.buffer);
        const url = `/api/uploads/media/${fileName}`;
        const media = await this.prisma.mediaAsset.create({
          data: {
            fileName, originalName: fileName, url, mimeType: r.mediaType,
            size: r.buffer.length, uploadedById: actor.userId,
          },
        });
        const generationId = await this.record(task, actor, 'success', {
          modelUsed: r.modelUsed, costUsd: r.costUsd, openrouterId: r.openrouterId,
          durationMs: Date.now() - started, inputSummary: this.summarize(task, prompt),
        });
        await this.prisma.aiAsset.create({
          data: {
            mediaAssetId: media.id, url, kind: 'image', taskKey: task.key,
            prompt: task.audience === 'member' ? null : prompt, modelSlug: r.modelUsed,
            costUsd: r.costUsd, createdById: actor.userId, status: 'draft',
          },
        });
        successCost = (r.costUsd ?? 0) + (input.extraCostUsd ?? 0);
        return { kind: 'image', mediaAssetId: media.id, url, generationId, modelUsed: r.modelUsed, costUsd: r.costUsd };
      }

      throw new BadRequestException(`Modalitas belum didukung: ${task.modality}`);
    } catch (err) {
      if (err instanceof AiBudgetCeilingError) {
        await this.record(task, actor, 'failed', { error: err.message, durationMs: Date.now() - started });
        throw new ServiceUnavailableException('Batas belanja AI bulan ini tercapai — fitur dihentikan sementara');
      }
      if (err instanceof BadRequestException || err instanceof ForbiddenException || err instanceof ServiceUnavailableException) {
        throw err;
      }
      await this.record(task, actor, 'failed', {
        error: (err as Error).message?.substring(0, 500), durationMs: Date.now() - started,
      });
      this.logger.warn(`AI run failed for ${taskKey}: ${(err as Error).message}`);
      throw new ServiceUnavailableException(providerErrorMessage(err, actor));
    } finally {
      // Selesaikan sesuai biaya nyata, atau kembalikan penuh bila gagal/ditolak.
      // Kesalahan penyelesaian tidak boleh menenggelamkan hasil — dicatat saja.
      if (creditRef && creditUserId) {
        try {
          if (successCost !== null) await this.credits.settle(creditUserId, creditRef, successCost);
          else await this.credits.refund(creditUserId, creditRef);
        } catch (creditErr) {
          this.logger.warn(`kredit settle/refund ${creditRef}: ${(creditErr as Error).message}`);
        }
      }
    }
  }

  /**
   * Satu panggilan teks, atau putaran tool calling: model meminta alat → server
   * menjalankan pelaksana (yang memeriksa hak akses) → hasil dikirim balik.
   * Biaya dan token semua putaran dijumlahkan menjadi satu generasi.
   */
  private async generateWithTools(
    apiKey: string,
    base: { model: string; fallbackModels: string[]; system?: string; prompt: string; params: any; zdr: boolean },
    input: AiRunInput,
  ): Promise<AiTextResult> {
    if (!input.tools?.length || !input.executeTool) {
      return this.adapter.generateText(apiKey, { ...base, history: input.history });
    }
    const turns: AiChatTurn[] = [...(input.history ?? []), { role: 'user', content: base.prompt }];
    let cost = 0; let promptTokens = 0; let completionTokens = 0; let anyCost = false;
    for (let round = 0; ; round++) {
      const last = round >= MAX_TOOL_ROUNDS;
      const r = await this.adapter.generateText(apiKey, {
        ...base, prompt: '', history: turns, tools: last ? undefined : input.tools,
      });
      if (r.costUsd != null) { cost += r.costUsd; anyCost = true; }
      promptTokens += r.promptTokens ?? 0; completionTokens += r.completionTokens ?? 0;
      if (!r.toolCalls?.length || last) {
        return { ...r, text: r.text || 'Maaf, saya belum bisa menjawab itu.', toolCalls: undefined, costUsd: anyCost ? cost : null, promptTokens, completionTokens };
      }
      turns.push({ role: 'assistant', content: r.text || null, tool_calls: r.toolCalls });
      for (const call of r.toolCalls) {
        let args: Record<string, unknown> = {};
        try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* argumen rusak → objek kosong */ }
        let result: unknown;
        try { result = await input.executeTool(call.function.name, args); } catch (err) { result = { galat: (err as Error).message?.substring(0, 200) }; }
        turns.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result).substring(0, 6000) });
      }
    }
  }

  /** Never store full member input — a short summary is enough for the log. */
  private summarize(task: { audience: string }, prompt: string): string {
    const clean = prompt.replace(/\s+/g, ' ').trim();
    return task.audience === 'member' ? clean.substring(0, 80) : clean.substring(0, 300);
  }

  private async record(
    task: { id: string; key: string; audience: string },
    actor: AiActor,
    status: string,
    extra: {
      modelUsed?: string; costUsd?: number | null; promptTokens?: number | null;
      completionTokens?: number | null; openrouterId?: string | null;
      durationMs?: number; inputSummary?: string; error?: string;
    },
  ): Promise<string> {
    const row = await this.prisma.aiGeneration.create({
      data: {
        taskId: task.id, taskKey: task.key, audience: task.audience,
        modelSlug: extra.modelUsed ?? '-', actorUserId: actor.userId, status,
        promptTokens: extra.promptTokens ?? null, completionTokens: extra.completionTokens ?? null,
        costUsd: extra.costUsd ?? null, durationMs: extra.durationMs ?? null,
        openrouterId: extra.openrouterId ?? null, inputSummary: extra.inputSummary ?? null,
        error: extra.error ?? null,
      },
    });
    return row.id;
  }
}
