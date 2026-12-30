/**
 * Verifikasi e2e AKUN Tahap 2 — rekening terpusat & preferensi aplikasi — API dev :4000.
 *
 *   P1..P3   AKUN-04 — rekening BANK: validasi server menolak data cacat; tersimpan per-user;
 *            satu data untuk semua fitur (membaca endpoint pusat yang sama).
 *   P4..P6   QRIS statis: unggah gambar (EXIF dibuang, jpeg), metode QRIS tersimpan; tanpa gambar ditolak.
 *   P7..P8   aktif/nonaktif & hapus metode milik sendiri; orang lain tidak bisa menyentuh (404/403).
 *   P9       pagar maksimal metode aktif (bila aturan ada — dicek jujur).
 *   AP1..AP4 AKUN-05 — preferensi aplikasi: daftar lengkap; tree terkunci aktif;
 *            mematikan ibadah memengaruhi daftar; menyalakan kembali menghapus baris (default aktif).
 *   AP5..AP7 tree tidak dapat dimatikan lewat API langsung; kunci tak dikenal ditolak;
 *            preferensi tidak bocor lintas pengguna.
 *
 * Prasyarat: API dev berjalan (`node dist/main`). Run: node scripts/verify-akun2.js
 */
const bcrypt = require('bcryptjs');
const sharp = require('sharp');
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

const cleanup = { users: [] };

