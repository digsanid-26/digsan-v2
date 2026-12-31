/**
 * Verifikasi e2e kolom agama profil — API dev :4000.
 *
 *   R1   agama tersimpan lewat profil; default visibilitas PRIVATE.
 *   R2   kunci agama tak dikenal ditolak 400.
 *   R3   PRIVATE: tidak keluar di profil publik, bahkan untuk pemilik sendiri yang login.
 *   R4   FAMILY: tampil untuk pemilik (termasuk lingkup keluarga), tidak untuk orang luar.
 *   R5   PUBLIC: tampil untuk siapa pun yang login.
 *   R6   mengosongkan agama menghapusnya; skor kelengkapan turun kembali 5.
 *   R7   agama menambah skor kelengkapan tepat 5 dan hilang dari daftar kekurangan.
 *   R8   visibilitas dapat diturunkan lagi — efeknya langsung.
 *   R9   nilai visibilitas ngawur ditolak validasi.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-religion.js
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

const cleanup = { users: [] };

async function mkUser(tag, opts = {}) {
  const email = `e2e-rel-${tag}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: tag.toUpperCase(), passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(), username: `rel-${tag}-${stamp}`,
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
      ...opts,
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

async function publicProfile(username, token) {
  // endpoint profil publik butuh auth atau token tautan — pakai auth
  return call('GET', `/public/family/profile/${username}`, { token });
}

(async () => {
  console.log(`\n== verify-religion — kolom agama profil ==`);
  const A = await mkUser('a');
  const B = await mkUser('b');
  if (!A.token || !B.token) { console.log('LOGIN GAGAL — batal'); process.exit(1); }

  // R1 — simpan agama, default PRIVATE
  const put1 = await call('PUT', '/users/me', { token: A.token, body: { religion: 'ISLAM' } });
  const me1 = await call('GET', '/users/me', { token: A.token });
  check('R1 agama tersimpan, visibilitas default PRIVATE', put1.status === 200 && me1.body?.religion === 'ISLAM' && me1.body?.religionVisibility === 'PRIVATE', JSON.stringify({ put: put1.status, me: me1.body?.religion, vis: me1.body?.religionVisibility }));

  // R2 — kunci ngawur ditolak
  const bad = await call('PUT', '/users/me', { token: A.token, body: { religion: 'AGAMA_NGADAT' } });
  check('R2 kunci agama tak dikenal ditolak 400', bad.status === 400, `status=${bad.status}`);

  // R7 — skor kelengkapan naik tepat 5, 'Agama' hilang dari missing
  const before = (await prisma.user.findUnique({ where: { id: B.id } })) && (await call('GET', '/users/me', { token: B.token })).body?.completeness;
  const missBefore = before?.missing ?? [];
  check('R7a akun tanpa agama mencantumkan Agama di daftar kekurangan', missBefore.includes('Agama'), JSON.stringify(missBefore));
  await call('PUT', '/users/me', { token: B.token, body: { religion: 'HINDU' } });
  const after = (await call('GET', '/users/me', { token: B.token })).body?.completeness;
  check('R7b mengisi agama menambah skor tepat 5 dan menghapus kekurangan', after && before && after.score === before.score + 5 && !after.missing.includes('Agama'), `${before?.score} -> ${after?.score}`);

  // R3 — PRIVATE tidak keluar di profil publik bahkan untuk pemilik
  // (permukaan publik bukan tempat data privat; pemilik membaca lewat /users/me)
  // Agar profil publik ada, pengguna harus terhubung ke tree — buat tree minimal langsung di DB.
  async function ensureTree(u) {
    const tree = await prisma.familyTree.create({
      data: {
        userId: u.id, name: 'Keluarga Uji', slug: `rel-${u.username}`,
        layoutConfig: {}, layoutMembers: { self: { name: u.username, role: 'self' } },
      },
    });
    return tree;
  }
  cleanup.trees = [];
  const tA = await ensureTree(A); cleanup.trees.push(tA.id);
  const tB = await ensureTree(B); cleanup.trees.push(tB.id);

  const pubSelf = await publicProfile(A.username, A.token);
  check('R3 PRIVATE tidak tampil di profil publik — bahkan untuk pemilik', pubSelf.status === 200 && (pubSelf.body?.profile?.religion ?? null) === null, JSON.stringify(pubSelf.body?.profile?.religion));

  // R4 — FAMILY: pemilik tampil, orang luar tidak
  await call('PUT', '/users/me', { token: A.token, body: { religionVisibility: 'FAMILY' } });
  const famSelf = await publicProfile(A.username, A.token);
  const famOther = await publicProfile(A.username, B.token);
  check('R4a FAMILY tampil untuk pemilik sendiri', famSelf.body?.profile?.religion === 'ISLAM', JSON.stringify(famSelf.body?.profile?.religion));
  check('R4b FAMILY tidak tampil untuk orang luar login', (famOther.body?.profile?.religion ?? null) === null, JSON.stringify(famOther.body?.profile?.religion));

  // R5 — PUBLIC tampil untuk siapa pun
  await call('PUT', '/users/me', { token: A.token, body: { religionVisibility: 'PUBLIC' } });
  const pubOther = await publicProfile(A.username, B.token);
  check('R5 PUBLIC tampil untuk pengguna lain', pubOther.body?.profile?.religion === 'ISLAM', JSON.stringify(pubOther.body?.profile?.religion));

  // R8 — turunkan lagi ke PRIVATE langsung berlaku
  await call('PUT', '/users/me', { token: A.token, body: { religionVisibility: 'PRIVATE' } });
  const again = await publicProfile(A.username, B.token);
  check('R8 menurunkan visibilitas langsung menyembunyikan', (again.body?.profile?.religion ?? null) === null, JSON.stringify(again.body?.profile?.religion));

  // R6 — kosongkan agama menghapusnya dan skor turun 5
  await call('PUT', '/users/me', { token: B.token, body: { religion: '' } });
  const meB2 = await call('GET', '/users/me', { token: B.token });
  check('R6 mengosongkan agama menghapusnya; skor kembali turun 5', meB2.body?.religion === null && meB2.body?.completeness?.score === before.score, `rel=${meB2.body?.religion} score=${meB2.body?.completeness?.score} vs ${before.score}`);

  // R9 — visibilitas ngawur ditolak
  const badVis = await call('PUT', '/users/me', { token: A.token, body: { religionVisibility: 'SEMUA_ORANG' } });
  check('R9 visibilitas tak dikenal ditolak 400', badVis.status === 400, `status=${badVis.status}`);

  console.log(`\n== HASIL: ${pass} PASS, ${fail} FAIL ==`);
  if (failures.length) console.log('gagal:', failures.join(', '));
})().catch((e) => { console.error('FATAL', e); process.exitCode = 1; })
  .finally(async () => {
    for (const t of cleanup.trees ?? []) await prisma.familyTree.delete({ where: { id: t } }).catch(() => {});
    for (const u of cleanup.users) await prisma.user.delete({ where: { id: u } }).catch(() => {});
    await prisma.$disconnect();
  });
