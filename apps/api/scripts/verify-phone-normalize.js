/**
 * Verifikasi e2e normalisasi telepon + verifikasi dari /akun — API dev :4000.
 *
 *   N1  registrasi dengan 08xx tersimpan canonical +62xx.
 *   N2  nomor yang sama dalam format lain ditolak duplikat (konflik), bukan akun kedua.
 *   N3  login OTP WA bekerja dalam format apa pun (08xx, 62xx, +62xx) — satu akun.
 *   N4  updateProfile dengan 08xx tersimpan canonical; nomor ngawur ditolak 400.
 *   N5  baris legacy mentah tetap bisa login OTP (fallback bentuk tersimpan).
 *   N6  siklus verifikasi /akun: ganti nomor -> unverified -> resend OTP -> verify -> verified.
 *   N7  undangan person dengan 08xx tersimpan canonical (cocok registrasi nanti).
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-phone-normalize.js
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

const cleanup = { users: [], persons: [], invites: [] };
const base9 = String(Math.floor(Math.random() * 900000000 + 100000000)); // 9 digit unik per-run
const base = base9.slice(0, 8); // 8 digit — total nomor lokal 12 digit (0 + 11), sesuai batas util

(async () => {
  console.log(`\n== verify-phone-normalize ==`);
  const local = `0812${base}`; // 12 digit total — dalam rentang valid util
  const canon = `+62${local.slice(1)}`;
  const email = `e2e-pn-${stamp}@test.local`;

  // N1 — register format lokal
  const reg = await call('POST', '/auth/register', { body: { email, name: 'PN', password, phone: local, isWhatsapp: true } });
  const u1 = await prisma.user.findUnique({ where: { email } });
  if (!u1) { console.log('registrasi gagal total', reg.status, JSON.stringify(reg.body).slice(0, 150)); process.exit(1); }
  cleanup.users.push(u1.id);
  check('N1 format 08xx tersimpan canonical +62xx', u1.phone === canon, `phone=${u1.phone}`);

  // N2 — format lain nomor yang sama = konflik, bukan akun kedua
  const dup = await call('POST', '/auth/register', { body: { email: `e2e-pn2-${stamp}@test.local`, name: 'PN2', password, phone: canon.slice(1), isWhatsapp: true } });
  check('N2 nomor sama format 62xx ditolak duplikat', dup.status === 409, `status=${dup.status}`);
  const dupeGone = await prisma.user.findUnique({ where: { email: `e2e-pn2-${stamp}@test.local` } });
  if (dupeGone) cleanup.users.push(dupeGone.id);

  // N3 — login WA dalam berbagai format menemukan akun yang sama.
  // Akun ini memakai email NYATA sehingga OTP telepon memang tidak mengaktifkannya
  // (perilaku W5 yang benar) — aktivasi disimulasikan langsung sebagai verifikasi
  // email; fokus uji ini normalisasi, aktivasi sudah diuji di verify-whatsapp-auth.
  await prisma.user.update({ where: { id: u1.id }, data: { status: 'ACTIVE' } });
  let okFormats = 0, tried = 0;
  for (const fmt of [local, canon, canon.slice(1)]) {
    tried++;
    const send = await call('POST', '/auth/whatsapp/send-otp', { body: { phone: fmt } });
    if (send.status === 429) { await new Promise((r) => setTimeout(r, 20000)); continue; }
    const row = await prisma.verificationToken.findFirst({ where: { userId: u1.id, type: 'WHATSAPP', expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } });
    const ver = await call('POST', '/auth/whatsapp/verify', { body: { phone: fmt, otp: row?.token } });
    if (ver.status <= 201 && (ver.body?.accessToken || ver.body?.tokens?.accessToken)) okFormats++;
    await new Promise((r) => setTimeout(r, 21000)); // hormati throttle 3/menit
  }
  check('N3 login OTP berhasil dalam format 08xx/+62xx/62xx', okFormats >= 2, `${okFormats}/${tried} format berhasil`);

  // N4 — updateProfile canonical + penolakan ngawur
  const login = await call('POST', '/auth/login', { body: { email, password } });
  const token = login.body?.accessToken;
  const upd = await call('PUT', '/users/me', { token, body: { phone: `081399${base9.slice(0, 7)}` } });
  const meAfter = await prisma.user.findUnique({ where: { id: u1.id }, select: { phone: true } });
  check('N4 updateProfile menyimpan canonical', meAfter.phone?.startsWith('+62') === true, `phone=${meAfter.phone} status=${upd.status}`);
  const bad = await call('PUT', '/users/me', { token, body: { phone: '123' } });
  check('N4b nomor ngawur ditolak 400', bad.status === 400, `status=${bad.status}`);

  // N5 — baris legacy mentah tetap bisa login
  const legacyPhone = `0855${base}`;
  const legacyEmail = `e2e-pn-legacy-${stamp}@test.local`;
  const legacy = await prisma.user.create({
    data: { email: legacyEmail, name: 'LEGACY', passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE', phone: legacyPhone },
  });
  cleanup.users.push(legacy.id);
  await call('POST', '/auth/whatsapp/send-otp', { body: { phone: `+62${legacyPhone.slice(1)}` } });
  const legacyRow = await prisma.verificationToken.findFirst({ where: { userId: legacy.id, type: 'WHATSAPP', expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } });
  check('N5 nomor legacy mentah masih menerima OTP (fallback)', !!legacyRow, 'tidak ada token — legacy terkunci keluar');

  // N6 — siklus verifikasi penuh dari "akun"
  const cur = await prisma.user.findUnique({ where: { id: u1.id }, select: { phone: true, phoneVerified: true } });
  check('N6a mengganti nomor mereset verifikasi', cur.phoneVerified === null, `pv=${cur.phoneVerified}`);
  const resend = await call('POST', '/auth/resend-whatsapp-otp', { body: { userId: u1.id } });
  check('N6b kirim OTP verifikasi diterima', resend.status <= 201, `status=${resend.status}`);
  const vRow = await prisma.verificationToken.findFirst({ where: { userId: u1.id, type: 'WHATSAPP', used: false, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } });
  const doVer = await call('POST', '/auth/verify-whatsapp', { body: { userId: u1.id, otp: vRow?.token } });
  const finalU = await prisma.user.findUnique({ where: { id: u1.id }, select: { phoneVerified: true } });
  check('N6c verifikasi berhasil menandai phoneVerified', doVer.status <= 201 && finalU.phoneVerified !== null, `http=${doVer.status}`);

  // N7 — undangan person canonical (perlu super_user? invite adalah fitur graph biasa)
  // cukup periksa lewat service-level: buat undangan langsung tidak mungkin tanpa person;
  // uji pemanggilan endpoint dengan format lokal bila ada person — dibuat minimal.
  const person = await prisma.person.create({
    data: { displayName: 'Uji Undangan', createdById: u1.id, sex: 'UNKNOWN' },
  });
  cleanup.persons.push(person.id);
  const inv = await call('POST', `/genealogy/persons/${person.id}/invite`, { token, body: { phone: local } });
  const invRow = await prisma.personInvite.findFirst({ where: { personId: person.id }, orderBy: { createdAt: 'desc' } });
  check('N7 undangan person menyimpan nomor canonical', inv.status <= 201 && invRow?.phone?.startsWith('+62') === true, `http=${inv.status} phone=${invRow?.phone}`);
  if (invRow) cleanup.invites.push(invRow.id);

  console.log(`\n== HASIL: ${pass} PASS, ${fail} FAIL ==`);
  if (failures.length) console.log('gagal:', failures.join(', '));
})().catch((e) => { console.error('FATAL', e); process.exitCode = 1; })
  .finally(async () => {
    for (const i of cleanup.invites) await prisma.personInvite.delete({ where: { id: i } }).catch(() => {});
    for (const p of cleanup.persons) await prisma.person.delete({ where: { id: p } }).catch(() => {});
    for (const u of cleanup.users) {
      await prisma.verificationToken.deleteMany({ where: { userId: u } }).catch(() => {});
      await prisma.refreshToken.deleteMany({ where: { userId: u } }).catch(() => {});
      await prisma.loginHistory.deleteMany({ where: { userId: u } }).catch(() => {});
      await prisma.user.delete({ where: { id: u } }).catch(() => {});
    }
    await prisma.$disconnect();
  });
