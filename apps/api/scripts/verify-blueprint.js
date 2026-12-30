/**
 * Verifikasi e2e PS-18d/e — blueprint & titik kontrol, terhadap API dev :4000.
 *
 *   B1..B3   Urutan dijaga: titik kontrol sebelum blueprint ditolak;
 *            foto area lain ditolak sebagai blueprint; blueprint sah membaca dimensi dari disk.
 *   B4..B6   Validasi titik: <2 titik 400; piksel di luar foto 400; koordinat janggal 400.
 *   B7..B9   Transformasi: 2 titik residu≈0; detail memuat sudut overlay yang konsisten;
 *            3 titik dengan satu meleset → residu jujur terukur.
 *   B10..B11 Hak: orang luar tidak dapat menetapkan blueprint/titik; blueprint ulang mereset georef.
 *
 * Run: node scripts/verify-blueprint.js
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
  const email = `e2e-bp-${key}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: `BP ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(), birthDate: new Date(Date.UTC(1990, 0, 1)),
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
      ...(opts.role ? { userRoles: { create: { roleId: (await prisma.role.findUnique({ where: { name: opts.role } })).id } } } : {}),
    },
  });
  await prisma.membership.upsert({
    where: { userId: user.id },
    create: { userId: user.id, tierKey: opts.tier ?? 'GENERAL', source: 'uji' },
    update: { tierKey: opts.tier ?? 'GENERAL' },
  });
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 6 && login.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  return { user, id: user.id, token: login.body?.accessToken };
}

async function uploadAreaPhoto(token, areaId, filePath) {
  const buf = fs.readFileSync(filePath);
  const form = new FormData();
  form.append('file', new Blob([buf], { type: 'image/jpeg' }), 'aerial.jpg');
  const res = await fetch(`${API}/genealogy/cemetery-areas/${areaId}/photos`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json?.data !== undefined && json?.timestamp ? json.data : json };
}

const cleanup = { users: [], areas: [] };

// Transformasi uji tidak-trivial: rotasi 40°, skala 0.05 m/px, foto 800x600
const LAT0 = -7.12, LNG0 = 110.42;
function pixelsToGeo(px, py) {
  const rot = (-40 * Math.PI) / 180;
  const dx = (px - 400) * 0.05;
  const dy = (py - 300) * 0.05;
  const rx = dx * Math.cos(rot) - dy * Math.sin(rot);
  const ry = dx * Math.sin(rot) + dy * Math.cos(rot);
  const cosLat = Math.cos((LAT0 * Math.PI) / 180);
  return { lat: LAT0 - ry / 111320, lng: LNG0 + rx / (111320 * cosLat) };
}
function cp(px, py) {
  return { px, py, ...pixelsToGeo(px, py) };
}

(async () => {
  console.log('── setup');
  const agen = await mkUser('agen', { tier: 'AGEN' }); cleanup.users.push(agen.id);
  const luar = await mkUser('luar'); cleanup.users.push(luar.id);
  if (!agen.token) { console.log('FATAL: token throttle — ulangi'); process.exit(1); }

  const cr = await call('POST', '/genealogy/cemetery-areas', { token: agen.token, body: { name: `BP Test ${stamp}`, latitude: LAT0, longitude: LNG0 } });
  const areaId = cr.body?.id;
  if (!areaId) { console.log('FATAL: area gagal dibuat'); process.exit(1); }
  cleanup.areas.push(areaId);

  // foto uji 800x600
  const imgPath = path.join('scripts', `.test-bp-${stamp}.jpg`);
  fs.writeFileSync(imgPath, await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 30, g: 100, b: 50 } } }).jpeg().toBuffer());

  console.log('\n── B1..B3 urutan & kepemilikan');
  const cpDulu = await call('PUT', `/genealogy/cemetery-areas/${areaId}/control-points`, { token: agen.token, body: { points: [cp(100, 100), cp(700, 500)] } });
  check('B1 titik kontrol sebelum blueprint 400', cpDulu.status === 400, `status=${cpDulu.status}`);
  const bpNoPhoto = await call('PATCH', `/genealogy/cemetery-areas/${areaId}/blueprint`, { token: agen.token, body: { photoId: 'tidak-ada' } });
  check('B2 foto asing ditolak 400', bpNoPhoto.status === 400, `status=${bpNoPhoto.status}`);
  const up = await uploadAreaPhoto(agen.token, areaId, imgPath);
  const photoId = up.body?.id;
  check('B2b foto terunggah', up.status === 201 && !!photoId, `status=${up.status}`);
  const bp = await call('PATCH', `/genealogy/cemetery-areas/${areaId}/blueprint`, { token: agen.token, body: { photoId } });
  check('B3 blueprint sah membaca dimensi dari disk (800x600)', bp.status === 200 && bp.body?.blueprintWidth === 800 && bp.body?.blueprintHeight === 600, `${bp.body?.blueprintWidth}x${bp.body?.blueprintHeight} status=${bp.status}`);

  console.log('\n── B4..B6 validasi titik');
  const sedikit = await call('PUT', `/genealogy/cemetery-areas/${areaId}/control-points`, { token: agen.token, body: { points: [cp(100, 100)] } });
  check('B4 satu titik 400', sedikit.status === 400, `status=${sedikit.status}`);
  const luar1 = cp(100, 100); luar1.px = 9999;
  const luarFoto = await call('PUT', `/genealogy/cemetery-areas/${areaId}/control-points`, { token: agen.token, body: { points: [luar1, cp(700, 500)] } });
  check('B5 piksel di luar batas foto 400', luarFoto.status === 400, `status=${luarFoto.status}`);
  const janggal = cp(100, 100); janggal.lat = 95;
  const koordJanggal = await call('PUT', `/genealogy/cemetery-areas/${areaId}/control-points`, { token: agen.token, body: { points: [janggal, cp(700, 500)] } });
  check('B6 koordinat tidak sah 400', koordJanggal.status === 400, `status=${koordJanggal.status}`);

  console.log('\n── B7..B9 transformasi');
  const dua = await call('PUT', `/genealogy/cemetery-areas/${areaId}/control-points`, { token: agen.token, body: { points: [cp(100, 100), cp(700, 500)] } });
  check('B7 dua titik: fit persis, rmse≈0', dua.status < 300 && (dua.body?.rmseM ?? 1) < 0.001, `rmse=${dua.body?.rmseM} status=${dua.status}`);
  check('B7b rotasi tidak-trivial ditemukan (±40°)', Math.abs((dua.body?.rotationDeg ?? 0) - 40) < 1.5, `rot=${dua.body?.rotationDeg}`);
  check('B7c skala ditemukan (0.05 m/px)', Math.abs((dua.body?.metersPerPixel ?? 0) - 0.05) < 0.001, `mpp=${dua.body?.metersPerPixel}`);

  const detail = await call('GET', `/genealogy/cemetery-areas/${areaId}`, { token: agen.token });
  const ov = detail.body?.blueprint;
  check('B8 detail memuat sudut overlay', !!ov?.corners?.nw && !!ov?.corners?.ne && !!ov?.corners?.sw, JSON.stringify(ov?.corners ?? {}).slice(0, 100));
  // konsistensi sudut: jarak nw→ne harus ≈ 800px × 0.05m = 40m
  if (ov?.corners) {
    const cosLat = Math.cos((LAT0 * Math.PI) / 180);
    const dE = (ov.corners.ne.lng - ov.corners.nw.lng) * 111320 * cosLat;
    const dN = (ov.corners.ne.lat - ov.corners.nw.lat) * 111320;
    const dist = Math.hypot(dE, dN);
    check('B8b lebar overlay konsisten ±40 m', Math.abs(dist - 40) < 1.5, `dist=${dist.toFixed(2)}m`);
  } else {
    check('B8b lebar overlay konsisten ±40 m', false, 'tanpa corners');
  }

  // 3 titik, satu meleset ±4 m ke timur
  const tiga = [cp(100, 100), cp(700, 500), cp(400, 550)];
  const cosLat2 = Math.cos((LAT0 * Math.PI) / 180);
  tiga[2].lng += 4 / (111320 * cosLat2);
  const rTiga = await call('PUT', `/genealogy/cemetery-areas/${areaId}/control-points`, { token: agen.token, body: { points: tiga } });
  check('B9 residu jujur terukur saat titik meleset', rTiga.status < 300 && (rTiga.body?.rmseM ?? 0) > 0.5, `rmse=${rTiga.body?.rmseM}`);

  console.log('\n── B10..B11 hak & reset');
  const hakLuar = await call('PUT', `/genealogy/cemetery-areas/${areaId}/control-points`, { token: luar.token, body: { points: [cp(100, 100), cp(700, 500)] } });
  check('B10 orang luar tidak dapat menetapkan titik', hakLuar.status === 403 || hakLuar.status === 404, `status=${hakLuar.status}`);
  // unggah foto kedua, jadikan blueprint — georef lama harus tereset
  const up2 = await uploadAreaPhoto(agen.token, areaId, imgPath);
  await call('PATCH', `/genealogy/cemetery-areas/${areaId}/blueprint`, { token: agen.token, body: { photoId: up2.body?.id } });
  const d2 = await call('GET', `/genealogy/cemetery-areas/${areaId}`, { token: agen.token });
  check('B11 blueprint baru mereset georef lama', !d2.body?.georef && !d2.body?.blueprint, `georef=${d2.body?.georef ? 'MASIH' : 'bersih'}`);

  console.log(`\n═══ ${pass} PASS, ${fail} FAIL ═══`);
  if (fail) console.log('gagal:', failures.join(' | '));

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
  fs.existsSync(imgPath) && fs.unlinkSync(imgPath);
  await prisma.$disconnect();
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('FATAL', e);
  process.exit(2);
});
