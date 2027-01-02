/**
 * TJ — e2e Tanya Digsan (chatbox publik RAG bersumber).
 *
 * Server OpenRouter TIRUAN dalam-proses (port 4999): penulis ulang menggemakan
 * pertanyaan, penilai memberi skor dari tumpang-tindih kata, penjawab menyalin
 * kutipan NYATA dari potongan S1 — kecuali penanda uji KUTIPANPALSU /
 * KUTIPANSEKALI yang sengaja mengarang kutipan.
 *
 * Prasyarat:
 *   - API dev di :4000 dengan env OPENROUTER_BASE_URL=http://localhost:4999
 *     OPENROUTER_API_KEY_ADMIN=sk-mock-admin OPENROUTER_API_KEY_MEMBER=sk-mock-member
 *   - Landing dev di :3001 (korpus diambil dari halaman yang benar-benar tayang)
 *
 *   cd apps/api && node scripts/verify-tanya.js
 * Aman diulang: log, pengguna, dan korpus publik uji dibersihkan; batas & saklar dikembalikan.
 */
const http = require('http');
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const API = 'http://localhost:4000/api';
const LANDING = process.env.LANDING_URL || 'http://localhost:3001';
const MOCK_PORT = 4999;
const stamp = Date.now().toString(36);
const started = new Date();

const mockStats = { chat: 0, embeddings: 0 };

function fakeEmbedding(text) {
  const v = new Array(128).fill(0);
  const norm = ` ${text.toLowerCase().replace(/\s+/g, ' ')} `;
  for (let i = 0; i < norm.length - 2; i++) {
    let h = 0;
    for (const ch of norm.slice(i, i + 3)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    v[h % 128] += 1;
  }
  const len = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1;
  return v.map((x) => x / len);
}

const STOP = new Set(['yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'dengan', 'ini', 'itu', 'atau', 'apa', 'apakah', 'bagaimana', 'cara', 'saya', 'bisa', 'lewat', 'pakai']);
const words = (s) => (s.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !STOP.has(w));
const between = (s) => (s.match(/<<<\n?([\s\S]*?)\n?>>>/) ?? [])[1]?.trim() ?? '';
const blocks = (s) => [...s.matchAll(/\[(S\d+)\] [^\n]*\n([\s\S]*?)(?=\n\n\[S\d+\]|$)/g)].map((m) => ({ id: m[1], text: m[2] }));

function chatCompletion(body) {
  const sys = body.messages.find((m) => m.role === 'system')?.content ?? '';
  const user = [...body.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  const q = between(user);
  const reply = (content) => ({ choices: [{ message: { role: 'assistant', content } }], usage: { prompt_tokens: 100, completion_tokens: 40, cost: 0.0001 } });

  if (sys.includes('SATU baris kueri')) return reply(q);
  if (sys.includes('penilai relevansi')) {
    const qw = new Set(words(q));
    return reply(JSON.stringify({ nilai: blocks(user).map((b) => ({ id: b.id, skor: new Set(words(b.text).filter((w) => qw.has(w))).size >= 2 ? 0.9 : 0.1 })) }));
  }
  if (sys.includes('Tanya Digsan, menjawab')) {
    const src = blocks(user);
    const retry = !user.includes('Catatan perbaikan: (tidak ada)');
    if (!src.length) return reply(JSON.stringify({ tidak_ditemukan: true, jawaban: '', kutipan: [] }));
    const fake = { id: src[0].id, teks: 'Digsan menjamin refund penuh tanpa syarat apa pun' };
    if (q.includes('KUTIPANPALSU')) return reply(JSON.stringify({ tidak_ditemukan: false, jawaban: 'Karangan.', kutipan: [fake] }));
    const real = { id: src[0].id, teks: src[0].text.replace(/\s+/g, ' ').trim().slice(0, 60) };
    if (q.includes('KUTIPANSEKALI') && !retry) return reply(JSON.stringify({ tidak_ditemukan: false, jawaban: 'Campuran.', kutipan: [real, fake] }));
    return reply('```json\n' + JSON.stringify({ tidak_ditemukan: false, jawaban: 'Jawaban dari sumber resmi.', kutipan: [real] }) + '\n```');
  }
  return reply('tidak dikenal');
}

function startMock() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
        const body = JSON.parse(raw || '{}');
        if (req.url.endsWith('/embeddings')) {
          mockStats.embeddings++;
          return send(200, { data: (body.input ?? []).map((t, i) => ({ index: i, embedding: fakeEmbedding(t) })), usage: { cost: 0.00001 } });
        }
        if (req.url.endsWith('/chat/completions')) { mockStats.chat++; return send(200, { id: 'gen_mock', ...chatCompletion(body) }); }
        send(404, { error: 'not found' });
      });
    });
    srv.listen(MOCK_PORT, () => resolve(srv));
  });
}

