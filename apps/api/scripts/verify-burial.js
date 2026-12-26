/**
 * Verifikasi e2e Persemayaman PS-01..03 terhadap API dev :4000.
 *
 *   V1..V3   GET awal: pengelola melihat burial null + permission DIRECT; orang hidup ditolak (400);
 *            validasi input (koordinat janggal, epitaf kepanjangan, lintang tanpa bujur).
 *   V4..V8   Tulis langsung (DIRECT): pengelola membuat, revisi tercatat; update tanpa version → 400,
 *            version basi → 409, version benar → 200; anak (kinship PARENT) menulis langsung.
 *   V9..V10  Penyaringan sengketa: isian yang baru saja ditulis pengelola lain dengan nilai berbeda
 *            dibekukan — tidak menimpa, conflicts dilaporkan, tercatat di revisi.
 *   V11..V15 Jalur proposal: cucu (DESCENDANT) menghasilkan proposal, bukan tulisan langsung;
 *            proposal masuk kotak masuk pengelola; disetujui → data teraplikasi; ditolak → tidak;
 *            pengusul tidak dapat memutuskan usulannya sendiri.
 *   V16..V18 Orang luar 403; lokasi PRIVAT tidak bocor ke non-keluarga; QR action cucu ditolak.
 *
 * Prasyarat: API dev berjalan (`node dist/main`). Run: node scripts/verify-burial.js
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
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json?.data !== undefined && json?.timestamp ? json.data : json };
}

async function mkUser(key) {
  const email = `e2e-burial-${key}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: `Burial ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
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

/** Person terhubung akun (untuk aktor) atau tanpa akun (almarhum). */
async function mkPerson({ userId = null, name, vital = 'LIVING', createdById }) {
  return prisma.person.create({
    data: {
      userId, displayName: name, vitalStatus: vital, sex: 'UNKNOWN',
      createdById: createdById ?? userId,
    },
  });
}

async function mkParentage(parentId, childId, byUserId) {
  return prisma.parentage.create({
    data: { parentId, childId, kind: 'BIOLOGICAL', certainty: 'CONFIRMED', status: 'CONFIRMED', proposedById: byUserId },
  });
}

const cleanup = { users: [], persons: [] };

