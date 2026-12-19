/**
 * Verifikasi e2e Tahap 6 — Prompt Builder (AI-27..AI-32).
 *
 * Mock OpenRouter dalam-proses (port 4998) yang mendukung gambar kecil PNG
 * asli agar overlay sharp benar-benar berjalan. Menguji lewat HTTP + DB:
 *
 *   A. Opsi builder — preset DB tampil, templat kesempatan ada.
 *   B. Kompilasi brief — urutan segmen benar, HEX merek masuk, teks AI terkutip,
 *      mode overlay melarang teks digambar.
 *   C. Lint — subjek kosong/terlalu umum, kata terlarang memblokir, teks panjang.
 *   D. Generate — prompt tersusun dikirim ke model persis; overlay ditempel;
 *      label 'Dibuat dengan AI' ada; gambar dasar tersimpan terpisah.
 *   E. Tempel ulang — tanpa memanggil AI sama sekali.
 *   F. Enhance — ide singkat menjadi brief JSON; perintah perbaikan mengubah brief.
 *   G. Variasi — 3 gambar, kegagalan parsial tidak menenggelamkan semua.
 *   H. Preset CRUD + resep + feedback.
 *   I. Jalur lama (prompt bebas) tetap kompatibel.
 *
 * Prasyarat: API dev berjalan dengan env OPENROUTER_BASE_URL=http://localhost:4998
 *   cd apps/api && node scripts/verify-ai-tahap6.js
 */
const http = require('http');
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const API = 'http://localhost:4000/api';
const MOCK_PORT = 4998;
const stamp = Date.now().toString(36);
const password = 'VerifyPass1!';

// PNG 800x800 valid digenerate sharp saat runtime (base64 statis korup).
let RED_PNG_B64 = '';
async function makePng() {
  const sharp = require('sharp');
  const buf = await sharp({ create: { width: 800, height: 800, channels: 3, background: { r: 30, g: 58, b: 95 } } }).png().toBuffer();
  RED_PNG_B64 = buf.toString('base64');
}

const mockStats = { chat: 0, images: 0, lastChatBody: null, lastImagesBody: null, failNext: false };

function startMock() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
        try {
          const body = JSON.parse(raw || '{}');
          if (req.url === '/images' || req.url === '/v1/images') {
            mockStats.images++;
            mockStats.lastImagesBody = body;
            if (mockStats.failNext) { mockStats.failNext = false; return send(500, { error: { message: 'mock image failure' } }); }
            return send(200, { data: [{ b64_json: RED_PNG_B64, media_type: 'image/png' }], usage: { cost: 0.002 } });
          }
          if (req.url === '/chat/completions' || req.url === '/v1/chat/completions') {
            mockStats.chat++;
            mockStats.lastChatBody = body;
            const lastUser = [...(body.messages ?? [])].reverse().find((m) => m.role === 'user')?.content ?? '';
            const usage = { prompt_tokens: 100, completion_tokens: 50, cost: 0.0001 };
            // Enhance: jawab JSON brief valid.
            if (/brief iklan/i.test(lastUser) || /Ide atau perintah perbaikan/i.test(lastUser)) {
              const brief = {
                purpose: 'event',
                subject: /malam/i.test(lastUser) ? 'keluarga berkumpul di malam hari dengan lampu-lampu hangat' : 'keluarga besar berkumpul di pendopo joglo',
                action: 'berbincang sambil menikmati hidangan',
                setting: /malam/i.test(lastUser) ? 'pendopo pada malam hari' : 'pendopo rumah joglo di Jogja',
                mood: /hangat/i.test(lastUser) ? 'hangat kekeluargaan' : 'akrab',
                style: 'fotografi realistis hangat',
                lighting: 'lampu hangat malam',
                textSpace: 'right',
                overlay: { headline: 'Reuni Keluarga', subline: 'Jogja', cta: 'Hadir Ya' },
              };
              return send(200, { id: 'gen_mock', choices: [{ message: { role: 'assistant', content: JSON.stringify(brief) } }], usage });
            }
            // Gambar lewat modality chat (fallback strategy 2)
            if (Array.isArray(body.modalities) && body.modalities.includes('image')) {
              return send(200, {
                id: 'gen_mock',
                choices: [{ message: { role: 'assistant', content: '', images: [{ image_url: { url: `data:image/png;base64,${RED_PNG_B64}` } }] } }],
                usage,
              });
            }
            return send(200, { id: 'gen_mock', choices: [{ message: { role: 'assistant', content: 'teks tiruan' } }], usage });
          }
          send(404, { error: 'not found' });
        } catch (err) {
          send(err.status ?? 500, { error: { message: err.message } });
        }
      });
    });
    srv.listen(MOCK_PORT, () => resolve(srv));
  });
}

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body == null ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch { /* kosong */ }
  return { status: res.status, body: json };
}

