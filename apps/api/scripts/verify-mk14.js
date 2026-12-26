/**
 * Verifikasi e2e MK-14 (moderasi Market) terhadap API dev di :4000.
 *
 *   R1..R6   Pelaporan: sah diterima; duplikat/laporan sendiri/alasan aneh ditolak.
 *   Q1..Q4   Antrean admin: non-admin ditolak; tinjauan wajib catatan;
 *            laporan tidak terbukti → tawaran tetap tampil.
 *   F1..F7   Pembekuan: langsung hilang dari pencarian (DoD ≤ 1 menit — diuji
 *            serta-merta); laporan lain ikut terselesaikan; pelapor & pemilik
 *            dinotifikasi; pulih → tampil lagi.
 *   S1..S5   Penangguhan akun: semua tawaran hilang dari pasar meski statusnya
 *            AKTIF; admin tidak bisa ditangguhkan; pulih → tampil lagi.
 *   K1..K3   Kategori: tambah + tandai terlarang; kategori terlarang ditolak server.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-mk14.js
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

async function mkUser(key, role = 'user') {
  const email = `e2e-mk14-${key}-${stamp}@test.local`;
  const r = await prisma.role.findUnique({ where: { name: role } });
  const user = await prisma.user.create({
    data: {
      email, name: `MK14 ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(), identityVerifiedAt: new Date(),
      phone: `+62814${stamp.slice(-6)}${key.length}${Math.floor(Math.random() * 90 + 10)}`,
      phoneVerified: new Date(),
      ...(r ? { userRoles: { create: { roleId: r.id } } } : {}),
    },
  });
  const login = await call('POST', '/auth/login', { body: { email, password } });
  return { user, id: user.id, email, token: login.body?.accessToken ?? login.body?.data?.accessToken };
}

async function main() {
  const admin = await mkUser('admin', 'admin');
  const owner = await mkUser('owner');
  const pelapor = await mkUser('pelapor');
  const pelapor2 = await mkUser('pelapor2');
  if (!admin.token || !owner.token) throw new Error('login gagal — API dev tidak berjalan?');

  const cat = await prisma.marketCategory.findFirst({ where: { forbidden: false } });

  // tawaran PUBLIK milik owner — terlihat semua orang
  const mk = await call('POST', '/market/listings', {
    token: owner.token,
    body: { mode: 'JUAL', objectKind: 'BARANG', title: `Sepatu e2e ${stamp}`, price: 50000, categoryId: cat?.id, circle: 'PUBLIK' },
  });
  const listingId = d(mk)?.id;
  if (!listingId) throw new Error('gagal memasang tawaran: ' + JSON.stringify(mk.body).slice(0, 200));
  const visibleInSearch = async (token, text) => {
    const s = d(await call('GET', `/market/listings?text=${encodeURIComponent(text)}`, { token }));
    return (s?.items ?? []).some((x) => x.id === listingId);
  };
  const title = `Sepatu e2e ${stamp}`;

  console.log('\n— R. Pelaporan —');
  const self = await call('POST', `/market/listings/${listingId}/report`, { token: owner.token, body: { reason: 'SPAM' } });
  check('R1 laporan tawaran sendiri ditolak', self.status === 400);
  const badReason = await call('POST', `/market/listings/${listingId}/report`, { token: pelapor.token, body: { reason: 'CEMBURU' } });
  check('R2 alasan tidak dikenal ditolak', badReason.status === 400);
  const r1 = await call('POST', `/market/listings/${listingId}/report`, { token: pelapor.token, body: { reason: 'TERLARANG', note: 'sepertinya barang selundupan' } });
  check('R3 laporan sah diterima', r1.status === 200 || r1.status === 201, `status=${r1.status}`);
  const dup = await call('POST', `/market/listings/${listingId}/report`, { token: pelapor.token, body: { reason: 'SPAM' } });
  check('R4 laporan ganda orang yang sama ditolak', dup.status === 400);
  const r2 = await call('POST', `/market/listings/${listingId}/report`, { token: pelapor2.token, body: { reason: 'PENIPUAN', note: 'harga tidak masuk akal' } });
  check('R5 pelapor lain boleh melaporkan tawaran sama', r2.status === 200 || r2.status === 201);
  check('R6 selama ditinjau tawaran TETAP tampil (laporan bukan sensor)', await visibleInSearch(pelapor.token, title));

  const rep1 = await prisma.marketReport.findFirst({ where: { listingId, reporterId: pelapor.id } });
  const rep2 = await prisma.marketReport.findFirst({ where: { listingId, reporterId: pelapor2.id } });

  console.log('\n— Q. Antrean & tinjauan —');
  const qUser = await call('GET', '/admin/market/reports', { token: pelapor.token });
  check('Q1 non-admin tidak membuka antrean', qUser.status === 403 || qUser.status === 401);
  const q = d(await call('GET', '/admin/market/reports', { token: admin.token })) ?? [];
  const inQ = q.find((x) => x.id === rep1.id);
  check('Q2 laporan tampil di antrean admin', !!inQ);
  check('Q2b konteks jumlah laporan sejenis tersedia', inQ?.reportsOnSameListing === 2, `got ${inQ?.reportsOnSameListing}`);
  const noNote = await call('POST', `/admin/market/reports/${rep1.id}/dismiss`, { token: admin.token, body: {} });
  check('Q3 tinjauan tanpa catatan ditolak', noNote.status === 400);

  // tolak laporan pertama — tawaran tetap tampil
  const dismiss = await call('POST', `/admin/market/reports/${rep1.id}/dismiss`, { token: admin.token, body: { note: 'foto dan deskripsi wajar, tidak ada bukti selundupan' } });
  check('Q4 laporan tidak terbukti ditolak dengan catatan', dismiss.status === 200 || dismiss.status === 201);
  check('Q4b tawaran tetap tampil setelah laporan ditolak', await visibleInSearch(pelapor.token, title));
  const rep1After = await prisma.marketReport.findUnique({ where: { id: rep1.id } });
  check('Q4c status laporan DITOLAK tercatat', rep1After?.status === 'DITOLAK');

  console.log('\n— F. Pembekuan —');
  const freeze = await call('POST', `/admin/market/reports/${rep2.id}/freeze`, { token: admin.token, body: { note: 'harga jauh di bawah wajar — diverifikasi dulu demi keamanan keluarga' } });
  check('F1 tawaran dibekukan lewat laporan', freeze.status === 200 || freeze.status === 201);
  const frozenListing = await prisma.marketListing.findUnique({ where: { id: listingId } });
  check('F2 status tawaran DIBEKUKAN', frozenListing?.status === 'DIBEKUKAN');
  const gone = !(await visibleInSearch(pelapor.token, title));
  check('F3 DoD: tawaran beku HILANG dari pencarian serta-merta', gone);
  const rep2After = await prisma.marketReport.findUnique({ where: { id: rep2.id } });
  check('F4 laporan penuntun berstatus DITINDAK', rep2After?.status === 'DITINDAK');
  const ownerNotif = await prisma.notification.findFirst({ where: { userId: owner.id }, orderBy: { createdAt: 'desc' } });
  check('F5 pemilik dinotifikasi pembekuan + alasan', /dibekukan/i.test(ownerNotif?.title ?? ''));
  const reporterNotif = await prisma.notification.findFirst({ where: { userId: pelapor2.id }, orderBy: { createdAt: 'desc' } });
  check('F6 pelapor dinotifikasi hasil tinjauan', /ditindaklanjuti|ditinjau/i.test(reporterNotif?.title ?? ''));

  // pulihkan
  const unfreeze = await call('POST', `/admin/market/listings/${listingId}/unfreeze`, { token: admin.token, body: {} });
  check('F7 pemulihan diterima', unfreeze.status === 200 || unfreeze.status === 201);
  check('F7b tawaran tampil lagi setelah dipulihkan', await visibleInSearch(pelapor.token, title));

  console.log('\n— S. Penangguhan akun —');
  // tawaran kedua milik owner — tetap AKTIF saat akun ditangguhkan
  const mk2 = await call('POST', '/market/listings', {
    token: owner.token,
    body: { mode: 'JUAL', objectKind: 'BARANG', title: `Topi e2e ${stamp}`, price: 30000, categoryId: cat?.id, circle: 'PUBLIK' },
  });
  const listing2 = d(mk2)?.id;
  const noNoteS = await call('POST', `/admin/market/users/${owner.id}/suspend`, { token: owner.token.replace(/./, 'x'), body: { note: 'x' } });
  check('S0 token rusak tidak bisa menangguhkan', noNoteS.status === 401);
  const susNoNote = await call('POST', `/admin/market/users/${owner.id}/suspend`, { token: admin.token, body: {} });
  check('S1 penangguhan tanpa catatan ditolak', susNoNote.status === 400);
  const susAdmin = await call('POST', `/admin/market/users/${admin.id}/suspend`, { token: admin.token, body: { note: 'uji' } });
  check('S2 akun admin tidak dapat ditangguhkan lewat alat ini', susAdmin.status === 403 || susAdmin.status === 400);
  const sus = await call('POST', `/admin/market/users/${owner.id}/suspend`, { token: admin.token, body: { note: 'uji penangguhan e2e' } });
  check('S3 penangguhan dengan catatan diterima', sus.status === 200 || sus.status === 201);
  const s2 = d(await call('GET', `/market/listings?text=${encodeURIComponent('Topi e2e ' + stamp)}`, { token: pelapor.token }));
  const hidden = !(s2?.items ?? []).some((x) => x.id === listing2);
  const l2state = await prisma.marketListing.findUnique({ where: { id: listing2 } });
  check('S4 SEMUA tawaran akun ditangguhkan hilang dari pasar meski statusnya AKTIF', hidden && l2state?.status === 'AKTIF');
  const unsus = await call('POST', `/admin/market/users/${owner.id}/unsuspend`, { token: admin.token, body: {} });
  check('S5 pemulihan akun diterima', unsus.status === 200 || unsus.status === 201);
  const s3 = d(await call('GET', `/market/listings?text=${encodeURIComponent('Topi e2e ' + stamp)}`, { token: pelapor.token }));
  check('S5b tawaran tampil lagi setelah akun pulih', (s3?.items ?? []).some((x) => x.id === listing2));

  console.log('\n— K. Kategori —');
  const newCat = await call('POST', '/admin/market/categories', { token: admin.token, body: { name: `Uji Kategori ${stamp}`, forbidden: false } });
  check('K1 kategori baru ditambahkan', newCat.status === 200 || newCat.status === 201);
  const catId = d(newCat)?.id;
  const tog = await call('PATCH', `/admin/market/categories/${catId}`, { token: admin.token, body: { forbidden: true } });
  check('K2 kategori ditandai terlarang', (tog.status === 200) && d(tog)?.forbidden === true);
  const useForbidden = await call('POST', '/market/listings', {
    token: owner.token,
    body: { mode: 'BERI', objectKind: 'BARANG', title: 'uji kategori terlarang', categoryId: catId, circle: 'BESAR' },
  });
  check('K3 memasang di kategori terlarang ditolak server', useForbidden.status === 403 || useForbidden.status === 400);

  // bersih-bersih
  await prisma.marketReport.deleteMany({ where: { listingId: { in: [listingId, listing2].filter(Boolean) } } });
  await prisma.marketListing.deleteMany({ where: { ownerId: owner.id } });
  if (catId) await prisma.marketCategory.delete({ where: { id: catId } }).catch(() => undefined);
  for (const u of [admin, owner, pelapor, pelapor2]) {
    await prisma.notification.deleteMany({ where: { userId: u.id } });
    await prisma.userRole.deleteMany({ where: { userId: u.id } });
    await prisma.user.delete({ where: { id: u.id } }).catch(() => undefined);
  }

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  if (failures.length) console.log('gagal: ' + failures.join(', '));
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