async function call(method, path, { token, body, headers } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(headers ?? {}) },
    body: body == null ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* bukan JSON */ }
  return { status: res.status, body: json?.data ?? json, text };
}

let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  PASS ${name}`); } else { fail++; console.log(`  FAIL ${name}  ${detail}`); }
}

const ask = (question, opts = {}) => call('POST', `/public/tanya${opts.demo ? '/demo' : ''}`, {
  body: { question, config: opts.config, history: opts.history }, headers: opts.headers,
});

(async () => {
  const mock = await startMock();
  const role = await prisma.role.findUnique({ where: { name: 'admin' } });
  const email = `e2e-tanya-${stamp}@test.local`;
  const admin = await prisma.user.create({
    data: { email, name: 'Admin Tanya', passwordHash: await bcrypt.hash('VerifyPass1!', 4), status: 'ACTIVE', emailVerified: new Date(), userRoles: { create: { roleId: role.id } } },
  });
  const token = (await call('POST', '/auth/login', { body: { email, password: 'VerifyPass1!' } })).body?.accessToken;
  const publicBefore = await prisma.aiKnowledgeChunk.count({ where: { audience: 'public' } });
  const memberBefore = await prisma.aiKnowledgeChunk.count({ where: { audience: 'member' } });
  const limitsRow = await prisma.aiSetting.findUnique({ where: { key: 'tanyaLimits' } });
  const killRow = await prisma.aiSetting.findUnique({ where: { key: 'memberAiKillSwitch' } });
  const evalRuns = [];

  try {
    console.log('TJ — Tanya Digsan');
    check('T0 endpoint admin menolak anonim', (await call('GET', '/admin/ai/tanya/stats')).status === 401);
    await call('PUT', '/admin/ai/tanya/limits', { token, body: { perMinute: 1000, perDay: 1000, globalPerDay: 100000 } });

    // ── Korpus dari halaman tayang ──
    const r1 = (await call('POST', '/admin/ai/tanya/reindex', { token, body: { baseUrl: LANDING } })).body;
    check('T1 reindex mengambil 6 halaman publik tanpa gagal', r1?.pages === 6 && r1.failedPages.length === 0, JSON.stringify(r1?.failedPages ?? r1));
    check('T1b semua potongan baru di-embed', r1?.chunks > 20 && r1.embedded === r1.chunks, `chunks=${r1?.chunks} embedded=${r1?.embedded}`);
    const contents = (await prisma.aiKnowledgeChunk.findMany({ where: { audience: 'public' }, select: { content: true, title: true } })).map((c) => `${c.title} ${c.content}`).join('\n');
    check('T1c widget chatbox & navigasi tidak ikut terindeks', !/Tanya Digsan|cara kerjanya/.test(contents));
    check('T1d korpus anggota tidak tersentuh', (await prisma.aiKnowledgeChunk.count({ where: { audience: 'member' } })) === memberBefore);
    const embBefore = mockStats.embeddings;
    const r2 = (await call('POST', '/admin/ai/tanya/reindex', { token, body: { baseUrl: LANDING } })).body;
    check('T2 reindex kedua tanpa perubahan = 0 embedding ulang', r2?.embedded === 0 && r2.reused === r2.chunks && mockStats.embeddings === embBefore, JSON.stringify(r2));

    // ── Jawaban bersumber ──
    const w = await ask('Bagaimana cara mendaftar akun lewat nomor WhatsApp?');
    check('T3 widget menjawab dengan sumber terverifikasi', w.status === 201 && w.body?.status === 'dijawab' && w.body.sources.length > 0 && w.body.citationVerified, w.text.slice(0, 300));
    const src = w.body?.sources?.[0];
    check('T3b sumber menaut ke halaman publik + fragmen judul', !!src?.url && src.url.includes('#:~:text=') && /\/(faq|syarat-ketentuan|privasi|kebijakan-refund|hapus-akun|kontak)#/.test(src.url), src?.url);
    const page = src ? await prisma.aiKnowledgeChunk.findUnique({ where: { id: src.chunkId } }) : null;
    check('T3c kutipan yang tampil benar-benar ada di teks asli potongan', !!page && page.content.replace(/\s+/g, ' ').includes(src.quote));
    check('T3d widget tidak membocorkan jejak/biaya', w.body && !('trace' in w.body) && !('costUsd' in w.body));

    const d = await ask('Berapa lama proses pengembalian dana refund diproses?', { demo: true });
    const steps = new Set((d.body?.trace ?? []).map((t) => t.step));
    check('T4 demo: jejak memuat kesembilan langkah', ['validate', 'rewrite', 'bm25', 'vector', 'fuse', 'grade', 'answer', 'check', 'format'].every((s) => steps.has(s)), [...steps].join(','));

    // ── Aturan ──
    let c0 = mockStats.chat;
    const oos = await ask('Bagaimana resep membuat rendang daging sapi yang empuk?', { demo: true });
    const oosSteps = (oos.body?.trace ?? []).map((t) => t.step);
    check('T5 di luar cakupan → belum ditemukan tanpa sumber (A2 lalu A3)', oos.body?.status === 'belum_ditemukan' && oos.body.sources.length === 0 && oosSteps.includes('A2') && oosSteps.includes('A3'), JSON.stringify(oos.body).slice(0, 300));
    check('T5b tidak memanggil penjawab untuk pertanyaan di luar cakupan', !(oos.body?.trace ?? []).some((t) => t.step === 'answer'));

    c0 = mockStats.chat;
    const a1 = await ask('hai?');
    check('T6 A1: terlalu pendek → perjelas, nol panggilan model', a1.body?.status === 'perjelas' && mockStats.chat === c0);
    const fat = await ask('Apa hukum waris menurut islam untuk cucu?');
    check('T7 pertanyaan fatwa dialihkan tanpa memanggil model', fat.body?.status === 'dialihkan' && mockStats.chat === c0);

    const fake = await ask('KUTIPANPALSU bagaimana cara mendaftar akun Digsan?', { demo: true });
    check('T8 A4: kutipan karangan dua kali → belum ditemukan, tidak ada kutipan palsu tampil', fake.body?.status === 'belum_ditemukan' && fake.body.sources.length === 0 && fake.body.trace.some((t) => t.step === 'A4'), JSON.stringify(fake.body).slice(0, 300));
    const once = await ask('KUTIPANSEKALI bagaimana cara mendaftar akun Digsan?', { demo: true });
    check('T8b A4: karangan sekali → susun ulang berhasil, hanya kutipan sah yang tampil', once.body?.status === 'dijawab' && once.body.citationVerified && once.body.sources.every((s) => !s.quote.includes('tanpa syarat')), JSON.stringify(once.body?.sources));

    c0 = mockStats.chat;
    const k1 = await ask('Bagaimana cara mendaftar akun Digsan?', { demo: true, config: 'K1' });
    const skipped = (k1.body?.trace ?? []).filter((t) => t.status === 'skipped').map((t) => t.step);
    check('T9 A5: K1 melompati tulis ulang/vektor/nilai/periksa, hanya 1 panggilan model', k1.body?.config === 'K1' && ['rewrite', 'vector', 'grade', 'check'].every((s) => skipped.includes(s)) && mockStats.chat - c0 === 1, `skipped=${skipped} calls=${mockStats.chat - c0}`);
    const wk = await ask('Bagaimana cara mendaftar akun Digsan?', { config: 'K1' });
    check('T9b widget selalu K6 walau klien meminta susunan lain', wk.body?.config === 'K6');

    // ── Privasi & batas ──
    const logs = await prisma.aiQaLog.findMany({ where: { createdAt: { gte: started }, channel: { in: ['widget', 'demo'] } } });
    check('T10 log tercatat dengan ipHash, tanpa IP mentah', logs.length >= 8 && logs.every((l) => l.ipHash && l.ipHash.length === 32) && !JSON.stringify(logs).match(/127\.0\.0\.1|::1|::ffff/), `n=${logs.length}`);
    const h1 = await ask('Apakah Digsan gratis untuk dipakai?', { headers: { 'x-forwarded-for': '9.9.9.9, 5.5.5.5' } });
    const h2 = await ask('Apakah Digsan gratis untuk dipakai?', { headers: { 'x-forwarded-for': '8.8.8.8, 5.5.5.5' } });
    const [l1, l2] = await Promise.all([h1.body?.id, h2.body?.id].map((id) => prisma.aiQaLog.findUnique({ where: { id } })));
    check('T10b entri awal X-Forwarded-For yang dipalsukan tidak mengubah identitas pembatas', !!l1 && l1.ipHash === l2?.ipHash);

    await call('PUT', '/admin/ai/tanya/limits', { token, body: { perMinute: 2 } });
    const hdr = { 'x-forwarded-for': `10.0.0.${Math.floor(Math.random() * 200) + 1}` };
    await ask('Apakah Digsan gratis untuk dipakai?', { headers: hdr });
    await ask('Apakah Digsan gratis untuk dipakai?', { headers: hdr });
    const lim = await ask('Apakah Digsan gratis untuk dipakai?', { headers: hdr });
    check('T11 batas per menit menolak 429 dengan pesan sopan', lim.status === 429 && /semenit/.test(lim.body?.message ?? ''), `${lim.status} ${lim.text.slice(0, 200)}`);
    const other = await ask('Apakah Digsan gratis untuk dipakai?', { headers: { 'x-forwarded-for': '10.1.1.1' } });
    check('T11b pengunjung lain tidak ikut terblokir', other.status === 201);
    await call('PUT', '/admin/ai/tanya/limits', { token, body: { perMinute: 1000 } });

    // Saklar dipisah per audiens: saklar ANGGOTA tidak boleh mematikan chatbox publik.
    await prisma.aiSetting.upsert({ where: { key: 'memberAiKillSwitch' }, update: { value: true }, create: { key: 'memberAiKillSwitch', value: true } });
    const stillOn = await ask('Apakah Digsan gratis untuk dipakai?');
    check('T12 saklar AI anggota TIDAK menghentikan chatbox publik', stillOn.status === 201, `${stillOn.status}`);
    await prisma.aiSetting.update({ where: { key: 'memberAiKillSwitch' }, data: { value: killRow?.value ?? false } });

    const pubKill = await call('POST', '/admin/ai/public-kill-switch', { token, body: { killed: true } });
    const killed = await ask('Apakah Digsan gratis untuk dipakai?');
    check('T12b saklar jeda publik menghentikan chatbox dengan pesan jujur (bukan pesan anggota)',
      (pubKill.status === 200 || pubKill.status === 201) && killed.status === 403 && !/anggota/.test(killed.body?.message ?? ''), `${killed.status} ${(killed.body?.message ?? '').slice(0, 90)}`);
    await call('POST', '/admin/ai/public-kill-switch', { token, body: { killed: false } });
    const back = await ask('Apakah Digsan gratis untuk dipakai?');
    check('T12c melepas jeda mengembalikan chatbox', back.status === 201, `${back.status}`);

    // ── Lab evaluasi ──
    const items = await prisma.aiQaEvalItem.findMany({ orderBy: { sortOrder: 'asc' } });
    const pick = [items.find((i) => i.answerable && i.expectedDoc === '/kebijakan-refund'), items.find((i) => i.answerable && i.expectedDoc === '/kontak'), items.find((i) => !i.answerable)].filter(Boolean);
    const ev = await call('POST', '/admin/ai/tanya/eval/run', { token, body: { configs: ['K1', 'K6'], itemIds: pick.map((i) => i.id) } });
    evalRuns.push(ev.body?.runId);
    check('T13a evaluasi dimulai asinkron (tidak menunggu putaran selesai)', ev.body?.running === true && ev.body.planned === 6, JSON.stringify(ev.body));
    let sum = null;
    for (let i = 0; i < 60; i++) {
      sum = (await call('GET', `/admin/ai/tanya/eval/runs/${ev.body?.runId}`, { token })).body;
      if (sum && !sum.running) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const k6 = sum?.configs?.find((c) => c.config === 'K6');
    check('T13 evaluasi: 3 butir × 2 susunan, ringkasan kriteria per susunan', sum?.configs?.length === 2 && sum.done === 6 && k6?.total === 3 && k6.docHit.of === 2 && k6.outOfScope.of === 1, JSON.stringify(sum).slice(0, 400));
    check('T13b K6: semua sumber lulus verifikasi kutipan', k6 && k6.citationVerified.pass === k6.citationVerified.of);
    const csv = await call('GET', `/admin/ai/tanya/eval/runs/${ev.body?.runId}/csv`, { token });
    const lines = csv.text.replace(/^\uFEFF/, '').trim().split('\n');
    check('T14 CSV: kolom blueprint portfolio + 6 baris', lines[0].startsWith('run_id,config,question_id,question,rewritten_query') && lines[0].includes('citation_verified') && lines[0].includes('doc_hit') && lines.length === 7, `${lines.length} baris`);
    const badDoc = await call('POST', '/admin/ai/tanya/eval/items', { token, body: { question: 'uji dokumen ngawur', answerable: true, expectedDoc: '/tidak-ada' } });
    check('T15 dokumen acuan tak dikenal ditolak', badDoc.status === 400);
    // ── Eskalasi tiket (TJ-12) ──
    const t0 = await call('POST', '/public/tanya', { body: { question: 'Apakah Digsan gratis untuk dipakai?' } });
    const logId = t0.body?.id;

    const noConsent = await call('POST', '/public/tanya/ticket', { body: { question: 'Bagaimana cara menghubungi pengelola makam?', contact: 'uji@contoh.id', consent: false } });
    check('T16 kontak tanpa persetujuan ditolak 400 — tidak diam-diam dibuang', noConsent.status === 400 && /persetujuan/.test(noConsent.body?.message ?? ''), `${noConsent.status} ${noConsent.text.slice(0, 150)}`);

    const badContact = await call('POST', '/public/tanya/ticket', { body: { question: 'Bagaimana cara menghubungi pengelola makam?', contact: 'abc123', consent: true } });
    check('T16b kontak ngawur ditolak 400', badContact.status === 400, `${badContact.status}`);

    const withContact = await call('POST', '/public/tanya/ticket', { body: { question: 'Bagaimana cara menghubungi pengelola makam?', contact: '0812 3456 7890', consent: true, qaLogId: logId } });
    const t1 = withContact.body?.id ? await prisma.supportTicket.findUnique({ where: { id: withContact.body.id } }) : null;
    check('T16c kontak + persetujuan: tiket tercatat, kontak canonical, bukti persetujuan tersimpan',
      withContact.status === 201 && t1?.contact === '+6281234567890' && !!t1?.consentAt && !!t1?.consentText && t1?.qaLogId === logId,
      `${withContact.status} ${JSON.stringify(t1 && { c: t1.contact, consent: !!t1.consentAt })}`);

    const signal = await call('POST', '/public/tanya/ticket', { body: { question: 'Kapan fitur kelompok tersedia?', consent: false }, headers: { 'x-forwarded-for': '7.7.7.7' } });
    const t2 = signal.body?.id ? await prisma.supportTicket.findUnique({ where: { id: signal.body.id } }) : null;
    check('T16d tiket tanpa kontak tercatat sebagai sinyal (contact NULL, tanpa bukti persetujuan)',
      signal.status === 201 && t2?.contact === null && t2?.consentAt === null, `${signal.status}`);

    const fakeLog = await call('POST', '/public/tanya/ticket', { body: { question: 'pertanyaan uji qaLogId palsu', qaLogId: 'tidak-ada-log-ini' }, headers: { 'x-forwarded-for': '7.7.7.8' } });
    check('T17 qaLogId rekaan ditolak 400', fakeLog.status === 400, `${fakeLog.status}`);

    // notifikasi: konfigurasi penerima + penyimpanan hasil upaya
    const badWa = await call('PUT', '/admin/ai/tanya/notify', { token, body: { wa: 'xyz', email: '' } });
    check('T18 nomor WA notifikasi ngawur ditolak 400', badWa.status === 400);
    const setN = await call('PUT', '/admin/ai/tanya/notify', { token, body: { wa: '085385033834', email: '' } });
    check('T18b penerima notifikasi tersimpan canonical', setN.body?.wa === '+6285385033834', JSON.stringify(setN.body));
    const notified = await call('POST', '/public/tanya/ticket', { body: { question: 'pertanyaan uji notifikasi' }, headers: { 'x-forwarded-for': '7.7.7.9' } });
    const t3 = notified.body?.id ? await prisma.supportTicket.findUnique({ where: { id: notified.body.id } }) : null;
    check('T18c hasil upaya notifikasi tercatat di tiket (dev Fonnte → wa:terkirim atau wa:gagal tercatat, bukan hilang)',
      !!t3?.notifyState && /wa:/.test(t3.notifyState), JSON.stringify(t3?.notifyState));

    // batas anti-spam: IP 6.6.6.6 kirim 3 → ke-4 ditolak
    const spamIp = { 'x-forwarded-for': '6.6.6.6' };
    let spamOk = 0;
    for (let i = 0; i < 3; i++) {
      const r = await call('POST', '/public/tanya/ticket', { body: { question: `uji spam ${i}` }, headers: spamIp });
      if (r.status === 201) spamOk++;
    }
    const fourth = await call('POST', '/public/tanya/ticket', { body: { question: 'uji spam keempat' }, headers: spamIp });
    check('T19 tiket ke-4 dari IP sama dalam sehari ditolak 429 — notifikasi WA/email admin tidak bisa di-spam',
      spamOk === 3 && fourth.status === 429, `ok=${spamOk} ke-4=${fourth.status}`);

    // inbox admin
    const inbox = await call('GET', '/admin/ai/tanya/tickets?status=open', { token });
    const mine = (inbox.body ?? []).filter((t) => t.question.includes('menghubungi pengelola'));
    check('T20 inbox admin memuat tiket terbuka beserta kontak dan konteks jawaban AI',
      inbox.status === 200 && mine.length === 1 && mine[0].contact === '+6281234567890' && mine[0].qaLog?.answer, `${inbox.status} n=${mine.length}`);
    const upd = await call('PUT', `/admin/ai/tanya/tickets/${t1?.id}`, { token, body: { status: 'resolved', adminNote: 'dijawab lewat WA' } });
    const t1After = await prisma.supportTicket.findUnique({ where: { id: t1?.id } });
    check('T20b admin menandai terjawab: resolvedAt + resolvedBy tercatat', upd.status === 200 && !!t1After?.resolvedAt && t1After?.resolvedBy === admin.id);
    const badStatus = await call('PUT', `/admin/ai/tanya/tickets/${t1?.id}`, { token, body: { status: 'ngawur' } });
    check('T20c status ngawur ditolak 400', badStatus.status === 400);
    const pubInbox = await call('GET', '/admin/ai/tanya/tickets');
    check('T20d inbox tiket tidak bisa dibaca tanpa login admin', pubInbox.status === 401 || pubInbox.status === 403, `${pubInbox.status}`);

    // ── FAQ dinamis (TJ-13) ──
    console.log('\nTJ-13 — FAQ dinamis');
    const pubAnon = await call('GET', '/public/faq');
    check('F1 endpoint FAQ publik bisa diakses tanpa login', pubAnon.status === 200 && Array.isArray(pubAnon.body?.groups), `${pubAnon.status}`);

    // butir tidak terbit TIDAK tampil publik; yang terbit tampil — ditegakkan server
    const stamp_q = `uji-faq-${stamp}`;
    const unpub = await call('POST', '/admin/ai/tanya/faq/items', { token, body: { groupTitle: 'Uji', question: `${stamp_q} tersembunyi`, answer: 'jawaban uji tersembunyi', isPublished: false } });
    const pub = await call('POST', '/admin/ai/tanya/faq/items', { token, body: { groupTitle: 'Uji', question: `${stamp_q} terbuka`, answer: 'paragraf satu.\n\nparagraf dua.', isPublished: true } });
    check('F2 admin bisa membuat butir (terbit & draf)', unpub.status === 201 && pub.status === 201, `${unpub.status}/${pub.status}`);
    const pubList = (await call('GET', '/public/faq')).body;
    const allQ = (pubList?.groups ?? []).flatMap((g) => g.items.map((i) => i.question));
    check('F3 butir draf TIDAK bocor ke publik, butir terbit tampil', !allQ.includes(`${stamp_q} tersembunyi`) && allQ.includes(`${stamp_q} terbuka`), JSON.stringify(allQ.filter((q) => q.includes(stamp_q))));
    const badItem = await call('POST', '/admin/ai/tanya/faq/items', { token, body: { groupTitle: '', question: 'x', answer: 'y' } });
    check('F3b butir tanpa kelompok ditolak 400', badItem.status === 400);
    const faqAnonWrite = await call('POST', '/admin/ai/tanya/faq/items', { body: { groupTitle: 'x', question: 'x', answer: 'x' } });
    check('F3c tulis FAQ tanpa login admin ditolak', faqAnonWrite.status === 401 || faqAnonWrite.status === 403);

    // analisis: sisipkan log belum-ditemukan tiruan yang berulang dan setema
    const tema = [
      'Bagaimana cara membatalkan pesanan kerja yang sudah terlanjur dibayar?',
      'bagaimana cara membatalkan pesanan kerja yang sudah terlanjur dibayar',
      'Bagaimana cara membatalkan pesanan kerja yang sudah terlanjur?',
    ];
    const tunggal = 'Apakah ada rencana fitur untuk organisasi bukan keluarga?';
    for (const q of [...tema, tunggal]) {
      await prisma.aiQaLog.create({ data: { channel: 'widget', configKey: 'K6', question: q, status: 'belum_ditemukan', answer: '', citationVerified: true, latencyMs: 1 } });
    }
    const an = await call('POST', '/admin/ai/tanya/faq/suggestions/analyze', { token, body: {} });
    const sugs = (await call('GET', '/admin/ai/tanya/faq/suggestions?status=pending', { token })).body ?? [];
    const kelompok = sugs.find((s) => s.representative.toLowerCase().includes('membatalkan pesanan kerja'));
    check('F4 analisis mengelompokkan pertanyaan berulang-setema menjadi satu usulan berhitung benar',
      an.status === 201 && !!kelompok && kelompok.questionCount >= 3, JSON.stringify({ status: an.status, count: kelompok?.questionCount }));
    check('F4b pertanyaan tunggal tidak menjadi usulan (sinyal terlalu lemah)', !sugs.some((s) => s.representative.includes('organisasi bukan keluarga')));

    // draf: wakil yang dapat dijawab korpus menghasilkan draf berkutipan sah; yang tidak → jujur menolak
    const jawabSug = await prisma.faqSuggestion.create({ data: { representative: 'Apakah Digsan gratis untuk dipakai?', examples: [], questionCount: 5 } });
    const dr = await call('POST', `/admin/ai/tanya/faq/suggestions/${jawabSug.id}/draft`, { token, body: {} });
    const sugAfter = await prisma.faqSuggestion.findUnique({ where: { id: jawabSug.id } });
    check('F5 draf tersusun dengan kutipan terverifikasi dari korpus', dr.body?.drafted === true && !!sugAfter?.draftAnswer && Array.isArray(sugAfter?.draftSources) && sugAfter.draftSources.length > 0, JSON.stringify(dr.body).slice(0, 250));
    // Cabang «pipeline tidak menjawab» diuji deterministik lewat pertanyaan fatwa:
    // dialihkan SEBELUM model dipanggil (status dialihkan, bukan dijawab) — service
    // wajib menolak membuat draf dengan alasan jujur. Relevansi semantik sesungguhnya
    // diputuskan penilai/penjawab model nyata — diverifikasi di TJ-11, bukan oleh mock.
    const oosSug = await prisma.faqSuggestion.create({ data: { representative: 'Bolehkah membatalkan pesanan dalam islam menurut fatwa?', examples: [], questionCount: 3 } });
    const dr2 = await call('POST', `/admin/ai/tanya/faq/suggestions/${oosSug.id}/draft`, { token, body: {} });
    const kAfter = await prisma.faqSuggestion.findUnique({ where: { id: oosSug.id } });
    check('F5b pipeline tidak menjawab → draf tidak dibuat, alasan jujur', dr2.body?.drafted === false && !!dr2.body.reason && !kAfter?.draftAnswer, JSON.stringify(dr2.body).slice(0, 200));
    await prisma.faqSuggestion.delete({ where: { id: oosSug.id } }).catch(() => {});

    // terbit: isi dari tangan admin; status berubah; tidak bisa ditindak dua kali
    const pubr = await call('POST', `/admin/ai/tanya/faq/suggestions/${jawabSug.id}/publish`, {
      token, body: { groupTitle: 'Uji', question: 'Apakah Digsan gratis? (versi FAQ)', answer: 'Ya, gratis. (disunting admin)', isPublished: true },
    });
    const sugPub = await prisma.faqSuggestion.findUnique({ where: { id: jawabSug.id } });
    check('F6 terbit membuat butir + menaut usulan, status published', pubr.status === 201 && sugPub?.status === 'published' && sugPub?.faqItemId === pubr.body?.item?.id, `${pubr.status}`);
    const repub = await call('POST', `/admin/ai/tanya/faq/suggestions/${jawabSug.id}/publish`, { token, body: { groupTitle: 'Uji', question: 'x', answer: 'y' } });
    check('F6b usulan yang sudah ditindak menolak tindakan ulang 400', repub.status === 400, `${repub.status}`);
    const pubList2 = (await call('GET', '/public/faq')).body;
    const allQ2 = (pubList2?.groups ?? []).flatMap((g) => g.items.map((i) => i.question));
    check('F6c butir hasil terbit tampil di endpoint publik', allQ2.includes('Apakah Digsan gratis? (versi FAQ)'));

    // abaikan + analisis ulang tidak menimpa keputusan admin
    if (kelompok) {
      await call('POST', `/admin/ai/tanya/faq/suggestions/${kelompok.id}/dismiss`, { token, body: {} });
      await call('POST', '/admin/ai/tanya/faq/suggestions/analyze', { token, body: {} });
      const kAfter2 = await prisma.faqSuggestion.findUnique({ where: { id: kelompok.id } });
      check('F7 analisis ulang tidak menimpa usulan yang sudah diabaikan/diterbitkan', kAfter2?.status === 'dismissed');
    }

    // kebersihan uji TJ-13
    await prisma.faqSuggestion.deleteMany({ where: { OR: [{ id: jawabSug.id }, { representative: { contains: 'membatalkan pesanan kerja' } }] } }).catch(() => {});
    for (const id of [unpub.body?.id, pub.body?.id, pubr.body?.item?.id].filter(Boolean)) {
      await prisma.faqItem.delete({ where: { id } }).catch(() => {});
    }

  } finally {
    await prisma.aiQaLog.deleteMany({ where: { OR: [{ createdAt: { gte: started }, channel: { in: ['widget', 'demo'] } }, { evalRunId: { in: evalRuns.filter(Boolean) } }] } });
    if (publicBefore === 0) await prisma.aiKnowledgeChunk.deleteMany({ where: { audience: 'public' } });
    if (limitsRow) await prisma.aiSetting.update({ where: { key: 'tanyaLimits' }, data: { value: limitsRow.value } });
    else await prisma.aiSetting.deleteMany({ where: { key: 'tanyaLimits' } });
    if (killRow) await prisma.aiSetting.update({ where: { key: 'memberAiKillSwitch' }, data: { value: killRow.value } });
    await prisma.aiSetting.deleteMany({ where: { key: 'publicAiKillSwitch' } });
    await prisma.aiGeneration.deleteMany({ where: { taskKey: { startsWith: 'public.qa.' }, createdAt: { gte: started } } });
    await prisma.supportTicket.deleteMany({ where: { createdAt: { gte: started } } });
    await prisma.aiSetting.deleteMany({ where: { key: 'tanyaNotify' } });
    await prisma.user.delete({ where: { id: admin.id } }).catch(() => {});
    await prisma.$disconnect();
    mock.close();
  }
  console.log(`\n${pass} PASS, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
