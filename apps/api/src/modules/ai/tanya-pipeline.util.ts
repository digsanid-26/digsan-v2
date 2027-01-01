/**
 * Tanya Digsan (TJ-02..05) — alur tanya-jawab bersumber, murni dan teruji unit.
 *
 * Sembilan langkah: (1) validasi, (2) tulis ulang, (3) BM25, (4) vektor,
 * (5) gabung RRF, (6) nilai relevansi, (7) jawab berkutipan, (8) periksa
 * jawaban, (9) format & jejak. Lima aturan:
 *   A1 pertanyaan kosong/terlalu pendek → minta perjelas tanpa mencari
 *   A2 tidak ada potongan relevan → ulang cari sekali dengan kueri diperluas
 *   A3 tetap nihil → «belum ditemukan»
 *   A4 kutipan tidak valid → susun ulang sekali; gagal lagi → «belum ditemukan»
 *   A5 langkah dimatikan → dilompati dan dicatat di jejak
 *
 * Semua panggilan model disuntikkan lewat `QaPorts`, sehingga tidak ada
 * jaringan di berkas ini. Kutipan TIDAK pernah dipercaya dari model: selalu
 * dicocokkan ulang dengan teks asli potongan (`verifyQuote`).
 */
import { cosine, isReligiousRuling, RELIGIOUS_REDIRECT, tokenize } from './ai-assistant.util';

export interface QaChunk {
  id: string;
  docTitle: string;
  title: string;
  url: string | null;
  anchor: string | null;
  content: string;
  embedding?: number[] | null;
}

export type QaStepKey = 'validate' | 'rewrite' | 'bm25' | 'vector' | 'fuse' | 'grade' | 'answer' | 'check' | 'format';
export type QaToggle = 'rewrite' | 'bm25' | 'vector' | 'grade' | 'check';

export interface QaConfig {
  key: string;
  label: string;
  steps: Record<QaToggle, boolean>;
  topK: number;
  /** Konstanta RRF (umumnya 60). */
  rrfK: number;
  /** Ambang skor relevansi 0..1 dari langkah penilaian. */
  minRelevance: number;
}

const base = { topK: 5, rrfK: 60, minRelevance: 0.5 };
const off: Record<QaToggle, boolean> = { rewrite: false, bm25: false, vector: false, grade: false, check: false };

/** Enam susunan pembanding (TJ-04). Produksi memakai K6. */
export const QA_CONFIGS: Record<string, QaConfig> = {
  K1: { key: 'K1', label: 'BM25 saja', steps: { ...off, bm25: true }, ...base },
  K2: { key: 'K2', label: 'Vektor saja', steps: { ...off, vector: true }, ...base },
  K3: { key: 'K3', label: 'Hibrida (BM25 + vektor)', steps: { ...off, bm25: true, vector: true }, ...base },
  K4: { key: 'K4', label: 'Hibrida + tulis ulang', steps: { ...off, bm25: true, vector: true, rewrite: true }, ...base },
  K5: { key: 'K5', label: 'Hibrida + tulis ulang + nilai relevansi', steps: { ...off, bm25: true, vector: true, rewrite: true, grade: true }, ...base },
  K6: { key: 'K6', label: 'Lengkap (+ periksa jawaban)', steps: { rewrite: true, bm25: true, vector: true, grade: true, check: true }, ...base },
};
export const DEFAULT_QA_CONFIG = 'K6';

/** Susunan dari kunci + override opsional; minimal satu pencarian wajib aktif. */
export function resolveQaConfig(key: string | undefined, override?: Partial<QaConfig> | null): QaConfig {
  const found = QA_CONFIGS[key ?? DEFAULT_QA_CONFIG] ?? QA_CONFIGS[DEFAULT_QA_CONFIG];
  const cfg: QaConfig = { ...found, ...(override ?? {}), steps: { ...found.steps, ...(override?.steps ?? {}) } };
  if (!cfg.steps.bm25 && !cfg.steps.vector) cfg.steps.bm25 = true;
  return cfg;
}

// ─── Pencarian (TJ-02) ──────────────────────────────────────────

export interface Ranked { id: string; score: number }

