/**
 * Verifikasi e2e Koperasi KP-13 (Pohon Keluarga Usaha) + KP-14 (Panel pengurus) terhadap API dev :4000.
 *
 *   P1..P6   Pohon: struktur lengkap untuk anggota; nominal sensitif HANYA bagi
 *            pengurus/pengawas/admin; anggota biasa tidak menerima nominal;
 *            versi publik tanpa autentikasi, tanpa nominal, tanpa nama orang.
 *   D1..D8   Panel: non-pengurus ditolak; angka cocok dengan kueri manual
 *            (menunggu persetujuan, tunggakan wajib, saldo per jenis, laporan unit);
 *            CSV simpanan & distribusi terunduh dengan baris yang cocok;
 *            CSV meloloskan koma/kutip dalam catatan.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-coop6.js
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

async function call(method, path, { token, body, raw } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) return { status: res.status, text: await res.text(), headers: res.headers };
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json };
}

async function mkUser(key, { role = 'user' } = {}) {
  const email = `e2e-coop6-${key}-${stamp}@test.local`;
  const r = await prisma.role.findUnique({ where: { name: role } });
  const user = await prisma.user.create({
    data: {
      email, name: `Coop6 ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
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

async function setorTerkonfirmasi(memberRow, kind, amount, period = null) {
  return prisma.coopSavingEntry.create({
    data: {
      memberId: memberRow.id, kind, direction: 'SETOR', amount,
      status: 'DIKONFIRMASI', confirmedAt: new Date(), period,
    },
  });
}

async function main() {
  // bersihkan residu
  const stale = await prisma.user.findMany({ where: { email: { startsWith: 'e2e-coop6' } }, select: { id: true } });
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
  const biasa = await mkUser('bi');
  const calon = await mkUser('ca');

  const mBiasa = await makeAnggota(biasa, admin.token);
  // calon dibiarkan CALON — untuk menguji angka menunggu persetujuan
  await call('POST', '/coop/apply', { token: calon.token, body: { declaredWni: true, roleGroup: 'KONSUMEN' } });

  // anggota yang baru bergabung bulan ini memang tidak dianggap menunggak —
  // mundurkan tanggal bergabung agar skenario tunggakan benar-benar teruji
  await prisma.coopMember.update({ where: { id: mBiasa.id }, data: { joinedAt: new Date(Date.UTC(2025, 0, 15)) } });

  // beri biasa simpanan terkonfirmasi: pokok 100rb, wajib bulan lalu 50rb (BUKAN bulan ini → menunggak)
  await setorTerkonfirmasi(mBiasa, 'POKOK', 100000);
  await setorTerkonfirmasi(mBiasa, 'WAJIB', 50000, '2020-01'); // periode lampau — pasti menunggak bulan ini
  await setorTerkonfirmasi(mBiasa, 'SUKARELA', 75000);

  // unit uji dengan penyertaan untuk angka sensitif
  const cu = await call('POST', '/coop/pengurus/units', {
    token: admin.token, body: { name: `Unit Pohon Uji ${stamp}`, description: 'uji e2e pohon' },
  });
  const unit = cu.body?.data ?? cu.body;
  await call('POST', `/coop/pengurus/units/${unit.id}/akad`, {
    token: admin.token, body: { memberId: mBiasa.id, amount: 1500000, nisbahPercent: 50, akadDate: '2026-05-01' },
  });

  console.log('\n— P. Pohon Keluarga Usaha —');
  const pohonAdmin = await call('GET', '/coop/pohon', { token: admin.token });
  const pA = pohonAdmin.body?.data ?? pohonAdmin.body;
  check('P1 pohon terbaca untuk pengurus/admin', pohonAdmin.status === 200 && pA?.kind === 'pusat', `status=${pohonAdmin.status}`);
  check('P2 pengurus/admin menerima nominal sensitif',
    pA?.nominal && typeof pA.nominal.totalSimpanan === 'number',
    `nominal=${JSON.stringify(pA?.nominal)}`);

  const pohonBiasa = await call('GET', '/coop/pohon', { token: biasa.token });
  const pB = pohonBiasa.body?.data ?? pohonBiasa.body;
  check('P3 anggota biasa menerima struktur pohon', pohonBiasa.status === 200 && pB?.kind === 'pusat', `status=${pohonBiasa.status}`);
  check('P4 anggota biasa TIDAK menerima nominal sensitif',
    !pB?.nominal && !JSON.stringify(pB).includes('totalSimpanan'),
    `nominal=${JSON.stringify(pB?.nominal)}`);

  const kids = (pB?.children ?? []).map((c) => c.kind);
  check('P5 struktur memuat pelindung/pengurus/pengawas/grup/unit',
    kids.includes('pelindung') && kids.includes('pengurus') && kids.includes('pengawas') && kids.includes('grup') && kids.includes('unit'),
    `kinds=${kids.join(',')}`);

  // versi publik: tanpa token sama sekali
  const pub = await call('GET', '/public/coop/pohon');
  const pP = pub.body?.data ?? pub.body;
  check('P6 versi publik terbaca tanpa autentikasi', pub.status === 200 && pP?.kind === 'pusat', `status=${pub.status}`);
  const pubStr = JSON.stringify(pP);
  check('P6b versi publik tanpa nominal dan tanpa nama orang',
    !pubStr.includes('totalSimpanan') && !pubStr.includes('Coop6') && !pubStr.includes('nominal'),
    `sample=${pubStr.slice(0, 120)}`);

  console.log('\n— D. Panel pengurus —');
  const dashBiasa = await call('GET', '/coop/pengurus/dashboard', { token: biasa.token });
  check('D1 non-pengurus tidak membaca dasbor', dashBiasa.status === 403, `status=${dashBiasa.status}`);

  const dash = await call('GET', '/coop/pengurus/dashboard', { token: admin.token });
  const d = dash.body?.data ?? dash.body;
  check('D2 dasbor terbaca pengurus', dash.status === 200 && typeof d?.jumlahAnggotaAktif === 'number', `status=${dash.status}`);

  // angka cocok kueri manual — hitung manual dari DB
  const manualCalon = await prisma.coopMember.count({ where: { status: 'CALON' } });
  check('D3 menunggu persetujuan cocok kueri manual', d.menungguPersetujuan === manualCalon,
    `dash=${d.menungguPersetujuan} manual=${manualCalon}`);

  const bulanIni = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  const wajibBulanIni = await prisma.coopSavingEntry.findMany({
    where: { kind: 'WAJIB', status: 'DIKONFIRMASI', period: bulanIni }, select: { memberId: true },
  });
  const sudahSetor = new Set(wajibBulanIni.map((w) => w.memberId));
  const aktif = await prisma.coopMember.findMany({ where: { status: 'ANGGOTA' }, select: { id: true, joinedAt: true } });
  const awalBulan = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const manualTunggak = aktif.filter((m) => !sudahSetor.has(m.id) && (m.joinedAt ?? new Date()) < awalBulan).length;
  check('D4 tunggakan wajib cocok kueri manual', d.tunggakanWajib.count === manualTunggak,
    `dash=${d.tunggakanWajib.count} manual=${manualTunggak}`);
  check('D4b anggota uji yang hanya setor periode lampau tercatat menunggak',
    d.tunggakanWajib.members.some((m) => m.memberId === mBiasa.id),
    `members=${d.tunggakanWajib.members.length}`);

  // saldo manual
  const allEntries = await prisma.coopSavingEntry.findMany({ where: { status: 'DIKONFIRMASI' } });
  const manualSaldo = { POKOK: 0, WAJIB: 0, SUKARELA: 0 };
  for (const e of allEntries) manualSaldo[e.kind] += e.direction === 'SETOR' ? Number(e.amount) : -Number(e.amount);
  check('D5 saldo per jenis cocok kueri manual',
    Math.abs(d.saldoSimpanan.POKOK - manualSaldo.POKOK) < 0.01 &&
    Math.abs(d.saldoSimpanan.WAJIB - manualSaldo.WAJIB) < 0.01 &&
    Math.abs(d.saldoSimpanan.SUKARELA - manualSaldo.SUKARELA) < 0.01,
    `dash=${JSON.stringify(d.saldoSimpanan)} manual=${JSON.stringify(manualSaldo)}`);

  const unitRow = d.perUnit.find((u) => u.id === unit.id);
  check('D6 laporan per unit memuat penyertaan aktif yang cocok',
    unitRow && Math.abs(unitRow.penyertaanAktif - 1500000) < 0.01,
    `penyertaan=${unitRow?.penyertaanAktif}`);

  // CSV: catatan dengan koma+kutip untuk uji escaping
  await prisma.coopSavingEntry.create({
    data: {
      memberId: mBiasa.id, kind: 'SUKARELA', direction: 'SETOR', amount: 1000,
      status: 'DIKONFIRMASI', confirmedAt: new Date(),
      note: 'Setoran "khusus", dengan koma',
    },
  });

  const csvBiasa = await call('GET', '/coop/pengurus/export/savings.csv', { token: biasa.token, raw: true });
  check('D7 non-pengurus tidak mengunduh CSV', csvBiasa.status === 403, `status=${csvBiasa.status}`);

  const csv = await call('GET', '/coop/pengurus/export/savings.csv', { token: admin.token, raw: true });
  check('D8 CSV simpanan terunduh', csv.status === 200 && csv.text.includes('tanggal,nomor_anggota,nama'), `status=${csv.status}`);
  const barisUji = csv.text.split('\n').filter((l) => l.includes('khusus'));
  check('D8b koma dan kutip dalam catatan ter-escape dengan benar',
    barisUji.length === 1 && barisUji[0].includes('"Setoran ""khusus"", dengan koma"'),
    `baris=${barisUji[0]?.slice(-80)}`);
  const jumlahBaris = csv.text.trim().split('\n').length - 1;
  const manualCount = await prisma.coopSavingEntry.count();
  check('D8c jumlah baris CSV cocok kueri manual', jumlahBaris === manualCount,
    `csv=${jumlahBaris} manual=${manualCount}`);

  const csvDist = await call('GET', '/coop/pengurus/export/distributions.csv', { token: admin.token, raw: true });
  check('D9 CSV distribusi terunduh dengan kop yang benar',
    csvDist.status === 200 && csvDist.text.includes('tanggal,nomor_anggota,nama,jenis,periode'),
    `status=${csvDist.status}`);

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  if (failures.length) console.log('gagal:', failures.join(', '));

  // bersih-bersih
  const sids = [admin, biasa, calon].map((x) => x.id);
  const smids = [mBiasa.id];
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
