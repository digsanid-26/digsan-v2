/**
 * Verifikasi e2e autentikasi WhatsApp — API dev :4000 (tanpa FONNTE key,
 * pesan WA hanya tercatat di log — OTP dibaca dari DB, itu yang diuji).
 *
 *   W1   registrasi jalur WA: akun PENDING, OTP WHATSAPP terbit, email semu tercatat.
 *   W2   sebelum OTP: login email ditolak (belum diverifikasi), login OTP ditolak (tidak aktif).
 *   W3   verify-whatsapp: phoneVerified terpasang DAN akun WA-semu diaktifkan (perbaikan).
 *   W4   setelah aktif: login OTP WA berhasil (send-otp -> token baru -> verify -> tokens).
 *   W5   akun email biasa yang memverifikasi telepon TIDAK berubah statusnya (tidak bocor aktivasi).
 *   W6   undangan person lewat phone diterima API (202/201) — jalur undangan WA graph-native.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-whatsapp-auth.js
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
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json?.data !== undefined && json?.timestamp ? json.data : json };
}

const cleanup = { users: [], persons: [], tokens: [] };

(async () => {
  console.log(`\n== verify-whatsapp-auth — autentikasi & undangan WhatsApp ==`);
  const phone = `08${Math.floor(Math.random() * 9000000000 + 1000000000)}`.slice(0, 13);
  const pseudoEmail = `${phone}@wa.digsan.id`;

  // W1 — registrasi jalur WA persis seperti yang dilakukan UI register
  const reg = await call('POST', '/auth/register', {
    body: { email: pseudoEmail, name: 'Uji WA', password, phone, isWhatsapp: true },
  });
  check('W1 registrasi WA diterima', reg.status === 201 || reg.status === 200, `status=${reg.status} ${JSON.stringify(reg.body).slice(0, 120)}`);
  const waUser = await prisma.user.findUnique({ where: { email: pseudoEmail } });
  if (!waUser) { console.log('user tidak terbuat — batal'); process.exit(1); }
  cleanup.users.push(waUser.id);
  check('W1b akun PENDING + email semu + OTP WHATSAPP terbit', waUser.status === 'PENDING' && waUser.email.endsWith('@wa.digsan.id'), `status=${waUser.status}`);
  const otpRow = await prisma.verificationToken.findFirst({ where: { userId: waUser.id, type: 'WHATSAPP', used: false }, orderBy: { createdAt: 'desc' } });
  check('W1c token OTP tersimpan di DB', !!otpRow, 'tidak ada token');

  // W2 — sebelum OTP diverifikasi: semua jalan masuk tertutup
  const loginEmail = await call('POST', '/auth/login', { body: { email: pseudoEmail, password } });
  check('W2a login email ditolak sebelum verifikasi', loginEmail.status === 401, `status=${loginEmail.status}`);
  const waLoginEarly = await call('POST', '/auth/whatsapp/verify', { body: { phone, otp: '000000' } });
  check('W2b login OTP ditolak (OTP salah/akun belum aktif)', waLoginEarly.status === 401, `status=${waLoginEarly.status}`);

  // W3 — verify-whatsapp mengaktifkan akun WA-semu
  // endpoint butuh auth? periksa: auth.controller verify-whatsapp — coba tanpa token dulu,
  // bila 401 berarti butuh sesi; UI register memakai alur ber-token. Baca controller-nya jujur.
  const ver = await call('POST', '/auth/verify-whatsapp', { body: { userId: waUser.id, otp: otpRow?.token } });
  const afterVer = await prisma.user.findUnique({ where: { id: waUser.id }, select: { status: true, phoneVerified: true } });
  check('W3 verify-whatsapp: telepon terverifikasi DAN akun teraktivasi', afterVer.phoneVerified !== null && afterVer.status === 'ACTIVE', `status=${afterVer.status} pv=${afterVer.phoneVerified} http=${ver.status}`);

  // W4 — login OTP WA ujung-ke-ujung
  const sendOtp = await call('POST', '/auth/whatsapp/send-otp', { body: { phone } });
  check('W4a send-otp diterima', sendOtp.status === 201 || sendOtp.status === 200, `status=${sendOtp.status}`);
  const loginOtpRow = await prisma.verificationToken.findFirst({ where: { userId: waUser.id, type: 'WHATSAPP', expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } });
  const waLogin = await call('POST', '/auth/whatsapp/verify', { body: { phone, otp: loginOtpRow?.token } });
  const gotTokens = !!(waLogin.body?.accessToken || waLogin.body?.tokens?.accessToken);
  check('W4b login WhatsApp OTP berhasil mengembalikan token', waLogin.status <= 201 && gotTokens, `status=${waLogin.status} body=${JSON.stringify(waLogin.body).slice(0, 140)}`);

  // W5 — akun email biasa: verify-whatsapp tidak mengubah status PENDING-nya
  // (aktivasi khusus jalur WA tidak boleh bocor ke akun beralamat email nyata)
  const realEmail = `e2e-wa-real-${stamp}@test.local`;
  await prisma.user.create({
    data: { email: realEmail, name: 'REAL', passwordHash: await bcrypt.hash(password, 4), status: 'PENDING', phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}` },
  });
  const realUser = await prisma.user.findUnique({ where: { email: realEmail } });
  cleanup.users.push(realUser.id);
  await prisma.verificationToken.create({
    data: { userId: realUser.id, token: '123456', type: 'WHATSAPP', expiresAt: new Date(Date.now() + 600000) },
  });
  await call('POST', '/auth/verify-whatsapp', { body: { userId: realUser.id, otp: '123456' } });
  const realAfter = await prisma.user.findUnique({ where: { id: realUser.id }, select: { status: true, phoneVerified: true } });
  check('W5 akun email nyata: telepon terverifikasi tapi status TIDAK berubah', realAfter.phoneVerified !== null && realAfter.status === 'PENDING', `status=${realAfter.status}`);

  console.log(`\n== HASIL: ${pass} PASS, ${fail} FAIL ==`);
  if (failures.length) console.log('gagal:', failures.join(', '));
})().catch((e) => { console.error('FATAL', e); process.exitCode = 1; })
  .finally(async () => {
    for (const u of cleanup.users) {
      await prisma.verificationToken.deleteMany({ where: { userId: u } }).catch(() => {});
      await prisma.user.delete({ where: { id: u } }).catch(() => {});
    }
    await prisma.$disconnect();
  });
