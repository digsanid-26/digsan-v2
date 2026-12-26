/**
 * Verifikasi e2e Koperasi KP-12 (pewarisan) terhadap API dev :4000.
 *
 *   W1..W5   Pencatatan wafat: tanpa catatan memadai ditolak; non-pengurus ditolak;
 *            snapshot hak dibekukan persis (simpanan + akad); anggota menjadi WAFAT;
 *            wafat kedua kali ditolak (status satu arah).
 *   W6..W11  Kelanjutan waris: ahli waris harus anggota aktif dulu; saldo berpindah
 *            utuh (buku pewaris NOL, buku ahli waris menerima persis); penyertaan
 *            lama DIWARISKAN terdokumentasi adendum, penyertaan baru terbit dengan
 *            nilai/nisbah sama; jejak audit tercatat; alur terselesaikan tidak
 *            dapat dibuka kembali.
 *   W12..W13 Pencairan: tanpa catatan lengkap ditolak; buku pewaris kosong; status
 *            DICAIRKAN permanen.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-coop5.js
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
  const email = `e2e-coop5-${key}-${stamp}@test.local`;
  const r = await prisma.role.findUnique({ where: { name: role } });
  const user = await prisma.user.create({
    data: {
      email, name: `Coop5 ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(),
      birthDate: new Date(Date.UTC(1990, 0, 1)),
      identityVerifiedAt: new Date(),
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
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

async function setorTerkonfirmasi(memberRow, kind, amount) {
  return prisma.coopSavingEntry.create({
    data: {
      memberId: memberRow.id, kind, direction: 'SETOR', amount,
      status: 'DIKONFIRMASI', confirmedAt: new Date(),
      period: kind === 'WAJIB' ? '2026-06' : null,
    },
  });
}

async function saldo(memberId) {
  const entries = await prisma.coopSavingEntry.findMany({
    where: { memberId, status: 'DIKONFIRMASI' },
    select: { kind: true, direction: true, amount: true },
  });
  const s = { POKOK: 0, WAJIB: 0, SUKARELA: 0 };
  for (const e of entries) s[e.kind] += e.direction === 'SETOR' ? Number(e.amount) : -Number(e.amount);
  return s;
}

async function main() {
  // bersihkan residu
  const stale = await prisma.user.findMany({ where: { email: { startsWith: 'e2e-coop5' } }, select: { id: true } });
  if (stale.length > 0) {
    const sids = stale.map((x) => x.id);
    const smids = (await prisma.coopMember.findMany({ where: { userId: { in: sids } }, select: { id: true } })).map((x) => x.id);
    await prisma.coopInheritance.deleteMany({ where: { OR: [{ memberId: { in: smids } }, { heirMemberId: { in: smids } }] } });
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

  const admin = await mkUser('adm', { role: 'admin' });
  if (!admin.token) throw new Error('login admin gagal — API dev tidak berjalan?');
  const pewaris = await mkUser('pw');
  const ahli = await mkUser('ah');
  const orang = await mkUser('or');

  const mPewaris = await makeAnggota(pewaris, admin.token);
  const mAhli = await makeAnggota(ahli, admin.token);
  const mOrang = await makeAnggota(orang, admin.token);

  // isi buku pewaris: pokok 100rb, wajib 150rb, sukarela 250rb
  await setorTerkonfirmasi(mPewaris, 'POKOK', 100000);
  await setorTerkonfirmasi(mPewaris, 'WAJIB', 150000);
  await setorTerkonfirmasi(mPewaris, 'SUKARELA', 250000);
  // ahli waris punya simpanan sendiri: pokok 100rb
  await setorTerkonfirmasi(mAhli, 'POKOK', 100000);

  // penyertaan akad pewaris di unit uji: 30%, Rp 2jt
  const cu = await call('POST', '/coop/pengurus/units', {
    token: admin.token, body: { name: `Unit Waris Uji ${stamp}`, description: 'uji e2e warisan' },
  });
  const unit = cu.body?.data ?? cu.body;
  const ak = await call('POST', `/coop/pengurus/units/${unit.id}/akad`, {
    token: admin.token, body: { memberId: mPewaris.id, amount: 2000000, nisbahPercent: 30, akadDate: '2026-03-01' },
  });
  if (ak.status !== 200 && ak.status !== 201) throw new Error(`akad gagal: ${ak.status} ${JSON.stringify(ak.body).slice(0, 200)}`);

  console.log('\n— W. Pencatatan wafat —');
  const noNote = await call('POST', `/coop/pengurus/members/${mPewaris.id}/decease`, {
    token: admin.token, body: { note: 'wafat' },
  });
  check('W1 pencatatan wafat tanpa catatan memadai ditolak', noNote.status === 400, `status=${noNote.status}`);

  const notPengurus = await call('POST', `/coop/pengurus/members/${mPewaris.id}/decease`, {
    token: orang.token, body: { note: 'Wafat tanggal 20 Desember menurut kabar keluarga besar.' },
  });
  check('W2 non-pengurus tidak dapat mencatat wafat', notPengurus.status === 403, `status=${notPengurus.status}`);

  const dec = await call('POST', `/coop/pengurus/members/${mPewaris.id}/decease`, {
    token: admin.token,
    body: {
      note: 'Wafat tanggal 20 Desember 2026 menurut kabar keluarga besar — uji e2e.',
      heirName: 'Ahli Waris Uji', heirRelation: 'anak', heirPhone: '+6281200000001',
    },
  });
  check('W3 wafat tercatat dengan snapshot hak', dec.status === 200 || dec.status === 201, `status=${dec.status} ${JSON.stringify(dec.body).slice(0, 140)}`);
  const decBody = dec.body?.data ?? dec.body;
  check('W3b snapshot persis hak yang dibekukan',
    decBody && Number(decBody.totalSavings) === 500000 && Number(decBody.totalAkad) === 2000000,
    `savings=${decBody?.totalSavings} akad=${decBody?.totalAkad}`);

  const memberNow = await prisma.coopMember.findUnique({ where: { id: mPewaris.id } });
  check('W4 status anggota menjadi WAFAT', memberNow.status === 'WAFAT', `status=${memberNow.status}`);

  const decAgain = await call('POST', `/coop/pengurus/members/${mPewaris.id}/decease`, {
    token: admin.token, body: { note: 'Mencoba mencatat ulang kematian yang sama — tidak boleh.' },
  });
  check('W5 wafat kedua kali ditolak — status satu arah', decAgain.status === 400, `status=${decAgain.status}`);

  console.log('\n— W. Kelanjutan ke ahli waris —');
  const inhId = decBody.id;

  const contBadNote = await call('POST', `/coop/pengurus/inheritances/${inhId}/continue`, {
    token: admin.token, body: { heirMemberId: mAhli.id, note: 'singkat' },
  });
  check('W6 keputusan waris tanpa catatan memadai ditolak', contBadNote.status === 400, `status=${contBadNote.status}`);

  const contSelf = await call('POST', `/coop/pengurus/inheritances/${inhId}/continue`, {
    token: admin.token, body: { heirMemberId: mPewaris.id, note: 'Mencoba mewariskan kepada diri sendiri — mustahil.' },
  });
  check('W7 ahli waris tidak dapat berupa pewaris sendiri', contSelf.status === 400, `status=${contSelf.status}`);

  const cont = await call('POST', `/coop/pengurus/inheritances/${inhId}/continue`, {
    token: admin.token,
    body: { heirMemberId: mAhli.id, note: 'Musyawarah keluarga sepakat hak dilanjutkan ke keanggotaan ahli waris — uji e2e.' },
  });
  check('W8 hak waris dilanjutkan ke keanggotaan ahli waris', cont.status === 200 || cont.status === 201, `status=${cont.status} ${JSON.stringify(cont.body).slice(0, 140)}`);

  // buku pewaris nol, buku ahli waris menerima persis
  const sPewaris = await saldo(mPewaris.id);
  const sAhli = await saldo(mAhli.id);
  check('W9 buku pewaris kosong tanpa sisa',
    sPewaris.POKOK === 0 && sPewaris.WAJIB === 0 && sPewaris.SUKARELA === 0,
    `pokok=${sPewaris.POKOK} wajib=${sPewaris.WAJIB} sukarela=${sPewaris.SUKARELA}`);
  check('W9b buku ahli waris menerima persis hak pewaris',
    sAhli.POKOK === 200000 && sAhli.WAJIB === 150000 && sAhli.SUKARELA === 250000,
    `pokok=${sAhli.POKOK} wajib=${sAhli.WAJIB} sukarela=${sAhli.SUKARELA}`);

  // penyertaan: lama DIWARISKAN + adendum, baru AKTIF untuk ahli waris dengan nilai/nisbah sama
  const partOld = await prisma.coopParticipation.findFirst({ where: { memberId: mPewaris.id, unitId: unit.id } });
  const partNew = await prisma.coopParticipation.findFirst({ where: { memberId: mAhli.id, unitId: unit.id, status: 'AKTIF' } });
  check('W10 penyertaan lama diterminasi DIWARISKAN — bukan disunting',
    partOld && partOld.status === 'DIWARISKAN', `status=${partOld?.status}`);
  check('W10b penyertaan baru ahli waris nilai/nisbah persis sama',
    partNew && Number(partNew.amount) === 2000000 && Number(partNew.nisbahPercent) === 30,
    `amount=${partNew?.amount} nisbah=${partNew?.nisbahPercent}`);
  const adendumWaris = await prisma.coopAkadAdendum.findFirst({ where: { participationId: partOld.id, kind: 'STATUS' } });
  check('W10c perpindahan terdokumentasi adendum bercatatan', !!adendumWaris && adendumWaris.note.length > 10, `note=${adendumWaris?.note?.slice(0, 40)}`);

  const contAgain = await call('POST', `/coop/pengurus/inheritances/${inhId}/continue`, {
    token: admin.token,
    body: { heirMemberId: mOrang.id, note: 'Mencoba membuka kembali warisan yang sudah terselesaikan.' },
  });
  check('W11 waris terselesaikan tidak dapat dibuka kembali', contAgain.status === 400, `status=${contAgain.status}`);

  const evWaris = await prisma.coopEvent.count({ where: { kind: 'WARIS' } });
  check('W11b jejak audit waris tercatat', evWaris >= 2, `count=${evWaris}`);

  console.log('\n— W. Pencairan —');
  // skenario kedua: orang ketiga wafat, haknya dicairkan di luar aplikasi
  await setorTerkonfirmasi(mOrang, 'SUKARELA', 300000);
  const dec2 = await call('POST', `/coop/pengurus/members/${mOrang.id}/decease`, {
    token: admin.token, body: { note: 'Wafat menurut kabar keluarga — skenario pencairan uji e2e.' },
  });
  const inh2 = (dec2.body?.data ?? dec2.body)?.id;

  const payBad = await call('POST', `/coop/pengurus/inheritances/${inh2}/payout`, {
    token: admin.token, body: { note: 'terlalu singkat' },
  });
  check('W12 pencairan tanpa catatan lengkap ditolak', payBad.status === 400, `status=${payBad.status}`);

  const pay = await call('POST', `/coop/pengurus/inheritances/${inh2}/payout`, {
    token: admin.token,
    body: { note: 'Diserahkan tunai kepada istri almarhum di hadapan pengurus dan dua saksi keluarga — uji e2e.' },
  });
  check('W12b pencairan tercatat', pay.status === 200 || pay.status === 201, `status=${pay.status}`);

  const sOrang = await saldo(mOrang.id);
  check('W13 buku pewaris kosong setelah pencairan', sOrang.SUKARELA === 0, `sukarela=${sOrang.SUKARELA}`);

  const payAgain = await call('POST', `/coop/pengurus/inheritances/${inh2}/payout`, {
    token: admin.token, body: { note: 'Mencoba mencairkan kedua kali hak yang sama — tidak boleh.' },
  });
  check('W13b pencairan kedua ditolak — tidak ada hak yang cair dua kali', payAgain.status === 400, `status=${payAgain.status}`);

  // daftar waris terbaca pengurus
  const list = await call('GET', '/coop/pengurus/inheritances', { token: admin.token });
  const listBody = list.body?.data ?? list.body;
  check('W14 register waris terbaca utuh',
    Array.isArray(listBody) && listBody.some((r) => r.status === 'DILANJUTKAN') && listBody.some((r) => r.status === 'DICAIRKAN'),
    `len=${listBody?.length}`);

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  if (failures.length) console.log('gagal:', failures.join(', '));

  // bersih-bersih
  const sids = [admin, pewaris, ahli, orang].map((x) => x.id);
  const smids = [mPewaris, mAhli, mOrang].map((m) => m.id);
  await prisma.coopInheritance.deleteMany({ where: { OR: [{ memberId: { in: smids } }, { heirMemberId: { in: smids } }] } });
  const parts = await prisma.coopParticipation.findMany({ where: { unitId: unit.id }, select: { id: true } });
  await prisma.coopAkadAdendum.deleteMany({ where: { participationId: { in: parts.map((p) => p.id) } } });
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
