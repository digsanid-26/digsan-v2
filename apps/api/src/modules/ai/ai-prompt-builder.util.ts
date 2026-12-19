/**
 * AI-27 / AI-29 — Prompt Builder: aturan murni penyusun prompt gambar iklan
 * dan pemeriksanya. Tidak ada I/O di sini — mudah diuji, dipakai endpoint
 * pratinjau dan endpoint generate sehingga yang dipratinjau = yang dikirim.
 *
 * Urutan segmen mengikuti panduan resmi penyedia model:
 * - Google (Gemini/Nano Banana): Subjek → Aksi → Lokasi/konteks → Komposisi →
 *   Gaya; arahan kamera & cahaya; warna dengan HEX; sisakan ruang untuk teks;
 *   deskripsi positif, negatif hanya untuk pengecualian bersih.
 * - OpenAI (GPT Image): latar → subjek → detail → batasan, segmen berlabel;
 *   teks wajib dikutip persis + "tanpa teks lain".
 *
 * Kerangka prompt ditulis dalam bahasa Inggris (bahasa terkuat model gambar);
 * isian admin boleh berbahasa Indonesia.
 */

export type AdPurpose = 'event' | 'invite' | 'announcement' | 'greeting' | 'product' | 'community';
export type TextSpace = 'left' | 'right' | 'top' | 'bottom' | 'center' | 'none';
/** Keputusan AI-00 (2026-12-19): teks default ditempel terpisah (overlay), bukan digambar AI. */
export type TextMode = 'overlay' | 'ai' | 'none';

export interface AdOverlayText {
  headline?: string;
  subline?: string;
  cta?: string;
  disclaimer?: string;
}

export interface AdBrief {
  purpose?: AdPurpose;
  subject: string;
  action?: string;
  setting?: string;
  mood?: string;
  style?: string;
  lighting?: string;
  textSpace?: TextSpace;
  /** HEX (#RRGGBB). Kosong → palet Brand Kit. */
  palette?: string[];
  aspectRatio?: string;
  textMode?: TextMode;
  /** Teks yang digambar AI (textMode 'ai'). */
  aiText?: string;
  /** Teks yang ditempel server (textMode 'overlay', AI-31). */
  overlay?: AdOverlayText;
  extra?: string;
}

export interface BrandKitLite {
  palette?: Record<string, string> | string[] | null;
  fonts?: Record<string, string> | string[] | null;
  avoidWords?: string[] | null;
}

export interface CompiledPrompt {
  prompt: string;
  segments: { label: string; text: string }[];
  palette: string[];
}

// ─── Pilihan berpanduan (juga disajikan ke form lewat endpoint options) ───

export const PURPOSES: { value: AdPurpose; label: string; hint: string; en: string }[] = [
  { value: 'event', label: 'Promosi acara', hint: 'Reuni, arisan, halalbihalal, pengajian', en: 'an event promotion banner' },
  { value: 'invite', label: 'Ajakan bergabung', hint: 'Mengajak keluarga mendaftar Digsan', en: 'an invitation banner encouraging families to join' },
  { value: 'announcement', label: 'Pengumuman', hint: 'Fitur baru, info penting', en: 'an announcement banner' },
  { value: 'greeting', label: 'Ucapan hari besar', hint: 'Lebaran, Natal, Imlek, 17 Agustus', en: 'a respectful holiday greeting banner' },
  { value: 'product', label: 'Produk / jasa', hint: 'Produk Market, jasa Digsan Kerja', en: 'a product advertisement banner' },
  { value: 'community', label: 'Kegiatan sosial', hint: 'Donasi, gotong royong, kajian', en: 'a community activity banner' },
];

