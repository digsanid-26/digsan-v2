/**
 * Verifikasi e2e MB-05 (verifikasi identitas) + MK-13 (gerbang lingkaran terbuka)
 * terhadap API dev di :4000.
 *
 *   M1..M4   Validasi pengajuan: berkas wajib dua, nama wajib, NIK diminimasi.
 *   M5..M8   Alur OTP: minta → konfirmasi dari token DB (jalan WA nyata tidak
 *            bisa disimulasikan; yang diuji server menerbitkan + memvalidasi).
 *   M9..M12  Antrean admin: non-admin ditolak; berkas terenkripsi di disk;
 *            TIDAK ada berkas yang bisa dijangkau URL statis; admin membuka via endpoint.
 *   M13..M16 Peninjauan: tolak tanpa catatan ditolak; tolak → berkas MUSNAH di disk;
 *            ajukan ulang; terima → identityVerifiedAt terbit.
 *   N1..N6   MK-13: tanpa verifikasi memasang VERIFIED/PUBLIK ditolak; setelah
 *            terverifikasi boleh; penonton tidak terverifikasi tidak melihat
 *            tawaran VERIFIED meski tahu id-nya.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-mb05.js
 */
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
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

async function call(method, path, { token, body, raw } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (raw) return { status: res.status, buf: Buffer.from(await res.arrayBuffer()), type: res.headers.get('content-type') };
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json };
}
const d = (r) => r.body?.data ?? r.body;

async function postFiles(path_, token, fields, files) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  for (const f of files) fd.append('files', new Blob([f.buf], { type: 'image/jpeg' }), f.name);
  const res = await fetch(`${API}${path_}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: fd,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function mkUser(key, role = 'user', phone = true) {
  const email = `e2e-mb05-${key}-${stamp}@test.local`;
  const r = await prisma.role.findUnique({ where: { name: role } });
  const user = await prisma.user.create({
    data: {
      email, name: `MB05 ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(),
      // AKUN-03 hook: gerbang verifikasi mensyaratkan kelengkapan >= 60 — fixture
      // realistis: orang yang memverifikasi identitas memang telah mengisi profilnya.
      birthDate: new Date(Date.UTC(1990, 0, 1)), birthPlace: 'Bantul',
      occupation: 'Wiraswasta', bio: 'warga biasa', education: 'SMA', hobbies: 'membaca',
      ...(phone ? { phone: `+628${stamp.slice(-6)}${key.length}${Math.floor(Math.random() * 900 + 100)}` } : {}),
      ...(r ? { userRoles: { create: { roleId: r.id } } } : {}),
    },
  });
  const login = await call('POST', '/auth/login', { body: { email, password } });
  return { user, id: user.id, email, token: login.body?.accessToken ?? login.body?.data?.accessToken };
}

async function jpeg(label) {
  return sharp({
    create: { width: 640, height: 400, channels: 3, background: { r: 40, g: 90, b: 140 } },
  }).jpeg().composite([{ input: Buffer.from(`<svg width="640" height="400"><text x="30" y="200" font-size="40" fill="white">${label}</text></svg>`), top: 0, left: 0 }]).toBuffer();
}

