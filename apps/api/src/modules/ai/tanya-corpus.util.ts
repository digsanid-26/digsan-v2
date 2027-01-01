/**
 * Tanya Digsan (TJ-01) — korpus publik diambil dari halaman yang benar-benar
 * tayang di digsan.id, bukan salinan yang bisa menyimpang. Murni, teruji unit.
 */
import { createHash } from 'crypto';

/** Halaman publik yang menjadi korpus. Urutan = urutan tampil di daftar sumber. */
export const PUBLIC_SOURCES: { path: string; docTitle: string }[] = [
  { path: '/faq', docTitle: 'Pertanyaan Umum (FAQ)' },
  { path: '/kebijakan-refund', docTitle: 'Kebijakan Refund' },
  { path: '/syarat-ketentuan', docTitle: 'Syarat & Ketentuan' },
  { path: '/privasi', docTitle: 'Kebijakan Privasi' },
  { path: '/hapus-akun', docTitle: 'Hapus Akun' },
  { path: '/kontak', docTitle: 'Kontak' },
];

export interface CorpusChunk {
  id: string;
  source: string;
  docTitle: string;
  title: string;
  url: string;
  anchor: string;
  content: string;
  charStart: number;
  charEnd: number;
  contentHash: string;
}

const MAX_CHUNK = 1500;

export function decodeEntities(s: string): string {
  const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', larr: '←', rarr: '→', middot: '·', mdash: '—', ndash: '–', hellip: '…', laquo: '«', raquo: '»' };
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return named[e.toLowerCase()] ?? m;
  });
}

const text = (html: string) =>
  decodeEntities(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t\f\v\r]+/g, ' ').replace(/ *\n */g, '\n').trim();

/** Fragmen teks (`#:~:text=`) — peramban menggulir ke judul tanpa perlu atribut id. */
export function textFragment(heading: string): string {
  return `:~:text=${encodeURIComponent(heading).replace(/-/g, '%2D')}`;
}

export function slugify(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').substring(0, 60) || 'bagian';
}

/**
 * Potong HTML halaman menjadi bagian per `h2`/`h3`. Skrip, gaya, svg, nav,
 * header, footer, dan `aside` (widget chatbox) dibuang. Teks sebelum `h2`
 * pertama menjadi bagian berjudul `h1`. `h3` di bawah `h2` diberi konteks
 * «h2 › h3». Bagian panjang dipecah per paragraf (≤ MAX_CHUNK).
 * `charStart/charEnd` menunjuk posisi di teks polos halaman (`pageText`).
 */
export function htmlToChunks(html: string, opts: { path: string; docTitle: string; baseUrl: string }): { chunks: CorpusChunk[]; pageText: string } {
  let body = html.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? html.match(/<body[\s\S]*<\/body>/i)?.[0] ?? html;
  body = body.replace(/<(script|style|svg|nav|header|footer|aside|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ');

  const parts = body.split(/(?=<h[1-3]\b)/i);
  type Sec = { level: number; heading: string; html: string };
  const secs: Sec[] = [];
  for (const p of parts) {
    const m = p.match(/^<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/i);
    if (m) secs.push({ level: +m[1], heading: text(m[2]), html: p.slice(m[0].length) });
    else if (secs.length) secs[secs.length - 1].html += p;
  }

  const url = `${opts.baseUrl.replace(/\/$/, '')}${opts.path}`;
  const chunks: CorpusChunk[] = [];
  const used = new Map<string, number>();
  let pageText = '';
  let h1 = opts.docTitle;
  let h2: string | null = null;
  for (const s of secs) {
    if (s.level === 1) { h1 = s.heading || h1; h2 = null; }
    if (s.level === 2) h2 = s.heading;
    const content = text(s.html.replace(/<\/(p|li|div|section|h[4-6])>/gi, '</$1>\n'));
    const title = s.level === 3 && h2 ? `${h2} › ${s.heading}` : s.level === 1 ? h1 : s.heading;
    const paras = content.split(/\n+/).map((x) => x.trim()).filter(Boolean);
    if (!paras.length) continue;
    let buf = '';
    const flush = () => {
      if (!buf) return;
      const base = `${opts.path}#${slugify(s.heading || title)}`;
      const n = (used.get(base) ?? 0) + 1;
      used.set(base, n);
      const start = pageText.length + (pageText ? 2 : 0);
      pageText = pageText ? `${pageText}\n\n${buf}` : buf;
      chunks.push({
        id: n === 1 ? base : `${base}-${n}`,
        source: opts.path, docTitle: opts.docTitle, title, url,
        anchor: textFragment(s.heading || title),
        content: buf, charStart: start, charEnd: start + buf.length,
        contentHash: createHash('sha256').update(`${title}\n${buf}`).digest('hex').substring(0, 32),
      });
      buf = '';
    };
    for (const para of paras) {
      if (buf && buf.length + para.length + 1 > MAX_CHUNK) flush();
      buf = buf ? `${buf}\n${para}` : para;
    }
    flush();
  }
  return { chunks, pageText };
}
