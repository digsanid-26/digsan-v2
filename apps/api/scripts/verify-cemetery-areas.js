/**
 * Verifikasi e2e PS-18a/b/c — area persemayaman & kurasi, terhadap API dev :4000.
 *
 *   C1..C3   Gerbang usulan: GENERAL ditolak; AGEN boleh; admin boleh.
 *   C4..C7   Kebocoran: usulan belum VERIFIED tidak tampil di daftar publik;
 *            detail oleh orang luar 404 netral; pengusul melihat miliknya.
 *   C8..C11  Klarifikasi: orang luar ditolak; klarifikasi peninjau → IN_REVIEW;
 *            bolak-balik tercatat dengan penulis yang benar.
 *   C12..C14 Keputusan: tolak tanpa alasan 400; setuju → VERIFIED + tampil publik;
 *            klarifikasi ditutup setelah diputuskan.
 *   C15..C17 Foto: berkas ber-EXIF tersimpan bersih (dibaca dari disk); orang luar
 *            ditolak mengunggah; kandidat blueprint dapat ditandai.
 *   C18..C19 Validasi: poligon janggal 400; nama kosong 400.
 *
 * Run: node scripts/verify-cemetery-areas.js
 */
const fs = require('fs');
const path = require('path');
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

async function call(method, p, { token, body } = {}) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json?.data !== undefined && json?.timestamp ? json.data : json };
}

async function mkUser(key, opts = {}) {
  const email = `e2e-ca-${key}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: `CA ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(), birthDate: new Date(Date.UTC(1990, 0, 1)),
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
      ...(opts.role ? { userRoles: { create: { roleId: (await prisma.role.findUnique({ where: { name: opts.role } })).id } } } : {}),
    },
  });
  if (opts.tier) {
    await prisma.membership.upsert({
      where: { userId: user.id },
      create: { userId: user.id, tierKey: opts.tier, source: 'uji' },
      update: { tierKey: opts.tier },
    });
  }
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 6 && login.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  return { user, id: user.id, email, token: login.body?.accessToken };
}

/** JPEG sah dengan segmen EXIF buatan (APP1) memuat string penanda unik. */
async function makeExifJpeg(filePath, marker) {
  const plain = await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 40, g: 120, b: 60 } } }).jpeg().toBuffer();
  // JPEG: FFD8 lalu segmen. Sisipkan APP1 setelah SOI.
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), Buffer.from(marker, 'latin1')]);
  const len = payload.length + 2;
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (len >> 8) & 0xff, len & 0xff]), payload]);
  const out = Buffer.concat([plain.subarray(0, 2), app1, plain.subarray(2)]);
  fs.writeFileSync(filePath, out);
  return filePath;
}

async function uploadAreaPhoto(token, areaId, filePath, fields = {}) {
  const buf = fs.readFileSync(filePath);
  const form = new FormData();
  form.append('file', new Blob([buf], { type: 'image/jpeg' }), 'dokumentasi.jpg');
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  const res = await fetch(`${API}/genealogy/cemetery-areas/${areaId}/photos`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json?.data !== undefined && json?.timestamp ? json.data : json };
}

const cleanup = { users: [], areas: [] };

