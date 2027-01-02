/**
 * Aturan murni Asisten Digsan (AI-23) — tanpa DB, tanpa jaringan, teruji unit.
 *
 *  - pemotongan panduan markdown menjadi potongan RAG + peringkat hibrida
 *    (leksikal, ditambah kemiripan vektor bila tersedia)
 *  - kelayakan usia (asisten hanya untuk 18+)
 *  - deteksi pertanyaan hukum agama (asisten tidak memberi fatwa)
 *  - jaminan label hubungan dari silsilah dikutip persis
 */

export interface KnowledgeChunk { source: string; title: string; content: string; embedding?: number[] | null }

const MAX_CHUNK = 1500;

/** Potong per judul `## `; bagian yang terlalu panjang dipecah per paragraf. */
export function chunkMarkdown(source: string, md: string): KnowledgeChunk[] {
  const out: KnowledgeChunk[] = [];
  for (const part of md.split(/\n(?=## )/)) {
    const m = part.match(/^## (.+)\n/);
    if (!m) continue; // judul dokumen / pengantar tanpa bagian
    const title = m[1].trim();
    const body = part.slice(m[0].length).trim();
    if (!body) continue;
    let buf = '';
    for (const para of body.split(/\n{2,}/)) {
      if (buf && buf.length + para.length + 2 > MAX_CHUNK) {
        out.push({ source, title, content: buf });
        buf = '';
      }
      buf = buf ? `${buf}\n\n${para}` : para;
    }
    if (buf) out.push({ source, title, content: buf });
  }
  return out;
}

const STOPWORDS = new Set([
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'dengan', 'ini', 'itu', 'atau', 'pada', 'adalah', 'saya', 'aku',
  'anda', 'kamu', 'bagaimana', 'cara', 'apa', 'apakah', 'bisa', 'dapat', 'tidak', 'akan', 'sudah', 'belum', 'juga',
  'saja', 'kalau', 'bila', 'jika', 'mau', 'ingin', 'tolong', 'mohon', 'gimana', 'gak', 'nggak', 'ada', 'oleh', 'dalam',
  'agar', 'supaya', 'lalu', 'kemudian', 'sebagai', 'tersebut', 'para', 'the', 'a', 'mana', 'kok', 'dong', 'ya', 'sih',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .map((w) => w.replace(/(nya|lah|kah)$/, ''))
    .filter((w) => w.length > 1 && !STOPWORDS.has(w));
}

export function cosine(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0; let na = 0; let nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

/**
 * Peringkat BM25 ringkas (judul berbobot ganda), dinormalisasi 0..1; bila vektor
 * kueri dan vektor potongan tersedia, skor = 0,7·kosinus + 0,3·leksikal.
 * Potongan dengan skor 0 tidak pernah dikembalikan — lebih baik "tidak tahu".
 */
export function rankChunks<T extends KnowledgeChunk>(query: string, chunks: T[], k = 4, queryVec?: number[] | null): T[] {
  const q = [...new Set(tokenize(query))];
  if (!q.length || !chunks.length) return [];
  const docs = chunks.map((c) => tokenize(`${c.title} ${c.title} ${c.content}`));
  const avg = docs.reduce((s, d) => s + d.length, 0) / docs.length;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  const lex = docs.map((d) => {
    let score = 0;
    for (const t of q) {
      const tf = d.filter((x) => x === t).length;
      if (!tf) continue;
      const idf = Math.log(1 + (docs.length - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));
      score += idf * ((tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * (d.length / avg))));
    }
    return score;
  });
  const maxLex = Math.max(...lex) || 1;
  const useVec = !!queryVec?.length && chunks.every((c) => c.embedding?.length === queryVec.length);
  return chunks
    .map((c, i) => {
      const l = lex[i] / maxLex;
      const s = useVec ? 0.7 * Math.max(0, cosine(queryVec!, c.embedding!)) + 0.3 * l : l;
      return { c, s, l };
    })
    .filter((x) => (useVec ? x.s > 0.35 || x.l > 0 : x.l > 0))
    .sort((a, b) => b.s - a.s)
    .slice(0, k)
    .map((x) => x.c);
}

/** Asisten hanya untuk 18 tahun ke atas. Tanggal lahir tidak diketahui → diizinkan. */
export function assistantEligibility(birthDate: Date | null | undefined, now = new Date()): { ok: true } | { ok: false; message: string } {
  if (!birthDate) return { ok: true };
  let age = now.getUTCFullYear() - birthDate.getUTCFullYear();
  const m = now.getUTCMonth() - birthDate.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < birthDate.getUTCDate())) age--;
  return age >= 18 ? { ok: true } : { ok: false, message: 'Asisten Digsan hanya tersedia untuk anggota berusia 18 tahun ke atas' };
}

const RELIGIOUS_RULING = [
  /\bfatwa\b/, /\bhalal\b/, /\bharam\b/, /\bmakruh\b/, /\bbid'?ah\b/, /\bmusyrik\b/, /\bsyirik\b/, /\bkafir\b/,
  /\bdalil\b/, /\bhadis\b|\bhadits\b/, /\bayat\b/, /\bnajis\b/, /\bdosa\b/, /\bpahala\b/,
  /hukum(nya)?\s+(\w+\s+){0,6}(menurut|dalam)\s+(islam|agama|syariat|alkitab|gereja|hindu|buddha)/,
  /(boleh|bolehkah|wajib|sah|sahkah)\s+(\w+\s+){0,6}(menurut|dalam)\s+(islam|agama|syariat|alkitab|gereja|hindu|buddha)/,
  /\bhukum\s+(waris|warisan|nikah|menikah|cerai|talak|riba|zakat|puasa|shalat|salat|sholat)\b/,
];

/** Pertanyaan hukum/ajaran agama dialihkan ke tokoh agama — tanpa memanggil AI. */
export function isReligiousRuling(text: string): boolean {
  const t = text.toLowerCase();
  return RELIGIOUS_RULING.some((r) => r.test(t));
}

export const RELIGIOUS_REDIRECT =
  'Mohon maaf, Asisten Digsan tidak memberikan fatwa atau penjelasan hukum dan ajaran agama. ' +
  'Untuk pertanyaan seperti ini, silakan bertanya kepada tokoh agama atau lembaga keagamaan yang Anda percaya. ' +
  'Saya tetap bisa membantu soal silsilah keluarga dan cara memakai aplikasi Digsan.';

export interface RelationFact { personId: string; nama: string; label: string }

/**
 * DoD AI-23: "apa hubungan saya dengan X" dijawab sama persis dengan relationsOf.
 * Bila jawaban AI tidak memuat label dari silsilah, label itu ditambahkan apa adanya.
 */
export function ensureRelationQuoted(text: string, facts: RelationFact[]): string {
  const lower = text.toLowerCase();
  const missing = facts.filter((f) => !lower.includes(f.label.toLowerCase()));
  if (!missing.length) return text;
  const lines = missing.map((f) => `Menurut silsilah: ${f.nama} adalah ${f.label} Anda.`);
  return `${text.trim()}\n\n${lines.join('\n')}`.trim();
}

/** Pesan anggota selalu DATA: dipotong, dan pembatasnya tidak bisa dipalsukan. */
export function wrapUserMessage(message: string): string {
  const clean = message.replace(/<<<|>>>/g, '').trim().substring(0, 1000);
  return clean;
}

export function threadTitle(message: string): string {
  const t = message.replace(/\s+/g, ' ').trim();
  return t.length > 60 ? `${t.substring(0, 57)}…` : t || 'Percakapan baru';
}

/**
 * TJ-15: pisahkan blok kutipan terstruktur dari jawaban asisten.
 * Model diminta menutup jawaban yang memakai panduan dengan blok
 * ```kutipan [{"teks":"..."}] — blok ini tidak pernah boleh tampil ke anggota,
 * dan kutipannya diverifikasi kata-demi-kata terhadap potongan panduan asli
 * sebelum boleh diakui sebagai sumber.
 */
export function extractCitationBlock(reply: string): { text: string; quotes: string[] } {
  const m = reply.match(/\n?\s*```kutipan\s*\n([\s\S]*?)```\s*$/);
  if (!m) return { text: reply, quotes: [] };
  let quotes: string[] = [];
  try {
    const arr = JSON.parse(m[1]) as unknown;
    if (Array.isArray(arr)) {
      quotes = arr
        .map((x) => (x && typeof x === 'object' ? String((x as { teks?: unknown }).teks ?? '') : ''))
        .filter((t) => t.trim().length > 0);
    }
  } catch { /* blok cacat diperlakukan tidak ada — teks tetap dibersihkan */ }
  return { text: reply.slice(0, m.index).trimEnd(), quotes };
}
