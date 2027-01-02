import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../../common/database/prisma.service';
import { AiActor, AiGatewayService } from './ai-gateway.service';
import { embedTexts, EMBEDDING_MODEL, resolveApiKey } from './openrouter.adapter';
import { htmlToChunks, PUBLIC_SOURCES } from './tanya-corpus.util';
import { normalizePhone } from '../auth/phone.util';
import { WhatsappService } from '../notification/whatsapp.service';
import { EmailService } from '../notification/email.service';
import {
  QA_CONFIGS, QaChunk, QaCitation, QaPorts, QaResult, QaTurn, Ranked, cleanQuestion, precheckQuestion, resolveQaConfig,
  runQaPipeline,
} from './tanya-pipeline.util';

export type TanyaChannel = 'widget' | 'demo' | 'eval';

const ANON: AiActor = { userId: null, isAdmin: false, tier: null };
const LIMITS_KEY = 'tanyaLimits';
const DEFAULT_LIMITS = { perMinute: 10, perDay: 30, globalPerDay: 300 };
export const TANYA_TASKS = { rewrite: 'public.qa.rewrite', grade: 'public.qa.grade', answer: 'public.qa.answer' } as const;

/** Ambil objek JSON dari teks model (toleran terhadap pagar ```json). */
export function parseModelJson<T>(text: string): T | null {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(t.slice(start, end + 1)) as T; } catch { return null; }
}

/** Path dokumen dari id potongan (`/faq#bagian` → `/faq`). */
export const docOf = (chunkId: string) => chunkId.split('#')[0];

@Injectable()
export class TanyaService {
  private readonly logger = new Logger(TanyaService.name);
  private lastPurge = 0;
  /** Putaran evaluasi yang sedang berjalan di proses ini (progres untuk UI). */
  private readonly running = new Map<string, { planned: number; done: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: AiGatewayService,
    private readonly config: ConfigService,
    private readonly wa: WhatsappService,
    private readonly email: EmailService,
  ) {}

  // ─── Korpus (TJ-01) ─────────────────────────────────────────────