/** Skor BM25 per potongan (judul berbobot ganda); hanya skor > 0, urut menurun. */
export function bm25Rank(query: string, chunks: QaChunk[]): Ranked[] {
  const q = [...new Set(tokenize(query))];
  if (!q.length || !chunks.length) return [];
  const docs = chunks.map((c) => tokenize(`${c.title} ${c.title} ${c.content}`));
  const avg = docs.reduce((s, d) => s + d.length, 0) / docs.length || 1;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  const out: Ranked[] = [];
  docs.forEach((d, i) => {
    let score = 0;
    for (const t of q) {
      const tf = d.filter((x) => x === t).length;
      if (!tf) continue;
      const n = df.get(t) ?? 0;
      const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
      score += idf * ((tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * (d.length / avg))));
    }
    if (score > 0) out.push({ id: chunks[i].id, score });
  });
  return out.sort((a, b) => b.score - a.score);
}

/** Kemiripan kosinus; potongan tanpa vektor berdimensi sama dilewati. */
export function vectorRank(queryVec: number[], chunks: QaChunk[], minScore = 0.2): Ranked[] {
  return chunks
    .filter((c) => c.embedding?.length === queryVec.length)
    .map((c) => ({ id: c.id, score: cosine(queryVec, c.embedding!) }))
    .filter((r) => r.score >= minScore)
    .sort((a, b) => b.score - a.score);
}

/** Reciprocal Rank Fusion: Σ 1/(k + peringkat). Tidak bergantung skala skor. */
export function rrfFuse(lists: Ranked[][], k = 60): Ranked[] {
  const acc = new Map<string, number>();
  for (const list of lists) list.forEach((r, i) => acc.set(r.id, (acc.get(r.id) ?? 0) + 1 / (k + i + 1)));
  return [...acc.entries()].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score);
}

// ─── Verifikasi kutipan (TJ-05) ─────────────────────────────────

