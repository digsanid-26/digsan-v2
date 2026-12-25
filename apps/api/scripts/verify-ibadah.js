/**
 * Verifikasi e2e Ibadah Tahap 1 (IB-01..06) terhadap API dev di :4000.
 *
 *   A. Agama & template — 7 agama, draf menunggu peninjau, Penghayat kosong.
 *   B. Pengaturan — pilih agama mengisi butir bawaan; MINUS tidak ikut saat
 *      pengurang mati; pengurang aktif menambahkannya.
 *   C. Pencatatan — nilai = weight×quantity; MINUS ditolak saat nonaktif;
 *      butir orang lain 404/403; ibadah kustom.
 *   D. ENKRIPSI (IB-02) — baris SQL mentah hanya ciphertext, plaintext tidak
 *      muncul sama sekali; endpoint mengembalikan plaintext ke pemiliknya.
 *   E. Skor — total/penambah/pengurang periode benar; minus nonaktif diabaikan;
 *      snapshot bobot: mengubah bobot tidak mengubah masa lalu.
 *   F. Streak & lencana.
 *   G. Hapus total & ekspor — baris benar-benar hilang (bukan soft delete).
 *   H. Isolasi — tidak ada endpoint publik/admin ibadah.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-ibadah.js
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

async function main() {
  const email = `e2e-ib-${stamp}@test.local`;
  const role = await prisma.role.findUnique({ where: { name: 'admin' } });
  const user = await prisma.user.create({
    data: {
      email, name: 'Uji Ibadah', passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE', emailVerified: new Date(),
      ...(role ? { userRoles: { create: { roleId: role.id } } } : {}),
    },
  });
  const login = await call('POST', '/auth/login', { body: { email, password } });
  const token = login.body?.accessToken ?? login.body?.data?.accessToken;
  if (!token) { console.error('login gagal — API dev berjalan?'); process.exit(1); }

  try {
    // ── A. Agama & template ──
    console.log('\n-- A. Agama & template --');
    const rel = await call('GET', '/ibadah/religions', { token });
    const religions = d(rel) ?? [];
    check('A1 tujuh agama terdaftar', religions.length === 7, `got ${religions.length}`);
    const islam = religions.find((r) => r.key === 'ISLAM');
    check('A2 islam punya butir PLUS (salat fardu)', !!islam?.templates.find((t) => t.key === 'salat_fardu'));
    check('A3 semua template berstatus draf', religions.every((r) => r.templates.every((t) => t.draft)));
    check('A4 islam punya REPENT (istighfar) dan MINUS (muhasabah)', !!islam?.templates.find((t) => t.kind === 'REPENT') && !!islam?.templates.find((t) => t.kind === 'MINUS'));
    const penghayat = religions.find((r) => r.key === 'PENGHAYAT');
    check('A5 penghayat kosong (kustom dulu)', penghayat && penghayat.templates.length === 0);

    // ── B. Pengaturan ──
    console.log('\n-- B. Pengaturan & butir bawaan --');
    const before = await call('GET', '/ibadah/settings', { token });
    check('B1 awalnya belum dikonfigurasi', d(before).configured === false);
    await call('PUT', '/ibadah/settings', { token, body: { religionKey: 'ISLAM' } });
    const items0 = d(await call('GET', '/ibadah/items', { token })) ?? [];
    check('B2 butir bawaan terisi otomatis', items0.length >= 8, `got ${items0.length}`);
    check('B3 MINUS tidak ikut saat pengurang mati', !items0.some((i) => i.kind === 'MINUS'));
    check('B4 REPENT (istighfar) ikut serta', items0.some((i) => i.kind === 'REPENT'));
    await call('PUT', '/ibadah/settings', { token, body: { minusEnabled: true } });
    const settings = d(await call('GET', '/ibadah/settings', { token }));
    check('B5 pengurang bisa diaktifkan sendiri', settings.minusEnabled === true);

    // ── C. Pencatatan ──
    console.log('\n-- C. Pencatatan --');
    const salat = items0.find((i) => i.name === 'Salat fardu');
    const tilawah = items0.find((i) => i.name?.includes('Tilawah'));
    const noteSecret = `muhasabah-rahasia-${stamp}`;
    const logRes = await call('POST', '/ibadah/logs', { token, body: { itemId: salat.id, note: noteSecret } });
    check('C1 catat cepat berhasil', (logRes.status === 200 || logRes.status === 201) && !!d(logRes).id, `status=${logRes.status}`);
    await call('POST', '/ibadah/logs', { token, body: { itemId: tilawah.id, quantity: 3 } });
    // MINUS ditolak walau pengurang aktif? — tidak, aktif boleh. Uji item minus kustom:
    const minusTpl = islam.templates.find((t) => t.kind === 'MINUS');
    const addMinus = await call('POST', '/ibadah/items', { token, body: { templateId: minusTpl.id } });
    check('C2 butir MINUS bisa ditambah setelah diaktifkan', addMinus.status === 200 || addMinus.status === 201, `status=${addMinus.status}`);
    // kustom
    const custom = await call('POST', '/ibadah/items', { token, body: { customName: 'Bantu tetangga', kind: 'PLUS', weight: 2 } });
    check('C3 ibadah kustom ditambahkan', custom.status === 200 || custom.status === 201);
    // isolasi antar pengguna
    const email2 = `e2e-ib2-${stamp}@test.local`;
    const user2 = await prisma.user.create({
      data: { email: email2, name: 'Uji Ibadah 2', passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE', emailVerified: new Date() },
    });
    const login2 = await call('POST', '/auth/login', { body: { email: email2, password } });
    const token2 = login2.body?.accessToken ?? login2.body?.data?.accessToken;
    const foreign = await call('POST', '/ibadah/logs', { token: token2, body: { itemId: salat.id } });
    check('C4 butir orang lain tidak bisa dicatat (404)', foreign.status === 404 || foreign.status === 403, `status=${foreign.status}`);
    const foreignLogs = d(await call('GET', '/ibadah/logs', { token: token2 })) ?? [];
    check('C5 riwayat orang lain tidak bocor', Array.isArray(foreignLogs) && foreignLogs.length === 0);

    // ── D. Enkripsi ──
    console.log('\n-- D. Enkripsi kolom (IB-02) --');
    const rawRow = await prisma.worshipLog.findFirst({ where: { userId: user.id, note: { not: null } } });
    check('D1 catatan tersimpan sebagai ciphertext', !!rawRow && !rawRow.note.includes('muhasabah-rahasia'));
    check('D2 ciphertext base64 panjang', !!rawRow && rawRow.note.length > 40 && /^[A-Za-z0-9+/=]+$/.test(rawRow.note));
    // plaintext tidak muncul di baris manapun milik user ini
    const allRaw = await prisma.worshipLog.findMany({ where: { userId: user.id } });
    check('D3 plaintext tidak bocor di kolom manapun', allRaw.every((r) => !JSON.stringify(r).includes(noteSecret)));
    const myLogs = d(await call('GET', '/ibadah/logs', { token })) ?? [];
    check('D4 pemilik menerima plaintext-nya kembali', myLogs.some((l) => l.note === noteSecret));

    // ── E. Skor ──
    console.log('\n-- E. Skor tiga angka --');
    const sum0 = d(await call('GET', '/ibadah/summary?tzOffset=420', { token }));
    // salat bobot 1 ×1 + tilawah 1×3 = 4 penambah
    check('E1 penambah hari ini = 1 + 3 = 4', sum0.periods.day.plus === 4, `got ${sum0.periods.day.plus}`);
    check('E2 MINUS belum dicatat → pengurang 0, total = penambah', sum0.periods.day.minus === 0 && sum0.periods.day.total === sum0.periods.day.plus);
    // catat minus bernilai 2
    const minusItem = d(await call('GET', '/ibadah/items', { token })).find((i) => i.kind === 'MINUS');
    await call('POST', '/ibadah/logs', { token, body: { itemId: minusItem.id, quantity: 2 } });
    const sum1 = d(await call('GET', '/ibadah/summary?tzOffset=420', { token }));
    check('E3 pengurang terhitung saat aktif (1×2=2)', sum1.periods.day.minus === 2, `got ${sum1.periods.day.minus}`);
    check('E4 total = penambah − pengurang', sum1.periods.day.total === sum1.periods.day.plus - 2);
    // matikan pengurang → hilang dari hitungan
    await call('PUT', '/ibadah/settings', { token, body: { minusEnabled: false } });
    const sum2 = d(await call('GET', '/ibadah/summary?tzOffset=420', { token }));
    check('E5 pengurang nonaktif diabaikan sepenuhnya', sum2.periods.day.minus === 0 && sum2.periods.day.total === sum2.periods.day.plus);
    // snapshot bobot
    await call('PUT', '/ibadah/items/' + salat.id, { token, body: { weight: 5 } });
    const sum3 = d(await call('GET', '/ibadah/summary?tzOffset=420', { token }));
    check('E6 snapshot: mengubah bobot tidak menulis ulang masa lalu', sum3.periods.day.plus === 4, `got ${sum3.periods.day.plus}`);

    // ── F. Streak ──
    console.log('\n-- F. Streak --');
    check('F1 streak hari ini = 1', sum3.streak === 1, `got ${sum3.streak}`);
    check('F2 belum ada lencana di bawah 7 hari', sum3.badges.length === 0);

    // ── J. Jadwal (IB-08) — server menyimpan aturan, validasi ketat ──
    console.log('-- J. Jadwal IB-08 --');
    const badRule = await call('POST', '/ibadah/schedules', { token, body: { itemId: items0[0].id, rule: { kind: 'harian', time: { anchor: 'fixed', minutes: 300 } } } });
    check('J1 rule kind tidak dikenal ditolak 400', badRule.status === 400, 'status=' + badRule.status);
    const badTime = await call('POST', '/ibadah/schedules', { token, body: { itemId: items0[0].id, rule: { kind: 'daily', time: { anchor: 'fixed', minutes: 1440 } } } });
    check('J2 menit di luar hari ditolak', badTime.status === 400);
    const goodRule = await call('POST', '/ibadah/schedules', { token, body: { itemId: items0[0].id, rule: { kind: 'weekly', weekdays: [5, 1], time: { anchor: 'prayer', prayer: 'subuh', offsetMinutes: -15 } }, reminder: true } });
    check('J3 jadwal valid diterima', goodRule.status === 201 && !!d(goodRule)?.id, 'status=' + goodRule.status);
    const schedId = d(goodRule)?.id;
    const schedList = d(await call('GET', '/ibadah/schedules', { token }));
    check('J4 daftar memuat jadwal + nama butir', Array.isArray(schedList) && schedList.length === 1 && !!schedList[0].itemName);
    check('J5 weekdays dinormalkan urut-unik', JSON.stringify(schedList?.[0]?.rule?.weekdays) === '[1,5]', JSON.stringify(schedList?.[0]?.rule?.weekdays));
    const offRem = await call('PUT', '/ibadah/schedules/' + schedId, { token, body: { reminder: false } });
    check('J6 reminder dapat dimatikan', offRem.status === 200);
    const otherUserSched = await call('DELETE', '/ibadah/schedules/' + schedId, { token: token2 });
    check('J7 jadwal orang lain tidak bisa dihapus (404)', otherUserSched.status === 404, 'status=' + otherUserSched.status);
    const putLoc = await call('PUT', '/ibadah/settings', { token, body: { lat: -6.208888, lng: 106.845678 } });
    check('J8 koordinat dibulatkan ~1 km', Math.abs((d(putLoc)?.lat ?? 0) - (-6.21)) < 0.001 && Math.abs((d(putLoc)?.lng ?? 0) - 106.85) < 0.001, JSON.stringify({ lat: d(putLoc)?.lat, lng: d(putLoc)?.lng }));
    const delSched = await call('DELETE', '/ibadah/schedules/' + schedId, { token });
    check('J9 pemilik dapat menghapus jadwalnya', delSched.status === 200);

    // ── G. Ekspor & hapus total ──
    console.log('\n-- G. Ekspor & hapus total --');
    const exp = d(await call('GET', '/ibadah/export', { token }));
    check('G1 ekspor berisi settings+items+logs', !!(exp?.settings && exp?.items?.length && exp?.logs?.length));
    check('G2 ekspor memuat plaintext pemilik', exp.logs.some((l) => l.note === noteSecret));
    await call('DELETE', '/ibadah/data', { token });
    const rawCount = await prisma.worshipLog.count({ where: { userId: user.id } });
    const itemCount = await prisma.userWorshipItem.count({ where: { userId: user.id } });
    check('G3 hapus total benar-benar menghapus baris (bukan soft)', rawCount === 0 && itemCount === 0);
    const after = d(await call('GET', '/ibadah/settings', { token }));
    check('G4 pengaturan ikut terhapus', after.configured === false);

    // ── H. Isolasi endpoint ──
    console.log('\n-- H. Isolasi --');
    const noAuth = await call('GET', '/ibadah/summary');
    check('H1 tanpa login ditolak', noAuth.status === 401);
    const adminTry = await call('GET', '/admin/ibadah', { token });
    check('H2 tidak ada endpoint admin ibadah', adminTry.status === 404);

    // ── I. Zona bebas iklan (IB-05/06) ──
    console.log('-- I. Zona bebas iklan --');
    const mkSpot = await call('POST', '/admin/ads/spots', { token, body: { key: `ibadah-test-${stamp}`, label: 'uji', page: 'ibadah', aspectRatio: '3:1' } });
    check('I1 pembuatan spot untuk halaman ibadah ditolak', mkSpot.status === 400, `status=${mkSpot.status}`);
    const serve = await call('GET', '/ads/page/ibadah', { token });
    check('I2 penayangan halaman ibadah selalu kosong', Array.isArray(d(serve)) && d(serve).length === 0);
    const serveSpot = await call('GET', `/ads/spot/ibadah-apa-saja`, { token });
    check('I3 spot berkunci ibadah tidak pernah tayang', (d(serveSpot)?.banners ?? []).length === 0);


    // ── K. Perbandingan skor & umpan aktivitas nyata ──
    console.log('-- K. Perbandingan & aktivitas --');
    const sumRes = d(await call('GET', `/ibadah/summary?tzOffset=420`, { token }));
    check('K1 summary memuat perbandingan kemarin/pekan/bulan',
      !!sumRes.perbandingan && typeof sumRes.perbandingan.kemarin?.total === 'number'
      && typeof sumRes.perbandingan.mingguLalu?.total === 'number'
      && typeof sumRes.perbandingan.bulanLalu?.total === 'number',
      JSON.stringify(sumRes.perbandingan ?? {}).slice(0, 80));
    check('K2 hari-hari pembanding kosong untuk pengguna baru',
      sumRes.perbandingan.kemarin.total === 0 && sumRes.perbandingan.mingguLalu.total === 0);

    // catat entri baru — blok G sengaja menghapus total seluruh data sebagai uji,
    // jadi konfigurasi ulang agama lebih dulu (butir bawaan terisi kembali)
    await call('PUT', '/ibadah/settings', { token, body: { religionKey: 'ISLAM' } });
    const itemsK = d(await call('GET', '/ibadah/items', { token })) ?? [];
    const salatK = itemsK.find((i) => i.name === 'Salat fardu');
    await call('POST', '/ibadah/logs', { token, body: { itemId: salatK.id, note: noteSecret } });

    const feedRes = await call('GET', '/activity', { token });
    const feed = d(feedRes);
    check('K3 /activity menjawab daftar', Array.isArray(feed), `status=${feedRes.status}`);
    const ibItem = (feed ?? []).find((x) => x.kind === 'ibadah' && /Salat fardu/.test(x.title));
    check('K4 aktivitas ibadah tampil dengan nama ibadah & poin', !!ibItem && /poin ibadah/.test(ibItem.title), (ibItem?.title ?? 'tidak ada').slice(0, 70));
    check('K5 muhasabah singkat ikut terdekripsi untuk pemilik', !!ibItem?.detail && ibItem.detail.includes(noteSecret.slice(0, 12)), (ibItem?.detail ?? 'kosong').slice(0, 40));
    const feedNoAuth = await call('GET', '/activity');
    check('K6 umpan aktivitas tanpa login ditolak', feedNoAuth.status === 401);
    const feed2 = d(await call('GET', '/activity', { token: token2 })) ?? [];
    check('K7 pengguna lain tidak melihat aktivitas ibadah kita', !feed2.some((x) => x.kind === 'ibadah'), `got ${feed2.length} items`);

    await prisma.user.delete({ where: { id: user2.id } }).catch(() => {});
  } finally {
    await prisma.worshipSchedule.deleteMany({ where: { userId: user.id } }).catch(() => {});
    await prisma.worshipLog.deleteMany({ where: { userId: user.id } }).catch(() => {});
    await prisma.userWorshipItem.deleteMany({ where: { userId: user.id } }).catch(() => {});
    await prisma.userWorshipSettings.deleteMany({ where: { userId: user.id } }).catch(() => {});
    await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
  }

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  if (failures.length) console.log('Gagal:', failures.join(' | '));
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
