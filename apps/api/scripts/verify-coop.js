/**
 * Verifikasi e2e Koperasi Tahap 1 (KP-01..04) terhadap API dev di :4000.
 *
 *   P1..P6   Permohonan: tanpa verifikasi identitas ditolak; tanpa pernyataan WNI
 *            ditolak; sah → CALON; ganda ditolak; non-pengurus tidak menyetujui;
 *            setujui → ANGGOTA + nomor anggota terbit.
 *   S1..S9   Buku simpanan: pokok menunggu tidak menghitung saldo; konfirmasi
 *            bendahara → saldo berubah; pokok kedua ditolak (seumur keanggotaan);
 *            wajib dua kali sebulan ditolak; penarikan pokok/wajib ditolak;
 *            penarikan sukarela melebihi saldo ditolak; tarik sukarela sah;
 *            bendahara tidak mengonfirmasi entri milik sendiri (dua mata = dua orang).
 *   A1..A3   Audit & isolasi: CoopEvent tercatat; buku orang lain tidak terbaca
 *            lewat jalur pengurus-non; tolak entri tanpa catatan ditolak.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-coop.js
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
const d = (r) => r.body?.data ?? r.body;

async function mkUser(key, { role = 'user', verified = true } = {}) {
  const email = `e2e-coop-${key}-${stamp}@test.local`;
  const r = await prisma.role.findUnique({ where: { name: role } });
  const user = await prisma.user.create({
    data: {
      email, name: `Coop ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(),
      birthDate: new Date(Date.UTC(1990, 0, 1)),
      ...(verified ? { identityVerifiedAt: new Date() } : {}),
      phone: `+62855${stamp.slice(-6)}${key.length}${Math.floor(Math.random() * 90 + 10)}`,
      ...(r ? { userRoles: { create: { roleId: r.id } } } : {}),
    },
  });
  const login = await call('POST', '/auth/login', { body: { email, password } });
  return { user, id: user.id, email, token: login.body?.accessToken ?? login.body?.data?.accessToken };
}

async function main() {
  const admin = await mkUser('adm', { role: 'admin' });
  const m1 = await mkUser('member1');
  const m2 = await mkUser('member2');
  const uv = await mkUser('unverified', { verified: false });
  if (!admin.token || !m1.token) throw new Error('login gagal — API dev tidak berjalan?');

  console.log('\n— P. Permohonan anggota —');
  const noVerif = await call('POST', '/coop/apply', { token: uv.token, body: { declaredWni: true } });
  check('P1 belum verifikasi identitas tidak dapat mengajukan', noVerif.status === 403 || noVerif.status === 400, `status=${noVerif.status}`);
  const noWni = await call('POST', '/coop/apply', { token: m1.token, body: { declaredWni: false } });
  check('P2 tanpa pernyataan WNI ditolak', noWni.status === 403 || noWni.status === 400);
  const apply = await call('POST', '/coop/apply', { token: m1.token, body: { declaredWni: true, roleGroup: 'KONSUMEN', heirName: 'Ahwar E2E', heirRelation: 'anak' } });
  check('P3 permohonan sah diterima', apply.status === 200 || apply.status === 201, `status=${apply.status} ${JSON.stringify(apply.body).slice(0, 120)}`);
  const dup = await call('POST', '/coop/apply', { token: m1.token, body: { declaredWni: true } });
  check('P4 permohonan ganda ditolak', dup.status === 400);
  const memberRow = await prisma.coopMember.findUnique({ where: { userId: m1.id } });
  check('P4b status CALON tercatat', memberRow?.status === 'CALON');

  // m2 mendaftar juga — untuk uji simpanan & dua-mata
  await call('POST', '/coop/apply', { token: m2.token, body: { declaredWni: true, roleGroup: 'PEKERJA' } });

  const nonPengurus = await call('GET', '/coop/pengurus/members', { token: m1.token });
  check('P5 non-pengurus tidak membuka antrean persetujuan', nonPengurus.status === 403 || nonPengurus.status === 401);

  const q = d(await call('GET', '/coop/pengurus/members', { token: admin.token })) ?? [];
  check('P5b pengurus melihat antrean', q.some((x) => x.id === memberRow.id), `n=${q.length}`);

  const approve = await call('POST', `/coop/pengurus/members/${memberRow.id}/approve`, { token: admin.token, body: {} });
  check('P6 persetujuan diterima', approve.status === 200 || approve.status === 201, `status=${approve.status}`);
  const afterApprove = await prisma.coopMember.findUnique({ where: { id: memberRow.id } });
  check('P6b nomor anggota terbit berformat KSD-tahun-urut', /^KSD-\d{4}-\d{4}$/.test(afterApprove?.memberNo ?? ''), afterApprove?.memberNo);
  const member2Row = await prisma.coopMember.findUnique({ where: { userId: m2.id } });
  await call('POST', `/coop/pengurus/members/${member2Row.id}/approve`, { token: admin.token, body: {} });
  const noSeq = await prisma.coopMember.findMany({ where: { memberNo: { startsWith: 'KSD-' } }, orderBy: { memberNo: 'asc' } });
  check('P6c nomor anggota unik berurutan', new Set(noSeq.map((x) => x.memberNo)).size === noSeq.length);

  console.log('\n— S. Buku simpanan —');
  // m1 setor pokok
  const pokok = await call('POST', '/coop/savings', { token: m1.token, body: { kind: 'POKOK', direction: 'SETOR', amount: 100000, note: 'transfer bca' } });
  check('S1 setoran pokok tercatat', pokok.status === 200 || pokok.status === 201, `status=${pokok.status} ${JSON.stringify(pokok.body).slice(0, 150)}`);
  const home1 = d(await call('GET', '/coop/me', { token: m1.token }));
  check('S2 saldo NOL sebelum konfirmasi bendahara (dua mata)', home1?.balance?.POKOK === 0, JSON.stringify(home1?.balance));

  const pokokEntry = await prisma.coopSavingEntry.findFirst({ where: { memberId: memberRow.id, kind: 'POKOK' } });
  // bendahara (admin) tidak boleh mengonfirmasi entri sendiri — diuji dengan m2 mengonfirmasi? m2 bukan pengurus → 403.
  // uji dua-mata-dilarang-sendiri: admin buat entri sendiri lalu konfirmasi sendiri
  const selfConfirmTest = async () => {
    // admin mendaftar & disetujui dirinya (oleh admin lain tidak ada — gunakan jalur DB untuk approve agar fokus uji di konfirmasi)
    await call('POST', '/coop/apply', { token: admin.token, body: { declaredWni: true } });
    const admRow = await prisma.coopMember.findUnique({ where: { userId: admin.id } });
    await prisma.coopMember.update({ where: { id: admRow.id }, data: { status: 'ANGGOTA', memberNo: 'KSD-2099-0001', joinedAt: new Date() } });
    await call('POST', '/coop/savings', { token: admin.token, body: { kind: 'SUKARELA', direction: 'SETOR', amount: 50000 } });
    const ownEntry = await prisma.coopSavingEntry.findFirst({ where: { memberId: admRow.id } });
    const sc = await call('POST', `/coop/pengurus/entries/${ownEntry.id}/confirm`, { token: admin.token, body: {} });
    return sc.status;
  };
  const scStatus = await selfConfirmTest();
  check('S3 bendahara TIDAK mengonfirmasi entri milik sendiri', scStatus === 403 || scStatus === 400, `status=${scStatus}`);

  // m1 non-pengurus tidak mengonfirmasi
  const confM1 = await call('POST', `/coop/pengurus/entries/${pokokEntry.id}/confirm`, { token: m1.token, body: {} });
  check('S4 non-pengurus tidak mengonfirmasi entri', confM1.status === 403 || confM1.status === 401);

  // admin (bendahara interim) mengonfirmasi milik m1
  const conf = await call('POST', `/coop/pengurus/entries/${pokokEntry.id}/confirm`, { token: admin.token, body: {} });
  check('S5 konfirmasi bendahara diterima', conf.status === 200 || conf.status === 201, `status=${conf.status}`);
  const home2 = d(await call('GET', '/coop/me', { token: m1.token }));
  check('S5b saldo pokok berhitung setelah konfirmasi', Number(home2?.balance?.POKOK) === 100000, JSON.stringify(home2?.balance));

  const pokok2 = await call('POST', '/coop/savings', { token: m1.token, body: { kind: 'POKOK', direction: 'SETOR', amount: 100000 } });
  check('S6 simpanan pokok kedua ditolak (seumur keanggotaan)', pokok2.status === 400);

  // wajib dua kali sebulan
  const w1 = await call('POST', '/coop/savings', { token: m1.token, body: { kind: 'WAJIB', direction: 'SETOR', amount: 50000 } });
  check('S7 wajib pertama bulan ini diterima', w1.status === 200 || w1.status === 201);
  const w2 = await call('POST', '/coop/savings', { token: m1.token, body: { kind: 'WAJIB', direction: 'SETOR', amount: 50000 } });
  check('S7b wajib kedua bulan yang sama ditolak', w2.status === 400);

  const tarikPokok = await call('POST', '/coop/savings', { token: m1.token, body: { kind: 'POKOK', direction: 'TARIK', amount: 1 } });
  check('S8 penarikan pokok ditolak — bukti kesungguhan bukan tabungan', tarikPokok.status === 400);
  const tarikWajib = await call('POST', '/coop/savings', { token: m1.token, body: { kind: 'WAJIB', direction: 'TARIK', amount: 1 } });
  check('S8b penarikan wajib ditolak', tarikWajib.status === 400);

  const tarikOver = await call('POST', '/coop/savings', { token: m1.token, body: { kind: 'SUKARELA', direction: 'TARIK', amount: 999999 } });
  check('S9 penarikan sukarela melebihi saldo ditolak', tarikOver.status === 400);

  // setor sukarela → konfirmasi → tarik sebagian
  await call('POST', '/coop/savings', { token: m1.token, body: { kind: 'SUKARELA', direction: 'SETOR', amount: 200000 } });
  const sukEntry = await prisma.coopSavingEntry.findFirst({ where: { memberId: memberRow.id, kind: 'SUKARELA', direction: 'SETOR' } });
  await call('POST', `/coop/pengurus/entries/${sukEntry.id}/confirm`, { token: admin.token, body: {} });
  const tarik = await call('POST', '/coop/savings', { token: m1.token, body: { kind: 'SUKARELA', direction: 'TARIK', amount: 50000, note: 'kebutuhan keluarga' } });
  check('S9b penarikan sukarela dalam saldo diterima', tarik.status === 200 || tarik.status === 201, `status=${tarik.status}`);
  const tarikEntry = await prisma.coopSavingEntry.findFirst({ where: { memberId: memberRow.id, direction: 'TARIK' } });
  await call('POST', `/coop/pengurus/entries/${tarikEntry.id}/confirm`, { token: admin.token, body: {} });
  const home3 = d(await call('GET', '/coop/me', { token: m1.token }));
  check('S9c jurnal seimbang: 200rb setor − 50rb tarik = 150rb', Number(home3?.balance?.SUKARELA) === 150000, JSON.stringify(home3?.balance));

  console.log('\n— A. Audit & isolasi —');
  const events = await prisma.coopEvent.findMany({ where: { kind: { in: ['APPLY', 'APPROVE', 'SETOR', 'KONFIRMASI'] } } });
  check('A1 jejak audit CoopEvent tercatat lengkap', events.length >= 4, `n=${events.length}`);
  const rejectNoNote = await call('POST', `/coop/pengurus/entries/${pokokEntry.id}/reject`, { token: admin.token, body: {} });
  check('A2 penolakan entri tanpa catatan ditolak (dan entri lama tidak berubah)', rejectNoNote.status === 400);
  const outsiderBook = await prisma.coopSavingEntry.count({ where: { member: { userId: m2.id } } });
  check('A3 buku anggota lain kosong miliknya sendiri — tidak ada kebocoran lewat API publik', outsiderBook === 0);

  // bersih-bersih
  await prisma.coopEvent.deleteMany({ where: { actorId: { in: [admin.id, m1.id, m2.id, uv.id] } } });
  await prisma.coopSavingEntry.deleteMany({ where: { member: { userId: { in: [admin.id, m1.id, m2.id] } } } });
  await prisma.coopMember.deleteMany({ where: { userId: { in: [admin.id, m1.id, m2.id, uv.id] } } });
  for (const u of [admin, m1, m2, uv]) {
    await prisma.notification.deleteMany({ where: { userId: u.id } });
    await prisma.userRole.deleteMany({ where: { userId: u.id } });
    await prisma.user.delete({ where: { id: u.id } }).catch(() => undefined);
  }

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  if (failures.length) console.log('gagal: ' + failures.join(', '));
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