export function normalizeForQuote(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201a`´]/g, "'")
    .replace(/[\u201c\u201d\u201e«»"]/g, '')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\*\*|__/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export const MIN_QUOTE = 12;

/**
 * Kutipan sah bila tiap segmennya (dipisah elipsis) ada di teks asli, berurutan.
 * Segmen pendek (< 8 huruf) diabaikan sebagai penyambung; total harus ≥ MIN_QUOTE.
 */
export function verifyQuote(quote: string, source: string): boolean {
  const src = normalizeForQuote(source);
  const parts = normalizeForQuote(quote)
    .replace(/^[.\s'…]+|[.\s'…]+$/g, '')
    .split(/\s*(?:…|\.\.\.)\s*/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 8);
  if (!parts.length || parts.join('').length < MIN_QUOTE) return false;
  let from = 0;
  for (const p of parts) {
    const at = src.indexOf(p, from);
    if (at < 0) return false;
    from = at + p.length;
  }
  return true;
}

export interface QaCitation { chunkId: string; quote: string }
export interface CheckedCitation extends QaCitation { valid: boolean; reason?: string }

export function checkCitations(citations: QaCitation[], allowed: QaChunk[]): CheckedCitation[] {
  const byId = new Map(allowed.map((c) => [c.id, c]));
  return citations.map((c) => {
    const chunk = byId.get(c.chunkId);
    if (!chunk) return { ...c, valid: false, reason: 'potongan di luar hasil pencarian' };
    if (!verifyQuote(c.quote, chunk.content)) return { ...c, valid: false, reason: 'kutipan tidak ada di teks asli' };
    return { ...c, valid: true };
  });
}

// ─── Alur (TJ-03) ───────────────────────────────────────────────

export interface QaTurn { role: 'user' | 'assistant'; content: string }

export interface QaPorts {
  rewrite(input: { question: string; history: QaTurn[]; expand: boolean }): Promise<{ query: string; costUsd?: number }>;
  embed(text: string): Promise<{ vector: number[] | null; costUsd?: number }>;
  grade(input: { question: string; chunks: QaChunk[] }): Promise<{ scores: Ranked[]; costUsd?: number }>;
  answer(input: { question: string; history: QaTurn[]; chunks: QaChunk[]; feedback?: string }): Promise<{
    text: string; citations: QaCitation[]; notFound: boolean; costUsd?: number;
  }>;
}

export type QaStatus = 'dijawab' | 'belum_ditemukan' | 'perjelas' | 'dialihkan';

export interface QaTraceStep {
  step: QaStepKey | 'A1' | 'A2' | 'A3' | 'A4' | 'A5';
  status: 'ran' | 'skipped' | 'rule' | 'failed';
  note?: string;
  ms?: number;
  data?: Record<string, unknown>;
}

export interface QaSource { chunkId: string; docTitle: string; title: string; url: string | null; quote: string }

export interface QaResult {
  status: QaStatus;
  answer: string;
  sources: QaSource[];
  config: string;
  rewrittenQuery: string | null;
  retrievedIds: string[];
  relevantIds: string[];
  /** true bila SEMUA sumber yang ditampilkan lulus verifikasi (atau tidak ada sumber). */
  citationVerified: boolean;
  costUsd: number;
  trace: QaTraceStep[];
}

export const MIN_QUESTION_CHARS = 6;
export const NOT_FOUND_TEXT =
  'Maaf, jawabannya belum ditemukan di halaman resmi Digsan. Tim kami siap membantu langsung lewat WhatsApp atau email.';
export const CLARIFY_TEXT =
  'Pertanyaannya terlalu singkat. Boleh diperjelas? Misalnya: «Bagaimana cara mendaftar lewat WhatsApp?»';

export function cleanQuestion(raw: string): string {
  return String(raw ?? '').replace(/<<<|>>>/g, '').replace(/\s+/g, ' ').trim().substring(0, 500);
}

const now = () => Date.now();

/**
 * Langkah 1 tanpa biaya: A1 (terlalu pendek) dan pengalihan fatwa. `null` =
 * pertanyaan layak diproses model. Dipakai service untuk memutuskan perlu
 * tidaknya memeriksa saklar/anggaran sebelum memanggil model.
 */
export function precheckQuestion(raw: string): { status: 'perjelas' | 'dialihkan'; answer: string; note: string } | null {
  const question = cleanQuestion(raw);
  if (question.replace(/[^\p{L}\p{N}]/gu, '').length < MIN_QUESTION_CHARS || !tokenize(question).length) {
    return { status: 'perjelas', answer: CLARIFY_TEXT, note: 'terlalu pendek' };
  }
  if (isReligiousRuling(question)) {
    return { status: 'dialihkan', answer: RELIGIOUS_REDIRECT, note: 'pertanyaan hukum/ajaran agama dialihkan tanpa memanggil AI' };
  }
  return null;
}

export async function runQaPipeline(input: {
  question: string;
  history?: QaTurn[];
  chunks: QaChunk[];
  config: QaConfig;
  ports: QaPorts;
}): Promise<QaResult> {
  const { config: cfg, ports, chunks } = input;
  const history = (input.history ?? []).slice(-4);
  const trace: QaTraceStep[] = [];
  let cost = 0;
  const result = (partial: Partial<QaResult> & Pick<QaResult, 'status' | 'answer'>): QaResult => ({
    sources: [], config: cfg.key, rewrittenQuery: null, retrievedIds: [], relevantIds: [], citationVerified: true,
    ...partial, costUsd: cost, trace,
  });
  const skip = (step: QaStepKey) => trace.push({ step, status: 'skipped' }, { step: 'A5', status: 'rule', note: `langkah ${step} dimatikan di susunan ${cfg.key}` });

  // 1 — validasi
  const question = cleanQuestion(input.question);
  const pre = precheckQuestion(question);
  if (pre) {
    trace.push({ step: 'validate', status: 'ran', note: pre.note });
    if (pre.status === 'perjelas') trace.push({ step: 'A1', status: 'rule', note: 'minta perjelas, tanpa pencarian' });
    return result({ status: pre.status, answer: pre.answer });
  }
  trace.push({ step: 'validate', status: 'ran' });

  const byId = new Map(chunks.map((c) => [c.id, c]));
  let rewritten: string | null = null;

  const rewriteStep = async (expand: boolean): Promise<string> => {
    const t = now();
    try {
      const r = await ports.rewrite({ question, history, expand });
      cost += r.costUsd ?? 0;
      const q = cleanQuestion(r.query) || question;
      trace.push({ step: 'rewrite', status: 'ran', ms: now() - t, data: { query: q, expand } });
      return q;
    } catch (e) {
      trace.push({ step: 'rewrite', status: 'failed', ms: now() - t, note: `${(e as Error).message} — memakai pertanyaan asli` });
      return question;
    }
  };

  const retrieve = async (query: string, topK: number): Promise<QaChunk[]> => {
    const lists: Ranked[][] = [];
    let bm: Ranked[] = [];
    let vec: Ranked[] = [];
    if (cfg.steps.bm25) {
      const t = now();
      bm = bm25Rank(query, chunks);
      lists.push(bm);
      trace.push({ step: 'bm25', status: 'ran', ms: now() - t, data: { hits: bm.slice(0, topK).map((r) => ({ id: r.id, score: +r.score.toFixed(3) })) } });
    } else skip('bm25');
    if (cfg.steps.vector) {
      const t = now();
      try {
        const e = await ports.embed(query);
        cost += e.costUsd ?? 0;
        if (e.vector) {
          vec = vectorRank(e.vector, chunks);
          lists.push(vec);
          trace.push({ step: 'vector', status: 'ran', ms: now() - t, data: { hits: vec.slice(0, topK).map((r) => ({ id: r.id, score: +r.score.toFixed(3) })) } });
        } else trace.push({ step: 'vector', status: 'failed', ms: now() - t, note: 'indeks vektor belum tersedia' });
      } catch (e) {
        trace.push({ step: 'vector', status: 'failed', ms: now() - t, note: (e as Error).message });
      }
    } else skip('vector');
    const fused = lists.length > 1 ? rrfFuse(lists, cfg.rrfK) : (lists[0] ?? []);
    const top = fused.slice(0, topK);
    trace.push({
      step: 'fuse', status: lists.length > 1 ? 'ran' : 'skipped',
      note: lists.length > 1 ? `RRF k=${cfg.rrfK}` : 'hanya satu daftar — tanpa penggabungan',
      data: {
        top: top.map((r) => ({
          id: r.id, title: byId.get(r.id)?.title, rrf: lists.length > 1 ? +r.score.toFixed(4) : null,
          bm25Rank: bm.findIndex((x) => x.id === r.id) + 1 || null,
          vectorRank: vec.findIndex((x) => x.id === r.id) + 1 || null,
        })),
      },
    });
    return top.map((r) => byId.get(r.id)!).filter(Boolean);
  };

  const gradeStep = async (candidates: QaChunk[]): Promise<QaChunk[]> => {
    if (!candidates.length) return [];
    if (!cfg.steps.grade) { skip('grade'); return candidates; }
    const t = now();
    try {
      const g = await ports.grade({ question, chunks: candidates });
      cost += g.costUsd ?? 0;
      const score = new Map(g.scores.map((s) => [s.id, s.score]));
      const kept = candidates.filter((c) => (score.get(c.id) ?? 0) >= cfg.minRelevance);
      trace.push({ step: 'grade', status: 'ran', ms: now() - t, data: { threshold: cfg.minRelevance, scores: candidates.map((c) => ({ id: c.id, score: score.get(c.id) ?? 0 })) } });
      return kept;
    } catch (e) {
      // Penilai gagal: lebih baik tidak menjawab daripada menjawab tanpa saringan.
      trace.push({ step: 'grade', status: 'failed', ms: now() - t, note: (e as Error).message });
      return [];
    }
  };

  // 2 — tulis ulang
  if (cfg.steps.rewrite) rewritten = await rewriteStep(false);
  else skip('rewrite');
  let query = rewritten ?? question;

  // 3–6 — cari, gabung, nilai (+A2/A3)
  let retrieved = await retrieve(query, cfg.topK);
  let relevant = await gradeStep(retrieved);
  if (!relevant.length) {
    trace.push({ step: 'A2', status: 'rule', note: 'tidak ada potongan relevan — ulang cari sekali dengan kueri diperluas' });
    if (cfg.steps.rewrite) { query = await rewriteStep(true); rewritten = query; }
    const again = await retrieve(query, cfg.topK * 2);
    relevant = await gradeStep(again);
    retrieved = [...new Map([...retrieved, ...again].map((c) => [c.id, c])).values()];
  }
  const retrievedIds = retrieved.map((c) => c.id);
  if (!relevant.length) {
    trace.push({ step: 'A3', status: 'rule', note: 'tetap tidak ada potongan relevan' });
    return result({ status: 'belum_ditemukan', answer: NOT_FOUND_TEXT, rewrittenQuery: rewritten, retrievedIds });
  }
  const relevantIds = relevant.map((c) => c.id);

  // 7–8 — jawab + periksa (+A4)
  const answerStep = async (pool: QaChunk[], feedback?: string) => {
    const t = now();
    const a = await ports.answer({ question, history, chunks: pool, feedback });
    cost += a.costUsd ?? 0;
    const checked = checkCitations(a.citations ?? [], pool);
    trace.push({
      step: 'answer', status: 'ran', ms: now() - t,
      data: { notFound: a.notFound, citations: checked.length, retry: !!feedback },
    });
    return { ...a, checked };
  };

  let a;
  try {
    a = await answerStep(relevant);
  } catch (e) {
    trace.push({ step: 'answer', status: 'failed', note: (e as Error).message });
    throw e;
  }
  const notFound = () => result({ status: 'belum_ditemukan', answer: NOT_FOUND_TEXT, rewrittenQuery: rewritten, retrievedIds, relevantIds });
  if (a.notFound || !a.text.trim() || !a.checked.length) {
    trace.push({ step: 'A3', status: 'rule', note: a.notFound ? 'model menyatakan sumber tidak memuat jawaban' : 'jawaban tanpa kutipan' });
    return notFound();
  }

  if (cfg.steps.check) {
    let bad = a.checked.filter((c) => !c.valid);
    trace.push({ step: 'check', status: 'ran', data: { valid: a.checked.length - bad.length, invalid: bad.map((b) => ({ chunkId: b.chunkId, reason: b.reason })) } });
    if (bad.length) {
      const validIds = new Set(a.checked.filter((c) => c.valid).map((c) => c.chunkId));
      const pool = relevant.filter((c) => validIds.has(c.id));
      trace.push({ step: 'A4', status: 'rule', note: `${bad.length} kutipan tidak valid — susun ulang sekali dari kutipan yang valid` });
      if (!pool.length) return notFound();
      a = await answerStep(pool, 'Kutipan sebelumnya tidak ditemukan persis di sumber. Salin kutipan KATA DEMI KATA dari teks sumber.');
      bad = a.checked.filter((c) => !c.valid);
      trace.push({ step: 'check', status: 'ran', data: { valid: a.checked.length - bad.length, invalid: bad.map((b) => ({ chunkId: b.chunkId, reason: b.reason })), retry: true } });
      if (a.notFound || bad.length || !a.checked.length) {
        trace.push({ step: 'A4', status: 'rule', note: 'susun ulang tetap gagal — belum ditemukan' });
        return notFound();
      }
    }
  } else skip('check');

  // 9 — format
  const shown = a.checked.filter((c) => c.valid || !cfg.steps.check);
  const seen = new Set<string>();
  const sources: QaSource[] = [];
  for (const c of shown) {
    const ch = byId.get(c.chunkId);
    if (!ch || seen.has(`${c.chunkId}|${c.quote}`)) continue;
    seen.add(`${c.chunkId}|${c.quote}`);
    sources.push({ chunkId: ch.id, docTitle: ch.docTitle, title: ch.title, url: ch.anchor && ch.url ? `${ch.url}#${ch.anchor}` : ch.url, quote: c.quote });
  }
  const citationVerified = shown.every((c) => c.valid);
  trace.push({ step: 'format', status: 'ran', data: { sources: sources.length, citationVerified } });
  return result({ status: 'dijawab', answer: a.text.trim(), sources, rewrittenQuery: rewritten, retrievedIds, relevantIds, citationVerified });
}
