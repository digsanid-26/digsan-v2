/**
 * Verifikasi e2e PS-19 (buku kenangan + moderasi keluarga) & PS-21 (cetak massal label QR).
 *
 *   M1..M3   Publik kirim pesan tanpa akun → PENDING; belum tampil di daftar publik; validasi isi.
 *   M4..M6   Orang luar tidak melihat di inbox & tidak dapat memoderasi (403); pengelola melihatnya.
 *   M7..M9   Setuju → tampil publik; tolak → tidak pernah tampil; pesan terputusi tidak dapat diputus ulang.
 *   M10      Kode ngawur → 404.
 *   B1..B2   Batch 2 makam → satu PDF multi-halaman (%PDF); lebih besar dari label tunggal.
 *   B3..B5   Batch dengan orang di luar wewenang → ditolak; makam tanpa kode aktif → 400; duplikat/ukuran janggal → 400.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-memorial-batch.js
 */
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const API = 'http://localhost:4000/api';
const stamp = Date.now().toString(36);
const password = 'VerifyPass1!';

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  PASS ${name}`); }
  else { fail++; failures.push(name); console.log(`  FAIL ${name} ${extra}`); }
}

async function call(method, path, { token, body, raw } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) return res;
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json?.data !== undefined && json?.timestamp ? json.data : json };
}

async function mkUser(key) {
  const email = `e2e-mb19-${key}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: `MB19 ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(), birthDate: new Date(Date.UTC(1990, 0, 1)),
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
    },
  });
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 4 && login.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  return { user, id: user.id, email, token: login.body?.accessToken };
}

const cleanup = { users: [], persons: [] };

async function main() {
  console.log('PS-19 buku kenangan + PS-21 cetak massal');

  const S = await mkUser('steward');
  const X = await mkUser('orangluar');
  cleanup.users.push(S.id, X.id);

  async function mkDeceased(byUser, key) {
    const p = await prisma.person.create({
      data: { displayName: `Almarhum ${key} ${stamp}`, vitalStatus: 'DECEASED', sex: 'MALE', createdById: byUser.id },
    });
    cleanup.persons.push(p.id);
    // jalur produksi selalu membuat baris steward saat person dibuat (graph-write) — fixture menirunya
    await prisma.personSteward.create({ data: { personId: p.id, userId: byUser.id, role: 'OWNER' } });
    const put = await call('PUT', `/genealogy/persons/${p.id}/burial`, {
      token: byUser.token,
      body: { placeKind: 'PUBLIC_CEMETERY', cemeteryName: 'TPU Uji', locationVisibility: 'PUBLIC' },
    });
    if (put.status !== 200 && put.status !== 201) throw new Error(`gagal makam ${key}: ${put.status}`);
    const qr = await call('POST', `/genealogy/persons/${p.id}/burial/code`, { token: byUser.token });
    const code = qr.body?.code ?? qr.body?.publicCode;
    if (!code) throw new Error(`gagal kode ${key}`);
    return { person: p, code };
  }

  const d1 = await mkDeceased(S, 'Satu');
  const d2 = await mkDeceased(S, 'Dua');
  const dx = await mkDeceased(X, 'MilikX');

  // ── PS-19 ──
  console.log('PS-19 — buku kenangan');

  const m1 = await call('POST', `/public/burial/${d1.code}/messages`, { body: { authorName: 'Peziarah Uji', body: 'Al-Fatihah untuk almarhum. Semoga husnul khatimah.' } });
  check('M1 kirim tanpa akun → PENDING + pesan jujur menunggu', (m1.status === 201 || m1.status === 200) && m1.body?.status === 'PENDING', `got ${m1.status} ${JSON.stringify(m1.body)}`);

  const m2 = await call('GET', `/public/burial/${d1.code}/messages`);
  check('M2 pesan BELUM tampil sebelum disetujui', m2.status === 200 && Array.isArray(m2.body) && m2.body.length === 0, `got ${JSON.stringify(m2.body)}`);

  const bad1 = await call('POST', `/public/burial/${d1.code}/messages`, { body: { body: 'abc' } });
  check('M3a pesan terlalu pendek → 400', bad1.status === 400, `got ${bad1.status}`);
  const bad2 = await call('POST', `/public/burial/${d1.code}/messages`, { body: { body: 'x'.repeat(1001) } });
  check('M3b pesan kepanjangan → 400', bad2.status === 400, `got ${bad2.status}`);

  const inboxX = await call('GET', '/genealogy/memorial-messages', { token: X.token });
  check('M4 orang luar tidak melihat pesan makam keluarga lain', inboxX.status === 200 && (inboxX.body ?? []).length === 0, `got ${JSON.stringify(inboxX.body)}`);

  const inboxS = await call('GET', '/genealogy/memorial-messages', { token: S.token });
  const inb = inboxS.body ?? [];
  check('M5 pengelola melihat pesan di inbox', inboxS.status === 200 && inb.length === 1 && inb[0].body.includes('husnul khatimah'), `got ${JSON.stringify(inb)}`);
  const msgId = inb[0]?.id;

  if (msgId) {
    const decX = await call('PATCH', `/genealogy/memorial-messages/${msgId}`, { token: X.token, body: { approve: true } });
    check('M6 orang luar memoderasi → 403', decX.status === 403, `got ${decX.status}`);

    const decS = await call('PATCH', `/genealogy/memorial-messages/${msgId}`, { token: S.token, body: { approve: true } });
    check('M7 pengelola menyetujui → APPROVED', decS.status === 200 && decS.body?.status === 'APPROVED', `got ${decS.status} ${JSON.stringify(decS.body)}`);

    const pub = await call('GET', `/public/burial/${d1.code}/messages`);
    check('M8 pesan tampil publik setelah disetujui, nama+isi benar', pub.status === 200 && pub.body?.length === 1 && pub.body[0].authorName === 'Peziarah Uji' && pub.body[0].body.includes('husnul khatimah'), `got ${JSON.stringify(pub.body)}`);

    const again = await call('PATCH', `/genealogy/memorial-messages/${msgId}`, { token: S.token, body: { approve: false } });
    check('M9a pesan terputusi tidak dapat diputus ulang', again.status === 404, `got ${again.status}`);

    await call('POST', `/public/burial/${d1.code}/messages`, { body: { body: 'Pesan tidak pantas uji coba.' } });
    const inbox2 = await call('GET', '/genealogy/memorial-messages', { token: S.token });
    const msg2 = (inbox2.body ?? [])[0];
    if (msg2) {
      await call('PATCH', `/genealogy/memorial-messages/${msg2.id}`, { token: S.token, body: { approve: false } });
      const pub2 = await call('GET', `/public/burial/${d1.code}/messages`);
      check('M9b pesan ditolak tidak pernah tampil publik', pub2.body?.length === 1, `got ${pub2.body?.length}`);
    } else {
      check('M9b pesan kedua masuk inbox untuk ditolak', false, 'inbox kosong');
    }
  } else {
    check('M6..M9 dilewati — inbox kosong', false, '');
  }

  const m10 = await call('POST', `/public/burial/ZZZZZZZZ/messages`, { body: { body: 'uji kode ngawur' } });
  check('M10 kode ngawur → 404', m10.status === 404, `got ${m10.status}`);

  // ── PS-21 ──
  console.log('PS-21 — cetak massal');

  const single = await call('GET', `/genealogy/persons/${d1.person.id}/burial/qr?format=pdf&size=5`, { token: S.token, raw: true });
  const singleBuf = Buffer.from(await single.arrayBuffer());

  const b1 = await call('POST', '/genealogy/burials/qr-batch', { token: S.token, body: { personIds: [d1.person.id, d2.person.id], sizeCm: 5 }, raw: true });
  const b1buf = b1.status === 200 ? Buffer.from(await b1.arrayBuffer()) : null;
  check('B1 batch 2 makam → 200/201 application/pdf', (b1.status === 200 || b1.status === 201) && (b1.headers.get('content-type') ?? '').includes('pdf'), `got ${b1.status}`);
  if (b1buf) {
    check('B1b berkas diawali %PDF', b1buf.slice(0, 4).toString() === '%PDF', b1buf.slice(0, 8).toString());
    check('B1c batch lebih besar dari label tunggal (multi-label)', b1buf.length > singleBuf.length, `${b1buf.length} vs ${singleBuf.length}`);
  }

  const b3 = await call('POST', '/genealogy/burials/qr-batch', { token: S.token, body: { personIds: [d1.person.id, dx.person.id], sizeCm: 5 } });
  check('B3 satu saja di luar wewenang → seluruh batch ditolak', b3.status === 403, `got ${b3.status}`);

  const noCode = await prisma.person.create({ data: { displayName: `TanpaQR ${stamp}`, vitalStatus: 'DECEASED', sex: 'FEMALE', createdById: S.id } });
  cleanup.persons.push(noCode.id);
  await call('PUT', `/genealogy/persons/${noCode.id}/burial`, { token: S.token, body: { placeKind: 'PUBLIC_CEMETERY', locationVisibility: 'PUBLIC' } });
  const b4 = await call('POST', '/genealogy/burials/qr-batch', { token: S.token, body: { personIds: [noCode.id], sizeCm: 5 } });
  check('B4 makam tanpa kode aktif → 400 alasan jujur', b4.status === 400, `got ${b4.status}`);

  const b5a = await call('POST', '/genealogy/burials/qr-batch', { token: S.token, body: { personIds: [d1.person.id, d1.person.id], sizeCm: 5 } });
  check('B5a duplikat → 400', b5a.status === 400, `got ${b5a.status}`);
  const b5b = await call('POST', '/genealogy/burials/qr-batch', { token: S.token, body: { personIds: [d1.person.id], sizeCm: 4 } });
  check('B5b ukuran janggal → 400', b5b.status === 400, `got ${b5b.status}`);
  const b5c = await call('POST', '/genealogy/burials/qr-batch', { token: S.token, body: { personIds: [], sizeCm: 5 } });
  check('B5c batch kosong → 400', b5c.status === 400, `got ${b5c.status}`);

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  if (fail) console.log('gagal:', failures.join(' | '));

  try {
    await prisma.memorialMessage.deleteMany({ where: { burial: { personId: { in: cleanup.persons } } } });
    await prisma.burial.deleteMany({ where: { personId: { in: cleanup.persons } } });
    await prisma.parentage.deleteMany({ where: { OR: [{ parentId: { in: cleanup.persons } }, { childId: { in: cleanup.persons } }] } });
    await prisma.personSteward.deleteMany({ where: { personId: { in: cleanup.persons } } });
    await prisma.person.deleteMany({ where: { id: { in: cleanup.persons } } });
    await prisma.user.deleteMany({ where: { id: { in: cleanup.users } } });
  } catch (e) { console.log('cleanup sebagian:', e.message); }
  await prisma.$disconnect();
  process.exit(fail ? 1 : 0);
}

main().catch(async (e) => { console.error('FATAL', e); await prisma.$disconnect(); process.exit(1); });
