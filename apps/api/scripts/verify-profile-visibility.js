/**
 * Verifikasi e2e konvergensi visibilitas profil server-side — API dev :4000.
 *
 *   V1   bawaan: tempat/tanggal lahir tidak keluar ke orang luar, bio/pekerjaan keluar.
 *   V2   membatasi bio ke FAMILY: orang luar tidak menerimanya, payload lain utuh.
 *   V3   membuka tanggal lahir ke PUBLIC: orang luar kini menerimanya.
 *   V4   keluarga (pemilik) tetap menerima semua bidang apa pun pengaturannya.
 *   V5   kunci bidang ngawur ditolak 400; nilai ngawur ditolak 400.
 *   V6   pengaturan tersimpan dan terbaca kembali di users/me.
 *   V7   mengganti nomor telepon mereset phoneVerified; mengirim ulang nomor sama tidak.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-profile-visibility.js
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

const cleanup = { users: [], trees: [] };

async function mkUser(tag, extra = {}) {
  const email = `e2e-vis-${tag}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: tag.toUpperCase(), passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(), username: `vis-${tag}-${stamp}`,
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
      bio: 'bio uji', occupation: 'Petani', education: 'SMA', hobbies: 'membaca',
      birthDate: new Date('1990-05-01'), birthPlace: 'Klaten',
      ...extra,
    },
  });
  cleanup.users.push(user.id);
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 4 && login.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  return { id: user.id, token: login.body?.accessToken, username: user.username };
}

(async () => {
  console.log(`\n== verify-profile-visibility — konvergensi server-side ==`);
  const A = await mkUser('a');
  const B = await mkUser('b');
  if (!A.token || !B.token) { console.log('LOGIN GAGAL — batal'); process.exit(1); }
  const tree = await prisma.familyTree.create({
    data: { userId: A.id, name: 'Keluarga Uji', slug: `vis-${A.username}`, layoutConfig: {}, layoutMembers: { self: { name: 'A', role: 'self' } } },
  });
  cleanup.trees.push(tree.id);
  const pub = (viewerToken) => call('GET', `/public/family/profile/${A.username}`, { token: viewerToken });

  // V1 — bawaan: bio/occupation keluar, birthDate/birthPlace tidak
  const v1 = await pub(B.token);
  const p1 = v1.body?.profile ?? {};
  check('V1 bawaan: bio & pekerjaan keluar ke orang luar', p1.bio === 'bio uji' && p1.occupation === 'Petani', JSON.stringify({ bio: p1.bio, occ: p1.occupation }));
  check('V1b bawaan: tempat & tanggal lahir TIDAK keluar ke orang luar', (p1.birthPlace ?? null) === null && (p1.birthDate ?? null) === null, `bp=${p1.birthPlace} bd=${p1.birthDate}`);

  // V2 — batasi bio ke FAMILY
  await call('PUT', '/users/me', { token: A.token, body: { profileVisibility: { bio: 'FAMILY' } } });
  const v2 = await pub(B.token);
  check('V2 bio dibatasi FAMILY tidak keluar ke orang luar', (v2.body?.profile?.bio ?? null) === null, `bio=${v2.body?.profile?.bio}`);

  // V3 — buka tanggal lahir ke PUBLIC
  await call('PUT', '/users/me', { token: A.token, body: { profileVisibility: { bio: 'FAMILY', birthDate: 'PUBLIC' } } });
  const v3 = await pub(B.token);
  check('V3 tanggal lahir dibuka PUBLIC kini keluar', !!v3.body?.profile?.birthDate, `bd=${v3.body?.profile?.birthDate}`);

  // V4 — pemilik (lingkup keluarga) tetap menerima semua
  const v4 = await pub(A.token);
  const p4 = v4.body?.profile ?? {};
  check('V4 pemilik tetap menerima semua bidang apa pun pengaturannya', p4.bio === 'bio uji' && !!p4.birthDate && p4.birthPlace === 'Klaten', JSON.stringify({ bio: p4.bio, bp: p4.birthPlace }));

  // V5 — validasi
  const badKey = await call('PUT', '/users/me', { token: A.token, body: { profileVisibility: { password: 'FAMILY' } } });
  const badVal = await call('PUT', '/users/me', { token: A.token, body: { profileVisibility: { bio: 'SEMUA' } } });
  check('V5 kunci & nilai ngawur ditolak 400', badKey.status === 400 && badVal.status === 400, `key=${badKey.status} val=${badVal.status}`);

  // V6 — tersimpan dan terbaca kembali
  const me = await call('GET', '/users/me', { token: A.token });
  check('V6 pengaturan terbaca kembali di users/me', me.body?.profileVisibility?.bio === 'FAMILY' && me.body?.profileVisibility?.birthDate === 'PUBLIC', JSON.stringify(me.body?.profileVisibility));

  // V7 — phoneVerified reset hanya bila nomor berubah
  const C = await mkUser('c');
  await prisma.user.update({ where: { id: C.id }, data: { phoneVerified: new Date() } });
  const meC0 = await call('GET', '/users/me', { token: C.token });
  const samePhone = meC0.body?.phone;
  await call('PUT', '/users/me', { token: C.token, body: { phone: samePhone } });
  const afterSame = await prisma.user.findUnique({ where: { id: C.id }, select: { phoneVerified: true } });
  check('V7a mengirim ulang nomor yang sama TIDAK mereset verifikasi', !!afterSame.phoneVerified, `pv=${afterSame.phoneVerified}`);
  const newPhone = `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`;
  await call('PUT', '/users/me', { token: C.token, body: { phone: newPhone } });
  const afterChange = await prisma.user.findUnique({ where: { id: C.id }, select: { phoneVerified: true } });
  check('V7b mengganti nomor MERESET verifikasi telepon', afterChange.phoneVerified === null, `pv=${afterChange.phoneVerified}`);

  console.log(`\n== HASIL: ${pass} PASS, ${fail} FAIL ==`);
  if (failures.length) console.log('gagal:', failures.join(', '));
})().catch((e) => { console.error('FATAL', e); process.exitCode = 1; })
  .finally(async () => {
    for (const t of cleanup.trees) await prisma.familyTree.delete({ where: { id: t } }).catch(() => {});
    for (const u of cleanup.users) await prisma.user.delete({ where: { id: u } }).catch(() => {});
    await prisma.$disconnect();
  });