export const TEXT_SPACES: { value: TextSpace; label: string; en: string }[] = [
  { value: 'right', label: 'Ruang teks di kanan', en: 'main subject in the left third, clean empty space on the right side for text' },
  { value: 'left', label: 'Ruang teks di kiri', en: 'main subject in the right third, clean empty space on the left side for text' },
  { value: 'top', label: 'Ruang teks di atas', en: 'main subject in the lower half, clean empty sky or wall in the upper third for text' },
  { value: 'bottom', label: 'Ruang teks di bawah', en: 'main subject in the upper half, clean uncluttered lower third for text' },
  { value: 'center', label: 'Teks di tengah', en: 'balanced symmetrical composition with a calm uncluttered centre area for text' },
  { value: 'none', label: 'Tanpa ruang teks', en: '' },
];

export const STYLE_SUGGESTIONS = [
  'fotografi realistis hangat', 'ilustrasi flat modern', 'cat air lembut', 'render 3D lembut',
  'poster minimalis', 'ornamen batik Nusantara', 'ilustrasi vektor bersih', 'foto editorial',
];
export const MOOD_SUGGESTIONS = ['hangat kekeluargaan', 'khidmat', 'meriah', 'tenang', 'penuh harapan', 'akrab'];
export const LIGHTING_SUGGESTIONS = ['cahaya pagi dari jendela', 'golden hour sore', 'cahaya studio lembut', 'cahaya alami siang', 'lampu hangat malam'];

/** Rasio yang dipakai spot iklan & Ads Builder. */
export const ASPECT_RATIOS = ['1:1', '3:1', '1:2', '1:3', '16:9', '9:16', '4:5'];

export const MAX_AI_TEXT_WORDS = 6;
export const MAX_HEADLINE_CHARS = 60;
export const MAX_CTA_CHARS = 24;
export const MAX_DISCLAIMER_CHARS = 160;

/** Kategori terlarang Spot Iklan Santun (docs/build-fitur-spot-iklan.md §5) — kata pemicu. */
const FORBIDDEN_TERMS: { category: string; words: string[] }[] = [
  { category: 'judi', words: ['judi', 'slot online', 'kasino', 'casino', 'togel', 'taruhan', 'betting', 'gambling'] },
  { category: 'pinjol ilegal', words: ['pinjol', 'pinjaman online cepat cair', 'tanpa bi checking'] },
  { category: 'rokok/vape', words: ['rokok', 'vape', 'cigarette', 'cigar', 'vaping', 'tembakau'] },
  { category: 'alkohol', words: ['alkohol', 'bir', 'beer', 'wine', 'anggur merah', 'vodka', 'whisky', 'whiskey', 'liquor', 'miras'] },
  { category: 'konten dewasa', words: ['seksi', 'sexy', 'bikini', 'lingerie', 'telanjang', 'nude', 'erotis', 'erotic', 'nsfw'] },
  { category: 'politik praktis/SARA', words: ['kampanye pilpres', 'kampanye pileg', 'coblos', 'partai politik', 'caleg'] },
  { category: 'pengobatan tanpa izin', words: ['obat kuat', 'penyembuh segala penyakit', 'sembuh total dijamin'] },
  { category: 'investasi bodong', words: ['dijamin untung', 'pasti profit', 'return pasti', 'cuan pasti', 'passive income dijamin'] },
];

const HEX = /^#[0-9a-f]{6}$/i;