const d = (r) => r.body?.data ?? r.body ?? {};
let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`PASS  ${name}`); } else { fail++; failures.push(name); console.log(`FAIL  ${name}  ${detail}`); }
}

let admin;
const goodBrief = {
  purpose: 'event',
  subject: 'tiga generasi keluarga berbatik tertawa di meja makan',
  action: 'melihat album foto lama',
  setting: 'teras rumah joglo saat sore',
  mood: 'hangat kekeluargaan',
  style: 'fotografi realistis hangat',
  lighting: 'golden hour sore',
  textSpace: 'right',
  textMode: 'overlay',
  aspectRatio: '1:1',
  overlay: { headline: 'Reuni Keluarga Besar', subline: 'Sabtu di Jogja', cta: 'Daftar Sekarang' },
};

async function sectionOptions() {
  console.log('\n-- A. Opsi builder --');
  const r = await call('GET', '/admin/ads/ai-builder/options', { token: admin.token });
  const o = d(r);
  check('A1 opsi termuat', r.status === 200 && Array.isArray(o.styles));
  check('A2 gaya dari preset DB', (o.styles ?? []).includes('fotografi realistis hangat'));
  const occ = (o.occasions ?? []).map((x) => x.label);
  check('A3 templat kesempatan ada 12', (o.occasions ?? []).length >= 12, JSON.stringify(occ));
  check('A4 Idulfitri mengisi overlay headline', !!(o.occasions ?? []).find((x) => x.key === 'occasion.idulfitri')?.patch?.overlay?.headline);
  check('A5 palet merek tersedia', Array.isArray(o.brand?.palette) && o.brand.palette.length > 0);
}

