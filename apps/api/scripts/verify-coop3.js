/**
 * Verifikasi e2e Koperasi KP-08/09 (unit usaha + akad syirkah) terhadap API dev :4000.
 *
 *   U1..U8   Register anak usaha: hanya pengurus mendaftarkan; pengelola harus
 *            anggota aktif; pengelola ganda ditolak; pemberhentian wajib
 *            beralasan; register terbaca anggota biasa; dokumen legal terunggah.
 *   K1..K12  Akad syirkah: hanya pengurus mencatat; penyerta harus anggota
 *            aktif; akad tanpa nilai/tanggal ditolak; jumlah nisbah tidak
 *            pernah melampaui 100%; akad tidak dapat disunting/dihapus (404);
 *            adendum tanpa alasan ditolak; adendum nisbah dijaga pagar 100%;
 *            status bergerak satu arah — terminal tidak dibuka kembali;
 *            jejak audit tercatat.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-coop3.js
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
  const email = `e2e-coop3-${key}-${stamp}@test.local`;
  const r = await prisma.role.findUnique({ where: { name: role } });
  const user = await prisma.user.create({
    data: {
      email, name: `Coop3 ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(),
      birthDate: new Date(Date.UTC(1990, 0, 1)),
      identityVerifiedAt: new Date(),
      phone: `+62857${stamp.slice(-6)}${key.length}${Math.floor(Math.random() * 90 + 10)}`,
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

async function makeAnggota(u) {
  await call('POST', '/coop/apply', { token: u.token, body: { declaredWni: true, roleGroup: 'KONSUMEN' } });
  return prisma.coopMember.findUnique({ where: { userId: u.id } });
}

async function main() {
  // bersihkan residu run sebelumnya — hanya akun uji berpola e2e-coop3
  const stale = await prisma.user.findMany({ where: { email: { startsWith: 'e2e-coop3' } }, select: { id: true } });
  if (stale.length > 0) {
    const sids = stale.map((x) => x.id);
    const smids = (await prisma.coopMember.findMany({ where: { userId: { in: sids } }, select: { id: true } })).map((x) => x.id);
    const parts = await prisma.coopParticipation.findMany({ where: { memberId: { in: smids } }, select: { id: true } });
    await prisma.coopAkadAdendum.deleteMany({ where: { participationId: { in: parts.map((p) => p.id) } } });
    await prisma.coopParticipation.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopUnitManager.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopVote.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopAttendance.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopVeto.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopRole.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopSavingEntry.deleteMany({ where: { memberId: { in: smids } } });
    await prisma.coopMember.deleteMany({ where: { userId: { in: sids } } });
    await prisma.notification.deleteMany({ where: { userId: { in: sids } } });
    await prisma.userRole.deleteMany({ where: { userId: { in: sids } } });
    await prisma.user.deleteMany({ where: { id: { in: sids } } });
    console.log(`(residu ${stale.length} akun uji lama dibersihkan)`);
  }
  // bersihkan unit uji lama
  const staleUnits = await prisma.coopUnit.findMany({ where: { slug: { startsWith: 'unit-uji' } }, select: { id: true } });
  for (const su of staleUnits) {
    const parts = await prisma.coopParticipation.findMany({ where: { unitId: su.id }, select: { id: true } });
    await prisma.coopAkadAdendum.deleteMany({ where: { participationId: { in: parts.map((p) => p.id) } } });
    await prisma.coopParticipation.deleteMany({ where: { unitId: su.id } });
    await prisma.coopUnitManager.deleteMany({ where: { unitId: su.id } });
    await prisma.coopUnit.delete({ where: { id: su.id } });
  }

  const admin = await mkUser('adm', { role: 'admin' });
  if (!admin.token) throw new Error('login admin gagal — API dev tidak berjalan?');
  const inv1 = await mkUser('i1');
  const inv2 = await mkUser('i2');
  const inv3 = await mkUser('i3');
  const outsider = await mkUser('out');

  const members = {};
  for (const [key, u] of Object.entries({ inv1, inv2, inv3 })) {
    members[key] = await makeAnggota(u);
    const ap = await call('POST', `/coop/pengurus/members/${members[key].id}/approve`, { token: admin.token });
    if (ap.status !== 200 && ap.status !== 201) throw new Error(`approve ${key} gagal: ${ap.status}`);
  }

  console.log('\n— U. Register anak usaha —');
  const cuOut = await call('POST', '/coop/pengurus/units', {
    token: inv1.token, body: { name: 'Unit gelap' },
  });
  check('U1 non-pengurus tidak dapat mendaftarkan unit', cuOut.status === 403, `status=${cuOut.status}`);

  const cu = await call('POST', '/coop/pengurus/units', {
    token: admin.token,
    body: { name: 'Unit Uji Kebun Bersama', description: 'Budidaya sayur anggota.' },
  });
  check('U2 pengurus mendaftarkan unit', cu.status === 200 || cu.status === 201, `status=${cu.status} ${JSON.stringify(cu.body).slice(0, 120)}`);
  const unit = cu.body?.data ?? cu.body;

  const cuBad = await call('POST', '/coop/pengurus/units', { token: admin.token, body: { name: 'ab' } });
  check('U3 nama unit terlalu pendek ditolak', cuBad.status === 400, `status=${cuBad.status}`);

  const mgCalon = await call('POST', `/coop/pengurus/units/${unit.id}/managers`, {
    token: admin.token, body: { memberId: 'tidak-ada' },
  });
  check('U4 pengelola non-anggota ditolak', mgCalon.status === 400, `status=${mgCalon.status}`);

  const mg1 = await call('POST', `/coop/pengurus/units/${unit.id}/managers`, {
    token: admin.token, body: { memberId: members.inv1.id, roleNote: 'pengelola harian' },
  });
  check('U5 anggota aktif ditetapkan pengelola', mg1.status === 200 || mg1.status === 201, `status=${mg1.status}`);

  const mgDup = await call('POST', `/coop/pengurus/units/${unit.id}/managers`, {
    token: admin.token, body: { memberId: members.inv1.id },
  });
  check('U6 pengelola ganda ditolak', mgDup.status === 400, `status=${mgDup.status}`);

  // pemberhentian wajib beralasan
  const lu = await call('GET', `/coop/units/${unit.id}`, { token: inv2.token });
  const luBody = lu.body?.data ?? lu.body;
  check('U7 anggota biasa membaca register unit', lu.status === 200 && luBody.managers?.length === 1, `status=${lu.status} keys=${Object.keys(luBody).slice(0, 6)}`);
  const managerRow = luBody.managers?.[0];
  const rmNoNote = await call('POST', `/coop/pengurus/units/${unit.id}/managers/${managerRow.id}/remove`, {
    token: admin.token, body: { note: 'pendek' },
  });
  check('U8 pemberhentian tanpa alasan memadai ditolak', rmNoNote.status === 400, `status=${rmNoNote.status}`);

  console.log('\n— K. Akad penyertaan syirkah —');
  const akOut = await call('POST', `/coop/pengurus/units/${unit.id}/akad`, {
    token: inv1.token,
    body: { memberId: members.inv2.id, amount: 1000000, nisbahPercent: 10, akadDate: '2026-01-15' },
  });
  check('K1 non-pengurus tidak dapat mencatat akad', akOut.status === 403, `status=${akOut.status}`);

  const akNoVal = await call('POST', `/coop/pengurus/units/${unit.id}/akad`, {
    token: admin.token, body: { memberId: members.inv1.id, amount: 0, nisbahPercent: 10, akadDate: '2026-01-15' },
  });
  check('K2 akad tanpa nilai ditolak', akNoVal.status === 400, `status=${akNoVal.status}`);

  const akNoDate = await call('POST', `/coop/pengurus/units/${unit.id}/akad`, {
    token: admin.token, body: { memberId: members.inv1.id, amount: 1000000, nisbahPercent: 10 },
  });
  check('K3 akad tanpa tanggal ditolak', akNoDate.status === 400, `status=${akNoDate.status}`);

  const akNonMember = await call('POST', `/coop/pengurus/units/${unit.id}/akad`, {
    token: admin.token, body: { memberId: 'nonexistent', amount: 1000000, nisbahPercent: 10, akadDate: '2026-01-15' },
  });
  check('K4 penyerta bukan anggota aktif ditolak', akNonMember.status === 400, `status=${akNonMember.status}`);

  const ak1 = await call('POST', `/coop/pengurus/units/${unit.id}/akad`, {
    token: admin.token, body: { memberId: members.inv1.id, amount: 5000000, nisbahPercent: 40, akadDate: '2026-01-15' },
  });
  check('K5 akad pertama tercatat (nisbah 40%)', ak1.status === 200 || ak1.status === 201, `status=${ak1.status} ${JSON.stringify(ak1.body).slice(0, 120)}`);
  const akad1 = ak1.body?.data ?? ak1.body;

  const ak2 = await call('POST', `/coop/pengurus/units/${unit.id}/akad`, {
    token: admin.token, body: { memberId: members.inv2.id, amount: 3000000, nisbahPercent: 35, akadDate: '2026-01-20' },
  });
  check('K6 akad kedua tercatat (jumlah 75%)', ak2.status === 200 || ak2.status === 201, `status=${ak2.status}`);
  const akad2 = ak2.body?.data ?? ak2.body;

  const akOver = await call('POST', `/coop/pengurus/units/${unit.id}/akad`, {
    token: admin.token, body: { memberId: members.inv3.id, amount: 1000000, nisbahPercent: 30, akadDate: '2026-01-25' },
  });
  check('K7 nisbah melampaui 100% ditolak — koperasi tidak membagikan lebih dari yang dihasilkan',
    akOver.status === 400 && /100%/.test(akOver.body?.message ?? ''), `status=${akOver.status} msg=${(akOver.body?.message ?? '').slice(0, 80)}`);

  const akFit = await call('POST', `/coop/pengurus/units/${unit.id}/akad`, {
    token: admin.token, body: { memberId: members.inv3.id, amount: 1000000, nisbahPercent: 25, akadDate: '2026-01-25' },
  });
  check('K8 akad ketiga tepat 100% diterima', akFit.status === 200 || akFit.status === 201, `status=${akFit.status}`);

  // tidak ada endpoint PATCH/DELETE akad — riwayat tidak disunting
  const patch = await call('PATCH', `/coop/pengurus/akad/${akad1.id}`, { token: admin.token, body: { amount: 1 } });
  const del = await call('DELETE', `/coop/pengurus/akad/${akad1.id}`, { token: admin.token });
  check('K9 tidak ada endpoint penyunting/penghapus akad (404)', patch.status === 404 && del.status === 404, `patch=${patch.status} del=${del.status}`);

  // adendum
  const adNoNote = await call('POST', `/coop/pengurus/akad/${akad1.id}/adendum`, {
    token: admin.token, body: { kind: 'NISBAH', note: 'pendek', data: { nisbahPercent: 30 } },
  });
  check('K10 adendum tanpa alasan tertulis memadai ditolak', adNoNote.status === 400, `status=${adNoNote.status}`);

  const note = 'Musyawarah penyerta 1 Februari 2026 menyepakati penyesuaian nisbah.';
  const adBad = await call('POST', `/coop/pengurus/akad/${akad1.id}/adendum`, {
    token: admin.token, body: { kind: 'NISBAH', note, data: { nisbahPercent: 45 } },
  });
  check('K11 adendum nisbah melampaui pagar 100% ditolak (45+35+25=105)', adBad.status === 400, `status=${adBad.status}`);

  const adOk = await call('POST', `/coop/pengurus/akad/${akad1.id}/adendum`, {
    token: admin.token, body: { kind: 'NISBAH', note, data: { nisbahPercent: 35 } },
  });
  check('K12 adendum nisbah sah tercatat (40→35, jumlah tetap ≤100)', adOk.status === 200 || adOk.status === 201, `status=${adOk.status}`);

  // status satu arah
  const close = await call('POST', `/coop/pengurus/akad/${akad2.id}/adendum`, {
    token: admin.token,
    body: { kind: 'STATUS', note: 'Akad berakhir sesuai jangka waktu yang disepakati para pihak.', data: { status: 'BERAKHIR' } },
  });
  check('K13 akad dapat diakhiri lewat adendum status', close.status === 200 || close.status === 201, `status=${close.status}`);

  const reopen = await call('POST', `/coop/pengurus/akad/${akad2.id}/adendum`, {
    token: admin.token,
    body: { kind: 'STATUS', note: 'Mencoba membuka kembali akad yang sudah berakhir.', data: { status: 'AKTIF' } },
  });
  check('K14 status terminal tidak dapat dibuka kembali — riwayat tidak disunting', reopen.status === 400, `status=${reopen.status}`);

  // setelah akad2 berakhir, nisbahnya tidak lagi menghitung — akad baru muat
  const detail = await call('GET', `/coop/units/${unit.id}`, { token: inv1.token });
  const di = detail.body?.data ?? detail.body;
  const aktifCount = (di.participations ?? []).filter((p) => p.status === 'AKTIF').length;
  check('K15 akad berakhir tidak lagi menghitung nisbah terpakai',
    Math.abs((di.nisbahTerpakai ?? 0) - 60) < 0.01 && aktifCount === 2,
    `terpakai=${di.nisbahTerpakai} aktif=${aktifCount}`);

  const ev = await prisma.coopEvent.count({ where: { kind: 'AKAD' } });
  check('K16 jejak audit akad/adendum tercatat', ev >= 4, `count=${ev}`);

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  if (failures.length) console.log('gagal:', failures.join(', '));

  // bersih-bersih
  const sids = [admin, inv1, inv2, inv3, outsider].map((x) => x.id);
  const smids = Object.values(members).map((m) => m.id);
  const parts = await prisma.coopParticipation.findMany({ where: { unitId: unit.id }, select: { id: true } });
  await prisma.coopAkadAdendum.deleteMany({ where: { participationId: { in: parts.map((p) => p.id) } } });
  await prisma.coopParticipation.deleteMany({ where: { unitId: unit.id } });
  await prisma.coopUnitManager.deleteMany({ where: { unitId: unit.id } });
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
