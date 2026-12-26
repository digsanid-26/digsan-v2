/**
 * Verifikasi e2e Market Tahap 1 (MK-01..06) terhadap API dev di :4000.
 *
 *   A. Kategori & validasi — terlarang ditolak, pasangan mode/objek, field wajib.
 *   B. LINGKARAN — tawaran BESAR terlihat saudara kandung (2 langkah) dengan
 *      label hubungan; orang luar TIDAK melihat (pencarian maupun akses langsung).
 *   C. Alur JUAL lengkap — ajukan → setujui → serialNo terbit → HP terbuka →
 *      serah-terima SATU pihak tidak menyelesaikan → dua pihak → SELESAI →
 *      bukti kesepakatan berisi snapshot.
 *   D. Alur BERI — cepat sampai selesai; ucapan terima kasih.
 *   E. Alur PINJAM — serah → BERLANGSUNG; kembali dua pihak → SELESAI.
 *   F. Revisi syarat — harus disetujui pihak lawan, bukan pengusul.
 *   G. Isolasi — orang luar tidak bisa menanggapi; kesepakatan ganda ditolak;
 *      HP tersembunyi sebelum DISEPAKATI.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-market.js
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

async function mkUser(name, phoneVerified = true) {
  const email = `e2e-mk-${name}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(),
      // suite market menguji market, bukan verifikasi — semua pemain dianggap
      // terverifikasi (gerbang MK-13 diuji terpisah di verify-mb05.js)
      identityVerifiedAt: new Date(),
      phone: `+628${stamp.slice(-8)}${name.length}${Math.floor(Math.random() * 9)}`,
      ...(phoneVerified ? { phoneVerified: new Date() } : {}),
    },
  });
  const login = await call('POST', '/auth/login', { body: { email, password } });
  return { user, email, token: login.body?.accessToken ?? login.body?.data?.accessToken };
}

async function main() {
  // tiga aktor: A pemilik, B saudara kandung (2 langkah), C orang luar
  const A = await mkUser('Pemilik');
  const B = await mkUser('Saudara');
  const C = await mkUser('OrangLuar');
  if (!A.token || !B.token || !C.token) { console.error('login gagal — API dev berjalan?'); process.exit(1); }

  // rajut kekerabatan: A dan B berbagi satu orang tua (placeholder) → saudara kandung, 2 langkah
  const personA = await prisma.person.create({ data: { userId: A.user.id, displayName: 'Pemilik', sex: 'MALE', createdById: A.user.id } });
  const personB = await prisma.person.create({ data: { userId: B.user.id, displayName: 'Saudara', sex: 'FEMALE', createdById: B.user.id } });
  const parent = await prisma.person.create({ data: { displayName: 'Ayah Uji', sex: 'MALE', isPlaceholder: true, createdById: A.user.id } });
  await prisma.parentage.create({ data: { parentId: parent.id, childId: personA.id, kind: 'BIOLOGICAL', proposedById: A.user.id } });
  await prisma.parentage.create({ data: { parentId: parent.id, childId: personB.id, kind: 'BIOLOGICAL', proposedById: B.user.id } });

  const cleanup = { users: [A.user.id, B.user.id, C.user.id], persons: [personA.id, personB.id, parent.id], listings: [] };

  try {
    // ── A. Kategori & validasi ──
    console.log('\n-- A. Kategori & validasi --');
    const cats = d(await call('GET', '/market/categories', { token: A.token })) ?? [];
    check('A1 kategori tersedia', cats.length >= 10, `got ${cats.length}`);
    const forbidden = cats.find((c) => c.forbidden);
    check('A2 ada kategori terlarang terdaftar', !!forbidden);
    const normalCat = cats.find((c) => !c.forbidden);

    const badCat = await call('POST', '/market/listings', {
      token: A.token,
      body: { mode: 'JUAL', title: 'Barang terlarang uji', categoryId: forbidden?.id, price: 1000 },
    });
    check('A3 kategori terlarang ditolak', badCat.status === 403, `got ${badCat.status}`);

    const noPrice = await call('POST', '/market/listings', {
      token: A.token, body: { mode: 'JUAL', title: 'Tanpa harga' },
    });
    check('A4 JUAL tanpa harga ditolak', noPrice.status === 400, `got ${noPrice.status}`);

    const tenagaJual = await call('POST', '/market/listings', {
      token: A.token, body: { mode: 'JUAL', objectKind: 'TENAGA', title: 'Jual tenaga', price: 1000 },
    });
    check('A5 TENAGA pada JUAL ditolak (arah ke Kerja)', tenagaJual.status === 400);

    const knNoDepth = await call('POST', '/market/listings', {
      token: A.token, body: { mode: 'BERI', title: 'Baju lungsuran', circle: 'KERABAT_N' },
    });
    check('A6 KERABAT_N tanpa kedalaman ditolak', knNoDepth.status === 400);

    // ── B. Lingkaran kepercayaan ──
    console.log('\n-- B. Lingkaran kepercayaan --');
    const mk = await call('POST', '/market/listings', {
      token: A.token,
      body: { mode: 'JUAL', title: 'Sepeda anak bekas baik', description: 'lungsuran', price: 150000, circle: 'BESAR', categoryId: normalCat?.id },
    });
    check('B1 tawaran terpasang', mk.status === 201 || mk.status === 200, `got ${mk.status}`);
    const listing = d(mk);
    cleanup.listings.push(listing.id);

    const pub = await call('POST', '/market/listings', {
      token: A.token,
      body: { mode: 'BERI', title: 'Buku cerita anak', circle: 'PUBLIK' },
    });
    const pubListing = d(pub);
    cleanup.listings.push(pubListing.id);

    const searchB = d(await call('GET', '/market/listings', { token: B.token }));
    check('B2 saudara melihat tawaran BESAR di pencarian', searchB.items.some((x) => x.id === listing.id));
    check('B3 label hubungan tampil (saudara)', !!searchB.items.find((x) => x.id === listing.id)?.relationLabel,
      JSON.stringify(searchB.items.find((x) => x.id === listing.id)?.relationLabel));

    const searchC = d(await call('GET', '/market/listings', { token: C.token }));
    check('B4 orang luar TIDAK melihat tawaran BESAR', !searchC.items.some((x) => x.id === listing.id));
    check('B5 orang luar melihat tawaran PUBLIK', searchC.items.some((x) => x.id === pubListing.id));

    const detailB = await call('GET', `/market/listings/${listing.id}`, { token: B.token });
    check('B6 saudara membaca detail + label hubungan', detailB.status === 200 && !!d(detailB).relationLabel);
    const detailC = await call('GET', `/market/listings/${listing.id}`, { token: C.token });
    check('B7 orang luar 404 akses langsung (keberadaan tidak bocor)', detailC.status === 404, `got ${detailC.status}`);

    // ── C. Alur JUAL lengkap ──
    console.log('\n-- C. Alur JUAL --');
    const outsiderPropose = await call('POST', `/market/listings/${listing.id}/deals`, { token: C.token, body: {} });
    check('C1 orang luar tidak bisa menanggapi (404)', outsiderPropose.status === 404, `got ${outsiderPropose.status}`);

    const prop = await call('POST', `/market/listings/${listing.id}/deals`, { token: B.token, body: { offeredPrice: 120000 } });
    check('C2 saudara mengajukan', prop.status === 201 || prop.status === 200, `got ${prop.status} ${JSON.stringify(prop.body).slice(0, 100)}`);
    const deal = d(prop);

    const dup = await call('POST', `/market/listings/${listing.id}/deals`, { token: B.token, body: {} });
    check('C3 pengajuan ganda ditolak', dup.status === 409, `got ${dup.status}`);

    const dealB = d(await call('GET', `/market/deals/${deal.id}`, { token: B.token }));
    check('C4 HP tersembunyi saat DIAJUKAN', dealB.otherParty.phone === null);

    const acceptByRequester = await call('POST', `/market/deals/${deal.id}/accept`, { token: B.token });
    check('C5 penawar tidak bisa menyetujui sendiri', acceptByRequester.status === 400, `got ${acceptByRequester.status}`);

    const accept = await call('POST', `/market/deals/${deal.id}/accept`, { token: A.token });
    check('C6 pemilik menyetujui → DISEPAKATI', d(accept).status === 'DISEPAKATI', JSON.stringify(d(accept)).slice(0, 100));
    check('C7 nomor unik bukti terbit', !!d(accept).serialNo, d(accept).serialNo);

    const dealOpen = d(await call('GET', `/market/deals/${deal.id}`, { token: B.token }));
    check('C8 HP terbuka setelah DISEPAKATI', !!dealOpen.otherParty.phone);

    // serah-terima: satu pihak dulu
    const h1 = await call('POST', `/market/deals/${deal.id}/handover/SERAH`, { token: A.token, body: { note: 'diserahkan di rumah' } });
    check('C9 konfirmasi satu pihak TIDAK menyelesaikan', d(h1).menungguPihakLain === true && d(h1).dealStatus === 'DISEPAKATI');
    const midDeal = d(await call('GET', `/market/deals/${deal.id}`, { token: B.token }));
    check('C10 status tetap DISEPAKATI di tengah', midDeal.status === 'DISEPAKATI');

    // JUAL berharga kini wajib lunas tercatat sebelum SELESAI — alur lengkapnya
    // diuji di blok L; di sini cukup lunas tunai yang dicatat penjual
    await call('POST', `/market/deals/${deal.id}/payment/confirm`, { token: A.token, body: { note: 'tunai' } });
    const h2 = await call('POST', `/market/deals/${deal.id}/handover/SERAH`, { token: B.token, body: {} });
    check('C11 dua pihak → SELESAI (JUAL langsung)', d(h2).dealStatus === 'SELESAI', JSON.stringify(d(h2)).slice(0, 120));

    const listingAfter = d(await call('GET', `/market/listings/${listing.id}`, { token: A.token }));
    check('C12 tawaran ikut SELESAI', listingAfter.status === 'SELESAI');

    const cert = d(await call('GET', `/market/deals/${deal.id}/certificate`, { token: B.token }));
    check('C13 bukti berisi nomor + pihak + nilai', !!cert.serialNo && !!cert.pihakPemilik && !!cert.pihakPenawar && Number(cert.nilaiDisepakati) === 120000,
      JSON.stringify({ s: cert.serialNo, n: cert.nilaiDisepakati }));
    check('C14 bukti memuat riwayat serah-terima dua pihak',
      cert.riwayatSerahTerima.some((h) => h.konfirmasiPemilik && h.konfirmasiPenawar));
    check('C15 bukti menegaskan bukan instrumen pembayaran', (cert.catatan ?? '').includes('bukan instrumen pembayaran'));

    const certOutsider = await call('GET', `/market/deals/${deal.id}/certificate`, { token: C.token });
    check('C16 bukti tidak bocor ke orang luar', certOutsider.status === 404, `got ${certOutsider.status}`);

    // ── D. Alur BERI + terima kasih ──
    console.log('\n-- D. Alur BERI & ucapan terima kasih --');
    const beriDeal = d(await call('POST', `/market/listings/${pubListing.id}/deals`, { token: C.token, body: {} }));
    check('D1 orang luar boleh menanggapi tawaran PUBLIK', !!beriDeal?.id);
    await call('POST', `/market/deals/${beriDeal.id}/accept`, { token: A.token });
    await call('POST', `/market/deals/${beriDeal.id}/handover/SERAH`, { token: A.token, body: {} });
    const beriDone = d(await call('POST', `/market/deals/${beriDeal.id}/handover/SERAH`, { token: C.token, body: {} }));
    check('D2 BERI selesai dua pihak', beriDone.dealStatus === 'SELESAI');

    const early = await call('POST', `/market/listings`, { token: A.token, body: { mode: 'BERI', title: 'Panci bekas', circle: 'PUBLIK' } });
    const earlyListing = d(early);
    cleanup.listings.push(earlyListing.id);
    const earlyDeal = d(await call('POST', `/market/listings/${earlyListing.id}/deals`, { token: C.token, body: {} }));
    const earlyThanks = await call('POST', `/market/deals/${earlyDeal.id}/thanks`, { token: C.token, body: { message: 'terima kasih' } });
    check('D3 thanks sebelum SELESAI ditolak', earlyThanks.status === 400, `got ${earlyThanks.status}`);

    const thanks = await call('POST', `/market/deals/${beriDeal.id}/thanks`, { token: C.token, body: { message: 'Matur nuwun, bukunya bermanfaat', isPublic: true } });
    check('D4 thanks setelah SELESAI diterima', thanks.status === 201 || thanks.status === 200, `got ${thanks.status}`);
    const thanksDup = await call('POST', `/market/deals/${beriDeal.id}/thanks`, { token: C.token, body: { message: 'lagi' } });
    check('D5 thanks ganda ditolak', thanksDup.status === 409);
    // bersihkan kesepakatan berjalan agar tidak mengganggu
    await call('POST', `/market/deals/${earlyDeal.id}/cancel`, { token: C.token });

    // ── E. Alur PINJAM — BERLANGSUNG & pengembalian ──
    console.log('\n-- E. Alur PINJAM --');
    const pj = await call('POST', '/market/listings', {
      token: A.token, body: { mode: 'PINJAM', title: 'Bor listrik', circle: 'PUBLIK' },
    });
    const pjListing = d(pj);
    cleanup.listings.push(pjListing.id);
    const pjDeal = d(await call('POST', `/market/listings/${pjListing.id}/deals`, { token: C.token, body: { dueAt: '2026-01-10' } }));
    await call('POST', `/market/deals/${pjDeal.id}/accept`, { token: A.token });
    await call('POST', `/market/deals/${pjDeal.id}/handover/SERAH`, { token: A.token, body: {} });
    const pjSerah = d(await call('POST', `/market/deals/${pjDeal.id}/handover/SERAH`, { token: C.token, body: {} }));
    check('E1 PINJAM serah → BERLANGSUNG (bukan selesai)', pjSerah.dealStatus === 'BERLANGSUNG', pjSerah.dealStatus);

    const cancelMid = await call('POST', `/market/deals/${pjDeal.id}/cancel`, { token: A.token });
    check('E2 selama BERLANGSUNG tidak bisa batal sepihak', cancelMid.status === 400, `got ${cancelMid.status}`);

    await call('POST', `/market/deals/${pjDeal.id}/handover/KEMBALI`, { token: C.token, body: {} });
    const pjMid = d(await call('GET', `/market/deals/${pjDeal.id}`, { token: A.token }));
    check('E3 kembali satu pihak belum selesai', pjMid.status === 'BERLANGSUNG');
    const pjDone = d(await call('POST', `/market/deals/${pjDeal.id}/handover/KEMBALI`, { token: A.token, body: {} }));
    check('E4 kembali dua pihak → SELESAI', pjDone.dealStatus === 'SELESAI');

    // ── F. Revisi syarat ──
    console.log('\n-- F. Revisi syarat --');
    const rv = await call('POST', '/market/listings', {
      token: A.token, body: { mode: 'JUAL', title: 'Kursi kayu', price: 200000, circle: 'PUBLIK' },
    });
    const rvListing = d(rv);
    cleanup.listings.push(rvListing.id);
    const rvDeal = d(await call('POST', `/market/listings/${rvListing.id}/deals`, { token: C.token, body: {} }));
    await call('POST', `/market/deals/${rvDeal.id}/accept`, { token: A.token });

    const rev = await call('POST', `/market/deals/${rvDeal.id}/revisions`, { token: C.token, body: { agreedPrice: 180000 } });
    check('F1 revisi diusulkan', rev.status === 201 || rev.status === 200, `got ${rev.status}`);

    const selfAccept = await call('POST', `/market/deals/${rvDeal.id}/revisions/accept`, { token: C.token });
    check('F2 pengusul TIDAK bisa menyetujui revisinya sendiri', selfAccept.status === 400, `got ${selfAccept.status}`);

    const dupRev = await call('POST', `/market/deals/${rvDeal.id}/revisions`, { token: A.token, body: { agreedPrice: 190000 } });
    check('F3 revisi bertumpuk ditolak', dupRev.status === 409, `got ${dupRev.status}`);

    const accRev = await call('POST', `/market/deals/${rvDeal.id}/revisions/accept`, { token: A.token });
    check('F4 pihak lawan menyetujui revisi', accRev.status === 200 || accRev.status === 201, `got ${accRev.status}`);
    const rvAfter = d(await call('GET', `/market/deals/${rvDeal.id}`, { token: A.token }));
    check('F5 nilai berubah sesuai revisi', Number(rvAfter.agreedPrice) === 180000, String(rvAfter.agreedPrice));
    check('F6 riwayat revisi tercatat', rvAfter.revisions.length >= 2);

    // ── G. Isolasi tambahan ──
    console.log('\n-- G. Isolasi --');
    const noAuth = await call('GET', '/market/listings');
    check('G1 tanpa login ditolak', noAuth.status === 401, `got ${noAuth.status}`);
    const otherDeal = await call('GET', `/market/deals/${rvDeal.id}`, { token: B.token });
    check('G2 pihak ketiga tidak membaca kesepakatan orang', otherDeal.status === 404, `got ${otherDeal.status}`);
    const strangerHandover = await call('POST', `/market/deals/${rvDeal.id}/handover/SERAH`, { token: B.token, body: {} });
    check('G3 pihak ketiga tidak bisa konfirmasi serah-terima', strangerHandover.status === 403, `got ${strangerHandover.status}`);

    // ── H. TUKAR atomik (MK-08) ──
    console.log('\n-- H. TUKAR atomik --');
    const tkA = d(await call('POST', '/market/listings', {
      token: A.token, body: { mode: 'TUKAR', title: 'Gitar akustik', circle: 'PUBLIK' },
    }));
    cleanup.listings.push(tkA.id);
    const tkC = d(await call('POST', '/market/listings', {
      token: C.token, body: { mode: 'TUKAR', title: 'Keyboard yamaha', circle: 'PUBLIK' },
    }));
    cleanup.listings.push(tkC.id);

    const noSwap = await call('POST', `/market/listings/${tkA.id}/deals`, { token: C.token, body: {} });
    check('H1 TUKAR tanpa tawaran imbalan ditolak', noSwap.status === 400, `got ${noSwap.status}`);

    const wrongOwner = await call('POST', `/market/listings/${tkA.id}/deals`, { token: C.token, body: { swapListingId: tkA.id } });
    check('H2 imbalan bukan milik penawar ditolak', wrongOwner.status === 400, `got ${wrongOwner.status}`);

    const tkDeal = d(await call('POST', `/market/listings/${tkA.id}/deals`, { token: C.token, body: { swapListingId: tkC.id } }));
    check('H3 TUKAR dengan imbalan sah diterima', !!tkDeal?.id, JSON.stringify(tkDeal).slice(0, 80));
    await call('POST', `/market/deals/${tkDeal.id}/accept`, { token: A.token });
    await call('POST', `/market/deals/${tkDeal.id}/handover/SERAH`, { token: A.token, body: {} });
    const tkDone = d(await call('POST', `/market/deals/${tkDeal.id}/handover/SERAH`, { token: C.token, body: {} }));
    check('H4 TUKAR selesai dua pihak', tkDone.dealStatus === 'SELESAI');
    const tkListingA = d(await call('GET', `/market/listings/${tkA.id}`, { token: A.token }));
    const tkListingC = d(await call('GET', `/market/listings/${tkC.id}`, { token: C.token }));
    check('H5 KEDUA tawaran tutup bersamaan (atomik)', tkListingA.status === 'SELESAI' && tkListingC.status === 'SELESAI',
      `A=${tkListingA.status} C=${tkListingC.status}`);

    // ── I. Musyawarah (MK-12) ──
    console.log('\n-- I. Musyawarah --');
    const msL = d(await call('POST', '/market/listings', {
      token: A.token, body: { mode: 'PINJAM', title: 'Tangga lipat', circle: 'PUBLIK' },
    }));
    cleanup.listings.push(msL.id);
    const msDeal = d(await call('POST', `/market/listings/${msL.id}/deals`, { token: C.token, body: {} }));
    await call('POST', `/market/deals/${msDeal.id}/accept`, { token: A.token });
    await call('POST', `/market/deals/${msDeal.id}/handover/SERAH`, { token: A.token, body: {} });
    await call('POST', `/market/deals/${msDeal.id}/handover/SERAH`, { token: C.token, body: {} });

    const medSelf = await call('POST', `/market/deals/${msDeal.id}/mediation`, { token: C.token, body: { mediatorId: C.user.id } });
    check('I1 penengah tidak boleh pihak sendiri', medSelf.status === 400, `got ${medSelf.status}`);

    const med = await call('POST', `/market/deals/${msDeal.id}/mediation`, { token: C.token, body: { mediatorId: B.user.id, note: 'tangga kembali patah' } });
    check('I2 musyawarah dibuka dengan penengah keluarga', med.status === 201 || med.status === 200, `got ${med.status}`);
    const msMid = d(await call('GET', `/market/deals/${msDeal.id}`, { token: C.token }));
    check('I3 status MUSYAWARAH', msMid.status === 'MUSYAWARAH');

    // penengah membaca lewat jalur mediator
    const medView = await call('GET', `/market/deals/${msDeal.id}/as-mediator`, { token: B.token });
    check('I4 penengah dapat membaca kesepakatan', medView.status === 200, `got ${medView.status}`);
    const medViewWrong = await call('GET', `/market/deals/${msDeal.id}/as-mediator`, { token: C.token });
    check('I5 pihak bersengketa BUKAN penengah', medViewWrong.status === 404, `got ${medViewWrong.status}`);

    await call('POST', `/market/deals/${msDeal.id}/mediation/notes`, { token: B.token, body: { text: 'dengar pendapat kedua pihak' } });
    await call('POST', `/market/deals/${msDeal.id}/mediation/notes`, { token: C.token, body: { text: 'penjelasan peminjam' } });
    // orang keempat yang tidak terlibat sama sekali tidak bisa mencatat
    const D = await mkUser('Penonton');
    cleanup.users.push(D.user.id);
    const noteOutsider = await call('POST', `/market/deals/${msDeal.id}/mediation/notes`, { token: D.token, body: { text: 'ikut campur' } });
    check('I6 orang luar tidak bisa mencatat musyawarah', noteOutsider.status === 403, `got ${noteOutsider.status}`);

    const closeByParty = await call('POST', `/market/deals/${msDeal.id}/mediation/close`, { token: C.token, body: { outcome: 'SELESAI', resolution: 'x' } });
    check('I7 pihak bersengketa tidak bisa menutup musyawarah', closeByParty.status === 403, `got ${closeByParty.status}`);

    const closeNoRes = await call('POST', `/market/deals/${msDeal.id}/mediation/close`, { token: B.token, body: { outcome: 'SELESAI', resolution: '' } });
    check('I8 penutupan tanpa hasil tertulis ditolak', closeNoRes.status === 400, `got ${closeNoRes.status}`);

    const closeMed = await call('POST', `/market/deals/${msDeal.id}/mediation/close`, { token: B.token, body: { outcome: 'SELESAI', resolution: 'sepakat: peminjam mengganti kunci tangga, pemilik menerima' } });
    check('I9 penengah menutup → SELESAI', d(closeMed).status === 'SELESAI', JSON.stringify(d(closeMed)));
    const msFinal = d(await call('GET', `/market/deals/${msDeal.id}`, { token: A.token }));
    check('I10 riwayat musyawarah tercatat di kesepakatan', !!msFinal.mediation?.resolution, (msFinal.mediation?.resolution ?? '').slice(0, 30));

    // ── J. FamilyLedger (MK-10) ──
    console.log('\n-- J. Catatan pinjaman keluarga --');
    const bunga = await call('POST', '/market/ledger', {
      token: A.token, body: { otherUserId: B.user.id, iAm: 'creditor', amount: 100000, interestRate: 5 },
    });
    check('J1 bunga ditolak secara eksplisit', bunga.status === 400, `got ${bunga.status}`);

    const led = d(await call('POST', '/market/ledger', {
      token: A.token, body: { otherUserId: B.user.id, iAm: 'creditor', amount: 250000, note: 'buat obat', dueAt: '2026-01-15' },
    }));
    check('J2 catatan dibuat', !!led?.id, JSON.stringify(led).slice(0, 60));

    const ledOutsider = await call('GET', `/market/ledger/${led.id}`, { token: C.token });
    check('J3 pihak ketiga (termasuk siapa pun) tidak membaca catatan orang', ledOutsider.status === 404, `got ${ledOutsider.status}`);

    const earlySettle = await call('POST', `/market/ledger/${led.id}/settle`, { token: A.token });
    check('J4 lunasi sebelum konfirmasi ditolak', earlySettle.status === 400, `got ${earlySettle.status}`);

    const conf = await call('POST', `/market/ledger/${led.id}/confirm`, { token: B.token });
    check('J5 debitur mengonfirmasi', d(conf).status === 'DIKONFIRMASI', JSON.stringify(d(conf)).slice(0, 80));

    const debtorSettle = d(await call('POST', `/market/ledger/${led.id}/settle`, { token: B.token }));
    check('J6 debitur mengklaim bayar → menunggu kreditur', debtorSettle.menungguKreditur === true, JSON.stringify(debtorSettle).slice(0, 80));
    const stillOpen = d(await call('GET', `/market/ledger/${led.id}`, { token: A.token }));
    check('J7 status tetap berjalan sampai kreditur yakin', stillOpen.status === 'DIKONFIRMASI');

    const settle = d(await call('POST', `/market/ledger/${led.id}/settle`, { token: A.token }));
    check('J8 kreditur menandai LUNAS', settle.status === 'LUNAS');

    // catatan kedua untuk pengingat santun
    const led2 = d(await call('POST', '/market/ledger', {
      token: A.token, body: { otherUserId: B.user.id, iAm: 'creditor', amount: 75000 },
    }));
    await call('POST', `/market/ledger/${led2.id}/confirm`, { token: B.token });
    const remByDebtor = await call('POST', `/market/ledger/${led2.id}/remind`, { token: B.token });
    check('J9 debitur tidak bisa mengingatkan dirinya', remByDebtor.status === 403, `got ${remByDebtor.status}`);
    const rem = await call('POST', `/market/ledger/${led2.id}/remind`, { token: A.token });
    check('J10 kreditur mengirim pengingat santun', rem.status === 200 || rem.status === 201, `got ${rem.status}`);
    const remDup = await call('POST', `/market/ledger/${led2.id}/remind`, { token: A.token });
    check('J11 cooldown pengingat — tidak mendesak', remDup.status === 409, `got ${remDup.status}`);

    // ── K. Reputasi fakta + pengingat deal ──
    console.log('\n-- K. Reputasi & pengingat --');
    const rep = d(await call('GET', `/market/users/${C.user.id}/reputation`, { token: A.token }));
    check('K1 reputasi berupa fakta: kesepakatan selesai dihitung', rep.kesepakatanSelesai >= 2, JSON.stringify(rep));
    check('K2 reputasi memuat ucapan terima kasih, tanpa bintang', typeof rep.ucapanTerimaKasih === 'number' && !('rating' in rep) && !('stars' in rep));

    // ── L. Pembayaran manual tercatat (rekening/QRIS) ──
    console.log('\n-- L. Pembayaran manual --');

    // L1: metode BANK tidak lengkap ditolak
    const badBank = await call('POST', '/market/payment-methods', { token: A.token, body: { kind: 'BANK', bankName: 'BSI', accountNumber: '123456' } });
    check('L1 BANK tanpa pemilik rekening ditolak', badBank.status === 400, `got ${badBank.status}`);

    // L2: metode BANK lengkap diterima
    const bank = d(await call('POST', '/market/payment-methods', {
      token: A.token, body: { kind: 'BANK', bankName: 'BSI', accountNumber: '7123456789', accountHolder: 'Ahmad Keluarga', label: 'Utama' },
    }));
    check('L2 BANK lengkap diterima', !!bank?.id, JSON.stringify(bank).slice(0, 60));

    // L3: metode orang lain tidak terlihat di daftar saya
    const mineC = d(await call('GET', '/market/payment-methods', { token: C.token })) ?? [];
    check('L3 daftar metode privat per pengguna', !mineC.some((m) => m.id === bank.id));

    // kesepakatan JUAL berharga untuk alur pembayaran
    const payL = d(await call('POST', '/market/listings', {
      token: A.token, body: { mode: 'JUAL', title: 'Sepeda anak', price: 350000, circle: 'PUBLIK' },
    }));
    cleanup.listings.push(payL.id);
    const payDeal = d(await call('POST', `/market/listings/${payL.id}/deals`, { token: C.token, body: { price: 350000 } }));

    // L4: pembayaran ditolak sebelum DISEPAKATI
    const earlyPay = await call('POST', `/market/deals/${payDeal.id}/payment`, { token: C.token, body: {} });
    check('L4 pembayaran sebelum disepakati ditolak', earlyPay.status === 400, `got ${earlyPay.status}`);

    await call('POST', `/market/deals/${payDeal.id}/accept`, { token: A.token });

    // L5: metode penerima baru terlihat setelah sepakat
    const detC = d(await call('GET', `/market/deals/${payDeal.id}`, { token: C.token }));
    check('L5 metode rekening penerima tampil setelah disepakati', Array.isArray(detC.paymentMethods) && detC.paymentMethods.some((m) => m.id === bank.id), JSON.stringify(detC.paymentMethods ?? []).slice(0, 60));
    check('L5b rails: manual default selama gateway absen', detC.rails?.defaultRail === 'MANUAL' && detC.rails?.gateway === false, JSON.stringify(detC.rails ?? {}));

    // L6: pembeli menandai sudah membayar
    const mark = await call('POST', `/market/deals/${payDeal.id}/payment`, { token: C.token, body: { methodId: bank.id, note: 'transfer 14:00' } });
    check('L6 pembeli menandai sudah membayar', mark.status === 200 || mark.status === 201, `got ${mark.status}`);

    // L7: pembeli TIDAK bisa mengonfirmasi sendiri
    const selfConfirm = await call('POST', `/market/deals/${payDeal.id}/payment/confirm`, { token: C.token, body: {} });
    check('L7 pembeli tidak bisa mengonfirmasi pembayarannya sendiri', selfConfirm.status === 403, `got ${selfConfirm.status}`);

    // L8: serah-terima SELESAI terpagar sebelum pembayaran dikonfirmasi
    await call('POST', `/market/deals/${payDeal.id}/handover/SERAH`, { token: A.token, body: {} });
    const blockedFinish = await call('POST', `/market/deals/${payDeal.id}/handover/SERAH`, { token: C.token, body: {} });
    check('L8 penyelesaian terpagar: pembayaran belum dikonfirmasi', blockedFinish.status === 400, `got ${blockedFinish.status}`);

    // L9: penjual menolak (dana belum masuk) → pembeli menandai ulang
    const rej = await call('POST', `/market/deals/${payDeal.id}/payment/reject`, { token: A.token, body: { reason: 'mutasi belum masuk' } });
    check('L9 penerima menolak pembayaran', rej.status === 200 || rej.status === 201, `got ${rej.status}`);
    const remark = await call('POST', `/market/deals/${payDeal.id}/payment`, { token: C.token, body: { methodId: bank.id } });
    check('L10 pembeli menandai ulang setelah ditolak', remark.status === 200 || remark.status === 201, `got ${remark.status}`);

    // L11: penjual mengonfirmasi → serah-terima bisa selesai
    const payConf = await call('POST', `/market/deals/${payDeal.id}/payment/confirm`, { token: A.token, body: {} });
    check('L11 penerima mengonfirmasi pembayaran', (payConf.status === 200 || payConf.status === 201) && d(payConf).status === 'DIKONFIRMASI', `got ${payConf.status}`);
    const finish = d(await call('POST', `/market/deals/${payDeal.id}/handover/SERAH`, { token: C.token, body: {} }));
    check('L12 kesepakatan selesai setelah lunas tercatat', finish.dealStatus === 'SELESAI', JSON.stringify(finish).slice(0, 80));

    // L13: pembayaran tidak bocor ke orang luar
    const outPay = await call('GET', `/market/deals/${payDeal.id}`, { token: B.token });
    check('L13 pihak ketiga tidak membaca kesepakatan (termasuk pembayaran)', outPay.status === 404, `got ${outPay.status}`);

    // L14: jalur tunai — penjual mencatat lunas langsung
    const cashL = d(await call('POST', '/market/listings', {
      token: A.token, body: { mode: 'JUAL', title: 'Buku ensiklopedia', price: 50000, circle: 'PUBLIK' },
    }));
    cleanup.listings.push(cashL.id);
    const cashDeal = d(await call('POST', `/market/listings/${cashL.id}/deals`, { token: C.token, body: { price: 50000 } }));
    await call('POST', `/market/deals/${cashDeal.id}/accept`, { token: A.token });
    const cashConf = await call('POST', `/market/deals/${cashDeal.id}/payment/confirm`, { token: A.token, body: { note: 'tunai saat serah' } });
    check('L14 penjual mencatat lunas tunai langsung', (cashConf.status === 200 || cashConf.status === 201) && d(cashConf).methodKind === 'TUNAI', `got ${cashConf.status}`);
  } finally {
    // bersih-bersih
    await prisma.marketPaymentMethod.deleteMany({ where: { userId: { in: cleanup.users } } }).catch(() => {});
    await prisma.marketMediation.deleteMany({ where: { deal: { listingId: { in: cleanup.listings } } } }).catch(() => {});
    await prisma.familyLedger.deleteMany({ where: { OR: [{ creditorId: { in: cleanup.users } }, { debtorId: { in: cleanup.users } }] } }).catch(() => {});
    await prisma.notification.deleteMany({ where: { userId: { in: cleanup.users } } }).catch(() => {});
    await prisma.marketThanks.deleteMany({ where: { OR: [{ fromId: { in: cleanup.users } }, { toId: { in: cleanup.users } }] } }).catch(() => {});
    await prisma.marketHandover.deleteMany({ where: { deal: { listingId: { in: cleanup.listings } } } }).catch(() => {});
    await prisma.marketDealRevision.deleteMany({ where: { deal: { listingId: { in: cleanup.listings } } } }).catch(() => {});
    await prisma.marketDeal.deleteMany({ where: { listingId: { in: cleanup.listings } } }).catch(() => {});
    await prisma.marketPhoto.deleteMany({ where: { listingId: { in: cleanup.listings } } }).catch(() => {});
    await prisma.marketListing.deleteMany({ where: { id: { in: cleanup.listings } } }).catch(() => {});
    await prisma.graphAssertion.deleteMany({ where: { userId: { in: cleanup.users } } }).catch(() => {});
    await prisma.parentage.deleteMany({ where: { OR: [{ parentId: { in: cleanup.persons } }, { childId: { in: cleanup.persons } }] } }).catch(() => {});
    await prisma.person.deleteMany({ where: { id: { in: cleanup.persons } } }).catch(() => {});
    await prisma.userRole.deleteMany({ where: { userId: { in: cleanup.users } } }).catch(() => {});
    await prisma.refreshToken.deleteMany({ where: { userId: { in: cleanup.users } } }).catch(() => {});
    await prisma.session.deleteMany({ where: { userId: { in: cleanup.users } } }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: cleanup.users } } }).catch(() => {});
  }

  console.log(`\n=== ${pass} PASS, ${fail} FAIL ===`);
  if (failures.length) console.log('gagal:', failures.join(', '));
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
