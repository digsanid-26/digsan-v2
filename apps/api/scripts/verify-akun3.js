/**
 * Verifikasi e2e AKUN-03 hook — kelengkapan memengaruhi badge & syarat verifikasi — API dev :4000.
 *
 *   B1..B3  Badge «Profil Lengkap» ada dengan requirement completeness_score 90;
 *           pengguna lengkap (>=90) mendapatkannya setelah penulisan profil;
 *           pengguna di bawah 90 TIDAK mendapatkannya (bukan dekorasi).
 *   G1..G3  Gerbang verifikasi: akun kosong ditolak 400 dengan pesan jujur
 *           menyebut skor & kekurangan; akun lengkap lolos gerbang.
 *
 * Catatan jujur cakupan: phoneVerified & Person graf dipasang langsung di DB —
 * yang diuji adalah logika requirement + pengkabelan pemicu, bukan ulang alur OTP
 * (alur OTP punya verifikasinya sendiri di MB-05).
 *
 * Prasyarat: API dev berjalan (`node dist/main`). Run: node scripts/verify-akun3.js
 */
const bcrypt = require('bcryptjs');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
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

async function call(method, path_, { token, body } = {}) {
  const res = await fetch(`${API}${path_}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json?.data !== undefined && json?.timestamp ? json.data : json };
}

const cleanup = { users: [], persons: [], verifs: [] };

async function mkUser(tag) {
  const email = `e2e-akun3-${tag}-${stamp}@test.local`;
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

async function pollBadge(userId, tries = 12) {
  for (let i = 0; i < tries; i++) {
    const ub = await prisma.userBadge.findMany({ where: { userId }, include: { badge: true } });
    if (ub.length) return ub;
    await new Promise((r) => setTimeout(r, 500));
  }
  return [];
}

(async () => {
  console.log('── B1 badge Profil Lengkap ada dengan requirement benar');
  const badge = await prisma.badge.findUnique({ where: { name: 'Profil Lengkap' }, include: { requirements: true } });
  check('B1 badge ada di DB (migrasi)', !!badge, '');
  const req = badge?.requirements?.[0];
  check('B1b requirement completeness_score >= 90', req?.type === 'completeness_score' && req?.value === 90, JSON.stringify(req));

  console.log('\n── setup: dua user');
  const full = await mkUser('full');
  const empty = await mkUser('empty');

  console.log('\n── B2 user lengkap mendapat badge setelah penulisan profil');
  // lengkapi nyaris semua lewat API (jujur: lewat permukaan publik)
  const avatarBuf = await sharp({ create: { width: 32, height: 32, channels: 3, background: { r: 10, g: 160, b: 90 } } }).jpeg().toBuffer();
  const fd = new FormData();
  fd.append('file', new Blob([avatarBuf], { type: 'image/jpeg' }), 'a.jpg');
  await fetch(`${API}/users/me/avatar`, { method: 'POST', headers: { authorization: `Bearer ${full.token}` }, body: fd }).catch(() => {});
  // phoneVerified & kinship dipasang di DB — lihat catatan cakupan di header
  await prisma.user.update({ where: { id: full.id }, data: { phoneVerified: new Date(), birthDate: new Date(Date.UTC(1990, 0, 1)) } });
  const person = await prisma.person.create({
    data: { userId: full.id, givenName: 'FULL', gender: 'MALE' },
  }).catch(async (e) => {
    // skema Person mungkin beda — selidiki kolom minimal
    console.log('  info: person create error', String(e).slice(0, 150));
    return null;
  });
  if (person) cleanup.persons.push(person.id);
  await call('PUT', '/users/me', {
    token: full.token,
    body: { bio: 'petani dan perangkat desa', birthPlace: 'Bantul', education: 'SMA', occupation: 'Wiraswasta', hobbies: 'membaca' },
  });
  const meFull = await call('GET', '/users/me', { token: full.token });
  const scoreFull = meFull.body?.completeness?.score;
  check('B2a skor user lengkap >= 90', scoreFull >= 90, `score ${scoreFull} missing: ${(meFull.body?.completeness?.missing ?? []).join(',')}`);
  const badgesFull = await pollBadge(full.id);
  check('B2b badge Profil Lengkap dianugerahkan', badgesFull.some((ub) => ub.badge?.name === 'Profil Lengkap'), `badges: ${badgesFull.map((b) => b.badge?.name).join(',')}`);

  console.log('\n── B3 user kosong TIDAK mendapat badge');
  await call('PUT', '/users/me', { token: empty.token, body: { bio: 'sedikit saja' } });
  const badgesEmpty = await pollBadge(empty.id, 6);
  check('B3 tidak ada badge untuk akun nyaris kosong', !badgesEmpty.some((ub) => ub.badge?.name === 'Profil Lengkap'), `badges: ${badgesEmpty.map((b) => b.badge?.name).join(',')}`);

  console.log('\n── G1..G2 gerbang verifikasi identitas');
  const imgA = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 200, g: 200, b: 200 } } }).jpeg().toBuffer();
  const imgB = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 150, g: 150, b: 160 } } }).jpeg().toBuffer();
  // NOTE: fullName dikirim sebagai field form — bukan query; perbaiki: kirim sebagai field multipart
  async function submitVerification2(token) {
    const fdv = new FormData();
    fdv.append('fullName', 'Nama Lengkap Uji');
    fdv.append('nik', '3501234567890001');
    fdv.append('files', new Blob([imgA], { type: 'image/jpeg' }), 'ktp.jpg');
    fdv.append('files', new Blob([imgB], { type: 'image/jpeg' }), 'selfie.jpg');
    const res = await fetch(`${API}/verification/submit`, {
      method: 'POST', headers: { authorization: `Bearer ${token}` }, body: fdv,
    });
    const j = await res.json().catch(() => ({}));
    return { status: res.status, body: j?.data !== undefined && j?.timestamp ? j.data : j };
  }

  const rej = await submitVerification2(empty.token);
  check('G1 akun kosong ditolak gerbang 400', rej.status === 400, `status ${rej.status} ${JSON.stringify(rej.body).slice(0, 150)}`);
  const msg = rej.body?.message ?? '';
  check('G2 pesan jujur menyebut skor & kekurangan & Atur Akun',
    /skor \d+\/100/.test(msg) && msg.includes('Atur Akun'), msg.slice(0, 160));

  console.log('\n── G3 akun lengkap lolos gerbang');
  const acc = await submitVerification2(full.token);
  check('G3 pengajuan akun lengkap diterima (bukan 400 gerbang)', acc.status === 201 || acc.status === 200, `status ${acc.status} ${JSON.stringify(acc.body).slice(0, 150)}`);
  if (acc.body?.id) cleanup.verifs.push(acc.body.id);

  console.log(`\n═══ AKUN-03 hook: ${pass} PASS, ${fail} FAIL ═══`);
  if (failures.length) console.log('gagal:', failures.join(', '));
})()
  .catch((e) => { console.error('FATAL', e); fail++; })
  .finally(async () => {
    // musnahkan berkas terenkripsi uji sebelum menghapus barisnya
    const dir = path.join(process.cwd(), 'private', 'verification');
    for (const vid of cleanup.verifs) {
      for (const suffix of ['-a.enc', '-b.enc']) {
        try { fs.unlinkSync(path.join(dir, `${vid}${suffix}`)); } catch {}
      }
    }
    await prisma.identityVerification.deleteMany({ where: { userId: { in: cleanup.users } } }).catch(() => {});
    await prisma.userBadge.deleteMany({ where: { userId: { in: cleanup.users } } }).catch(() => {});
    for (const pid of cleanup.persons) await prisma.person.delete({ where: { id: pid } }).catch(() => {});
    await prisma.userAppPreference.deleteMany({ where: { userId: { in: cleanup.users } } }).catch(() => {});
    for (const id of cleanup.users) await prisma.user.delete({ where: { id } }).catch(() => {});
    await prisma.$disconnect();
    process.exit(fail ? 1 : 0);
  });
