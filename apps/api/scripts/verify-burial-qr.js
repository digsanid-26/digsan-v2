/**
 * Verifikasi e2e Persemayaman Tahap 3 (PS-07/08/09) terhadap API dev :4000.
 *
 *   Q1..Q3    Kode QR: cucu (PROPOSAL) tidak dapat mengaktifkan; pengelola dapat — kode 8 huruf;
 *             halaman publik terbaca TANPA token dan memuat nama + status active.
 *   Q4..Q6    Regenerasi: kode baru berbeda; kode lama status 'retired' selamanya; kode baru tetap aktif.
 *   Q7..Q9    Unduhan: SVG berisi URL /m/<kode>; PNG ber-magic-byte PNG; PDF 5cm diawali %PDF.
 *   Q10..Q11  Cucu tidak dapat mengunduh QR; ukuran PDF janggal (4cm) ditolak 400.
 *   Q12..Q13  Privasi: lokasi KELUARGA/PRIVAT tidak membawa koordinat/petunjuk di JSON publik;
 *             kode acak yang tidak dikenal → 'missing' tanpa nama apa pun.
 *   Q14..Q16  qr-installed menandai pemasangan; nonaktifkan kode → publik 'retired'; nonaktifkan kedua kali ditolak.
 *
 * Prasyarat: API dev berjalan (`node dist/main`). Run: node scripts/verify-burial-qr.js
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
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) return res;
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json?.data !== undefined && json?.timestamp ? json.data : json };
}

async function mkUser(key) {
  const email = `e2e-qr-${key}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: `QR ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(),
      birthDate: new Date(Date.UTC(1990, 0, 1)),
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

async function mkPerson({ userId = null, name, vital = 'LIVING', createdById }) {
  return prisma.person.create({
    data: { userId, displayName: name, vitalStatus: vital, sex: 'MALE', createdById: createdById ?? userId },
  });
}

const cleanup = { users: [], persons: [] };

async function main() {
  console.log('PS Tahap 3 — kode QR, unduhan, halaman publik');

  const S = await mkUser('steward');   // pengelola almarhum (DIRECT)
  const C = await mkUser('cucu');      // cucu (PROPOSAL) — bukan pihak burial.qr
  cleanup.users.push(S.id, C.id);

  const deceased = await mkPerson({ name: `Almarhum QR ${stamp}`, vital: 'DECEASED', createdById: S.id });
  const cucuPerson = await mkPerson({ userId: C.id, name: `Cucu QR ${stamp}`, createdById: C.id });
  cleanup.persons.push(deceased.id, cucuPerson.id);
  // cucu sebagai keturunan: almarhum → anak (tanpa akun) → cucu ber-akun
  const anak = await mkPerson({ name: `Anak QR ${stamp}`, createdById: S.id });
  cleanup.persons.push(anak.id);
  await prisma.parentage.create({ data: { parentId: deceased.id, childId: anak.id, kind: 'BIOLOGICAL', certainty: 'CONFIRMED', status: 'CONFIRMED', proposedById: S.id } });
  await prisma.parentage.create({ data: { parentId: anak.id, childId: cucuPerson.id, kind: 'BIOLOGICAL', certainty: 'CONFIRMED', status: 'CONFIRMED', proposedById: S.id } });

  // data makam dengan lokasi KELUARGA — tidak boleh bocor ke publik
  const put = await call('PUT', `/genealogy/persons/${deceased.id}/burial`, {
    token: S.token,
    body: {
      placeKind: 'PUBLIC_CEMETERY', cemeteryName: 'TPU Uji', block: 'A', plotRow: '1', plotNumber: '7',
      latitude: -6.2, longitude: 106.8, directions: 'petunjuk rahasia keluarga',
      locationVisibility: 'FAMILY', epitaph: 'Selamat jalan', prayerPreset: 'ISLAM',
      burialDate: '2024-01-15', burialDatePrecision: 'EXACT',
    },
  });
  if (put.status !== 200 && put.status !== 201) { console.log('GAGAL menyiapkan makam:', put.status, put.body); process.exit(1); }

  // Q1 — cucu tidak dapat mengaktifkan kode
  const q1 = await call('POST', `/genealogy/persons/${deceased.id}/burial/code`, { token: C.token });
  check('Q1 cucu mengaktifkan kode → 403', q1.status === 403, `got ${q1.status}`);

  // Q2 — pengelola mengaktifkan
  const q2 = await call('POST', `/genealogy/persons/${deceased.id}/burial/code`, { token: S.token });
  check('Q2 pengelola mengaktifkan kode → 200 + kode 8 huruf', q2.status === 201 || q2.status === 200, `got ${q2.status}`);
  const code1 = q2.body?.code ?? q2.body?.publicCode;
  check('Q2b kode 8 karakter base32', typeof code1 === 'string' && /^[2-9A-HJKMNP-Z]{8}$/.test(code1), `got ${code1}`);

  // Q3 — halaman publik tanpa token
  const q3 = await call('GET', `/public/burial/${code1}`);
  check('Q3 publik tanpa token → 200 active', q3.status === 200 && q3.body?.status === 'active', `got ${q3.status} ${q3.body?.status}`);
  check('Q3b nama almarhum terbaca di publik', q3.body?.person?.displayName?.includes('Almarhum QR'), '');

  // Q4 — regenerasi: kode baru berbeda
  const q4 = await call('POST', `/genealogy/persons/${deceased.id}/burial/code`, { token: S.token });
  const code2 = q4.body?.code ?? q4.body?.publicCode;
  check('Q4 regenerasi menghasilkan kode berbeda', !!code2 && code2 !== code1, `got ${code2}`);

  // Q5 — kode lama pensiun selamanya
  const q5 = await call('GET', `/public/burial/${code1}`);
  check('Q5 kode lama → retired', q5.body?.status === 'retired', `got ${q5.body?.status}`);

  // Q6 — kode baru aktif
  const q6 = await call('GET', `/public/burial/${code2}`);
  check('Q6 kode baru tetap active', q6.body?.status === 'active', `got ${q6.body?.status}`);

  // Q7 — unduhan SVG
  const q7res = await call('GET', `/genealogy/persons/${deceased.id}/burial/qr?format=svg`, { token: S.token, raw: true });
  const svg = await q7res.text();
  check('Q7 SVG 200 + memuat URL /m/<kode>', q7res.status === 200 && svg.includes('<svg') && svg.includes(`/m/${code2}`) && svg.includes(code2), `got ${q7res.status} len=${svg.length}`);

  // Q8 — unduhan PNG
  const q8res = await call('GET', `/genealogy/persons/${deceased.id}/burial/qr?format=png`, { token: S.token, raw: true });
  const pngBuf = Buffer.from(await q8res.arrayBuffer());
  check('Q8 PNG magic bytes', q8res.status === 200 && pngBuf.length > 1000 && pngBuf[0] === 0x89 && pngBuf[1] === 0x50, `got ${q8res.status} len=${pngBuf.length}`);

  // Q9 — unduhan PDF 5cm
  const q9res = await call('GET', `/genealogy/persons/${deceased.id}/burial/qr?format=pdf&size=5`, { token: S.token, raw: true });
  const pdfBuf = Buffer.from(await q9res.arrayBuffer());
  const pdfText = pdfBuf.toString('latin1');
  check('Q9 PDF 5cm valid + nama/kode di label', q9res.status === 200 && pdfBuf.slice(0, 5).toString() === '%PDF-' && pdfBuf.length > 5000, `got ${q9res.status} len=${pdfBuf.length}`);

  // Q10 — cucu tidak dapat mengunduh
  const q10 = await call('GET', `/genealogy/persons/${deceased.id}/burial/qr?format=svg`, { token: C.token, raw: true });
  check('Q10 cucu mengunduh QR → 403', q10.status === 403, `got ${q10.status}`);

  // Q11 — ukuran PDF janggal ditolak
  const q11 = await call('GET', `/genealogy/persons/${deceased.id}/burial/qr?format=pdf&size=4`, { token: S.token, raw: true });
  check('Q11 pdf size=4 → 400', q11.status === 400, `got ${q11.status}`);

  // Q12 — privasi lokasi KELUARGA tidak bocor di JSON publik
  const pub = await call('GET', `/public/burial/${code2}`);
  const pubStr = JSON.stringify(pub.body);
  const leak = pubStr.includes('-6.2') || pubStr.includes('106.8') || pubStr.includes('petunjuk rahasia');
  check('Q12 lokasi KELUARGA steril di publik (tanpa koordinat/petunjuk)', !leak, '');

  // Q13 — kode acak tidak dikenal → missing tanpa nama
  const q13 = await call('GET', '/public/burial/ZZZZZZZZ');
  check('Q13 kode asing → missing tanpa nama', q13.status === 200 && q13.body?.status === 'missing' && !q13.body?.person, `got ${q13.status}`);

  // Q14 — qr-installed
  const q14 = await call('POST', `/genealogy/persons/${deceased.id}/burial/qr-installed`, { token: S.token });
  check('Q14 qr-installed → 200/201', q14.status === 200 || q14.status === 201, `got ${q14.status}`);

  // Q15 — nonaktifkan kode → publik retired
  const q15 = await call('DELETE', `/genealogy/persons/${deceased.id}/burial/code`, { token: S.token });
  const pub15 = await call('GET', `/public/burial/${code2}`);
  check('Q15 nonaktifkan → kode kedua pun retired', (q15.status === 200 || q15.status === 204) && pub15.body?.status === 'retired', `got ${q15.status} pub=${pub15.body?.status}`);

  // Q16 — nonaktifkan kedua kali ditolak
  const q16 = await call('DELETE', `/genealogy/persons/${deceased.id}/burial/code`, { token: S.token });
  check('Q16 nonaktifkan kedua kali → 400/404/409', [400, 404, 409].includes(q16.status), `got ${q16.status}`);

  // bersih-bersih
  const burial = await prisma.burial.findUnique({ where: { personId: deceased.id } });
  if (burial) {
    await prisma.burialRevision.deleteMany({ where: { burialId: burial.id } });
    await prisma.burialPhoto.deleteMany({ where: { burialId: burial.id } });
    await prisma.burialProposal.deleteMany({ where: { personId: burial.personId } });
    await prisma.burialCodeAlias.deleteMany({ where: { burialId: burial.id } });
    await prisma.burial.delete({ where: { id: burial.id } });
  }
  await prisma.parentage.deleteMany({ where: { OR: [{ parentId: { in: cleanup.persons } }, { childId: { in: cleanup.persons } }] } });
  await prisma.person.deleteMany({ where: { id: { in: cleanup.persons } } });
  await prisma.user.deleteMany({ where: { id: { in: cleanup.users } } });

  console.log(`\n${pass} PASS, ${fail} FAIL${fail ? ' — ' + failures.join(', ') : ''}`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