  /**
   * Ambil ulang halaman publik yang tayang → potongan. Potongan dengan hash
   * sama dan vektor ada tidak di-embed ulang. Halaman yang gagal diambil
   * TIDAK menghapus potongan lamanya (lebih baik basi daripada hilang).
   */
  async reindexPublic(baseUrl?: string) {
    const base = baseUrl || this.config.get<string>('LANDING_URL', 'http://localhost:3001');
    const fresh: ReturnType<typeof htmlToChunks>['chunks'] = [];
    const failedPages: { path: string; error: string }[] = [];
    const okPages: string[] = [];
    for (const src of PUBLIC_SOURCES) {
      try {
        const res = await fetch(`${base.replace(/\/$/, '')}${src.path}`, { headers: { 'user-agent': 'DigsanTanyaIndexer/1.0' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { chunks } = htmlToChunks(await res.text(), { path: src.path, docTitle: src.docTitle, baseUrl: this.publicBase() });
        if (!chunks.length) throw new Error('halaman tanpa bagian berjudul');
        fresh.push(...chunks);
        okPages.push(src.path);
      } catch (e) {
        failedPages.push({ path: src.path, error: (e as Error).message });
      }
    }

    const existing = await this.prisma.aiKnowledgeChunk.findMany({
      where: { audience: 'public' }, select: { id: true, source: true, contentHash: true, embedding: true },
    });
    const old = new Map(existing.map((r) => [r.id, r]));
    const needEmbed = fresh.filter((c) => {
      const o = old.get(c.id);
      return !o || o.contentHash !== c.contentHash || !o.embedding.length;
    });

    let vectors: number[][] | null = null;
    let embedCostUsd = 0;
    const apiKey = resolveApiKey(process.env, 'public');
    if (apiKey && needEmbed.length) {
      try {
        // Isi halaman publik — tidak ada data pribadi, ZDR tidak wajib di sini.
        const e = await embedTexts(apiKey, { input: needEmbed.map((c) => `${c.title}\n${c.content}`), zdr: false });
        vectors = e.vectors;
        embedCostUsd = e.costUsd ?? 0;
      } catch (err) {
        this.logger.warn(`embedding korpus publik gagal, disimpan tanpa vektor: ${(err as Error).message}`);
      }
    }
    const vecOf = new Map(needEmbed.map((c, i) => [c.id, vectors?.[i] ?? null]));

    const keepIds = new Set(fresh.map((c) => c.id));
    const stale = existing.filter((r) => okPages.includes(r.source) && !keepIds.has(r.id)).map((r) => r.id);
    await this.prisma.$transaction([
      this.prisma.aiKnowledgeChunk.deleteMany({ where: { id: { in: stale }, audience: 'public' } }),
      ...fresh.map((c) => {
        const o = old.get(c.id);
        const v = vecOf.has(c.id) ? vecOf.get(c.id) : undefined; // undefined = tidak berubah, pertahankan vektor lama
        const data = {
          source: c.source, title: c.title, content: c.content, audience: 'public', docTitle: c.docTitle, url: c.url,
          anchor: c.anchor, charStart: c.charStart, charEnd: c.charEnd, contentHash: c.contentHash,
          ...(v !== undefined ? { embedding: v ?? [], embeddingModel: v ? EMBEDDING_MODEL : null } : {}),
        };
        return o
          ? this.prisma.aiKnowledgeChunk.update({ where: { id: c.id }, data })
          : this.prisma.aiKnowledgeChunk.create({ data: { id: c.id, ...data, embedding: v ?? [], embeddingModel: v ? EMBEDDING_MODEL : null } });
      }),
    ]);
    return {
      pages: okPages.length, failedPages, chunks: fresh.length, embedded: vectors ? needEmbed.length : 0,
      reused: fresh.length - needEmbed.length, removed: stale.length, embedCostUsd,
    };
  }

  private publicBase() {
    return this.config.get<string>('PUBLIC_LANDING_URL') || this.config.get<string>('LANDING_URL', 'https://digsan.id');
  }

  private async corpus(): Promise<QaChunk[]> {
    const rows = await this.prisma.aiKnowledgeChunk.findMany({
      where: { audience: 'public' },
      select: { id: true, docTitle: true, title: true, url: true, anchor: true, content: true, embedding: true },
      orderBy: { id: 'asc' },
    });
    return rows.map((r) => ({ ...r, docTitle: r.docTitle ?? r.title }));
  }

  // ─── Batas laju (TJ-07) ─────────────────────────────────────────

  /** Hash harian bergaram — IP mentah tidak pernah disimpan, dan tidak bisa dilacak lintas hari. */
  ipHash(ip: string | null | undefined): string | null {
    if (!ip) return null;
    const salt = this.config.get<string>('TANYA_IP_SALT') || this.config.get<string>('JWT_SECRET') || 'digsan';
    const day = new Date().toISOString().slice(0, 10);
    return createHash('sha256').update(`${salt}|${day}|${ip}`).digest('hex').slice(0, 32);
  }

  async limits() {
    const row = await this.prisma.aiSetting.findUnique({ where: { key: LIMITS_KEY } });
    return { ...DEFAULT_LIMITS, ...((row?.value as Partial<typeof DEFAULT_LIMITS> | null) ?? {}) };
  }

  async setLimits(v: Partial<typeof DEFAULT_LIMITS>) {
    const clean: Partial<typeof DEFAULT_LIMITS> = {};
    for (const k of Object.keys(DEFAULT_LIMITS) as (keyof typeof DEFAULT_LIMITS)[]) {
      const n = Number(v[k]);
      if (v[k] != null && Number.isInteger(n) && n >= 0 && n <= 100000) clean[k] = n;
    }
    const value = { ...(await this.limits()), ...clean };
    await this.prisma.aiSetting.upsert({ where: { key: LIMITS_KEY }, update: { value }, create: { key: LIMITS_KEY, value } });
    return value;
  }

  private async assertWithinLimits(ipHash: string | null) {
    const l = await this.limits();
    const dayAgo = new Date(Date.now() - 86_400_000);
    const publicCh = { in: ['widget', 'demo'] };
    const [global, minute, day] = await Promise.all([
      this.prisma.aiQaLog.count({ where: { channel: publicCh, createdAt: { gte: dayAgo } } }),
      ipHash ? this.prisma.aiQaLog.count({ where: { ipHash, createdAt: { gte: new Date(Date.now() - 60_000) } } }) : 0,
      ipHash ? this.prisma.aiQaLog.count({ where: { ipHash, createdAt: { gte: dayAgo } } }) : 0,
    ]);
    const tooMany = (message: string) => new HttpException({ statusCode: 429, message }, HttpStatus.TOO_MANY_REQUESTS);
    if (global >= l.globalPerDay) throw tooMany('Tanya Digsan sedang mencapai batas harian. Silakan hubungi tim kami lewat WhatsApp atau email.');
    if (minute >= l.perMinute) throw tooMany('Terlalu banyak pertanyaan dalam semenit — coba lagi sesaat lagi.');
    if (day >= l.perDay) throw tooMany('Batas pertanyaan harian Anda tercapai — coba lagi besok, atau hubungi tim kami langsung.');
  }

  // ─── Tanya (TJ-03/05/06/07) ─────────────────────────────────────

  async ask(body: { question?: unknown; history?: unknown; config?: unknown }, ctx: { channel: TanyaChannel; ip?: string | null; evalRunId?: string; evalItemId?: string; expectedDoc?: string | null }) {
    const started = Date.now();
    const question = cleanQuestion(String(body.question ?? ''));
    const history = this.cleanHistory(body.history);
    const configKey = ctx.channel === 'widget' ? 'K6' : String(body.config ?? 'K6');
    const cfg = resolveQaConfig(configKey in QA_CONFIGS ? configKey : 'K6');
    const ipHash = ctx.channel === 'eval' ? null : this.ipHash(ctx.ip);

    if (ctx.channel !== 'eval') await this.assertWithinLimits(ipHash);
    if (Date.now() - this.lastPurge > 86_400_000) {
      this.lastPurge = Date.now();
      this.purgeOldLogs().catch((e) => this.logger.warn(`pembersihan log gagal: ${(e as Error).message}`));
    }
    // Saklar, anggaran, dan kunci diperiksa hanya bila model benar-benar akan dipanggil.
    if (!precheckQuestion(question)) await this.gateway.preflight(TANYA_TASKS.answer, ANON);

    let r: QaResult;
    try {
      r = await runQaPipeline({ question, history, chunks: await this.corpus(), config: cfg, ports: this.ports() });
    } catch (e) {
      await this.prisma.aiQaLog.create({
        data: {
          channel: ctx.channel, configKey: cfg.key, question, status: 'galat', answer: (e as Error).message.substring(0, 500),
          citationVerified: true, latencyMs: Date.now() - started, ipHash, evalRunId: ctx.evalRunId, evalItemId: ctx.evalItemId,
        },
      });
      throw e;
    }

    const docHit = ctx.expectedDoc !== undefined
      ? (ctx.expectedDoc ? r.status === 'dijawab' && r.sources.some((s) => ctx.expectedDoc!.split('|').includes(docOf(s.chunkId))) : null)
      : null;
    const log = await this.prisma.aiQaLog.create({
      data: {
        channel: ctx.channel, configKey: r.config, question, status: r.status, answer: r.answer,
        rewrittenQuery: r.rewrittenQuery, retrievedIds: r.retrievedIds, relevantIds: r.relevantIds,
        sources: r.sources as unknown as Prisma.InputJsonValue, citationVerified: r.citationVerified,
        latencyMs: Date.now() - started, costUsd: r.costUsd, trace: r.trace as unknown as Prisma.InputJsonValue,
        ipHash, evalRunId: ctx.evalRunId, evalItemId: ctx.evalItemId, docHit,
      },
    });
    return {
      id: log.id, status: r.status, answer: r.answer, sources: r.sources, config: r.config,
      citationVerified: r.citationVerified, latencyMs: log.latencyMs,
      // Jejak hanya untuk halaman demo & evaluasi — widget cukup jawaban + sumber.
      ...(ctx.channel !== 'widget' ? { rewrittenQuery: r.rewrittenQuery, costUsd: r.costUsd, trace: r.trace } : {}),
    };
  }

  /**
   * TJ-13: jawab satu pertanyaan lewat pipeline penuh (K6) TANPA batas laju
   * dan tanpa menulis log pengunjung — dipakai admin untuk menyusun draf FAQ.
   * Kutipan tetap diverifikasi kata-demi-kata oleh pipeline yang sama.
   */
  async answerInternal(question: string): Promise<QaResult> {
    const q = cleanQuestion(question);
    if (!precheckQuestion(q)) await this.gateway.preflight(TANYA_TASKS.answer, ANON);
    return runQaPipeline({ question: q, history: [], chunks: await this.corpus(), config: resolveQaConfig('K6'), ports: this.ports() });
  }

  private cleanHistory(raw: unknown): QaTurn[] {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((t): t is { role: string; content: string } => !!t && typeof t === 'object' && typeof (t as any).content === 'string')
      .slice(-4)
      .map((t) => ({ role: t.role === 'assistant' ? 'assistant' : 'user', content: cleanQuestion(t.content) }) as QaTurn)
      .filter((t) => t.content);
  }

  /** Port model nyata lewat gateway (anggaran, log biaya, ZDR, saklar). */
  private ports(): QaPorts {
    const history = (h: QaTurn[]) => (h.length ? h.map((t) => `${t.role === 'user' ? 'Pengunjung' : 'Tanya Digsan'}: ${t.content}`).join('\n') : '(tidak ada)');
    // Model menunjuk potongan dengan alias pendek S1..Sn — id panjang rawan salin-salah.
    const alias = (chunks: QaChunk[]) => {
      const map = new Map(chunks.map((c, i) => [`S${i + 1}`, c.id]));
      const text = chunks.map((c, i) => `[S${i + 1}] ${c.docTitle} — ${c.title}\n${c.content}`).join('\n\n');
      return { map, text };
    };
    const text = (r: Awaited<ReturnType<AiGatewayService['run']>>) => (r.kind === 'text' ? r.text : '');

    return {
      rewrite: async ({ question, history: h, expand }) => {
        const r = await this.gateway.run(TANYA_TASKS.rewrite, {
          vars: {
            pertanyaan: question, riwayat: history(h),
            mode: expand ? 'PERLUAS: pencarian pertama tidak menemukan apa pun. Tambahkan sinonim dan istilah umum terkait.' : 'BIASA',
          },
        }, ANON);
        return { query: text(r).split('\n').map((l) => l.trim()).find(Boolean) ?? question, costUsd: r.costUsd ?? 0 };
      },
      embed: async (q) => {
        const apiKey = resolveApiKey(process.env, 'public');
        const indexed = await this.prisma.aiKnowledgeChunk.count({ where: { audience: 'public', embeddingModel: { not: null } } });
        if (!apiKey || !indexed) return { vector: null };
        const e = await embedTexts(apiKey, { input: [q], zdr: true });
        return { vector: e.vectors[0] ?? null, costUsd: e.costUsd ?? 0 };
      },
      grade: async ({ question, chunks }) => {
        const { map, text: potongan } = alias(chunks);
        const r = await this.gateway.run(TANYA_TASKS.grade, { vars: { pertanyaan: question, potongan } }, ANON);
        const j = parseModelJson<{ nilai?: { id?: string; skor?: number }[] }>(text(r));
        if (!j?.nilai) throw new Error('penilai tidak mengembalikan JSON yang sah');
        const scores: Ranked[] = j.nilai
          .filter((n) => n.id && map.has(n.id))
          .map((n) => ({ id: map.get(n.id!)!, score: Math.max(0, Math.min(1, Number(n.skor) || 0)) }));
        return { scores, costUsd: r.costUsd ?? 0 };
      },
      answer: async ({ question, history: h, chunks, feedback }) => {
        const { map, text: sumber } = alias(chunks);
        const r = await this.gateway.run(TANYA_TASKS.answer, {
          vars: { pertanyaan: question, riwayat: history(h), sumber, catatan: feedback ?? '(tidak ada)' },
        }, ANON);
        const j = parseModelJson<{ tidak_ditemukan?: boolean; jawaban?: string; kutipan?: { id?: string; teks?: string }[] }>(text(r));
        if (!j) return { text: '', citations: [], notFound: true, costUsd: r.costUsd ?? 0 };
        const citations: QaCitation[] = (j.kutipan ?? [])
          .filter((k) => k.id && k.teks)
          // Alias tak dikenal tetap diteruskan agar verifikasi menolaknya secara tercatat.
          .map((k) => ({ chunkId: map.get(k.id!) ?? `?${k.id}`, quote: String(k.teks) }));
        return { text: String(j.jawaban ?? ''), citations, notFound: !!j.tidak_ditemukan, costUsd: r.costUsd ?? 0 };
      },
    };
  }

  // ─── Evaluasi (TJ-10/11) ────────────────────────────────────────

  evalItems() {
    return this.prisma.aiQaEvalItem.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
  }

  async saveEvalItem(id: string | null, body: { question?: string; answerable?: boolean; expectedDoc?: string | null; referenceAnswer?: string | null; isActive?: boolean; sortOrder?: number }) {
    const question = cleanQuestion(String(body.question ?? ''));
    if (!question) throw new HttpException('Pertanyaan wajib diisi', HttpStatus.BAD_REQUEST);
    const answerable = body.answerable !== false;
    const expectedDoc = answerable ? String(body.expectedDoc ?? '').trim() || null : null;
    // Alternatif dipisah «|» bila jawaban sah ada di lebih dari satu halaman.
    if (expectedDoc && !expectedDoc.split('|').every((d) => PUBLIC_SOURCES.some((s) => s.path === d))) {
      throw new HttpException(`Dokumen acuan tidak dikenal: ${expectedDoc}`, HttpStatus.BAD_REQUEST);
    }
    const data = { question, answerable, expectedDoc, referenceAnswer: body.referenceAnswer ?? null, isActive: body.isActive !== false, sortOrder: Number(body.sortOrder) || 0 };
    return id ? this.prisma.aiQaEvalItem.update({ where: { id }, data }) : this.prisma.aiQaEvalItem.create({ data });
  }

  deleteEvalItem(id: string) {
    return this.prisma.aiQaEvalItem.delete({ where: { id } });
  }

  /**
   * Mulai set uji × susunan di latar dan kembalikan runId segera — putaran
   * penuh bisa bermenit-menit, melebihi batas waktu proxy HTTP. Berurutan
   * (hemat kuota); galat per butir tidak menghentikan putaran.
   */
  async runEval(body: { configs?: string[]; itemIds?: string[] }) {
    const configs = (body.configs?.length ? body.configs : ['K6']).filter((k) => k in QA_CONFIGS);
    if (!configs.length) throw new HttpException('Susunan tidak dikenal', HttpStatus.BAD_REQUEST);
    if (this.running.size) throw new HttpException('Masih ada putaran evaluasi yang berjalan', HttpStatus.CONFLICT);
    const items = await this.prisma.aiQaEvalItem.findMany({
      where: { isActive: true, ...(body.itemIds?.length ? { id: { in: body.itemIds } } : {}) },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    if (!items.length) throw new HttpException('Belum ada pertanyaan uji aktif', HttpStatus.BAD_REQUEST);
    const runId = `eval-${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}-${randomUUID().slice(0, 6)}`;
    const progress = { planned: configs.length * items.length, done: 0 };
    this.running.set(runId, progress);
    void (async () => {
      for (const key of configs) {
        for (const it of items) {
          try {
            await this.ask({ question: it.question, config: key }, { channel: 'eval', evalRunId: runId, evalItemId: it.id, expectedDoc: it.answerable ? it.expectedDoc : null });
          } catch (e) {
            this.logger.warn(`eval ${runId} ${key} ${it.id}: ${(e as Error).message}`);
          }
          progress.done++;
        }
      }
    })().finally(() => this.running.delete(runId));
    return { runId, running: true, ...progress, configs: [] };
  }

  async evalRuns() {
    const rows = await this.prisma.aiQaLog.groupBy({
      by: ['evalRunId'], where: { channel: 'eval', evalRunId: { not: null } },
      _count: { _all: true }, _min: { createdAt: true }, _sum: { costUsd: true },
      orderBy: { _min: { createdAt: 'desc' } }, take: 20,
    });
    return rows.map((r) => ({ runId: r.evalRunId, rows: r._count._all, startedAt: r._min.createdAt, costUsd: r._sum.costUsd ?? 0 }));
  }

  /** Ringkasan kriteria penerimaan portfolio per susunan. */
  async evalSummary(runId: string) {
    const [logs, items] = await Promise.all([
      this.prisma.aiQaLog.findMany({ where: { evalRunId: runId }, orderBy: { createdAt: 'asc' } }),
      this.prisma.aiQaEvalItem.findMany(),
    ]);
    const itemOf = new Map(items.map((i) => [i.id, i]));
    const byConfig = new Map<string, typeof logs>();
    for (const l of logs) byConfig.set(l.configKey, [...(byConfig.get(l.configKey) ?? []), l]);
    const configs = [...byConfig.entries()].map(([key, rows]) => {
      const ans = rows.filter((r) => itemOf.get(r.evalItemId ?? '')?.answerable);
      const out = rows.filter((r) => itemOf.get(r.evalItemId ?? '') && !itemOf.get(r.evalItemId!)!.answerable);
      const shown = rows.filter((r) => (r.sources as unknown[]).length > 0);
      return {
        config: key,
        label: QA_CONFIGS[key]?.label ?? key,
        total: rows.length,
        errors: rows.filter((r) => r.status === 'galat').length,
        citationVerified: { pass: shown.filter((r) => r.citationVerified).length, of: shown.length },
        docHit: { hit: ans.filter((r) => r.docHit).length, of: ans.length },
        outOfScope: { notFound: out.filter((r) => r.status !== 'dijawab' && r.status !== 'galat').length, of: out.length },
        avgLatencyMs: rows.length ? Math.round(rows.reduce((s, r) => s + r.latencyMs, 0) / rows.length) : 0,
        costUsd: rows.reduce((s, r) => s + r.costUsd, 0),
      };
    });
    const p = this.running.get(runId);
    return { runId, running: !!p, planned: p?.planned ?? logs.length, done: p?.done ?? logs.length, configs };
  }

  /** CSV dengan kolom blueprint portfolio. */
  async evalCsv(runId: string): Promise<string> {
    const [logs, items] = await Promise.all([
      this.prisma.aiQaLog.findMany({ where: { evalRunId: runId }, orderBy: { createdAt: 'asc' } }),
      this.prisma.aiQaEvalItem.findMany(),
    ]);
    const itemOf = new Map(items.map((i) => [i.id, i]));
    const cols = ['run_id', 'config', 'question_id', 'question', 'rewritten_query', 'retrieved_chunk_ids', 'relevant_chunk_ids', 'answer', 'sources', 'status', 'citation_verified', 'expected_doc', 'doc_hit', 'latency_ms', 'cost_usd', 'steps_enabled', 'timestamp'];
    const esc = (v: unknown) => {
      const s = v == null ? '' : String(v);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = logs.map((l) => {
      const steps = QA_CONFIGS[l.configKey]?.steps ?? {};
      return [
        l.evalRunId, l.configKey, l.evalItemId, l.question, l.rewrittenQuery, (l.retrievedIds as string[]).join(' '),
        (l.relevantIds as string[]).join(' '), l.answer,
        (l.sources as { chunkId: string; quote: string }[]).map((s) => `${s.chunkId} «${s.quote}»`).join(' | '),
        l.status, l.citationVerified, itemOf.get(l.evalItemId ?? '')?.expectedDoc ?? '', l.docHit ?? '',
        l.latencyMs, l.costUsd.toFixed(6), Object.entries(steps).filter(([, on]) => on).map(([k]) => k).join('+'),
        l.createdAt.toISOString(),
      ].map(esc).join(',');
    });
    return `\uFEFF${cols.join(',')}\n${lines.join('\n')}\n`;
  }

  // ─── Eskalasi tiket (TJ-12) ───────────────────────────────────

  /**
   * Teks persetujuan yang disimpan bersama kontak — bukti persis apa yang
   * disetujui pengunjung saat itu (UU PDP: persetujuan harus dapat dibuktikan).
   */
  static CONSENT_TEXT = 'Saya mengizinkan tim Digsan menyimpan kontak ini dan menghubungi saya untuk menanggapi pertanyaan ini.';

  /**
   * Eskalasi ke manusia. Aturan jujur:
   * - kontak diisi tanpa persetujuan → ditolak 400 (bukan diam-diam dibuang:
   *   pengunjung berhak tahu kontaknya TIDAK tersimpan);
   * - tiket tanpa kontak tetap tercatat sebagai sinyal;
   * - notifikasi ke admin best-effort dan hasilnya dicatat — kegagalan
   *   pengiriman tidak membuat tiket hilang atau terlihat gagal ke pengunjung.
   */
  async createTicket(body: { qaLogId?: unknown; question?: unknown; contact?: unknown; consent?: unknown }, ctx: { ip?: string | null }) {
    const question = cleanQuestion(String(body.question ?? ''));
    if (question.length < 3) throw new HttpException('Pertanyaan wajib diisi', HttpStatus.BAD_REQUEST);
    const contactRaw = String(body.contact ?? '').trim();
    const consent = body.consent === true;
    if (contactRaw && !consent) {
      throw new HttpException('Kontak hanya dapat disimpan dengan persetujuan Anda — centang persetujuan, atau kosongkan kontak.', HttpStatus.BAD_REQUEST);
    }

    let contact: string | null = null;
    if (contactRaw && consent) {
      const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contactRaw) && contactRaw.length <= 120;
      if (isEmail) {
        contact = contactRaw.toLowerCase();
      } else {
        const phone = normalizePhone(contactRaw);
        if (!phone) throw new HttpException('Kontak harus berupa email yang sah atau nomor telepon Indonesia yang sah', HttpStatus.BAD_REQUEST);
        contact = phone;
      }
    }

    // qaLogId hanya diterima bila lognya benar-benar ada — tiket tidak boleh
    // membuat tautan ke log rekaan.
    let qaLogId: string | null = null;
    if (typeof body.qaLogId === 'string' && body.qaLogId) {
      const log = await this.prisma.aiQaLog.findUnique({ where: { id: body.qaLogId }, select: { id: true } });
      if (!log) throw new HttpException('Log percakapan tidak ditemukan', HttpStatus.BAD_REQUEST);
      qaLogId = log.id;
    }

    // Anti-spam: notifikasi tiket sampai ke WhatsApp/email manusia, jadi batasnya
    // lebih ketat dari batas bertanya.
    const ipHash = this.ipHash(ctx.ip);
    const dayAgo = new Date(Date.now() - 86_400_000);
    const recent = await this.prisma.supportTicket.count({
      where: { createdAt: { gte: dayAgo }, ipHash: ipHash ?? null },
    });
    if (recent >= 3) throw new HttpException('Anda sudah mengirim beberapa permintaan hari ini. Tim kami akan menanggapi — tidak perlu mengirim ulang.', HttpStatus.TOO_MANY_REQUESTS);

    const notifyState = await this.notifyAdmins(question, contact);
    return this.prisma.supportTicket.create({
      data: {
        question, contact, qaLogId, ipHash,
        consentAt: contact ? new Date() : null,
        consentText: contact ? TanyaService.CONSENT_TEXT : null,
        notifyState,
      },
      select: { id: true, status: true, createdAt: true },
    });
  }

  /** Konfigurasi penerima notifikasi eskalasi — diubah admin tanpa deploy. */
  async notifyTargets(): Promise<{ wa: string; email: string }> {
    const row = await this.prisma.aiSetting.findUnique({ where: { key: 'tanyaNotify' } });
    const v = (row?.value ?? {}) as { wa?: string; email?: string };
    return { wa: String(v.wa ?? ''), email: String(v.email ?? '') };
  }

  async setNotifyTargets(body: { wa?: unknown; email?: unknown }) {
    const wa = String(body.wa ?? '').trim();
    const email = String(body.email ?? '').trim();
    if (wa && !normalizePhone(wa)) throw new HttpException('Nomor WhatsApp tidak sah', HttpStatus.BAD_REQUEST);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpException('Email tidak sah', HttpStatus.BAD_REQUEST);
    const value = { wa: wa ? normalizePhone(wa)! : '', email: email.toLowerCase() };
    await this.prisma.aiSetting.upsert({ where: { key: 'tanyaNotify' }, create: { key: 'tanyaNotify', value }, update: { value } });
    return value;
  }

  private async notifyAdmins(question: string, contact: string | null): Promise<string> {
    const targets = await this.notifyTargets();
    if (!targets.wa && !targets.email) return 'belum dikonfigurasi';
    const short = question.length > 300 ? question.slice(0, 300) + '…' : question;
    const lines = [
      'Pertanyaan eskalasi dari Tanya Digsan:', '', `\u00AB${short}\u00BB`, '',
      contact ? `Kontak pelapor: ${contact}` : '(pelapor tidak meninggalkan kontak)', '',
      'Balas lewat dasbor admin \u2192 Tanya Digsan.',
    ];
    const results: string[] = [];
    if (targets.wa) {
      try {
        await this.wa.sendMessage(targets.wa, lines.join('\n'));
        results.push('wa:terkirim');
      } catch (e) {
        results.push(`wa:gagal(${(e as Error).message.substring(0, 80)})`);
      }
    }
    if (targets.email) {
      try {
        const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
        await this.email.sendEmail(targets.email, 'Eskalasi Tanya Digsan', `<p>${lines.map(esc).join('<br>')}</p>`);
        results.push('email:terkirim');
      } catch (e) {
        results.push(`email:gagal(${(e as Error).message.substring(0, 80)})`);
      }
    }
    return results.join(', ');
  }

  tickets(filter: { status?: string }) {
    const where = filter.status && filter.status !== 'all' ? { status: filter.status } : {};
    return this.prisma.supportTicket.findMany({
      where, orderBy: { createdAt: 'desc' }, take: 100,
      select: {
        id: true, question: true, contact: true, status: true, adminNote: true, createdAt: true, resolvedAt: true,
        qaLog: { select: { id: true, answer: true, status: true, sources: true } },
      },
    });
  }

  async updateTicket(id: string, body: { status?: unknown; adminNote?: unknown }, adminId: string) {
    const valid = ['open', 'in_progress', 'resolved', 'closed'];
    const data: Record<string, unknown> = {};
    if (body.status !== undefined) {
      if (!valid.includes(String(body.status))) throw new HttpException('Status tidak dikenal', HttpStatus.BAD_REQUEST);
      data.status = String(body.status);
      if (body.status === 'resolved' || body.status === 'closed') { data.resolvedAt = new Date(); data.resolvedBy = adminId; }
      else { data.resolvedAt = null; data.resolvedBy = null; }
    }
    if (body.adminNote !== undefined) data.adminNote = String(body.adminNote ?? '').substring(0, 2000);
    if (!Object.keys(data).length) throw new HttpException('Tidak ada perubahan', HttpStatus.BAD_REQUEST);
    return this.prisma.supportTicket.update({ where: { id }, data });
  }

  /** Masa simpan log publik (TJ-00, usulan 90 hari). Log evaluasi tidak dihapus. */
  purgeOldLogs(days = 90) {
    return this.prisma.aiQaLog.deleteMany({ where: { channel: { in: ['widget', 'demo'] }, createdAt: { lt: new Date(Date.now() - days * 86_400_000) } } });
  }

  /** 50 pertanyaan publik terakhir — bahan FAQ dinamis (TJ-13). Tanpa ipHash. */
  recentLogs() {
    return this.prisma.aiQaLog.findMany({
      where: { channel: { in: ['widget', 'demo'] } }, orderBy: { createdAt: 'desc' }, take: 50,
      select: { id: true, channel: true, configKey: true, question: true, status: true, answer: true, sources: true, citationVerified: true, latencyMs: true, costUsd: true, createdAt: true },
    });
  }

  async stats() {
    const dayAgo = new Date(Date.now() - 86_400_000);
    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const publicCh = { in: ['widget', 'demo'] };
    const [today, notFound, month, chunks, embedded] = await Promise.all([
      this.prisma.aiQaLog.count({ where: { channel: publicCh, createdAt: { gte: dayAgo } } }),
      this.prisma.aiQaLog.count({ where: { channel: publicCh, createdAt: { gte: dayAgo }, status: 'belum_ditemukan' } }),
      this.prisma.aiQaLog.aggregate({ where: { createdAt: { gte: monthStart } }, _sum: { costUsd: true } }),
      this.prisma.aiKnowledgeChunk.count({ where: { audience: 'public' } }),
      this.prisma.aiKnowledgeChunk.count({ where: { audience: 'public', embeddingModel: { not: null } } }),
    ]);
    const openTickets = await this.prisma.supportTicket.count({ where: { status: 'open' } });
    return { today, notFound, monthCostUsd: month._sum.costUsd ?? 0, chunks, embedded, openTickets, limits: await this.limits() };
  }
}