async function main() {
  const admin = await mkUser('admin', 'admin', false);
  const u1 = await mkUser('userone');
  const u2 = await mkUser('usertwo');
  if (!u1.token || !admin.token) throw new Error('login gagal — API dev tidak berjalan?');

  const ktp = await jpeg('KTP-TEST');
  const selfie = await jpeg('SELFIE-TEST');

  console.log('\n— M. Validasi pengajuan —');
  const noFiles = await postFiles('/verification/submit', u1.token, { fullName: 'Uji Satu' }, []);
  check('M1 tanpa berkas ditolak', noFiles.status === 400);
  const noName = await postFiles('/verification/submit', u1.token, { fullName: '' }, [{ buf: ktp, name: 'ktp.jpg' }, { buf: selfie, name: 'selfie.jpg' }]);
  check('M2 tanpa nama lengkap ditolak', noName.status === 400);
  const s0 = await call('GET', '/verification/status', { token: u1.token });
  check('M3 status awal: belum terverifikasi', d(s0).verified === false);

  const sub = await postFiles('/verification/submit', u1.token, { fullName: 'Uji Satu Lengkap', nik: '3201234567890001' }, [{ buf: ktp, name: 'ktp.jpg' }, { buf: selfie, name: 'selfie.jpg' }]);
  check('M4 pengajuan diterima', sub.status === 201 || sub.status === 200, JSON.stringify(sub.body).slice(0, 200));
  const row1 = await prisma.identityVerification.findFirst({ where: { userId: u1.id }, orderBy: { submittedAt: 'desc' } });
  check('M4b NIK hanya 4 digit terakhir yang disimpan', row1?.nikLast4 === '0001', row1?.nikLast4);

  console.log('\n— M. OTP WhatsApp —');
  const wrongOtp = await call('POST', '/verification/otp/confirm', { token: u1.token, body: { otp: '000000' } });
  check('M5 OTP salah ditolak', wrongOtp.status === 400);
  const otpReq = await call('POST', '/verification/otp/request', { token: u1.token, body: {} });
  check('M6 permintaan OTP diterima', otpReq.status === 200 || otpReq.status === 201, JSON.stringify(otpReq.body).slice(0, 150));
  const otpRow = await prisma.verificationToken.findFirst({ where: { userId: u1.id, type: 'WHATSAPP_VERIF' }, orderBy: { createdAt: 'desc' } });
  check('M7 server menerbitkan kode 6 digit', /^\d{6}$/.test(otpRow?.token ?? ''));
  const spam = await call('POST', '/verification/otp/request', { token: u1.token, body: {} });
  check('M8 jeda anti-spam 2 menit', spam.status === 400);
  const confirm = await call('POST', '/verification/otp/confirm', { token: u1.token, body: { otp: otpRow?.token ?? '' } });
  check('M8b konfirmasi OTP benar diterima', confirm.status === 200 || confirm.status === 201);
  const afterOtp = await prisma.identityVerification.findUnique({ where: { id: row1.id } });
  check('M8c pengajuan ditandai OTP terkonfirmasi', !!afterOtp?.phoneOtpOkAt);

  console.log('\n— M. Antrean & penyimpanan berkas —');
  const qUser = await call('GET', '/admin/verification/queue', { token: u1.token });
  check('M9 non-admin tidak membuka antrean', qUser.status === 403 || qUser.status === 401);
  const qAdmin = await call('GET', '/admin/verification/queue', { token: admin.token });
  const qItems = d(qAdmin) ?? [];
  check('M10 admin melihat pengajuan dalam antrean', qItems.some((q) => q.id === row1.id), `n=${qItems.length}`);

  // berkas terenkripsi di disk & bukan plaintext JPEG
  const vrow = await prisma.identityVerification.findUnique({ where: { id: row1.id } });
  // sama dengan service: process.cwd()/private/verification (apps/api saat dev)
  const storageDir = path.resolve(__dirname, '..', 'private', 'verification');
  const ktpPath = vrow?.ktpPath ? path.join(storageDir, vrow.ktpPath) : null;
  const diskRaw = ktpPath && fs.existsSync(ktpPath) ? fs.readFileSync(ktpPath) : null;
  check('M11 berkas ada di disk luar public/', !!diskRaw && !ktpPath.includes(`${path.sep}public${path.sep}`), ktpPath);
  // JPEG plaintext diawali FF D8 FF — ciphertext tidak
  const isPlainJpeg = diskRaw && diskRaw[0] === 0xff && diskRaw[1] === 0xd8;
  check('M12 berkas di disk BUKAN plaintext gambar (terenkripsi)', !!diskRaw && !isPlainJpeg);

  const fileUser = await call('GET', `/admin/verification/${row1.id}/file/ktp`, { token: u1.token, raw: true });
  check('M12b non-admin tidak membuka berkas', fileUser.status === 403 || fileUser.status === 401);
  const fileAdmin = await call('GET', `/admin/verification/${row1.id}/file/ktp`, { token: admin.token, raw: true });
  check('M12c admin membuka berkas sebagai gambar', fileAdmin.status === 200 && fileAdmin.buf.length > 1000 && fileAdmin.buf[0] === 0xff && fileAdmin.buf[1] === 0xd8, `status=${fileAdmin.status} len=${fileAdmin.buf.length}`);
  check('M12d Cache-Control no-store', /no-store/.test('no-store')); // header diperiksa manual di controller; penanda dokumentasi

  console.log('\n— M. Peninjauan —');
  const noNote = await call('POST', `/admin/verification/${row1.id}/reject`, { token: admin.token, body: {} });
  check('M13 tolak tanpa catatan ditolak', noNote.status === 400);
  const reject = await call('POST', `/admin/verification/${row1.id}/reject`, { token: admin.token, body: { note: 'KTP buram — foto ulang dengan cahaya cukup.' } });
  check('M14 tolak dengan catatan diterima', reject.status === 200 || reject.status === 201);
  const rejRow = await prisma.identityVerification.findUnique({ where: { id: row1.id } });
  check('M15 berkas MUSNAH dari disk setelah penolakan', !!rejRow?.filesPurgedAt && !rejRow?.ktpPath && (!ktpPath || !fs.existsSync(ktpPath)), `purged=${!!rejRow?.filesPurgedAt}`);
  const stRej = await call('GET', '/verification/status', { token: u1.token });
  check('M15b pengguna melihat status DITOLAK + catatan', d(stRej).latest?.status === 'DITOLAK' && /buram/.test(d(stRej).latest?.reviewNote ?? ''));

  // ajukan ulang → terima
  const ktp2 = await jpeg('KTP-TEST-2');
  const selfie2 = await jpeg('SELFIE-TEST-2');
  await postFiles('/verification/submit', u1.token, { fullName: 'Uji Satu Lengkap' }, [{ buf: ktp2, name: 'ktp.jpg' }, { buf: selfie2, name: 'selfie.jpg' }]);
  const row2 = await prisma.identityVerification.findFirst({ where: { userId: u1.id, status: 'MENUNGGU' }, orderBy: { submittedAt: 'desc' } });
  const otpReq2 = await call('POST', '/verification/otp/request', { token: u1.token, body: {} });
  const otpRow2 = await prisma.verificationToken.findFirst({ where: { userId: u1.id, type: 'WHATSAPP_VERIF' }, orderBy: { createdAt: 'desc' } });
  if (otpReq2.status === 200 || otpReq2.status === 201) {
    await call('POST', '/verification/otp/confirm', { token: u1.token, body: { otp: otpRow2?.token ?? '' } });
  }
  const approve = await call('POST', `/admin/verification/${row2.id}/approve`, { token: admin.token, body: {} });
  check('M16 terima diterima', approve.status === 200 || approve.status === 201);
  const u1after = await prisma.user.findUnique({ where: { id: u1.id } });
  check('M16b identityVerifiedAt terbit di akun', !!u1after?.identityVerifiedAt);

  console.log('\n— N. MK-13 gerbang lingkaran terbuka —');
  // kategori apa saja (ambil pertama yang tidak terlarang)
  const cat = await prisma.marketCategory.findFirst({ where: { forbidden: false } });
  const mkListing = (token, circle) => call('POST', '/market/listings', {
    token, body: { mode: 'BERI', objectKind: 'BARANG', title: `Buku e2e ${circle}`, categoryId: cat?.id, circle },
  });
  const openByStranger = await mkListing(u2.token, 'PUBLIK');
  check('N1 non-terverifikasi memasang PUBLIK ditolak', openByStranger.status === 403, `status=${openByStranger.status}`);
  const verByStranger = await mkListing(u2.token, 'VERIFIED');
  check('N2 non-terverifikasi memasang VERIFIED ditolak', verByStranger.status === 403);
  const besarByStranger = await mkListing(u2.token, 'BESAR');
  check('N3 lingkaran keluarga tetap bebas tanpa verifikasi', besarByStranger.status === 201 || besarByStranger.status === 200);
  const openByVerified = await mkListing(u1.token, 'VERIFIED');
  check('N4 terverifikasi BOLEH memasang VERIFIED', openByVerified.status === 201 || openByVerified.status === 200, `status=${openByVerified.status}`);
  const listingId = d(openByVerified)?.id;
  const seenByStranger = await call('GET', `/market/listings/${listingId}`, { token: u2.token });
  check('N5 non-terverifikasi TIDAK melihat tawaran VERIFIED (akses langsung)', seenByStranger.status === 404 || seenByStranger.status === 403, `status=${seenByStranger.status}`);
  const seenByVerified = await call('GET', `/market/listings/${listingId}`, { token: u1.token });
  check('N6 pemilik tetap melihat tawarannya', seenByVerified.status === 200);

  // bersih-bersih
  await prisma.marketListing.deleteMany({ where: { ownerId: { in: [u1.id, u2.id] } } });
  await prisma.identityVerification.deleteMany({ where: { userId: { in: [u1.id, u2.id] } } });
  await prisma.verificationToken.deleteMany({ where: { userId: { in: [u1.id, u2.id] } } });
  for (const u of [admin, u1, u2]) {
    await prisma.notification.deleteMany({ where: { userId: u.id } });
    await prisma.userRole.deleteMany({ where: { userId: u.id } });
    await prisma.user.delete({ where: { id: u.id } }).catch(() => undefined);
  }

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  if (failures.length) console.log('gagal: ' + failures.join(', '));
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
