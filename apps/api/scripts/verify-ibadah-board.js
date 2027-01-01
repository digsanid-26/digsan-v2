/**
 * Verifikasi e2e IB-10 — dewan peninjau template ibadah.
 *
 *   D1..D3   Non-peninjau tidak dapat menyetujui/mengubah; admin TANPA keanggotaan peninjau
 *            pun ditolak — pemisahan otoritas operasional vs keagamaan ditegakkan server.
 *   D4..D6   Admin mengangkat peninjau; peninjau mengubah bobot draf lalu menyetujui;
 *            template tampil bukan-draf lagi di /ibadah/religions.
 *   D7..D9   Versi terkunci menolak edit dengan alasan jujur; revise membuat versi baru
 *            tanpa menyentuh versi lama; kunci duplikat ditolak.
 *   D10..D11 Pencabutan peninjau langsung mencabut kewenangan; non-admin tidak dapat mengangkat.
 *
 * Prasyarat: API dev berjalan. Run: node scripts/verify-ibadah-board.js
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

async function mkUser(key, roles = []) {
  const email = `e2e-ib10-${key}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: `IB10 ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(), birthDate: new Date(Date.UTC(1990, 0, 1)),
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
    },
  });
  // peran lewat tabel user_roles (bukan kolom di users)
  for (const r of roles) {
    const role = await prisma.role.findUnique({ where: { name: r } });
    if (role) await prisma.userRole.create({ data: { userId: user.id, roleId: role.id } });
  }
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 4 && login.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  return { user, id: user.id, email, token: login.body?.accessToken };
}

const cleanup = { users: [], members: [], templates: [] };

async function main() {
  console.log('IB-10 — dewan peninjau template');

  const A = await mkUser('admin', ['admin']);
  const P = await mkUser('peninjau');
  const X = await mkUser('biasa');
  cleanup.users.push(A.id, P.id, X.id);
  if (!A.token || !P.token || !X.token) { console.log('login gagal — hentikan'); process.exit(1); }

  // pastikan agama uji ada; template uji khusus agar tidak menyentuh template seed
  await prisma.religion.upsert({ where: { key: 'ISLAM' }, update: {}, create: { key: 'ISLAM', name: 'Islam' } });
  const tpl = await prisma.worshipTemplate.create({
    data: { religionKey: 'ISLAM', key: `uji_${stamp}`, name: 'Butir uji IB-10', kind: 'PLUS', defaultWeight: 1, version: 1 },
  });
  cleanup.templates.push(tpl.id);

  // D1 — orang biasa tidak dapat menyetujui
  const d1 = await call('POST', `/ibadah/board/templates/${tpl.id}/approve`, { token: X.token });
  check('D1 non-peninjau menyetujui → 403', d1.status === 403, `got ${d1.status}`);

  // D2 — admin TANPA keanggotaan peninjau pun ditolak: pemisahan otoritas
  const d2 = await call('POST', `/ibadah/board/templates/${tpl.id}/approve`, { token: A.token });
  check('D2 admin tanpa keanggotaan peninjau → tetap 403', d2.status === 403, `got ${d2.status}`);

  // D3 — non-admin tidak dapat mengangkat peninjau
  const d3 = await call('POST', '/ibadah/admin/board-members', { token: X.token, body: { religionKey: 'ISLAM', userId: P.id, title: 'Tokoh Uji' } });
  check('D3 non-admin mengangkat → 403', d3.status === 403, `got ${d3.status}`);

  // D4 — admin mengangkat peninjau
  const d4 = await call('POST', '/ibadah/admin/board-members', { token: A.token, body: { religionKey: 'ISLAM', userId: P.id, title: `Tokoh Uji ${stamp}` } });
  check('D4 admin mengangkat peninjau → 200/201', d4.status === 200 || d4.status === 201, `got ${d4.status} ${JSON.stringify(d4.body)}`);
  if (d4.body?.id) cleanup.members.push(d4.body.id);

  // D5 — peninjau melihat mejanya
  const d5 = await call('GET', '/ibadah/board/mine', { token: P.token });
  check('D5 peninjau melihat agamanya di /board/mine', d5.status === 200 && (d5.body ?? []).some((b) => b.religionKey === 'ISLAM' && b.title.includes('Tokoh Uji')), `got ${JSON.stringify(d5.body)}`);

  // D6 — peninjau mengubah bobot draf (wilayah keputusan peninjau, bukan pengembang)
  const d6 = await call('PUT', `/ibadah/board/templates/${tpl.id}`, { token: P.token, body: { defaultWeight: 3 } });
  check('D6 peninjau mengubah bobot draf → 200', d6.status === 200, `got ${d6.status}`);
  const tplAfterEdit = await prisma.worshipTemplate.findUnique({ where: { id: tpl.id } });
  check('D6b bobot benar-benar berubah', tplAfterEdit?.defaultWeight === 3, `got ${tplAfterEdit?.defaultWeight}`);

  // D7 — validasi bobot janggal
  const d7 = await call('PUT', `/ibadah/board/templates/${tpl.id}`, { token: P.token, body: { defaultWeight: -5 } });
  check('D7 bobot negatif → 400', d7.status === 400, `got ${d7.status}`);

  // D8 — peninjau menyetujui
  const d8 = await call('POST', `/ibadah/board/templates/${tpl.id}/approve`, { token: P.token });
  check('D8 peninjau menyetujui → approved', d8.status === 200 || d8.status === 201, `got ${d8.status}`);
  const tplApproved = await prisma.worshipTemplate.findUnique({ where: { id: tpl.id } });
  check('D8b approvedByBoardAt + approvedById terisi audit', !!tplApproved?.approvedByBoardAt && tplApproved?.approvedById === P.id, '');

  // D9 — versi terkunci menolak edit dengan alasan jujur
  const d9 = await call('PUT', `/ibadah/board/templates/${tpl.id}`, { token: P.token, body: { defaultWeight: 5 } });
  check('D9 edit versi terkunci → 400 menyebut terkunci', d9.status === 400 && JSON.stringify(d9.body).match(/terkunci|disetujui/i) !== null, `got ${d9.status} ${JSON.stringify(d9.body)}`);

  // D10 — revise membuat v2 draf; v1 tidak berubah sama sekali
  const d10 = await call('POST', `/ibadah/board/templates/${tpl.id}/revise`, { token: P.token });
  check('D10 revise → versi 2', (d10.status === 200 || d10.status === 201) && d10.body?.version === 2, `got ${d10.status} ${JSON.stringify(d10.body)}`);
  if (d10.body?.id) cleanup.templates.push(d10.body.id);
  const tplV1 = await prisma.worshipTemplate.findUnique({ where: { id: tpl.id } });
  check('D10b v1 tetap utuh (bobot 3, tetap terkunci)', tplV1?.defaultWeight === 3 && !!tplV1?.approvedByBoardAt, '');

  // D11 — kunci duplikat ditolak
  const d11 = await call('POST', '/ibadah/board/templates', { token: P.token, body: { religionKey: 'ISLAM', key: `uji_${stamp}`, name: 'Duplikat', kind: 'PLUS' } });
  check('D11 kunci duplikat → 400', d11.status === 400, `got ${d11.status}`);

  // D12 — mencabut peninjau mencabut kewenangan segera
  if (cleanup.members.length) {
    await call('DELETE', `/ibadah/admin/board-members/${cleanup.members[0]}`, { token: A.token });
    const d12 = await call('POST', `/ibadah/board/templates/${d10.body?.id ?? tpl.id}/approve`, { token: P.token });
    check('D12 peninjau tercabut tidak dapat menyetujui lagi → 403', d12.status === 403, `got ${d12.status}`);
  }

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  if (fail) console.log('gagal:', failures.join(' | '));

  try {
    await prisma.worshipTemplate.deleteMany({ where: { id: { in: cleanup.templates } } });
    await prisma.worshipBoardMember.deleteMany({ where: { userId: { in: cleanup.users } } });
    await prisma.userRole.deleteMany({ where: { userId: { in: cleanup.users } } });
    await prisma.user.deleteMany({ where: { id: { in: cleanup.users } } });
  } catch (e) { console.log('cleanup sebagian:', e.message); }
  await prisma.$disconnect();
  process.exit(fail ? 1 : 0);
}

main().catch(async (e) => { console.error('FATAL', e); await prisma.$disconnect(); process.exit(1); });
