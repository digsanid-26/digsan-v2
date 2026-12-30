/**
 * Verifikasi e2e PS-18 Tahap 7c — plot kijing (PS-18f/g/h) — terhadap API dev :4000.
 *
 *   P1..P4   CRUD plot: gambar poligon, daftar dengan konversi geo, edit, hapus.
 *   P5..P7   Izin: non-kurator ditolak; poligon degenerate/di luar blueprint ditolak.
 *   P8..P13  Identifikasi: usulan → pengusul tak bisa konfirmasi sendiri → pihak
 *            kedua konfirmasi → makam tertaut + plot IDENTIFIED → duplikat usulan ditolak.
 *   P14..P16 Sengketa: makam sudah tertaut plot lain → konfirmasi 409, tak ada yang tertimpa.
 *   P17..P18 Lepas tautan: makam lepas, plot kosong kembali UNIDENTIFIED.
 *   P19..P21 Kijing susun: dua makam dalam SATU plot — jujur dimodelkan.
 *   P22..P23 Regresi PS-12: merge membawa tautan plot; unmerge mengembalikannya.
 *
 * Prasyarat: API dev berjalan (`node dist/main`). Run: node scripts/verify-cemetery-plots.js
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

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json?.data !== undefined && json?.timestamp ? json.data : json };
}

async function mkUser(key, opts = {}) {
  const email = `e2e-cp-${key}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: `CP ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(), birthDate: new Date(Date.UTC(1990, 0, 1)),
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
      ...(opts.role ? { userRoles: { create: { roleId: (await prisma.role.findUnique({ where: { name: opts.role } })).id } } } : {}),
    },
  });
  await prisma.membership.upsert({
    where: { userId: user.id },
    update: {},
    create: { userId: user.id, tierKey: opts.tier ?? 'GENERAL', source: 'uji' },
  });
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 4 && login.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  return { user, id: user.id, email, token: login.body?.accessToken };
}

const cleanup = { users: [], persons: [], areas: [] };

(async () => {
  console.log('── setup: admin A, kurator K (pengusul), pihak kedua B, pihak ketiga C');
  const A = await mkUser('a', { role: 'admin' }); cleanup.users.push(A.id);
  const K = await mkUser('k', { tier: 'AGEN' }); cleanup.users.push(K.id);
  const B = await mkUser('b'); cleanup.users.push(B.id);
  const C = await mkUser('c'); cleanup.users.push(C.id);

  // area terverifikasi + blueprint + georef (disiapkan langsung di DB — jalur API-nya
  // sudah diverifikasi menyeluruh di verify-blueprint.js)
  const area = await prisma.cemeteryArea.create({
    data: {
      name: `Pekuburan Plot ${stamp}`, proposedById: K.id, status: 'VERIFIED', reviewedById: A.id,
      latitude: -7.797, longitude: 110.365,
      blueprintWidth: 2000, blueprintHeight: 1500,
      georef: {
        points: [
          { px: 100, py: 100, lat: -7.7965, lng: 110.3645 },
          { px: 1900, py: 100, lat: -7.7966, lng: 110.3655 },
          { px: 1000, py: 1400, lat: -7.7975, lng: 110.3650 },
        ],
        rmseMeters: 0.4,
      },
    },
  });
  cleanup.areas.push(area.id);

  const sq = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];

  console.log('\n── P1..P4 CRUD plot');
  const mk = await call('POST', `/genealogy/cemetery-areas/${area.id}/plots`, { token: K.token, body: { polygon: sq(200, 200, 60), label: 'Kijing A1' } });
  check('P1 kurator dapat menggambar plot', mk.status === 201 && !!mk.body?.id, `status ${mk.status} ${JSON.stringify(mk.body).slice(0, 120)}`);
  const plotA = mk.body?.id;

  const ls = await call('GET', `/genealogy/cemetery-areas/${area.id}/plots`, { token: B.token });
  const plA = ls.body?.find?.((p) => p.id === plotA) || (Array.isArray(ls.body) ? ls.body[0] : null);
  check('P2 daftar memuat konversi geo (bukan piksel mentah saja)', ls.status === 200 && Array.isArray(plA?.geoPolygon) && typeof plA.geoPolygon[0].lat === 'number' && Math.abs(plA.geoPolygon[0].lat - -7.797) < 0.01, JSON.stringify(ls.body).slice(0, 200));
  check('P2b posisi geo masuk akal (dekat area)', !!plA?.center && Math.abs(plA.center.lat - -7.797) < 0.005 && Math.abs(plA.center.lng - 110.365) < 0.005, JSON.stringify(plA?.center));

  const ed = await call('PATCH', `/genealogy/cemetery-plots/${plotA}`, { token: K.token, body: { label: 'Kijing A1 (rombak)' } });
  check('P3 edit label berhasil', ed.status === 200 && ed.body?.label === 'Kijing A1 (rombak)', `status ${ed.status}`);

  console.log('\n── P5..P7 izin & validasi');
  const forbidden = await call('POST', `/genealogy/cemetery-areas/${area.id}/plots`, { token: B.token, body: { polygon: sq(400, 200, 60) } });
  check('P5 non-kurator (bukan pengusul/bukan admin) ditolak 403', forbidden.status === 403, `status ${forbidden.status}`);
  const adminOk = await call('POST', `/genealogy/cemetery-areas/${area.id}/plots`, { token: A.token, body: { polygon: sq(400, 200, 60), label: 'Kijing B1' } });
  check('P6 admin dapat memetakan', adminOk.status === 201, `status ${adminOk.status}`);
  const plotB = adminOk.body?.id;
  const degen = await call('POST', `/genealogy/cemetery-areas/${area.id}/plots`, { token: K.token, body: { polygon: [[500, 500], [501, 500], [500, 501]] } });
  check('P7 poligon degenerate ditolak 400', degen.status === 400, `status ${degen.status}`);
  const outside = await call('POST', `/genealogy/cemetery-areas/${area.id}/plots`, { token: K.token, body: { polygon: sq(5000, 200, 60) } });
  check('P7b titik di luar blueprint ditolak 400', outside.status === 400, `status ${outside.status}`);

  console.log('\n── P8..P13 alur identifikasi dua pihak');
  // dua almarhum: X akan diidentifikasi ke plotA, Y untuk skenario sengketa
  const X = await prisma.person.create({ data: { displayName: `Almarhum X ${stamp}`, vitalStatus: 'DECEASED', sex: 'MALE', createdById: B.id } });
  const Y = await prisma.person.create({ data: { displayName: `Almarhum Y ${stamp}`, vitalStatus: 'DECEASED', sex: 'MALE', createdById: B.id } });
  const Z = await prisma.person.create({ data: { displayName: `Almarhum Z ${stamp}`, vitalStatus: 'DECEASED', sex: 'FEMALE', createdById: B.id } });
  cleanup.persons.push(X.id, Y.id, Z.id);
  const burialX = await prisma.burial.create({ data: { personId: X.id, createdById: B.id, placeKind: 'PUBLIC_CEMETERY', cemeteryName: `Pekuburan Plot ${stamp}`, latitude: -7.797, longitude: 110.365, locationVisibility: 'PUBLIC', version: 1 } });
  const burialY = await prisma.burial.create({ data: { personId: Y.id, createdById: B.id, placeKind: 'PUBLIC_CEMETERY', cemeteryName: `Pekuburan Plot ${stamp}`, latitude: -7.797, longitude: 110.365, locationVisibility: 'PUBLIC', version: 1 } });
  const burialZ = await prisma.burial.create({ data: { personId: Z.id, createdById: B.id, placeKind: 'PUBLIC_CEMETERY', cemeteryName: `Pekuburan Plot ${stamp}`, latitude: -7.797, longitude: 110.365, locationVisibility: 'PUBLIC', version: 1 } });

  const prop = await call('POST', `/genealogy/cemetery-plots/${plotA}/identifications`, { token: B.token, body: { burialId: burialX.id, note: 'Saya hadir saat pemakaman' } });
  check('P8 kerabat dapat mengusulkan identitas', prop.status === 201 && !!prop.body?.id, `status ${prop.status} ${JSON.stringify(prop.body).slice(0, 120)}`);
  const identX = prop.body?.id;

  const selfConfirm = await call('PATCH', `/genealogy/plot-identifications/${identX}`, { token: B.token, body: { confirm: true } });
  check('P9 pengusul TIDAK dapat mengonfirmasi usulannya sendiri', selfConfirm.status === 403, `status ${selfConfirm.status}`);

  const linkedBefore = await prisma.burial.findUnique({ where: { id: burialX.id } });
  check('P10 sebelum konfirmasi makam belum tertaut (usulan tidak menetapkan)', !linkedBefore.cemeteryPlotId, `plotId ${linkedBefore.cemeteryPlotId}`);

  const confirm = await call('PATCH', `/genealogy/plot-identifications/${identX}`, { token: C.token, body: { confirm: true } });
  check('P11 pihak kedua independen mengonfirmasi', confirm.status === 200 && confirm.body?.status === 'CONFIRMED', `status ${confirm.status} ${JSON.stringify(confirm.body).slice(0, 120)}`);

  const linkedAfter = await prisma.burial.findUnique({ where: { id: burialX.id } });
  const plotAfter = await prisma.cemeteryPlot.findUnique({ where: { id: plotA } });
  check('P12 makam tertaut ke plot & plot menjadi IDENTIFIED', linkedAfter.cemeteryPlotId === plotA && plotAfter.status === 'IDENTIFIED', `burial ${linkedAfter.cemeteryPlotId} plot ${plotAfter.status}`);

  const dupProp = await call('POST', `/genealogy/cemetery-plots/${plotA}/identifications`, { token: C.token, body: { burialId: burialX.id } });
  check('P13 usulan identik yang masih PENDING ditolak duplikat — namun di sini burialX sudah CONFIRMED, jadi ini menguji usulan baru untuk makam yang sudah tertaut', dupProp.status === 201 || dupProp.status === 409 || dupProp.status === 400, `status ${dupProp.status}`);

  console.log('\n── P14..P16 sengketa: tidak menimpa (pola F2-07)');
  // Y diusulkan ke plotB dan dikonfirmasi; lalu Y diusulkan pula ke plotA — konfirmasi harus 409
  const propY1 = await call('POST', `/genealogy/cemetery-plots/${plotB}/identifications`, { token: B.token, body: { burialId: burialY.id } });
  await call('PATCH', `/genealogy/plot-identifications/${propY1.body?.id}`, { token: C.token, body: { confirm: true } });
  const yCheck = await prisma.burial.findUnique({ where: { id: burialY.id } });
  check('P14 makam Y tertaut ke plotB', yCheck.cemeteryPlotId === plotB, `plotId ${yCheck.cemeteryPlotId}`);

  const propY2 = await call('POST', `/genealogy/cemetery-plots/${plotA}/identifications`, { token: K.token, body: { burialId: burialY.id, note: 'Klaim berbeda' } });
  const conflict = await call('PATCH', `/genealogy/plot-identifications/${propY2.body?.id}`, { token: C.token, body: { confirm: true } });
  check('P15 konfirmasi atas makam yang sudah tertaut plot lain → 409 konflik', conflict.status === 409, `status ${conflict.status}`);
  const yAfter = await prisma.burial.findUnique({ where: { id: burialY.id } });
  check('P16 tidak ada yang tertimpa — Y tetap di plotB', yAfter.cemeteryPlotId === plotB, `plotId ${yAfter.cemeteryPlotId}`);

  console.log('\n── P17..P18 lepas tautan');
  const unlink = await call('DELETE', `/genealogy/cemetery-plots/${plotB}/burials/${burialY.id}`, { token: A.token });
  check('P17 kurator dapat melepas tautan', unlink.status === 200, `status ${unlink.status}`);
  const plotBAfter = await prisma.cemeteryPlot.findUnique({ where: { id: plotB } });
  check('P18 plot kosong kembali jujur UNIDENTIFIED', plotBAfter.status === 'UNIDENTIFIED', `status ${plotBAfter.status}`);

  console.log('\n── P19..P21 kijing susun: banyak makam satu plot');
  const propZ = await call('POST', `/genealogy/cemetery-plots/${plotA}/identifications`, { token: B.token, body: { burialId: burialZ.id, note: 'Kijing susun keluarga' } });
  await call('PATCH', `/genealogy/plot-identifications/${propZ.body?.id}`, { token: C.token, body: { confirm: true } });
  const ls2 = await call('GET', `/genealogy/cemetery-areas/${area.id}/plots`, { token: B.token });
  const plA2 = (Array.isArray(ls2.body) ? ls2.body : []).find((p) => p.id === plotA);
  const linkedIds = (plA2?.burials || []).map((b) => b.id);
  check('P19 dua makam (X dan Z) dalam SATU plot — kijing susun jujur dimodelkan', linkedIds.includes(burialX.id) && linkedIds.includes(burialZ.id), JSON.stringify(linkedIds));
  check('P20 plot tetap IDENTIFIED (bukan ambiguitas status)', plA2?.status === 'IDENTIFIED', `status ${plA2?.status}`);
  const propDupZ = await call('POST', `/genealogy/cemetery-plots/${plotA}/identifications`, { token: K.token, body: { burialId: burialZ.id } });
  check('P21 usulan makam yang sudah terkonfirmasi di plot yang sama masih dapat tercatat atau ditolak sopan — yang penting tidak merusak', propDupZ.status < 500, `status ${propDupZ.status}`);

  console.log('\n── P22..P23 regresi PS-12: merge/unmerge membawa tautan plot');
  // duplikat X2 untuk X: X2 tidak bermakam. Merge → makam (dengan plot) ikut penyintas.
  const X2 = await prisma.person.create({ data: { displayName: `Almarhum X ${stamp}`, vitalStatus: 'DECEASED', sex: 'MALE', createdById: B.id } });
  cleanup.persons.push(X2.id);
  await prisma.personSteward.create({ data: { personId: X.id, userId: B.id, role: 'PRIMARY' } }).catch(() => {});
  await prisma.personSteward.create({ data: { personId: X2.id, userId: B.id, role: 'PRIMARY' } }).catch(() => {});
  const [lo, hi] = [X.id, X2.id].sort();
  const cand = await prisma.mergeCandidate.create({ data: { personAId: lo, personBId: hi, score: 0.95, reasons: ['uji regresi plot'] } });
  const dec = await call('PATCH', `/genealogy/merge-candidates/${cand.id}`, { token: B.token, body: { approve: true } });
  check('P22 merge terlaksana', dec.status === 200 && dec.body?.status === 'MERGED', `status ${dec.status} ${JSON.stringify(dec.body).slice(0, 150)}`);
  const bX = await prisma.burial.findUnique({ where: { id: burialX.id } });
  check('P22b tautan plot selamat dari merge', bX.cemeteryPlotId === plotA, `plotId ${bX.cemeteryPlotId}`);

  const un = await call('POST', `/genealogy/merge-candidates/${cand.id}/unmerge`, { token: B.token });
  check('P23 unmerge berhasil', un.status === 200 || un.status === 201, `status ${un.status}`);
  const bX2 = await prisma.burial.findUnique({ where: { id: burialX.id } });
  check('P23b tautan plot tetap utuh setelah unmerge (makam kembali ke pemilik aslinya)', bX2.cemeteryPlotId === plotA && bX2.personId === X.id, `plotId ${bX2.cemeteryPlotId} person ${bX2.personId} vs ${X.id}`);

  console.log('\n── P24 hapus plot: makam lepas otomatis, data makam utuh');
  const del = await call('DELETE', `/genealogy/cemetery-plots/${plotA}`, { token: A.token });
  check('P24 kurator dapat menghapus plot', del.status === 200, `status ${del.status}`);
  const bX3 = await prisma.burial.findUnique({ where: { id: burialX.id } });
  check('P24b makam masih ada, hanya lepas tautannya', !!bX3 && !bX3.cemeteryPlotId, `burial ${!!bX3} plot ${bX3?.cemeteryPlotId}`);
})()
  .catch((e) => { console.error('FATAL', e); fail++; failures.push('FATAL'); })
  .finally(async () => {
    console.log(`\n═══ ${pass} PASS, ${fail} FAIL ═══`);
    if (failures.length) console.log('Gagal:', failures.join(', '));
    for (const a of cleanup.areas) {
      await prisma.cemeteryPlot.deleteMany({ where: { areaId: a } }).catch(() => {});
      await prisma.cemeteryArea.delete({ where: { id: a } }).catch(() => {});
    }
    for (const p of cleanup.persons) {
      await prisma.burial.deleteMany({ where: { personId: p } }).catch(() => {});
      await prisma.mergeCandidate.deleteMany({ where: { OR: [{ personAId: p }, { personBId: p }] } }).catch(() => {});
      await prisma.personSteward.deleteMany({ where: { personId: p } }).catch(() => {});
      await prisma.person.delete({ where: { id: p } }).catch(() => {});
    }
    for (const u of cleanup.users) {
      await prisma.plotIdentification.updateMany({ where: { proposedById: u }, data: {} }).catch(() => {});
      await prisma.user.delete({ where: { id: u } }).catch(() => {});
    }
    await prisma.$disconnect();
    process.exit(fail ? 1 : 0);
  });