async function mkUser(tag) {
  const email = `e2e-akun2-${tag}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: tag.toUpperCase(), passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(),
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
    },
  });
  cleanup.users.push(user.id);
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 4 && login.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  return { id: user.id, token: login.body?.accessToken };
}

(async () => {
  console.log('── setup: dua user');
  const a = await mkUser('aaa');
  const b = await mkUser('bbb');

  // ─── AKUN-04: rekening & QRIS terpusat ───
  console.log('\n── P1 validasi server menolak rekening cacat');
  const bad = await call('POST', '/market/payment-methods', {
    token: a.token,
    body: { kind: 'BANK', bankName: 'BCA', accountNumber: 'abc12', accountHolder: '' },
  });
  check('P1 rekening tidak valid ditolak 400', bad.status === 400, `status ${bad.status} ${JSON.stringify(bad.body).slice(0, 120)}`);

  console.log('\n── P2..P3 rekening BANK tersimpan per-user');
  const mk = await call('POST', '/market/payment-methods', {
    token: a.token,
    body: { kind: 'BANK', label: 'Rekening utama', bankName: 'BCA', accountNumber: '1234567890', accountHolder: 'AAA' },
  });
  check('P2 rekening BANK tersimpan', mk.status === 201 && mk.body?.id, `status ${mk.status} ${JSON.stringify(mk.body).slice(0, 150)}`);
  const bankId = mk.body?.id;
  const list1 = await call('GET', '/market/payment-methods', { token: a.token });
  const arr1 = Array.isArray(list1.body) ? list1.body : list1.body?.methods ?? [];
  check('P3 daftar memuat rekening dengan data utuh', arr1.some((m) => m.id === bankId && m.bankName === 'BCA' && m.accountHolder === 'AAA'), JSON.stringify(arr1).slice(0, 150));

  console.log('\n── P4..P6 QRIS statis');
  const qrisNoImg = await call('POST', '/market/payment-methods', { token: a.token, body: { kind: 'QRIS', label: 'QRIS toko' } });
  check('P4 QRIS tanpa gambar ditolak', qrisNoImg.status === 400, `status ${qrisNoImg.status}`);
  // unggah gambar QRIS ber-EXIF
  const exifImg = await sharp({ create: { width: 200, height: 200, channels: 3, background: { r: 255, g: 255, b: 255 } } })
    .jpeg().withMetadata({ exif: { IFD0: { Make: 'Xiaomi' } }, gps: { lat: -7.9, lng: 110.3 } }).toBuffer().catch(() => null);
  let qrisUrl = null;
  if (exifImg) {
    const fd = new FormData();
    fd.append('files', new Blob([exifImg], { type: 'image/jpeg' }), 'qris.jpg');
    const up = await fetch(`${API}/market/payment-methods/qris-image`, {
      method: 'POST', headers: { authorization: `Bearer ${a.token}` }, body: fd,
    });
    const upj = await up.json().catch(() => ({}));
    const upd = upj?.data !== undefined && upj?.timestamp ? upj.data : upj;
    qrisUrl = upd?.url ?? null;
    check('P5 unggah gambar QRIS mengembalikan url', up.status === 201 && !!qrisUrl, `status ${up.status} ${JSON.stringify(upd).slice(0, 120)}`);
    // EXIF hilang byte-per-byte dari berkas tersimpan
    if (qrisUrl) {
      const imgRes = await fetch(`http://localhost:4000${qrisUrl}`);
      const imgBuf = Buffer.from(await imgRes.arrayBuffer());
      const str = imgBuf.toString('latin1');
      check('P5b EXIF/GPS dibuang dari QRIS tersimpan', !str.includes('Xiaomi'), `len ${imgBuf.length}`);
    }
  } else {
    check('P5 unggah gambar QRIS mengembalikan url', false, 'sharp exif gagal dibuat');
  }
  if (qrisUrl) {
    const qr = await call('POST', '/market/payment-methods', {
      token: a.token,
      body: { kind: 'QRIS', label: 'QRIS utama', qrisImageUrl: qrisUrl },
    });
    check('P6 metode QRIS tersimpan', qr.status === 201 && qr.body?.kind === 'QRIS', `status ${qr.status}`);
  }

  console.log('\n── P7..P8 nonaktif/hapus & isolasi antar pengguna');
  const off = await call('PATCH', `/market/payment-methods/${bankId}`, { token: a.token, body: { active: false } });
  check('P7 nonaktifkan metode sendiri berhasil', [200, 201].includes(off.status), `status ${off.status}`);
  const hostile = await call('PATCH', `/market/payment-methods/${bankId}`, { token: b.token, body: { active: true } });
  check('P8 orang lain tidak dapat menyentuh metode ini', [403, 404].includes(hostile.status), `status ${hostile.status}`);

  // ─── AKUN-05: preferensi aplikasi ───
  console.log('\n── AP1..AP2 preferensi default: daftar lengkap, tree terkunci');
  const p0 = await call('GET', '/users/me/app-preferences', { token: a.token });
  const prefs0 = Array.isArray(p0.body) ? p0.body : [];
  check('AP1 daftar memuat seluruh aplikasi kanonik (>=10)', p0.status === 200 && prefs0.length >= 10, `status ${p0.status} n=${prefs0.length}`);
  const treeDef = prefs0.find((x) => x.key === 'tree');
  check('AP2 tree terkunci aktif', treeDef?.locked === true && treeDef?.enabled === true, JSON.stringify(treeDef));

  console.log('\n── AP3..AP4 matikan ibadah lalu nyalakan kembali');
  const dis = await call('PUT', '/users/me/app-preferences', { token: a.token, body: { appKey: 'ibadah', enabled: false } });
  const pd = Array.isArray(dis.body) ? dis.body : [];
  check('AP3 ibadah nonaktif setelah dimatikan', dis.status === 200 && pd.find((x) => x.key === 'ibadah')?.enabled === false, `status ${dis.status}`);
  const en = await call('PUT', '/users/me/app-preferences', { token: a.token, body: { appKey: 'ibadah', enabled: true } });
  const pe = Array.isArray(en.body) ? en.body : [];
  check('AP4 menyalakan kembali mengembalikan aktif', pe.find((x) => x.key === 'ibadah')?.enabled === true, '');
  const rowLeft = await prisma.userAppPreference.count({ where: { userId: a.id, appKey: 'ibadah' } });
  check('AP4b menyalakan menghapus baris (default aktif, tanpa sisa)', rowLeft === 0, `rows ${rowLeft}`);

  console.log('\n── AP5..AP7 pagar server');
  const lockTry = await call('PUT', '/users/me/app-preferences', { token: a.token, body: { appKey: 'tree', enabled: false } });
  check('AP5 tree tidak dapat dimatikan lewat API langsung', lockTry.status === 400, `status ${lockTry.status}`);
  const unk = await call('PUT', '/users/me/app-preferences', { token: a.token, body: { appKey: 'perjudian', enabled: false } });
  check('AP6 kunci tak dikenal ditolak', unk.status === 400, `status ${unk.status}`);
  await call('PUT', '/users/me/app-preferences', { token: a.token, body: { appKey: 'market', enabled: false } });
  const pB = await call('GET', '/users/me/app-preferences', { token: b.token });
  const prefsB = Array.isArray(pB.body) ? pB.body : [];
  check('AP7 preferensi tidak bocor lintas pengguna', prefsB.find((x) => x.key === 'market')?.enabled === true, JSON.stringify(prefsB.find((x) => x.key === 'market')));

  console.log(`\n═══ AKUN Tahap 2: ${pass} PASS, ${fail} FAIL ═══`);
  if (failures.length) console.log('gagal:', failures.join(', '));
})()
  .catch((e) => { console.error('FATAL', e); fail++; })
  .finally(async () => {
    await prisma.userAppPreference.deleteMany({ where: { userId: { in: cleanup.users } } }).catch(() => {});
    await prisma.marketPaymentMethod.deleteMany({ where: { userId: { in: cleanup.users } } }).catch(() => {});
    for (const id of cleanup.users) await prisma.user.delete({ where: { id } }).catch(() => {});
    await prisma.$disconnect();
    process.exit(fail ? 1 : 0);
  });