(async () => {
  console.log('── setup: almarhum D, pengelola S, anak C, cucu GC, orang luar O');
  const S = await mkUser('s'); cleanup.users.push(S.id);
  const C = await mkUser('c'); cleanup.users.push(C.id);
  const GC = await mkUser('gc'); cleanup.users.push(GC.id);
  const O = await mkUser('o'); cleanup.users.push(O.id);

  // Almarhum D tanpa akun, dibuat + dikelola S.
  const D = await mkPerson({ name: `Almarhum D ${stamp}`, vital: 'DECEASED', createdById: S.id });
  cleanup.persons.push(D.id);
  await prisma.personSteward.create({ data: { personId: D.id, userId: S.id, role: 'PRIMARY' } });

  // Orang hidup L untuk uji penolakan.
  const L = await mkPerson({ name: `Hidup L ${stamp}`, vital: 'LIVING', createdById: S.id });
  cleanup.persons.push(L.id);
  await prisma.personSteward.create({ data: { personId: L.id, userId: S.id, role: 'PRIMARY' } });

  // Graf: D —anak→ C —anak→ GC. Akun C/GC tertaut ke person-nya.
  const pC = await mkPerson({ userId: C.id, name: `Anak C ${stamp}`, createdById: C.id });
  const pGC = await mkPerson({ userId: GC.id, name: `Cucu GC ${stamp}`, createdById: GC.id });
  const pO = await mkPerson({ userId: O.id, name: `Luar O ${stamp}`, createdById: O.id });
  cleanup.persons.push(pC.id, pGC.id, pO.id);
  await mkParentage(D.id, pC.id, S.id);
  await mkParentage(pC.id, pGC.id, S.id);

  console.log('\n── V1..V3 GET awal & penolakan dasar');
  const g1 = await call('GET', `/genealogy/persons/${D.id}/burial`, { token: S.token });
  check('V1 pengelola membaca: burial null + edit DIRECT', g1.status === 200 && g1.body.burial === null && g1.body.permission?.edit?.decision === 'DIRECT', JSON.stringify(g1.body).slice(0, 200));

  const putLiving = await call('PUT', `/genealogy/persons/${L.id}/burial`, { token: S.token, body: { cemeteryName: 'TPU X' } });
  check('V2 orang hidup ditolak (400)', putLiving.status === 400, `status ${putLiving.status}`);

  const badCoord = await call('PUT', `/genealogy/persons/${D.id}/burial`, { token: S.token, body: { latitude: 91, longitude: 0 } });
  const badEpi = await call('PUT', `/genealogy/persons/${D.id}/burial`, { token: S.token, body: { epitaph: 'x'.repeat(501) } });
  const halfCoord = await call('PUT', `/genealogy/persons/${D.id}/burial`, { token: S.token, body: { latitude: -6.1 } });
  check('V3 validasi: koordinat/epitaf/lintang-tunggal ditolak 400',
    badCoord.status === 400 && badEpi.status === 400 && halfCoord.status === 400,
    `${badCoord.status}/${badEpi.status}/${halfCoord.status}`);

  console.log('\n── V4..V8 tulis langsung (DIRECT)');
  const create = await call('PUT', `/genealogy/persons/${D.id}/burial`, {
    token: S.token,
    body: {
      placeKind: 'PUBLIC_CEMETERY', cemeteryName: `TPU Verification ${stamp}`, block: 'A', plotRow: '3', plotNumber: '12',
      latitude: -6.123456, longitude: 106.654321, accuracyM: 8, directions: 'Gerbang utara, lurus 50 m',
      epitaph: 'Almarhum yang baik', prayerPreset: 'ISLAM', locationVisibility: 'PRIVATE',
      burialDate: '2026-01-10T00:00:00.000Z', burialDatePrecision: 'EXACT',
    },
  });
  check('V4 pengelola membuat data makam', create.status === 200 && create.body.burial?.cemeteryName?.includes('TPU Verification'), JSON.stringify(create.body).slice(0, 200));
  const burial = create.body.burial;
  const rev1 = await prisma.burialRevision.findMany({ where: { burialId: burial?.id ?? 'x' } });
  check('V5 revisi pencatatan awal tercatat (append-only)', rev1.length === 1 && !!rev1[0].fields?.cemeteryName, `${rev1.length}`);

  const noVersion = await call('PUT', `/genealogy/persons/${D.id}/burial`, { token: S.token, body: { block: 'B' } });
  check('V6 update tanpa version → 400', noVersion.status === 400, `${noVersion.status}`);
  const stale = await call('PUT', `/genealogy/persons/${D.id}/burial`, { token: S.token, body: { version: 99, block: 'B' } });
  check('V7 version basi → 409', stale.status === 409, `${stale.status}`);

  // Anak menulis langsung (kinship PARENT → DIRECT).
  const v = (await call('GET', `/genealogy/persons/${D.id}/burial`, { token: C.token })).body.burial.version;
  const byChild = await call('PUT', `/genealogy/persons/${D.id}/burial`, { token: C.token, body: { version: v, address: 'Jl. Kenanga No. 3' } });
  check('V8 anak kandung menulis langsung (DIRECT via kinship)', byChild.status === 200 && byChild.body.burial?.address === 'Jl. Kenanga No. 3', JSON.stringify(byChild.body).slice(0, 200));

  console.log('\n── V9..V10 penyaringan sengketa');
  // Pengelola menulis block B (version sekarang), lalu anak menulis block berbeda — dibekukan.
  const vNow = (await call('GET', `/genealogy/persons/${D.id}/burial`, { token: S.token })).body.burial.version;
  const wSteward = await call('PUT', `/genealogy/persons/${D.id}/burial`, { token: S.token, body: { version: vNow, block: 'B' } });
  const vNow2 = (await call('GET', `/genealogy/persons/${D.id}/burial`, { token: C.token })).body.burial.version;
  const wChild = await call('PUT', `/genealogy/persons/${D.id}/burial`, { token: C.token, body: { version: vNow2, block: 'Z' } });
  check('V9 isian berkonflik dibekukan — tidak menimpa, conflicts dilaporkan',
    wChild.status === 200 && wChild.body.burial?.block === 'B' && !!wChild.body.conflicts?.block,
    JSON.stringify(wChild.body).slice(0, 300));
  const revs = await prisma.burialRevision.findMany({ where: { burialId: burial.id }, orderBy: { createdAt: 'asc' } });
  check('V10 pembekuan tercatat di revisi', revs.some((r) => (r.note ?? '').includes('dibekukan')), '');
  void wSteward;

  console.log('\n── V11..V15 jalur proposal (cucu)');
  const vGC = await call('GET', `/genealogy/persons/${D.id}/burial`, { token: GC.token });
  check('V11 cucu melihat permission PROPOSAL', vGC.body.permission?.edit?.decision === 'PROPOSAL', JSON.stringify(vGC.body.permission));
  const prop = await call('PUT', `/genealogy/persons/${D.id}/burial`, { token: GC.token, body: { epitaph: 'Kakek yang penyayang', note: 'Dari cucu' } });
  check('V12 tulisan cucu menjadi proposal, bukan tulisan langsung', prop.status === 200 && prop.body.proposed === true && !!prop.body.proposalId, JSON.stringify(prop.body).slice(0, 200));
  const afterProp = await prisma.burial.findUnique({ where: { personId: D.id } });
  check('V12b data tidak berubah sebelum disetujui', afterProp.epitaph === 'Almarhum yang baik', afterProp.epitaph);

  const inbox = await call('GET', '/genealogy/burial-proposals?box=incoming', { token: S.token });
  const found = (inbox.body ?? []).find?.((x) => x.id === prop.body.proposalId) ?? (Array.isArray(inbox.body) ? null : undefined);
  check('V13 proposal masuk kotak masuk pengelola', !!found, JSON.stringify(inbox.body).slice(0, 200));

  const selfDecide = await call('PATCH', `/genealogy/burial-proposals/${prop.body.proposalId}`, { token: GC.token, body: { approve: true } });
  check('V14 pengusul tidak dapat memutuskan usulannya sendiri', selfDecide.status === 400 || selfDecide.status === 403, `${selfDecide.status}`);

  const approve = await call('PATCH', `/genealogy/burial-proposals/${prop.body.proposalId}`, { token: S.token, body: { approve: true } });
  check('V15 persetujuan pengelola mengaplikasikan data', approve.status === 200 && approve.body.burial?.epitaph === 'Kakek yang penyayang', JSON.stringify(approve.body).slice(0, 200));

  // Proposal kedua untuk uji penolakan.
  const prop2 = await call('PUT', `/genealogy/persons/${D.id}/burial`, { token: GC.token, body: { block: 'Q' } });
  const reject = await call('PATCH', `/genealogy/burial-proposals/${prop2.body.proposalId}`, { token: S.token, body: { approve: false, note: 'Blok sudah benar' } });
  const afterRej = await prisma.burial.findUnique({ where: { personId: D.id } });
  check('V15b penolakan tidak mengubah data', reject.status === 200 && afterRej.block === 'B', `${reject.status} block=${afterRej.block}`);

  console.log('\n── V16..V18 orang luar & privasi');
  const outWrite = await call('PUT', `/genealogy/persons/${D.id}/burial`, { token: O.token, body: { cemeteryName: 'TPU Bajing' } });
  check('V16 orang luar menulis → 403', outWrite.status === 403, `${outWrite.status}`);

  const outRead = await call('GET', `/genealogy/persons/${D.id}/burial`, { token: O.token });
  check('V17 lokasi PRIVAT tidak bocor ke non-keluarga (koordinat/petunjuk null)',
    outRead.status === 200 && outRead.body.burial?.latitude === null && outRead.body.burial?.directions === null && outRead.body.burial?.locationHidden === true,
    JSON.stringify(outRead.body?.burial ?? {}).slice(0, 250));
  check('V17b identitas makam non-lokasi tetap terbaca', outRead.body.burial?.cemeteryName?.includes('TPU Verification'), '');
  const famRead = await call('GET', `/genealogy/persons/${D.id}/burial`, { token: C.token });
  check('V17c keluarga tetap melihat lokasi lengkap', famRead.body.burial?.latitude !== null && Number(famRead.body.burial?.latitude) !== 0, '');

  check('V18 QR action cucu ditolak (DENY)', vGC.body.permission?.qr?.decision === 'DENY', JSON.stringify(vGC.body.permission?.qr));

  console.log(`\n═══ HASIL: ${pass} PASS, ${fail} FAIL ═══`);
  if (failures.length) console.log('Gagal:', failures.join(', '));

  // bersih-bersih
  console.log('\nmembersihkan data uji…');
  const burials = await prisma.burial.findMany({ where: { personId: { in: cleanup.persons } }, select: { id: true } });
  const bIds = burials.map((b) => b.id);
  await prisma.burialRevision.deleteMany({ where: { burialId: { in: bIds } } });
  await prisma.burialProposal.deleteMany({ where: { personId: { in: cleanup.persons } } });
  await prisma.burial.deleteMany({ where: { personId: { in: cleanup.persons } } });
  await prisma.parentage.deleteMany({ where: { OR: [{ parentId: { in: cleanup.persons } }, { childId: { in: cleanup.persons } }] } });
  await prisma.personSteward.deleteMany({ where: { personId: { in: cleanup.persons } } });
  await prisma.person.deleteMany({ where: { id: { in: cleanup.persons } } });
  await prisma.user.deleteMany({ where: { id: { in: cleanup.users } } });
  await prisma.$disconnect();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => {
  console.error('FATAL', e);
  await prisma.$disconnect();
  process.exit(2);
});