const clean = (v: string | undefined | null, max = 300): string =>
  (v ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().substring(0, max);

const words = (v: string): number => (v.trim() ? v.trim().split(/\s+/).length : 0);

/** Palet efektif: palet brief yang valid, atau nilai HEX dari Brand Kit. */
export function effectivePalette(brief: Pick<AdBrief, 'palette'>, kit?: BrandKitLite | null): string[] {
  const own = (brief.palette ?? []).map((c) => c.trim()).filter((c) => HEX.test(c));
  if (own.length) return [...new Set(own.map((c) => c.toUpperCase()))].slice(0, 5);
  const raw = kit?.palette;
  const vals = Array.isArray(raw) ? raw : raw ? Object.values(raw) : [];
  return [...new Set(vals.filter((c): c is string => typeof c === 'string' && HEX.test(c)).map((c) => c.toUpperCase()))].slice(0, 5);
}

/** Nama font Brand Kit (pertama) — dipakai untuk teks AI dan overlay. */
export function brandFont(kit?: BrandKitLite | null): string | null {
  const raw = kit?.fonts;
  const vals = Array.isArray(raw) ? raw : raw ? Object.values(raw) : [];
  const f = vals.find((x): x is string => typeof x === 'string' && x.trim().length > 0);
  return f ? f.trim() : null;
}

/**
 * Susun prompt final dari brief. Deterministik: brief + brand kit yang sama
 * selalu menghasilkan prompt yang sama (dipakai juga untuk resep, AI-32).
 */
export function compileAdPrompt(brief: AdBrief, kit?: BrandKitLite | null): CompiledPrompt {
  const segs: { label: string; text: string }[] = [];
  const purpose = PURPOSES.find((p) => p.value === brief.purpose);
  const mode: TextMode = brief.textMode ?? 'overlay';

  segs.push({ label: 'Intent', text: `Create ${purpose?.en ?? 'an advertisement banner image'} for Digsan, an Indonesian family genealogy platform.` });

  const subject = clean(brief.subject);
  const action = clean(brief.action, 200);
  segs.push({ label: 'Subject', text: action ? `${subject}, ${action}.` : `${subject}.` });

  const setting = clean(brief.setting, 200);
  if (setting) segs.push({ label: 'Setting', text: `${setting}.` });

  const space = TEXT_SPACES.find((t) => t.value === (brief.textSpace ?? (mode === 'none' ? 'none' : 'right')));
  const ratio = clean(brief.aspectRatio, 8);
  const compo = [space?.en, ratio ? `aspect ratio ${ratio}` : ''].filter(Boolean).join('; ');
  if (compo) segs.push({ label: 'Composition', text: `${compo}.` });

  const lighting = clean(brief.lighting, 120);
  const mood = clean(brief.mood, 120);
  const style = clean(brief.style, 160);
  const look = [style && `Style: ${style}`, lighting && `Lighting: ${lighting}`, mood && `Mood: ${mood}`].filter(Boolean).join('. ');
  if (look) segs.push({ label: 'Style', text: `${look}.` });

  const palette = effectivePalette(brief, kit);
  if (palette.length) segs.push({ label: 'Colors', text: `Color palette: ${palette.join(', ')}.` });

  const extra = clean(brief.extra, 300);
  if (extra) segs.push({ label: 'Details', text: `${extra}.` });

  // Teks: hanya mode 'ai' yang meminta model menggambar teks. Mode overlay
  // dan none meminta gambar TANPA teks — teks overlay ditempel server (AI-31).
  const aiText = clean(brief.aiText, 80);
  if (mode === 'ai' && aiText) {
    const font = brandFont(kit);
    segs.push({
      label: 'Text',
      text: `Render this exact text once, verbatim, perfectly legible: "${aiText}". Typography: ${font ? `${font}, ` : ''}bold clean sans-serif, high contrast, placed in the empty text area. No other text.`,
    });
  } else {
    segs.push({ label: 'Text', text: 'Do not render any text, letters, numbers or captions in the image.' });
  }

  segs.push({ label: 'Constraints', text: 'Modest, family-friendly and respectful of Indonesian culture. No watermarks, no third-party logos or brand marks.' });

  return { prompt: segs.map((s) => s.text).join(' '), segments: segs, palette };
}

// ─── Pemeriksa (AI-29) ───────────────────────────────────────────────

export type LintLevel = 'block' | 'warn' | 'tip';
export interface LintIssue { level: LintLevel; field: string; message: string }

/**
 * Pemeriksa brief sebelum generate. Hanya 'block' yang menghentikan generate
 * (pelanggaran aturan Spot Iklan Santun / kata terlarang Brand Kit / brief
 * kosong); 'warn' dan 'tip' membantu tetapi tidak memaksa.
 */
export function lintAdBrief(brief: AdBrief, kit?: BrandKitLite | null, placementRatio?: string | null): LintIssue[] {
  const out: LintIssue[] = [];
  const mode: TextMode = brief.textMode ?? 'overlay';
  const subject = clean(brief.subject);

  if (!subject) out.push({ level: 'block', field: 'subject', message: 'Subjek wajib diisi — apa atau siapa yang tampil di gambar?' });
  else if (words(subject) < 4) out.push({ level: 'warn', field: 'subject', message: 'Subjek terlalu umum. Tambahkan detail yang terlihat: siapa, berapa orang, pakaian, benda, usia — mis. "tiga generasi keluarga berbatik tertawa di meja makan".' });

  if (!brief.purpose) out.push({ level: 'tip', field: 'purpose', message: 'Pilih tujuan iklan agar model menyesuaikan komposisi dan kerapian.' });
  if (!clean(brief.setting)) out.push({ level: 'tip', field: 'setting', message: 'Sebutkan tempat/latar (mis. "ruang tamu rumah joglo", "taman kota sore hari") agar gambar tidak generik.' });
  if (!clean(brief.style)) out.push({ level: 'tip', field: 'style', message: 'Pilih gaya visual — tanpa gaya, hasil tiap generate bisa sangat berbeda.' });
  if (!clean(brief.lighting)) out.push({ level: 'tip', field: 'lighting', message: 'Arahan cahaya (mis. "golden hour sore") paling cepat mengubah suasana gambar.' });

  const all = [brief.subject, brief.action, brief.setting, brief.extra, brief.style, brief.mood].map((x) => clean(x, 400)).join(' ');
  const negs = (all.match(/\b(jangan|tanpa|tidak ada|bukan|no|without|don't)\b/gi) ?? []).length;
  if (negs > 2) out.push({ level: 'warn', field: 'extra', message: 'Terlalu banyak kalimat larangan. Model gambar bekerja lebih baik dengan deskripsi positif: tulis "jalan yang lengang" alih-alih "tanpa mobil".' });

  const aiText = clean(brief.aiText, 400);
  if (mode === 'ai') {
    if (!aiText) out.push({ level: 'warn', field: 'aiText', message: 'Mode "Teks oleh AI" dipilih tetapi teksnya kosong.' });
    else if (words(aiText) > MAX_AI_TEXT_WORDS) out.push({ level: 'warn', field: 'aiText', message: `Teks yang digambar AI sebaiknya maks ${MAX_AI_TEXT_WORDS} kata — model sering salah eja teks panjang. Pindahkan ke mode "Teks ditempel terpisah".` });
  }
  const ov = brief.overlay ?? {};
  if (mode === 'overlay') {
    if ((ov.headline ?? '').length > MAX_HEADLINE_CHARS) out.push({ level: 'warn', field: 'overlay.headline', message: `Judul lebih dari ${MAX_HEADLINE_CHARS} karakter akan mengecil agar muat — pertimbangkan dipersingkat.` });
    if ((ov.cta ?? '').length > MAX_CTA_CHARS) out.push({ level: 'warn', field: 'overlay.cta', message: `Tombol ajakan sebaiknya maks ${MAX_CTA_CHARS} karakter (mis. "Daftar Sekarang").` });
    if ((ov.disclaimer ?? '').length > MAX_DISCLAIMER_CHARS) out.push({ level: 'block', field: 'overlay.disclaimer', message: `Disclaimer maks ${MAX_DISCLAIMER_CHARS} karakter.` });
  }
  const hasText = (mode === 'ai' && !!aiText) || (mode === 'overlay' && !!(ov.headline || ov.subline || ov.cta));
  if (hasText && brief.textSpace === 'none') out.push({ level: 'warn', field: 'textSpace', message: 'Ada teks, tetapi komposisi tidak menyisakan ruang teks — teks bisa menutupi subjek.' });

  if (placementRatio && brief.aspectRatio && placementRatio !== brief.aspectRatio) {
    out.push({ level: 'warn', field: 'aspectRatio', message: `Rasio ${brief.aspectRatio} tidak cocok dengan spot terpilih (${placementRatio}) — gambar akan terpotong.` });
  }

  const textual = [all, aiText, ov.headline, ov.subline, ov.cta].map((x) => clean(x ?? '', 400)).join(' ').toLowerCase();
  for (const f of FORBIDDEN_TERMS) {
    const hit = f.words.find((w) => new RegExp(`(^|[^\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u').test(textual));
    if (hit) out.push({ level: 'block', field: 'subject', message: `Kategori terlarang Spot Iklan Santun (${f.category}): "${hit}".` });
  }
  for (const w of kit?.avoidWords ?? []) {
    if (w && textual.includes(w.toLowerCase())) out.push({ level: 'block', field: 'subject', message: `Kata yang dihindari Brand Kit: "${w}".` });
  }

  const bad = (brief.palette ?? []).filter((c) => c.trim() && !HEX.test(c.trim()));
  if (bad.length) out.push({ level: 'warn', field: 'palette', message: `Warna harus kode HEX (mis. #1E3A5F): ${bad.join(', ')} diabaikan.` });

  return out;
}

export const hasBlocker = (issues: LintIssue[]): boolean => issues.some((i) => i.level === 'block');

// ─── Tips kontekstual (AI-29) — ditampilkan sesuai field yang aktif ───

export const FIELD_TIPS: Record<string, { tip: string; bad?: string; good?: string }> = {
  purpose: { tip: 'Tujuan memberi tahu model "mode" gambar: iklan butuh komposisi rapi dan ruang teks, ucapan butuh suasana khidmat.' },
  subject: {
    tip: 'Sebut hal yang TERLIHAT: siapa/apa, jumlah, pakaian, ekspresi, benda. Hindari kata abstrak seperti "kebersamaan" tanpa wujud.',
    bad: 'keluarga bahagia',
    good: 'tiga generasi keluarga — kakek, orang tua, dua anak — berbatik, tertawa sambil melihat album foto',
  },
  action: { tip: 'Aksi membuat gambar hidup: "menuang teh", "berpelukan", "menunjuk pohon silsilah di tablet".' },
  setting: {
    tip: 'Latar spesifik mencegah hasil generik. Sebut tempat + waktu.',
    bad: 'di rumah',
    good: 'teras rumah joglo Jawa saat sore, tanaman hijau dan lampu gantung kuning',
  },
  textSpace: { tip: 'Selalu sisakan ruang kosong bila ada judul/tombol. Ruang di kanan cocok untuk banner lebar (3:1, 16:9).' },
  style: { tip: 'Gaya menentukan medium: foto realistis untuk kepercayaan, ilustrasi flat untuk pengumuman fitur, ornamen Nusantara untuk hari besar.' },
  lighting: { tip: 'Cahaya mengubah suasana paling cepat: golden hour = hangat, studio lembut = bersih/produk, pagi jendela = tenang.' },
  mood: { tip: 'Satu-dua kata suasana cukup. Suasana bertentangan ("meriah dan khidmat") membingungkan model.' },
  palette: { tip: 'Pakai kode HEX agar warna konsisten dengan merek. Kosongkan untuk memakai palet Brand Kit otomatis.' },
  textMode: { tip: 'Teks ditempel terpisah = ejaan dijamin benar dan font merek. Teks oleh AI hanya untuk kata sangat pendek dan gaya artistik.' },
  overlay: { tip: 'Judul ≤ 6 kata, tombol ajakan 1–3 kata kerja ("Daftar Sekarang"). Disclaimer ditempel persis tanpa diubah.' },
  extra: { tip: 'Detail tambahan bersifat positif. Pengecualian bersih ("tanpa logo") sudah otomatis ditambahkan.' },
  general: { tip: 'Tidak sempurna di percobaan pertama itu wajar. Ubah satu hal setiap kali (cahaya, atau komposisi) agar tahu mana yang berpengaruh.' },
};
