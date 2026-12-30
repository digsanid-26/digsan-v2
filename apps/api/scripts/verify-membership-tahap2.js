/**
 * Verifikasi e2e Keanggotaan Tahap 2 (MB-06/07) terhadap API dev :4000.
 *
 *   A1..A3  Alur agen: urutan langkah dijaga; tanpa verifikasi tidak aktif;
 *           user terverifikasi menjadi Agen dalam ≤ 3 langkah.
 *   A4      Aktivasi: tier AGEN + super_user + kode referal.
 *   R1..R3  Referal: tautan; atribusi saat registrasi; kualifikasi 30 hari.
 *   R4..R5  Anti-kecurangan: early-access belum diklaim tidak qualified; same-ip ditandai tidak diblokir.
 *   R6      Statistik referal benar.
 *
 * Prasyarat: API dev berjalan, migrasi tahap2 teraplikasi.
 * Run: node scripts/verify-membership-tahap2.js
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

async function mkUser(key, opts = {}) {
  const email = `e2e-mb2-${key}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: `MB2 ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(), birthDate: new Date(Date.UTC(1990, 0, 1)),
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
      ...(opts.verified ? { identityVerifiedAt: new Date() } : {}),
      ...(opts.role ? { userRoles: { create: { roleId: (await prisma.role.findUnique({ where: { name: opts.role } })).id } } } : {}),
    },
  });
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 6 && login.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  return { user, id: user.id, email, token: login.body?.accessToken };
}

const cleanupUsers = [];

(async () => {
  console.log('── setup: NV belum terverifikasi, V terverifikasi');
  const NV = await mkUser('nv'); cleanupUsers.push(NV.id);
  const V = await mkUser('v', { verified: true }); cleanupUsers.push(V.id);

  console.log('\n── A1 urutan langkah dijaga');
  const early = await call('POST', '/membership/agent/onboarding', { token: NV.token });
  check('A1 onboarding sebelum kode etik ditolak', early.status === 400, `status ${early.status}`);

  console.log('\n── A2 tanpa verifikasi tidak aktif');
  await call('POST', '/membership/agent/ethics', { token: NV.token });
  await call('POST', '/membership/agent/onboarding', { token: NV.token });
  const nvStatus = await call('GET', '/membership/agent/status', { token: NV.token });
  check('A2a langkah ethics+onboarding selesai', nvStatus.body?.steps?.ethics && nvStatus.body?.steps?.onboarding);
  check('A2b tidak aktif tanpa verifikasi, nextStep=verification', !nvStatus.body?.activated && nvStatus.body?.nextStep === 'verification', nvStatus.body?.nextStep);
  const nvTier = await call('GET', '/membership/me', { token: NV.token });
  check('A2c tier tetap GENERAL', nvTier.body?.tierKey === 'GENERAL', nvTier.body?.tierKey);

  console.log('\n── A3..A4 user terverifikasi menjadi Agen dalam ≤ 3 langkah');
  const s0 = await call('GET', '/membership/agent/status', { token: V.token });
  check('A3a awalnya nextStep=ethics', s0.body?.nextStep === 'ethics', s0.body?.nextStep);
  await call('POST', '/membership/agent/ethics', { token: V.token }); // langkah 1
  await call('POST', '/membership/agent/onboarding', { token: V.token }); // langkah 2 — langkah 3 (verifikasi) sudah ada
  const vStatus = await call('GET', '/membership/agent/status', { token: V.token });
  check('A3b aktif otomatis begitu syarat terpenuhi', vStatus.body?.activated === true && vStatus.body?.nextStep === 'done', `nextStep=${vStatus.body?.nextStep}`);
  const vMe = await call('GET', '/membership/me', { token: V.token });
  check('A4a tier AGEN', vMe.body?.tierKey === 'AGEN', vMe.body?.tierKey);
  const vRoles = await prisma.userRole.findMany({ where: { userId: V.id }, include: { role: true } });
  check('A4b super_user terpasang', vRoles.some((r) => r.role.name === 'super_user'));
  const vUser = await prisma.user.findUnique({ where: { id: V.id } });
  check('A4c kode referal 8 karakter anti-ambigu', /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/.test(vUser?.referralCode ?? ''), vUser?.referralCode);

  console.log('\n── R1 tautan referal');
  const ref = await call('GET', '/membership/referral', { token: V.token });
  check('R1 tautan memuat kode', ref.body?.link?.includes(`ref=${vUser.referralCode}`), ref.body?.link);

  console.log('\n── R2 atribusi saat registrasi');
  const regEmail = `e2e-mb2-reg-${stamp}@test.local`;
  const reg = await call('POST', '/auth/register', {
    body: { email: regEmail, name: 'Referred User', password, ref: vUser.referralCode },
  });
  check('R2a registrasi dengan ref berhasil', reg.status === 201 || reg.status === 200, `status ${reg.status}`);
  const regUser = await prisma.user.findUnique({ where: { email: regEmail } });
  if (regUser) cleanupUsers.push(regUser.id);
  // atribusi sengaja non-blocking agar registrasi cepat — uji harus menunggu sebentar
  let refRow = null;
  for (let i = 0; i < 10 && !refRow; i++) {
    await new Promise((r) => setTimeout(r, 500));
    refRow = await prisma.referral.findUnique({ where: { referredUserId: regUser?.id ?? '' } });
  }
  check('R2b atribusi tercatat ke referrer yang benar', refRow?.referrerId === V.id, refRow?.referrerId);

  console.log('\n── R3 kualifikasi aktif 30 hari');
  // regUser baru berumur 0 hari → belum qualified
  const A = await mkUser('a', { role: 'admin' }); cleanupUsers.push(A.id);
  if (!A.token) { console.log('FATAL: token admin tidak diperoleh (throttle) — jalankan ulang'); process.exit(1); }
  await call('POST', '/admin/membership/scan', { token: A.token });
  let row = await prisma.referral.findUnique({ where: { referredUserId: regUser.id } });
  check('R3a akun baru belum qualified', !row?.qualifiedAt);
  // tuakan akun ke 31 hari + login baru
  await prisma.user.update({
    where: { id: regUser.id },
    data: {
      createdAt: new Date(Date.now() - 31 * 86_400_000), lastLoginAt: new Date(),
      status: 'ACTIVE', emailVerified: new Date(), // jalur registrasi asli berstatus PENDING — uji membutuhkan akun aktif terverifikasi
    },
  });
  await prisma.referral.update({ where: { id: refRow.id }, data: { fraudFlags: null } });
  const scanRes = await call('POST', '/admin/membership/scan', { token: A.token });
  row = await prisma.referral.findUnique({ where: { referredUserId: regUser.id } });
  check('R3b 31 hari + aktif → qualified', !!row?.qualifiedAt);
  check('R3c scan ulang idempoten', (await call('POST', '/admin/membership/scan', { token: A.token })).status < 300);

  console.log('\n── R4 anti-kecurangan: early-access belum diklaim');
  const eaEmail = `e2e-mb2-ea-${stamp}@test.local`;
  const eaUser = await prisma.user.create({
    data: {
      email: eaEmail, name: 'EA User', passwordHash: await bcrypt.hash(password, 4),
      status: 'EARLY_ACCESS', emailVerified: new Date(),
      createdAt: new Date(Date.now() - 40 * 86_400_000), lastLoginAt: new Date(),
      createdById: V.id, birthDate: new Date(Date.UTC(1990, 0, 1)),
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
    },
  });
  cleanupUsers.push(eaUser.id);
  await prisma.referral.create({ data: { referrerId: V.id, referredUserId: eaUser.id, code: vUser.referralCode } });
  await call('POST', '/admin/membership/scan', { token: A.token });
  const eaRow = await prisma.referral.findUnique({ where: { referredUserId: eaUser.id } });
  check('R4 early-access belum diklaim tidak qualified', !eaRow?.qualifiedAt);

  console.log('\n── R5 same-IP ditandai, tidak diblokir');
  const ipUser = await prisma.user.create({
    data: {
      email: `e2e-mb2-ip-${stamp}@test.local`, name: 'IP User', passwordHash: await bcrypt.hash(password, 4),
      status: 'ACTIVE', emailVerified: new Date(), birthDate: new Date(Date.UTC(1990, 0, 1)),
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
    },
  });
  cleanupUsers.push(ipUser.id);
  await prisma.loginHistory.create({ data: { userId: V.id, identifier: V.email, status: 'SUCCESS', ipAddress: '111.222.3.4' } });
  await prisma.referral.create({ data: { referrerId: V.id, referredUserId: ipUser.id, code: vUser.referralCode, fraudFlags: ['same-ip'] } });
  await prisma.user.update({ where: { id: ipUser.id }, data: { createdAt: new Date(Date.now() - 35 * 86_400_000), lastLoginAt: new Date() } });
  await call('POST', '/admin/membership/scan', { token: A.token });
  const ipRow = await prisma.referral.findUnique({ where: { referredUserId: ipUser.id } });
  check('R5 same-ip ditandai tapi tetap qualified (tidak diblokir otomatis)', !!ipRow?.qualifiedAt);

  console.log('\n── R6 statistik');
  const stats = await call('GET', '/membership/referral', { token: V.token });
  check('R6 total+qualified menghitung benar', stats.body?.stats?.total >= 3 && stats.body?.stats?.qualified >= 2, JSON.stringify(stats.body?.stats));

  console.log(`\n═══ ${pass} PASS, ${fail} FAIL ═══`);
  if (failures.length) console.log('gagal: ' + failures.join(' | '));

  console.log('\n── cleanup');
  for (const id of cleanupUsers) {
    await prisma.referral.deleteMany({ where: { OR: [{ referrerId: id }, { referredUserId: id }] } }).catch(() => {});
    await prisma.agentApplication.deleteMany({ where: { userId: id } }).catch(() => {});
    await prisma.membershipEvent.deleteMany({ where: { userId: id } }).catch(() => {});
    await prisma.membership.deleteMany({ where: { userId: id } }).catch(() => {});
    await prisma.notification.deleteMany({ where: { userId: id } }).catch(() => {});
    await prisma.loginHistory.deleteMany({ where: { userId: id } }).catch(() => {});
    await prisma.userRole.deleteMany({ where: { userId: id } }).catch(() => {});
    await prisma.verificationToken.deleteMany({ where: { userId: id } }).catch(() => {});
    await prisma.user.delete({ where: { id } }).catch(() => {});
  }
  await prisma.$disconnect();
  process.exit(fail > 0 ? 1 : 0);
})().catch(async (e) => {
  console.error('FATAL', e);
  await prisma.$disconnect();
  process.exit(1);
});