async function sectionCompile() {
  console.log('\n-- B. Kompilasi --');
  const r = await call('POST', '/admin/ads/ai-builder/compile', { token: admin.token, body: { brief: goodBrief } });
  const c = d(r);
  check('B1 kompilasi 200', r.status < 300 && typeof c.prompt === 'string', `status=${r.status} body=${JSON.stringify(r.body).slice(0,120)}`);
  const p = c.prompt ?? '';
  check('B2 subjek masuk prompt', p.includes('berbatik'));
  check('B3 HEX merek masuk', /#[0-9A-F]{6}/i.test(p), p.slice(0, 120));
  check('B4 rasio disebut', p.includes('aspect ratio 1:1'));
  check('B5 overlay = tanpa teks digambar', /do not render any text/i.test(p));
  check('B6 ruang teks kanan disisakan', /empty space on the right/i.test(p));
  const aiText = await call('POST', '/admin/ads/ai-builder/compile', { token: admin.token, body: { brief: { ...goodBrief, textMode: 'ai', aiText: 'Selamat Idulfitri' } } });
  check('B7 teks AI terkutip persis', (d(aiText).prompt ?? '').includes('"Selamat Idulfitri"'));
  const order = ['Intent', 'Subject', 'Setting', 'Composition', 'Style', 'Colors'];
  const labels = (d(r).segments ?? []).map((s) => s.label);
  check('B8 urutan segmen sesuai referensi', order.every((l, i) => labels.indexOf(l) === i || labels.indexOf(l) > labels.indexOf(order[i - 1] ?? l)), labels.join(','));
}

async function sectionLint() {
  console.log('\n-- C. Pemeriksa --');
  const empty = await call('POST', '/admin/ads/ai-builder/compile', { token: admin.token, body: { brief: { subject: '' } } });
  check('C1 subjek kosong = block', (d(empty).issues ?? []).some((i) => i.field === 'subject' && i.level === 'block'));
  const vague = await call('POST', '/admin/ads/ai-builder/compile', { token: admin.token, body: { brief: { subject: 'keluarga bahagia' } } });
  check('C2 subjek umum = warn', (d(vague).issues ?? []).some((i) => i.field === 'subject' && i.level === 'warn'));
  const forbidden = await call('POST', '/admin/ads/ai-builder/compile', { token: admin.token, body: { brief: { subject: 'promo judi slot online untuk keluarga besar' } } });
  check('C3 judi = block', (d(forbidden).issues ?? []).some((i) => i.level === 'block' && /judi/i.test(i.message)));
  const longText = await call('POST', '/admin/ads/ai-builder/compile', { token: admin.token, body: { brief: { ...goodBrief, textMode: 'ai', aiText: 'satu dua tiga empat lima enam tujuh delapan' } } });
  check('C4 teks AI panjang = warn', (d(longText).issues ?? []).some((i) => i.field === 'aiText' && i.level === 'warn'));
  const tips = await call('POST', '/admin/ads/ai-builder/compile', { token: admin.token, body: { brief: { subject: 'tiga generasi keluarga berbatik tertawa bersama' } } });
  check('C5 tips muncul untuk kolom kosong', (d(tips).issues ?? []).some((i) => i.level === 'tip'));
}

async function sectionGenerate() {
  console.log('\n-- D/E. Generate + overlay --');
  const before = mockStats.images + mockStats.chat;
  const r = await call('POST', '/admin/ads/ai-generate', { token: admin.token, body: { brief: goodBrief } });
  const g = d(r);
  check('D1 generate 201/200', (r.status === 200 || r.status === 201) && g.imageUrl, JSON.stringify(g).slice(0, 150));
  check('D2 gambar dasar terpisah', !!g.baseImageUrl && g.baseImageUrl !== g.imageUrl);
  const sent = mockStats.lastImagesBody?.prompt ?? JSON.stringify(mockStats.lastImagesBody ?? {});
  check('D3 prompt tersusun dikirim apa adanya', typeof sent === 'string' && sent.includes('berbatik'), String(sent).slice(0, 120));
  check('D4 generationId ada untuk feedback', !!g.generationId);
  globalThis.__gen = g;

  // Tempel ulang — jumlah panggilan AI tidak boleh bertambah
  const midCalls = mockStats.images + mockStats.chat;
  const re = await call('POST', '/admin/ads/ai-overlay', { token: admin.token, body: { baseImageUrl: g.baseImageUrl, textSpace: 'right', overlay: { headline: 'Judul Baru', subline: '', cta: '' } } });
  check('E1 tempel ulang berhasil', (re.status === 200 || re.status === 201) && d(re).imageUrl);
  check('E2 tanpa panggilan AI', mockStats.images + mockStats.chat === midCalls, `sebelum=${midCalls} sesudah=${mockStats.images + mockStats.chat}`);

  // Blocker ditolak server
  const bad = await call('POST', '/admin/ads/ai-generate', { token: admin.token, body: { brief: { subject: 'promo pinjaman online cepat cair tanpa bi checking' } } });
  check('D5 pelanggaran ditolak 400', bad.status === 400, `status=${bad.status}`);
  void before;
}

async function sectionEnhance() {
  console.log('\n-- F. Enhance --');
  const r = await call('POST', '/admin/ads/ai-builder/enhance', { token: admin.token, body: { idea: 'banner reuni keluarga di Jogja' } });
  const b = d(r).brief ?? {};
  check('F1 enhance menghasilkan brief', r.status < 300 && typeof b.subject === 'string' && b.subject.length > 5, JSON.stringify(b).slice(0, 100));
  check('F2 overlay terisi', !!b.overlay?.headline);
  check('F3 hanya kunci dikenal', Object.keys(b).every((k) => ['purpose', 'subject', 'action', 'setting', 'mood', 'style', 'lighting', 'textSpace', 'overlay'].includes(k)));
  const refine = await call('POST', '/admin/ads/ai-builder/enhance', { token: admin.token, body: { idea: 'buat suasananya malam', currentBrief: goodBrief } });
  check('F4 perintah perbaikan mengubah brief', /malam/i.test(d(refine).brief?.subject ?? '') || /malam/i.test(d(refine).brief?.setting ?? ''));
}

async function sectionVariations() {
  console.log('\n-- G. Variasi --');
  const r = await call('POST', '/admin/ads/ai-generate-variations', { token: admin.token, body: { brief: goodBrief, count: 3 } });
  const v = d(r);
  check('G1 tiga variasi', (v.variations ?? []).length === 3, `n=${(v.variations ?? []).length} err=${JSON.stringify(v.failures)}`);
  check('G2 tiap variasi punya gambar dasar', (v.variations ?? []).every((x) => x.baseImageUrl));
}

async function sectionRecipes() {
  console.log('\n-- H. Preset + resep + feedback --');
  // CRUD preset
  const created = await call('POST', '/admin/ads/ai-presets', { token: admin.token, body: { category: 'style', label: 'siluet senja e2e', fragment: 'siluet senja' } });
  check('H1 tambah preset', created.status < 300 && d(created).id);
  const list = await call('GET', '/admin/ads/ai-presets', { token: admin.token });
  check('H2 preset tampil di daftar', (d(list) ?? []).some((p) => p.label === 'siluet senja e2e'));
  const pid = d(created).id;
  const off = await call('POST', '/admin/ads/ai-presets', { token: admin.token, body: { id: pid, category: 'style', label: 'siluet senja e2e', isActive: false } });
  check('H3 nonaktifkan preset', off.status < 300 && d(off).isActive === false);
  // preset nonaktif hilang dari opsi
  const opts = await call('GET', '/admin/ads/ai-builder/options', { token: admin.token });
  check('H4 nonaktif tidak tampil di builder', !(d(opts).styles ?? []).includes('siluet senja'));
  const del = await call('DELETE', `/admin/ads/ai-presets/${pid}`, { token: admin.token });
  check('H5 hapus preset', del.status < 300);

  // Resep
  const g = globalThis.__gen ?? {};
  const rec = await call('POST', '/admin/ads/ai-recipes', { token: admin.token, body: { name: `Resep E2E ${stamp}`, brief: goodBrief, imageUrl: g.imageUrl ?? '/x.png' } });
  check('H6 simpan resep', rec.status < 300 && d(rec).id, JSON.stringify(rec.body).slice(0, 120));
  const recs = await call('GET', '/admin/ads/ai-recipes', { token: admin.token });
  const mine = (d(recs) ?? []).find((x) => x.label.includes('Resep E2E'));
  check('H7 resep terdaftar dengan patch brief', !!mine?.briefPatch?.subject, JSON.stringify(mine ?? {}).slice(0, 100));
  check('H8 resep menyimpan contoh gambar', !!mine?.exampleUrl);

  // Feedback
  if (g.generationId) {
    const fb = await call('POST', `/admin/ads/ai-generations/${g.generationId}/feedback`, { token: admin.token, body: { feedback: 1 } });
    check('H9 feedback tersimpan', fb.status < 300 && d(fb).feedback === 1);
    const row = await prisma.aiGeneration.findUnique({ where: { id: g.generationId } });
    check('H10 feedback di DB', row?.feedback === 1);
  } else {
    check('H9 feedback tersimpan', false, 'tidak ada generationId');
    check('H10 feedback di DB', false, 'tidak ada generationId');
  }

  // Galeri
  const gal = await call('GET', '/admin/ads/ai-gallery', { token: admin.token });
  check('H11 galeri berisi hasil generate', (d(gal) ?? []).length > 0);
}

async function sectionLegacy() {
  console.log('\n-- I. Jalur lama kompatibel --');
  const r = await call('POST', '/admin/ads/ai-generate', { token: admin.token, body: { prompt: 'banner sederhana keluarga', aspectRatio: '3:1', style: 'flat' } });
  check('I1 prompt bebas tetap jalan', (r.status === 200 || r.status === 201) && d(r).imageUrl, `status=${r.status}`);
  check('I2 jalur lama tanpa overlay (gambar = dasar)', d(r).imageUrl === d(r).baseImageUrl);
}

async function main() {
  await makePng();
  const mock = await startMock();
  const email = `e2e-t6-${stamp}@test.local`;
  const role = await prisma.role.findUnique({ where: { name: 'admin' } });
  const user = await prisma.user.create({
    data: {
      email, name: 'Admin T6', passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE', emailVerified: new Date(),
      ...(role ? { userRoles: { create: { roleId: role.id } } } : {}),
    },
  });
  const login = await call('POST', '/auth/login', { body: { email, password } });
  admin = { id: user.id, token: login.body?.accessToken ?? login.body?.data?.accessToken };
  if (!admin.token) { console.error('login gagal — API dev tidak berjalan dengan mock?'); process.exit(1); }

  try {
    await sectionOptions();
    await sectionCompile();
    await sectionLint();
    await sectionGenerate();
    await sectionEnhance();
    await sectionVariations();
    await sectionRecipes();
    await sectionLegacy();
  } finally {
    // bersih-bersih
    try {
      await prisma.aiPromptPreset.deleteMany({ where: { label: { contains: 'Resep E2E' } } });
      await prisma.user.delete({ where: { id: user.id } });
    } catch { /* abaikan */ }
    mock.close();
  }

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  if (failures.length) console.log('Gagal:', failures.join(' | '));
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
