/**
 * Verifikasi e2e AKUN Tahap 1 — pusat akun — terhadap API dev :4000.
 *
 *   A1..A2  GET /users/me memuat completeness: skor tepat & missing jujur untuk akun kosong.
 *   A3..A4  Melengkapi profil menaikkan skor sesuai bobot (bukan angka dekoratif).
 *   A5..A7  Unggah avatar: EXIF/GPS hilang byte-per-byte, 512px, skor foto ikut.
 *   A8      Person dalam graf memenuhi komponen kinship.
 *
 * Prasyarat: API dev berjalan (`node dist/main`). Run: node scripts/verify-akun.js
 */
const bcrypt = require('bcryptjs');
const sharp = require('sharp');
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

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json?.data !== undefined && json?.timestamp ? json.data : json };
}

const cleanup = { users: [], persons: [] };

(async () => {
  console.log('── setup: user baru (kosong)');
  const email = `e2e-akun-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: 'AK', passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(), birthDate: new Date(Date.UTC(1990, 0, 1)),
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
    },
  });
  cleanup.users.push(user.id);
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 4 && login.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  const token = login.body?.accessToken;

  console.log('\n── A1..A2 completeness akun nyaris kosong');
  const me1 = await call('GET', '/users/me', { token });
  check('A1 completeness hadir di users/me', me1.status === 200 && typeof me1.body?.completeness?.score === 'number', `status ${me1.status}`);
  // user ini: nama(5) + emailVerified(15) = 20 — birthDate ada di DB tapi BUKAN komponen? tidak, birthDate komponen 10.
  // maka 5+15+10 = 30 jika birthDate terbaca
  const c1 = me1.body?.completeness;
  check('A2 skor tepat sesuai bobot (nama+emailVerified+birthDate = 30)', c1?.score === 30, `score ${c1?.score} missing: ${(c1?.missing ?? []).join(',')}`);
  check('A2b missing jujur menyebut komponen kosong', Array.isArray(c1?.missing) && c1.missing.includes('Foto profil') && c1.missing.includes('Pekerjaan'), (c1?.missing ?? []).join(','));

  console.log('\n── A3..A4 melengkapi profil menaikkan skor sesuai bobot');
  await call('PUT', '/users/me', {
    token,
    body: { occupation: 'Wiraswasta', bio: 'petani dan perangkat desa', birthPlace: 'Bantul', education: 'SMA', hobbies: 'membaca' },
  });
  const me2 = await call('GET', '/users/me', { token });
  const c2 = me2.body?.completeness;
  // +occupation(10) +bio(5) +birthPlace(5) +education(5) +hobbies(5) = +30 → 60
  // (bobot bio 10→5 sejak kolom agama: ruang 5 dipindah ke agama, total tetap 100)
  check('A3 skor naik tepat +30 sesuai bobot', c2?.score === 60, `score ${c2?.score}`);
  check('A4 komponen terisi hilang dari missing', !c2?.missing?.includes('Pekerjaan') && !c2?.missing?.includes('Bio singkat'), (c2?.missing ?? []).join(','));

  console.log('\n── A5..A7 unggah avatar');
  // JPEG kecil ber-EXIF GPS buatan
  const exifBuf = await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 200, g: 100, b: 50 } },
  }).jpeg().withMetadata({ exif: { IFD0: { Copyright: 'uji-exif-rahasia', ImageDescription: 'lokasi-rahasia-gps' } } }).toBuffer();

  const form = new FormData();
  form.append('file', new Blob([exifBuf], { type: 'image/jpeg' }), 'avatar.jpg');
  const up = await fetch(`${API}/users/me/avatar`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
  const upJson = await up.json().catch(() => ({}));
  const avatarPath = (upJson.data ?? upJson)?.avatar;
  check('A5 avatar terunggah dan tersimpan ke profil', up.status in { 200: 1, 201: 1 } && typeof avatarPath === 'string', `status ${up.status}`);

  if (avatarPath) {
    const imgRes = await fetch(`http://localhost:4000${avatarPath}`);
    const imgBuf = Buffer.from(await imgRes.arrayBuffer());
    check('A6 EXIF dibuang — string rahasia tidak ada byte-per-byte', !imgBuf.includes(Buffer.from('uji-exif-rahasia')), 'EXIF bocor!');
    const meta = await sharp(imgBuf).metadata();
    check('A6b dimensi 512px persegi', meta.width === 512 && meta.height === 512, `${meta.width}x${meta.height}`);
  }

  const me3 = await call('GET', '/users/me', { token });
  check('A7 skor menyertakan foto (60+15 = 75)', me3.body?.completeness?.score === 75, `score ${me3.body?.completeness?.score}`);

  console.log('\n── A8 komponen kinship');
  const person = await prisma.person.create({
    data: { displayName: `Ego AK ${stamp}`, vitalStatus: 'LIVING', sex: 'MALE', userId: user.id, createdById: user.id },
  });
  cleanup.persons.push(person.id);
  const me4 = await call('GET', '/users/me', { token });
  check('A8 terhubung graf menambah 10 (75+10 = 85)', me4.body?.completeness?.score === 85, `score ${me4.body?.completeness?.score}`);
})()
  .catch((e) => { console.error('FATAL', e); fail++; failures.push('FATAL'); })
  .finally(async () => {
    console.log(`\n═══ ${pass} PASS, ${fail} FAIL ═══`);
    if (failures.length) console.log('Gagal:', failures.join(', '));
    for (const p of cleanup.persons) await prisma.person.delete({ where: { id: p } }).catch(() => {});
    for (const u of cleanup.users) await prisma.user.delete({ where: { id: u } }).catch(() => {});
    await prisma.$disconnect();
    process.exit(fail ? 1 : 0);
  });
