/**
 * Verifikasi e2e PS-18 Tahap 7d — peta makam keluarga & rute ziarah — terhadap API dev :4000.
 *
 *   Z1..Z4   Peta keluarga: makam dalam lingkup tampil, posisi presisi dari plot
 *            (bukan pin acak), lokasi PRIVATE tidak pernah bocor, luar lingkup absen.
 *   Z5..Z7   Rute ziarah: buat/daftar/ubah urutan/hapus; perhentian luar lingkup ditolak.
 *   Z8..Z11  Berbagi: token membuka salinan baca-saja berurutan; menyalin hanya
 *            menyimpan perhentian dalam lingkup penerima (gugur jujur); token dicabut → 404;
 *            non-pemilik tidak dapat mengubah rute.
 *
 * Prasyarat: API dev berjalan (`node dist/main`). Run: node scripts/verify-ziarah.js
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

async function mkUser(key) {
  const email = `e2e-zr-${key}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: `ZR ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(), birthDate: new Date(Date.UTC(1990, 0, 1)),
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
    },
  });
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 4 && login.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  return { user, id: user.id, token: login.body?.accessToken };
}

const cleanup = { users: [], persons: [], areas: [], plans: [] };

(async () => {
  console.log('── setup: kerabat A & B (satu kakek), orang luar X');
  const A = await mkUser('a'); cleanup.users.push(A.id);
  const B = await mkUser('b'); cleanup.users.push(B.id);
  const X = await mkUser('x'); cleanup.users.push(X.id);

  // ego persons + kakek bersama — hubungan graf asli (bukan stewardship)
  const egoA = await prisma.person.create({ data: { displayName: `Ego A ${stamp}`, vitalStatus: 'LIVING', sex: 'MALE', userId: A.id, createdById: A.id } });
  const egoB = await prisma.person.create({ data: { displayName: `Ego B ${stamp}`, vitalStatus: 'LIVING', sex: 'FEMALE', userId: B.id, createdById: B.id } });
  const gp = await prisma.person.create({ data: { displayName: `Kakek ZR ${stamp}`, vitalStatus: 'DECEASED', sex: 'MALE', createdById: A.id } });
  const gp2 = await prisma.person.create({ data: { displayName: `Nenek ZR ${stamp}`, vitalStatus: 'DECEASED', sex: 'FEMALE', createdById: A.id } });
  const stranger = await prisma.person.create({ data: { displayName: `Orang Asing ${stamp}`, vitalStatus: 'DECEASED', sex: 'MALE', createdById: X.id } });
  cleanup.persons.push(egoA.id, egoB.id, gp.id, gp2.id, stranger.id);

  // orang tua perantara: egoA/egoB anak dari parentP, parentP anak dari gp & gp2
  const parentP = await prisma.person.create({ data: { displayName: `Ayah ZR ${stamp}`, vitalStatus: 'DECEASED', sex: 'MALE', createdById: A.id } });
  cleanup.persons.push(parentP.id);
  for (const [parentId, childId] of [
    [parentP.id, egoA.id], [parentP.id, egoB.id],
    [gp.id, parentP.id], [gp2.id, parentP.id],
  ]) {
    await prisma.parentage.create({ data: { parentId, childId, kind: 'BIOLOGICAL', proposedById: A.id, status: 'CONFIRMED' } });
  }

  // area terverifikasi + blueprint + georef (pola verify-cemetery-plots)
  const area = await prisma.cemeteryArea.create({
    data: {
      name: `Pekuburan Ziarah ${stamp}`, proposedById: A.id, status: 'VERIFIED',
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
  const plot1 = await prisma.cemeteryPlot.create({
    data: { areaId: area.id, polygon: [[200, 200], [260, 200], [260, 260], [200, 260]], label: 'Kijing Kakek', status: 'IDENTIFIED', createdById: A.id },
  });

  // makam kakek: PIN GPS SALAH SENGAJA jauh — posisi presisi harus dari plot
  const burialGp = await prisma.burial.create({
    data: {
      personId: gp.id, createdById: A.id, placeKind: 'PUBLIC_CEMETERY', cemeteryName: `Pekuburan Ziarah ${stamp}`,
      latitude: -7.90001, longitude: 110.40001, locationVisibility: 'FAMILY', version: 1,
      cemeteryPlotId: plot1.id, cemeteryAreaId: area.id,
    },
  });
  // makam nenek: lokasi PRIVATE — tidak boleh bocor koordinatnya
  const burialGp2 = await prisma.burial.create({
    data: {
      personId: gp2.id, createdById: A.id, placeKind: 'FAMILY_GRAVE', cemeteryName: `Pekarangan ${stamp}`,
      latitude: -7.795, longitude: 110.364, locationVisibility: 'PRIVATE', version: 1,
    },
  });
  // makam orang asing (di luar lingkup A maupun B)
  const burialStranger = await prisma.burial.create({
    data: {
      personId: stranger.id, createdById: X.id, placeKind: 'PUBLIC_CEMETERY', cemeteryName: `TPU Jauh ${stamp}`,
      latitude: -6.2, longitude: 106.8, locationVisibility: 'PUBLIC', version: 1,
    },
  });
  // makam ayah: pin GPS biasa tanpa plot (backward compat PS-04/10)
  const burialParent = await prisma.burial.create({
    data: {
      personId: parentP.id, createdById: A.id, placeKind: 'PUBLIC_CEMETERY', cemeteryName: `TPU Lain ${stamp}`,
      latitude: -7.7501, longitude: 110.3201, locationVisibility: 'PUBLIC', version: 1,
    },
  });

  console.log('\n── Z1..Z4 peta makam keluarga');
  const fg = await call('GET', '/genealogy/me/family-graves', { token: A.token });
  check('Z1 endpoint peta keluarga merespons', fg.status === 200, `status ${fg.status}`);
  const areaOut = (fg.body?.areas ?? []).find((a) => a.id === area.id);
  check('Z1b makam kakek terkelompok di areanya', !!areaOut && areaOut.graves.some((g) => g.burialId === burialGp.id), JSON.stringify(fg.body).slice(0, 200));

  const graveGp = areaOut?.graves.find((g) => g.burialId === burialGp.id);
  // posisi presisi: pusat plot kijing, BUKAN pin GPS yang sengaja salah (-7.90001)
  const nearPlot = graveGp && Math.abs(graveGp.latitude - -7.797) < 0.005;
  const notWrongPin = graveGp && Math.abs(graveGp.latitude - -7.90001) > 0.001;
  check('Z2 posisi makam ber-plot memakai kijing, bukan pin GPS acak', !!(nearPlot && notWrongPin), `lat ${graveGp?.latitude}`);
  check('Z2b geoPolygon kijing ikut serta untuk mode blueprint', Array.isArray(graveGp?.plot?.geoPolygon) && graveGp.plot.geoPolygon.length === 4, JSON.stringify(graveGp?.plot).slice(0, 150));

  const allGraves = [...(fg.body?.unassigned ?? []), ...(fg.body?.areas ?? []).flatMap((a) => a.graves)];
  const graveGp2 = allGraves.find((g) => g.burialId === burialGp2.id);
  check('Z3 lokasi PRIVATE tidak pernah bocor (null atau disembunyikan)', !!graveGp2 && graveGp2.latitude === null && graveGp2.locationHidden === true, JSON.stringify(graveGp2).slice(0, 200));
  check('Z3b makam luar lingkup tidak ikut sama sekali', !allGraves.some((g) => g.burialId === burialStranger.id), 'stranger bocor!');

  const graveParent = allGraves.find((g) => g.burialId === burialParent.id);
  check('Z4 pin GPS biasa tetap berfungsi (backward compat)', !!graveParent && Math.abs(graveParent.latitude - -7.7501) < 0.0001, `lat ${graveParent?.latitude}`);

  const fgX = await call('GET', '/genealogy/me/family-graves', { token: X.token });
  const xGraves = [...(fgX.body?.unassigned ?? []), ...(fgX.body?.areas ?? []).flatMap((a) => a.graves)];
  check('Z4b orang luar tidak melihat makam keluarga A', !xGraves.some((g) => g.burialId === burialGp.id), `count ${xGraves.length}`);

  console.log('\n── Z5..Z7 rute ziarah');
  const mk = await call('POST', '/genealogy/me/pilgrimage-plans', {
    token: A.token,
    body: { name: `Ziarah Ramadan ${stamp}`, stops: [{ burialId: burialGp.id, note: 'kakek' }, { burialId: burialParent.id }, { burialId: burialGp2.id }] },
  });
  check('Z5 rute tersimpan', mk.status === 201 && !!mk.body?.id, `status ${mk.status} ${JSON.stringify(mk.body).slice(0, 120)}`);
  const planId = mk.body?.id; cleanup.plans.push(planId);

  const badStop = await call('POST', '/genealogy/me/pilgrimage-plans', {
    token: A.token, body: { name: 'curi', stops: [{ burialId: burialStranger.id }] },
  });
  check('Z6 perhentian di luar lingkup ditolak', badStop.status === 403 || badStop.status === 400, `status ${badStop.status}`);

  const upd = await call('PATCH', `/genealogy/me/pilgrimage-plans/${planId}`, {
    token: A.token, body: { stops: [{ burialId: burialGp2.id }, { burialId: burialGp.id }] },
  });
  check('Z7 ubah urutan perhentian', upd.status === 200 && upd.body?.stops?.[0]?.burialId === burialGp2.id, `status ${upd.status}`);

  console.log('\n── Z8..Z11 berbagi rute');
  const shr = await call('POST', `/genealogy/me/pilgrimage-plans/${planId}/share`, { token: A.token, body: { enable: true } });
  const token = shr.body?.shareToken;
  check('Z8 token berbagi terbit', shr.status in { 200: 1, 201: 1 } && typeof token === 'string' && token.length > 10, `status ${shr.status}`);

  const view = await call('GET', `/genealogy/pilgrimage-plans/shared/${token}`, { token: B.token });
  check('Z8b salinan baca-saja berurutan dengan isi makam', view.status === 200 && view.body?.stops?.length === 2 && view.body.stops[0].order === 1 && !!view.body.stops[0].grave, `status ${view.status} ${JSON.stringify(view.body).slice(0, 150)}`);
  const stopPrivate = view.body?.stops?.find((s) => s.grave?.burialId === burialGp2.id);
  check('Z8c lokasi PRIVATE tetap tersembunyi di tampilan bersama', stopPrivate && stopPrivate.grave.latitude === null, JSON.stringify(stopPrivate).slice(0, 150));

  const copyB = await call('POST', `/genealogy/pilgrimage-plans/shared/${token}/copy`, { token: B.token });
  check('Z9 kerabat dalam lingkup dapat menyalin rute', copyB.status === 201 && Array.isArray(copyB.body?.stops) && copyB.body.stops.length === 2, `status ${copyB.status} ${JSON.stringify(copyB.body).slice(0, 150)}`);
  if (copyB.body?.id) cleanup.plans.push(copyB.body.id);

  const copyX = await call('POST', `/genealogy/pilgrimage-plans/shared/${token}/copy`, { token: X.token });
  check('Z9b orang luar: semua perhentian gugur → ditolak jujur', copyX.status === 400, `status ${copyX.status}`);

  const foreignEdit = await call('PATCH', `/genealogy/me/pilgrimage-plans/${planId}`, { token: B.token, body: { name: 'bajak' } });
  check('Z10 non-pemilik tidak dapat mengubah rute (404 netral)', foreignEdit.status === 404, `status ${foreignEdit.status}`);

  const unshare = await call('POST', `/genealogy/me/pilgrimage-plans/${planId}/share`, { token: A.token, body: { enable: false } });
  check('Z11 cabut token', unshare.status in { 200: 1, 201: 1 } && unshare.body?.shareToken === null, `status ${unshare.status}`);
  const dead = await call('GET', `/genealogy/pilgrimage-plans/shared/${token}`, { token: B.token });
  check('Z11b tautan mati setelah dicabut', dead.status === 404, `status ${dead.status}`);

  const del = await call('DELETE', `/genealogy/me/pilgrimage-plans/${planId}`, { token: A.token });
  check('Z12 hapus rute', del.status === 200, `status ${del.status}`);
})()
  .catch((e) => { console.error('FATAL', e); fail++; failures.push('FATAL'); })
  .finally(async () => {
    console.log(`\n═══ ${pass} PASS, ${fail} FAIL ═══`);
    if (failures.length) console.log('Gagal:', failures.join(', '));
    for (const pid of cleanup.plans) await prisma.pilgrimagePlan.deleteMany({ where: { id: pid } }).catch(() => {});
    for (const a of cleanup.areas) {
      await prisma.cemeteryPlot.deleteMany({ where: { areaId: a } }).catch(() => {});
      await prisma.cemeteryArea.delete({ where: { id: a } }).catch(() => {});
    }
    for (const p of cleanup.persons) {
      await prisma.burial.deleteMany({ where: { personId: p } }).catch(() => {});
      await prisma.parentage.deleteMany({ where: { OR: [{ parentId: p }, { childId: p }] } }).catch(() => {});
      await prisma.person.delete({ where: { id: p } }).catch(() => {});
    }
    for (const u of cleanup.users) await prisma.user.delete({ where: { id: u } }).catch(() => {});
    await prisma.$disconnect();
    process.exit(fail ? 1 : 0);
  });