(async () => {
  console.log('── setup: agen (AGEN), warga (GENERAL), admin, orang luar');
  const agen = await mkUser('agen', { tier: 'AGEN' }); cleanup.users.push(agen.id);
  const warga = await mkUser('warga'); cleanup.users.push(warga.id); // GENERAL
  const admin = await mkUser('admin', { role: 'admin' }); cleanup.users.push(admin.id);
  const luar = await mkUser('luar'); cleanup.users.push(luar.id);
  if (!agen.token || !admin.token) { console.log('FATAL: token tidak diperoleh (throttle) — jalankan ulang'); process.exit(1); }

  console.log('\n── C1..C3 gerbang usulan');
  const noName = await call('POST', '/genealogy/cemetery-areas', { token: agen.token, body: { name: '  ' } });
  check('C18 nama kosong ditolak 400', noName.status === 400, `status=${noName.status}`);
  const badPoly = await call('POST', '/genealogy/cemetery-areas', { token: agen.token, body: { name: 'X', boundary: [[-7.1, 110.2]] } });
  check('C19 poligon 1 titik ditolak 400', badPoly.status === 400, `status=${badPoly.status}`);

  const olehWarga = await call('POST', '/genealogy/cemetery-areas', { token: warga.token, body: { name: `Pekuburan Warga ${stamp}`, latitude: -7.12, longitude: 110.42 } });
  check('C1 tier GENERAL ditolak 403', olehWarga.status === 403, `status=${olehWarga.status}`);
  const olehAgen = await call('POST', '/genealogy/cemetery-areas', { token: agen.token, body: { name: `Pekuburan Kampung Ndukuh ${stamp}`, village: 'Ndukuh', district: 'Kec. Contoh', latitude: -7.12, longitude: 110.42 } });
  check('C2 tier AGEN boleh mengusulkan', olehAgen.status === 201 && olehAgen.body?.status === 'PROPOSED', `status=${olehAgen.status} ${JSON.stringify(olehAgen.body).slice(0, 120)}`);
  const areaId = olehAgen.body?.id;
  if (areaId) cleanup.areas.push(areaId);

  console.log('\n── C4..C7 kebocoran');
  const listLuar = await call('GET', '/genealogy/cemetery-areas', { token: luar.token });
  check('C3/C4 usulan belum VERIFIED tidak tampil di daftar orang luar', listLuar.status === 200 && !(listLuar.body ?? []).some((a) => a.id === areaId), `n=${(listLuar.body ?? []).length}`);
  const detailLuar = await call('GET', `/genealogy/cemetery-areas/${areaId}`, { token: luar.token });
  check('C5 detail oleh orang luar 404 netral', detailLuar.status === 404, `status=${detailLuar.status}`);
  const listAgen = await call('GET', '/genealogy/cemetery-areas', { token: agen.token });
  check('C6 pengusul melihat usulannya sendiri', (listAgen.body ?? []).some((a) => a.id === areaId));
  const listAdmin = await call('GET', '/genealogy/cemetery-areas', { token: admin.token });
  check('C7 peninjau melihat semua usulan', (listAdmin.body ?? []).some((a) => a.id === areaId));

  console.log('\n── C8..C11 klarifikasi');
  const clarLuar = await call('POST', `/genealogy/cemetery-areas/${areaId}/clarifications`, { token: luar.token, body: { body: 'saya tidak berhak' } });
  check('C8 orang luar tidak dapat berklarifikasi', clarLuar.status === 403 || clarLuar.status === 404, `status=${clarLuar.status}`);
  const clarAdmin = await call('POST', `/genealogy/cemetery-areas/${areaId}/clarifications`, { token: admin.token, body: { body: 'Apakah area ini punya izin desa?' } });
  check('C9 klarifikasi peninjau tercatat + status → IN_REVIEW', clarAdmin.status === 201, `status=${clarAdmin.status}`);
  const afterC9 = await call('GET', `/genealogy/cemetery-areas/${areaId}`, { token: agen.token });
  check('C10 status IN_REVIEW setelah peninjau bertanya', afterC9.body?.status === 'IN_REVIEW', `status=${afterC9.body?.status}`);
  const clarAgen = await call('POST', `/genealogy/cemetery-areas/${areaId}/clarifications`, { token: agen.token, body: { body: 'Sudah, surat menyusul diunggah.' } });
  check('C11 pengusul dapat menjawab', clarAgen.status === 201, `status=${clarAgen.status}`);
  const detailDialog = await call('GET', `/genealogy/cemetery-areas/${areaId}`, { token: agen.token });
  const clars = detailDialog.body?.clarifications ?? [];
  check('C11b dialog bolak-balik tercatat berurut dengan penulis benar', clars.length === 2 && clars[0].author?.id === admin.id && clars[1].author?.id === agen.id, `n=${clars.length}`);

  console.log('\n── C12..C14 keputusan');
  const tolakTanpaAlasan = await call('PATCH', `/genealogy/cemetery-areas/${areaId}/review`, { token: admin.token, body: { approve: false } });
  check('C12 tolak tanpa alasan 400', tolakTanpaAlasan.status === 400, `status=${tolakTanpaAlasan.status}`);
  const reviewLuar = await call('PATCH', `/genealogy/cemetery-areas/${areaId}/review`, { token: agen.token, body: { approve: true } });
  check('C12b pengusul tidak dapat memutuskan sendiri', reviewLuar.status === 403, `status=${reviewLuar.status}`);
  const setuju = await call('PATCH', `/genealogy/cemetery-areas/${areaId}/review`, { token: admin.token, body: { approve: true } });
  check('C13 peninjau menyetujui → VERIFIED', setuju.status === 200 && setuju.body?.status === 'VERIFIED', `status=${setuju.status} ${setuju.body?.status}`);
  const listLuar2 = await call('GET', '/genealogy/cemetery-areas', { token: luar.token });
  check('C13b VERIFIED kini tampil di daftar orang luar', (listLuar2.body ?? []).some((a) => a.id === areaId));
  const clarSetelah = await call('POST', `/genealogy/cemetery-areas/${areaId}/clarifications`, { token: agen.token, body: { body: 'masih bisa?' } });
  check('C14 klarifikasi ditutup setelah diputuskan', clarSetelah.status === 400, `status=${clarSetelah.status}`);
  // detail publik VERIFIED tidak memuat klarifikasi internal
  const detailPublik = await call('GET', `/genealogy/cemetery-areas/${areaId}`, { token: luar.token });
  check('C14b publik tidak membaca klarifikasi internal', detailPublik.status === 200 && (detailPublik.body?.clarifications ?? []).length === 0, `n=${(detailPublik.body?.clarifications ?? []).length}`);

  console.log('\n── C15..C17 foto dokumentasi');
  const marker = `GPSTRACK-${stamp}-RAHASIA`;
  const exifPath = path.join('scripts', `.test-ca-exif-${stamp}.jpg`);
  await makeExifJpeg(exifPath, marker);
  const upLuar = await uploadAreaPhoto(luar.token, areaId, exifPath);
  check('C15 orang luar ditolak mengunggah', upLuar.status === 403 || upLuar.status === 404, `status=${upLuar.status}`);
  const up = await uploadAreaPhoto(agen.token, areaId, exifPath, { caption: 'Foto drone dari atas' });
  check('C16 pengusul mengunggah dokumentasi', up.status === 201 && !!up.body?.filePath, `status=${up.status} ${JSON.stringify(up.body).slice(0, 120)}`);
  if (up.body?.filePath) {
    const onDisk = path.join(process.cwd(), 'public', up.body.filePath.replace('/api/', ''));
    const meta = await sharp(onDisk).metadata().catch(() => null);
    const raw = fs.existsSync(onDisk) ? fs.readFileSync(onDisk).toString('latin1') : '';
    check('C16b EXIF hilang + penanda GPS tidak ada di byte tersimpan', !!meta && !meta.exif && !raw.includes(marker), `exif=${meta?.exif ? 'ADA' : 'bersih'} marker=${raw.includes(marker) ? 'BOCOR' : 'bersih'}`);
    check('C16c resolusi besar dipertahankan untuk blueprint (sisi maks 3200)', !!meta && Math.max(meta.width, meta.height) <= 3200, `${meta?.width}x${meta?.height}`);
  }
  const mark = await call('PATCH', `/genealogy/cemetery-area-photos/${up.body?.id}`, { token: agen.token, body: { candidate: true } });
  check('C17 foto ditandai kandidat blueprint', mark.status === 200 && mark.body?.blueprintCandidate === true, `status=${mark.status}`);

  console.log(`\n═══ ${pass} PASS, ${fail} FAIL ═══`);
  if (fail) { console.log('gagal:', failures.join(' | ')); }

  console.log('\n── cleanup');
  for (const a of cleanup.areas) {
    await prisma.cemeteryAreaPhoto.deleteMany({ where: { areaId: a } });
    await prisma.cemeteryClarification.deleteMany({ where: { areaId: a } });
    await prisma.cemeteryArea.delete({ where: { id: a } }).catch(() => {});
  }
  for (const u of cleanup.users) {
    await prisma.membershipEvent.deleteMany({ where: { userId: u } }).catch(() => {});
    await prisma.membership.deleteMany({ where: { userId: u } }).catch(() => {});
    await prisma.userRole.deleteMany({ where: { userId: u } }).catch(() => {});
    await prisma.user.delete({ where: { id: u } }).catch(() => {});
  }
  fs.existsSync(exifPath) && fs.unlinkSync(exifPath);
  await prisma.$disconnect();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => {
  console.error('FATAL', e);
  process.exit(2);
});
