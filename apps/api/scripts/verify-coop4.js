/**
 * Verifikasi e2e Koperasi KP-10/11 (SHU + distribusi bagi hasil) terhadap API dev :4000.
 *
 *   H1..H10  Mesin SHU: hanya pengurus; pratinjau tidak menulis apa pun; distribusi
 *            tanpa rujukan RAT ditolak; total dibagikan ≤ SHU; satu pembagian per
 *            tahun (kedua ditolak); jasa modal pro-rata simpanan; anggota membaca
 *            bagiannya; konfirmasi hanya oleh penerima sendiri.
 *   D1..D8   Distribusi unit: laporan tanpa catatan/periode ditolak; satu laporan
 *            per periode; penyerta menerima persis nisbahnya (tidak lebih); non-penerima
 *            tidak dapat mengonfirmasi; penerima mengonfirmasi; jejak audit tercatat.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-coop4.js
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
  return { status: res.status, body: json };
}

async function mkUser(key, { role = 'user' } = {}) {
  const email = `e2e-coop4-${key}-${stamp}@test.local`;
  const r = await prisma.role.findUnique({ where: { name: role } });
  const user = await prisma.user.create({
    data: {
      email, name: `Coop4 ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(),
      birthDate: new Date(Date.UTC(1990, 0, 1)),
      identityVerifiedAt: new Date(),
      phone: `+62858${stamp.slice(-6)}${key.length}${Math.floor(Math.random() * 90 + 10)}`,
      ...(r ? { userRoles: { create: { roleId: r.id } } } : {}),
    },
  });
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 4 && login.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  return { user, id: user.id, email, token: login.body?.accessToken ?? login.body?.data?.accessToken };
}

async function makeAnggota(u, adminToken) {
  await call('POST', '/coop/apply', { token: u.token, body: { declaredWni: true, roleGroup: 'KONSUMEN' } });
  const row = await prisma.coopMember.findUnique({ where: { userId: u.id } });
  const ap = await call('POST', `/coop/pengurus/members/${row.id}/approve`, { token: adminToken });
  if (ap.status !== 200 && ap.status !== 201) throw new Error(`approve gagal: ${ap.status}`);
  return row;
}

async function setorTerkonfirmasi(memberRow, kind, amount, adminToken) {
  // catat langsung di DB sebagai entri terkonfirmasi — fokus uji adalah mesin SHU, bukan alur setor
  return prisma.coopSavingEntry.create({
    data: {
      memberId: memberRow.id, kind, direction: 'SETOR', amount,
      status: 'DIKONFIRMASI', confirmedById: adminToken.userId ?? null, confirmedAt: new Date(),
      period: kind === 'WAJIB' ? '2026-06' : null,
    },
  });
}

async function main() {
  // bersihkan residu
  const stale = await prisma.user.findMany({ where: { email: { startsWith: 'e2e-coop4' } }, select: { id: true } });
  if (stale.length > 0) {
    const sids = stale.map((x) => x.id);
    const smids = (await prisma.coopMember.findMany({ where: { userId: { in: sids } }, select: { id: true } })).map((x) => x.id);
    await prisma.coopDistribution.deleteMany({ where: { memberId: { in: smids } } });
    const parts = await prisma.coopParticipation.findMany({ where: { memberId: { in: smids } }, select: { id: true } });
    await prisma.coopAkadAdendum.deleteMany({ where: { participationId: { in: parts.map((p) => p.id) } } });
    await prisma.coopParticipation.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopUnitManager.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopRole.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopSavingEntry.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopMember.deleteMany({ where: { userId: { in: sids } } });
    await prisma.notification.deleteMany({ where: { userId: { in: sids } } });
    await prisma.userRole.deleteMany({ where: { userId: { in: sids } } });
    await prisma.user.deleteMany({ where: { id: { in: sids } } });
    console.log(`(residu ${stale.length} akun uji lama dibersihkan)`);
  }
  // bersihkan run/laporan uji lama
  const staleRuns = await prisma.coopShuRun.findMany({ where: { note: { contains: 'uji e2e' } }, select: { id: true } });
  for (const sr of staleRuns) {
    await prisma.coopDistribution.deleteMany({ where: { shuRunId: sr.id } });
    await prisma.coopShuRun.delete({ where: { id: sr.id } });
  }
  const staleUnits = await prisma.coopUnit.findMany({ where: { slug: { startsWith: 'unit-shu-uji' } }, select: { id: true } });
  for (const su of staleUnits) {
    const reps = await prisma.coopUnitProfitReport.findMany({ where: { unitId: su.id }, select: { id: true } });
    await prisma.coopDistribution.deleteMany({ where: { profitReportId: { in: reps.map((r) => r.id) } } });
    await prisma.coopUnitProfitReport.deleteMany({ where: { unitId: su.id } });
    await prisma.coopParticipation.deleteMany({ where: { unitId: su.id } });
    await prisma.coopUnit.delete({ where: { id: su.id } }).catch(() => undefined);
  }

  const admin = await mkUser('adm', { role: 'admin' });
  if (!admin.token) throw new Error('login admin gagal — API dev tidak berjalan?');
  const a1 = await mkUser('a1');
  const a2 = await mkUser('a2');
  const a3 = await mkUser('a3');

  const m1 = await makeAnggota(a1, admin.token);
  const m2 = await makeAnggota(a2, admin.token);
  const m3 = await makeAnggota(a3, admin.token);

  // pembukuan simpanan: a1 modal besar, a2 modal kecil, a3 tanpa simpanan
  await setorTerkonfirmasi(m1, 'POKOK', 100000, admin.token ? {} : {});
  await setorTerkonfirmasi(m1, 'WAJIB', 2900000, {});
  await setorTerkonfirmasi(m2, 'POKOK', 100000, {});
  await setorTerkonfirmasi(m2, 'WAJIB', 900000, {});
  // a3 sengaja tanpa simpanan — tidak berjasa modal

  const tahunUji = 2044; // tahun buku fiksi agar tidak bertabrakan data nyata

  console.log('\n— H. Mesin SHU —');
  const countBefore = await prisma.coopShuRun.count();
  const pvOut = await call('POST', '/coop/pengurus/shu/preview', {
    token: a1.token, body: { year: tahunUji, totalShu: 10000000 },
  });
  check('H1 non-pengurus tidak dapat membagikan/meninjau SHU', pvOut.status === 403, `status=${pvOut.status}`);

  const pv = await call('POST', '/coop/pengurus/shu/preview', {
    token: admin.token, body: { year: tahunUji, totalShu: 10000000 },
  });
  check('H2 pratinjau berhasil', pv.status === 200 || pv.status === 201, `status=${pv.status} ${JSON.stringify(pv.body).slice(0, 120)}`);
  const pvBody = pv.body?.data ?? pv.body;
  const countAfter = await prisma.coopShuRun.count();
  check('H3 pratinjau tidak menulis apa pun', countAfter === countBefore, `before=${countBefore} after=${countAfter}`);
  check('H4 total dibagikan tidak melebihi SHU', (pvBody.totalDibagikan ?? Infinity) <= 10000000, `dibagikan=${pvBody.totalDibagikan}`);

  // jasa modal pro-rata: a1 (3.000.000) harus menerima ±3x jasa modal a2 (1.000.000)
  const dA1 = (pvBody.distribusi ?? []).find((d) => d.memberId === m1.id);
  const dA2 = (pvBody.distribusi ?? []).find((d) => d.memberId === m2.id);
  const dA3 = (pvBody.distribusi ?? []).find((d) => d.memberId === m3.id);
  check('H5 jasa modal pro-rata simpanan (a1 ±3x a2)',
    dA1 && dA2 && dA2.jasaModal > 0 && Math.abs(dA1.jasaModal / dA2.jasaModal - 3) < 0.3,
    `a1=${dA1?.jasaModal} a2=${dA2?.jasaModal}`);
  check('H5b anggota tanpa jasa tidak menerima SHU', !dA3 || dA3.total === 0, `a3=${dA3?.total}`);

  const distNoNote = await call('POST', '/coop/pengurus/shu/distribute', {
    token: admin.token, body: { year: tahunUji, totalShu: 10000000, note: 'pendek' },
  });
  check('H6 distribusi tanpa rujukan RAT memadai ditolak', distNoNote.status === 400, `status=${distNoNote.status}`);

  const dist = await call('POST', '/coop/pengurus/shu/distribute', {
    token: admin.token,
    body: { year: tahunUji, totalShu: 10000000, note: 'Keputusan RAT tahunan uji e2e — pembagian SHU sesuai rumus AD pasal 22.' },
  });
  check('H7 distribusi SHU tercatat', dist.status === 200 || dist.status === 201, `status=${dist.status} ${JSON.stringify(dist.body).slice(0, 100)}`);

  const distAgain = await call('POST', '/coop/pengurus/shu/distribute', {
    token: admin.token,
    body: { year: tahunUji, totalShu: 10000000, note: 'Mencoba membagi ulang tahun yang sama — tidak boleh bisa.' },
  });
  check('H8 satu pembagian per tahun buku — pembagian ulang ditolak', distAgain.status === 400, `status=${distAgain.status}`);

  // anggota membaca bagiannya
  const myShu = await call('GET', '/coop/shu', { token: a1.token });
  const shuBody = myShu.body?.data ?? myShu.body;
  const runSaya = (shuBody.runs ?? []).find((r) => r.year === tahunUji);
  check('H9 anggota membaca bagian SHU-nya', !!runSaya?.saya && runSaya.saya.amount > 0, `saya=${JSON.stringify(runSaya?.saya)}`);

  // konfirmasi hanya oleh penerima
  const distRow = await prisma.coopDistribution.findFirst({ where: { memberId: m1.id, kind: 'SHU', period: String(tahunUji) } });
  const confOther = await call('POST', `/coop/distributions/${distRow.id}/confirm`, { token: a2.token });
  check('H10 orang lain tidak dapat mengonfirmasi bagian bukan miliknya', confOther.status === 403, `status=${confOther.status}`);
  const confMine = await call('POST', `/coop/distributions/${distRow.id}/confirm`, { token: a1.token });
  check('H10b penerima mengonfirmasi bagiannya sendiri', confMine.status === 200 || confMine.status === 201, `status=${confMine.status}`);

  console.log('\n— D. Distribusi hasil unit —');
  // siapkan unit + akad: a1 40%, a2 35%
  const cu = await call('POST', '/coop/pengurus/units', {
    token: admin.token, body: { name: 'Unit SHU Uji Kebun', description: 'uji e2e' },
  });
  const unit = cu.body?.data ?? cu.body;
  await call('POST', `/coop/pengurus/units/${unit.id}/akad`, {
    token: admin.token, body: { memberId: m1.id, amount: 5000000, nisbahPercent: 40, akadDate: '2026-01-15' },
  });
  await call('POST', `/coop/pengurus/units/${unit.id}/akad`, {
    token: admin.token, body: { memberId: m2.id, amount: 3000000, nisbahPercent: 35, akadDate: '2026-01-20' },
  });

  const repNoNote = await call('POST', `/coop/pengurus/units/${unit.id}/profit-reports`, {
    token: admin.token, body: { period: '2026-Q1', amount: 10000000, note: 'pendek' },
  });
  check('D1 laporan tanpa catatan memadai ditolak', repNoNote.status === 400, `status=${repNoNote.status}`);

  const repBadPeriod = await call('POST', `/coop/pengurus/units/${unit.id}/profit-reports`, {
    token: admin.token, body: { period: 'ngaco', amount: 10000000, note: 'Laporan hasil kebun kuartal pertama setelah biaya.' },
  });
  check('D2 periode ngawur ditolak', repBadPeriod.status === 400, `status=${repBadPeriod.status}`);

  const rep = await call('POST', `/coop/pengurus/units/${unit.id}/profit-reports`, {
    token: admin.token,
    body: { period: '2026-Q1', amount: 10000000, note: 'Laporan hasil kebun kuartal pertama setelah biaya operasional dan cadangan unit.' },
  });
  check('D3 laporan hasil tercatat dan terdistribusi', rep.status === 200 || rep.status === 201, `status=${rep.status} ${JSON.stringify(rep.body).slice(0, 100)}`);

  const repAgain = await call('POST', `/coop/pengurus/units/${unit.id}/profit-reports`, {
    token: admin.token,
    body: { period: '2026-Q1', amount: 5000000, note: 'Mencoba melaporkan ulang periode yang sama — tidak boleh.' },
  });
  check('D4 satu laporan per periode — penimpaan riwayat ditolak', repAgain.status === 400, `status=${repAgain.status}`);

  // penyerta menerima persis nisbahnya — tidak lebih
  const distA1 = await prisma.coopDistribution.findFirst({ where: { memberId: m1.id, kind: 'BAGI_HASIL', period: '2026-Q1' } });
  const distA2 = await prisma.coopDistribution.findFirst({ where: { memberId: m2.id, kind: 'BAGI_HASIL', period: '2026-Q1' } });
  check('D5 penyerta menerima persis nisbahnya — tidak lebih',
    distA1 && Number(distA1.amount) <= 4000000 && Number(distA1.amount) > 3990000 &&
    distA2 && Number(distA2.amount) <= 3500000 && Number(distA2.amount) > 3490000,
    `a1=${distA1?.amount} a2=${distA2?.amount}`);
  const totalDist = Number(distA1.amount) + Number(distA2.amount);
  check('D5b total terdistribusi tidak melebihi hasil', totalDist <= 10000000, `total=${totalDist}`);

  // non-penerima tidak dapat mengonfirmasi
  const confWrong = await call('POST', `/coop/distributions/${distA1.id}/confirm`, { token: a3.token });
  check('D6 non-penerima tidak dapat mengonfirmasi distribusi orang', confWrong.status === 403, `status=${confWrong.status}`);

  const confRight = await call('POST', `/coop/distributions/${distA1.id}/confirm`, { token: a1.token });
  check('D7 penerima mengonfirmasi penerimaannya', confRight.status === 200 || confRight.status === 201, `status=${confRight.status}`);

  // buku distribusi pribadi
  const mine = await call('GET', '/coop/distributions/mine', { token: a2.token });
  const mineBody = mine.body?.data ?? mine.body;
  check('D8 anggota membaca buku distribusinya sendiri',
    Array.isArray(mineBody) && mineBody.some((d) => d.kind === 'BAGI_HASIL' && d.amount > 0),
    `len=${mineBody?.length}`);

  const ev = await prisma.coopEvent.count({ where: { kind: 'SHU' } });
  check('D9 jejak audit SHU/distribusi tercatat', ev >= 3, `count=${ev}`);

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  if (failures.length) console.log('gagal:', failures.join(', '));

  // bersih-bersih
  const sids = [admin, a1, a2, a3].map((x) => x.id);
  const smids = [m1, m2, m3].map((m) => m.id);
  await prisma.coopDistribution.deleteMany({ where: { memberId: { in: smids } } });
  const reps = await prisma.coopUnitProfitReport.findMany({ where: { unitId: unit.id }, select: { id: true } });
  await prisma.coopUnitProfitReport.deleteMany({ where: { id: { in: reps.map((r) => r.id) } } });
  const shuRun = await prisma.coopShuRun.findUnique({ where: { year: tahunUji } });
  if (shuRun) await prisma.coopShuRun.delete({ where: { id: shuRun.id } }).catch(() => undefined);
  await prisma.coopParticipation.deleteMany({ where: { unitId: unit.id } });
  await prisma.coopUnit.delete({ where: { id: unit.id } }).catch(() => undefined);
  await prisma.coopRole.deleteMany({ where: { memberId: { in: smids } } });
  await prisma.coopSavingEntry.deleteMany({ where: { memberId: { in: smids } } });
  await prisma.coopMember.deleteMany({ where: { userId: { in: sids } } });
  await prisma.notification.deleteMany({ where: { userId: { in: sids } } });
  await prisma.userRole.deleteMany({ where: { userId: { in: sids } } });
  await prisma.user.deleteMany({ where: { id: { in: sids } } });

  process.exit(fail > 0 ? 1 : 0);
}

main().catch((e) => { console.error('FATAL', e); process.exit(2); });
