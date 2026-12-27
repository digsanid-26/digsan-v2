/**
 * Verifikasi e2e PS-12 — merge/unmerge membawa makam — terhadap API dev :4000.
 *
 *   M1..M3   Merge satu sisi bermakam: makam berpindah ke penyintas, data utuh.
 *   M4..M5   Unmerge: makam kembali ke orang yang dipulihkan.
 *   M6..M7   Kedua sisi bermakam → blocker 409, tidak ada yang berubah.
 *
 * Prasyarat: API dev berjalan (`node dist/main`). Run: node scripts/verify-burial-merge.js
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
  const email = `e2e-bm-${key}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: `BM ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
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

async function mkDeceased(name, stewardId) {
  const p = await prisma.person.create({
    data: { displayName: name, vitalStatus: 'DECEASED', sex: 'UNKNOWN', createdById: stewardId },
  });
  await prisma.personSteward.create({ data: { personId: p.id, userId: stewardId, role: 'PRIMARY' } });
  return p;
}

async function mkBurial(personId, cemeteryName, createdById) {
  return prisma.burial.create({
    data: {
      personId, createdById, placeKind: 'PUBLIC_CEMETERY', cemeteryName,
      latitude: -6.12, longitude: 106.65, locationVisibility: 'PUBLIC',
      epitaph: 'tes', version: 1,
    },
  });
}

const cleanup = { users: [], persons: [] };

(async () => {
  console.log('── setup: pengelola S, dua duplikat almarhum D1/D2');
  const S = await mkUser('s'); cleanup.users.push(S.id);

  // Skenario 1: D1 bermakam, D2 tidak.
  const D1 = await mkDeceased(`Almarhum Dup ${stamp}`, S.id);
  const D2 = await mkDeceased(`Almarhum Dup ${stamp}`, S.id);
  cleanup.persons.push(D1.id, D2.id);
  const b1 = await mkBurial(D1.id, `TPU Merge ${stamp}`, S.id);

  const [lo, hi] = [D1.id, D2.id].sort();
  const cand1 = await prisma.mergeCandidate.create({
    data: { personAId: lo, personBId: hi, score: 0.95, reasons: ['uji e2e'] },
  });

  console.log('\n── M1..M3 merge: makam ikut penyintas');
  const dec = await call('PATCH', `/genealogy/merge-candidates/${cand1.id}`, { token: S.token, body: { approve: true } });
  check('M1 merge terlaksana (satu-satunya pengelola menyetujui)', dec.status === 200 && dec.body?.status === 'MERGED', `status ${dec.status} ${JSON.stringify(dec.body).slice(0, 150)}`);
  const keepId = dec.body?.keepPersonId;

  const bAfter = await prisma.burial.findUnique({ where: { id: b1.id } });
  check('M2 makam berpindah ke penyintas', !!keepId && bAfter?.personId === keepId, `personId ${bAfter?.personId} keep ${keepId}`);

  const getB = await call('GET', `/genealogy/persons/${keepId}/burial`, { token: S.token });
  check('M3 data makam utuh terbaca di penyintas', getB.status === 200 && getB.body.burial?.cemeteryName?.includes('TPU Merge'), JSON.stringify(getB.body).slice(0, 150));

  console.log('\n── M4..M5 unmerge: makam kembali');
  const un = await call('POST', `/genealogy/merge-candidates/${cand1.id}/unmerge`, { token: S.token });
  check('M4 unmerge berhasil', un.status === 200 || un.status === 201, `status ${un.status} ${JSON.stringify(un.body).slice(0, 150)}`);
  const bBack = await prisma.burial.findUnique({ where: { id: b1.id } });
  // Makam harus kembali ke pemilik aslinya D1 — baik karena ia dipulihkan (drop)
  // maupun karena ia memang penyintas yang tak pernah kehilangan makamnya.
  check('M5 makam kembali/tetap di pemilik aslinya (D1)', bBack?.personId === D1.id, `personId ${bBack?.personId} D1 ${D1.id}`);

  console.log('\n── M6..M7 dua makam → blocker');
  const E1 = await mkDeceased(`Almarhum Blok ${stamp}`, S.id);
  const E2 = await mkDeceased(`Almarhum Blok ${stamp}`, S.id);
  cleanup.persons.push(E1.id, E2.id);
  await mkBurial(E1.id, `TPU Satu ${stamp}`, S.id);
  await mkBurial(E2.id, `TPU Dua ${stamp}`, S.id);
  const [lo2, hi2] = [E1.id, E2.id].sort();
  const cand2 = await prisma.mergeCandidate.create({
    data: { personAId: lo2, personBId: hi2, score: 0.95, reasons: ['uji e2e'] },
  });
  const dec2 = await call('PATCH', `/genealogy/merge-candidates/${cand2.id}`, { token: S.token, body: { approve: true } });
  check('M6 merge dua makam ditolak (409 konflik)', dec2.status === 409, `status ${dec2.status} ${JSON.stringify(dec2.body).slice(0, 200)}`);
  const both = await prisma.burial.count({ where: { personId: { in: [E1.id, E2.id] } } });
  const aliveBoth = await prisma.person.count({ where: { id: { in: [E1.id, E2.id] }, mergedIntoId: null } });
  check('M7 tidak ada yang berubah: dua makam tetap, dua orang tetap hidup (data-wise)', both === 2 && aliveBoth === 2, `burials ${both} persons ${aliveBoth}`);

  console.log(`\n═══ ${pass} PASS, ${fail} FAIL ═══`);
  if (fail) console.log('Gagal:', failures.join(', '));

  // bersih-bersih
  const burialIds = (await prisma.burial.findMany({ where: { personId: { in: cleanup.persons } }, select: { id: true } })).map((b) => b.id);
  await prisma.burialRevision.deleteMany({ where: { burialId: { in: burialIds } } });
  await prisma.burialPhoto.deleteMany({ where: { burialId: { in: burialIds } } });
  await prisma.burial.deleteMany({ where: { personId: { in: cleanup.persons } } });
  await prisma.mergeApproval.deleteMany({ where: { candidate: { OR: [{ personAId: { in: cleanup.persons } }, { personBId: { in: cleanup.persons } }] } } });
  await prisma.mergeCandidate.deleteMany({ where: { OR: [{ personAId: { in: cleanup.persons } }, { personBId: { in: cleanup.persons } }] } });
  await prisma.personRevision.deleteMany({ where: { personId: { in: cleanup.persons } } });
  await prisma.personSteward.deleteMany({ where: { personId: { in: cleanup.persons } } });
  await prisma.personName.deleteMany({ where: { personId: { in: cleanup.persons } } });
  await prisma.person.deleteMany({ where: { id: { in: cleanup.persons } } });
  await prisma.user.deleteMany({ where: { id: { in: cleanup.users } } });
  await prisma.$disconnect();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error('FATAL', e); await prisma.$disconnect(); process.exit(2); });
