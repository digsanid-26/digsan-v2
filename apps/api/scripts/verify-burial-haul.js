/**
 * Verifikasi e2e PS-17 — pengingat haul/peringatan wafat — terhadap API dev :4000.
 *
 *   H1..H2   Konfigurasi tersimpan lewat upsert (sanitize: nilai janggal dibuang).
 *   H3..H4   Scan: pengingat d3 jatuh tempo terkirim ke kerabat (in-app), tercatat di sent.
 *   H5..H6   Idempoten: scan kedua tidak mengirim ulang.
 *   H7       Konfigurasi null mematikan pengingat.
 *   H8       Non-admin tidak dapat memicu scan manual.
 *
 * Prasyarat: API dev berjalan (`node dist/main`). Run: node scripts/verify-burial-haul.js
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
  const email = `e2e-haul-${key}-${stamp}@test.local`;
  const r = opts.role ? await prisma.role.findUnique({ where: { name: opts.role } }) : null;
  const user = await prisma.user.create({
    data: {
      email, name: `Haul ${key}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(), birthDate: new Date(Date.UTC(1990, 0, 1)),
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
      ...(r ? { userRoles: { create: { roleId: r.id } } } : {}),
    },
  });
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 4 && login.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  return { user, id: user.id, email, token: login.body?.accessToken };
}

const cleanup = { users: [], persons: [] };

(async () => {
  console.log('── setup: pengelola S, anak C (penerima), admin A; almarhum wafat 3 hari lalu');
  const S = await mkUser('s'); cleanup.users.push(S.id);
  const C = await mkUser('c'); cleanup.users.push(C.id);
  const A = await mkUser('a', { role: 'admin' }); cleanup.users.push(A.id);

  const death = new Date(Date.now() - 3 * 86_400_000);
  const D = await prisma.person.create({
    data: {
      displayName: `Almarhum Haul ${stamp}`, vitalStatus: 'DECEASED', sex: 'MALE', createdById: S.id,
      deathDate: death, deathDatePrecision: 'EXACT',
    },
  });
  cleanup.persons.push(D.id);
  await prisma.personSteward.create({ data: { personId: D.id, userId: S.id, role: 'PRIMARY' } });
  const pC = await prisma.person.create({ data: { userId: C.id, displayName: `Anak Haul ${stamp}`, vitalStatus: 'LIVING', sex: 'MALE', createdById: C.id } });
  cleanup.persons.push(pC.id);
  await prisma.parentage.create({ data: { parentId: D.id, childId: pC.id, kind: 'BIOLOGICAL', certainty: 'CONFIRMED', status: 'CONFIRMED', proposedById: S.id } });

  console.log('\n── H1..H2 konfigurasi lewat upsert');
  const put = await call('PUT', `/genealogy/persons/${D.id}/burial`, {
    token: S.token,
    body: {
      cemeteryName: `TPU Haul ${stamp}`,
      haulReminders: { days: [3, 999, 'x', 40], annualMasehi: true },
    },
  });
  check('H1 upsert menerima konfigurasi haul', put.status === 200, `status ${put.status} ${JSON.stringify(put.body).slice(0, 150)}`);
  const stored = await prisma.burial.findUnique({ where: { personId: D.id } });
  const cfg = stored?.haulReminders;
  check('H2 konfigurasi tersanitasi: 999/x dibuang, urut, masehi true',
    cfg && JSON.stringify(cfg.days) === '[3,40]' && cfg.annualMasehi === true,
    JSON.stringify(cfg));

  console.log('\n── H3..H4 scan mengirim ke kerabat');
  const scan1 = await call('POST', '/genealogy/admin/burial-haul-scan', { token: A.token });
  check('H3 scan admin berjalan', scan1.status === 200 || scan1.status === 201, `status ${scan1.status}`);
  const notifs = await prisma.notification.findMany({
    where: { userId: C.id },
    orderBy: { createdAt: 'desc' }, take: 8,
  });
  const haulNotif = notifs.find((n) => n.title?.includes('3 hari') || n.message?.includes('3 hari'));
  check('H4 anak menerima notifikasi pengingat 3 hari', !!haulNotif, `notifs: ${notifs.map((n) => n.title).join('|').slice(0, 140)}`);

  console.log('\n── H5..H6 idempoten');
  const sentKeys = (await prisma.burial.findUnique({ where: { personId: D.id } }))?.haulRemindersSent;
  check('H5 kunci d3 tercatat terkirim', Array.isArray(sentKeys) && sentKeys.includes('d3'), JSON.stringify(sentKeys));
  const before = await prisma.notification.count({ where: { userId: C.id } });
  await call('POST', '/genealogy/admin/burial-haul-scan', { token: A.token });
  const after = await prisma.notification.count({ where: { userId: C.id } });
  check('H6 scan kedua tidak mengirim ulang (idempoten)', after === before, `${before} -> ${after}`);

  console.log('\n── H7 null mematikan pengingat');
  const v = (await call('GET', `/genealogy/persons/${D.id}/burial`, { token: S.token })).body.burial.version;
  const off = await call('PUT', `/genealogy/persons/${D.id}/burial`, { token: S.token, body: { version: v, haulReminders: null } });
  const cfgAfter = (await prisma.burial.findUnique({ where: { personId: D.id } }))?.haulReminders;
  check('H7 null mematikan pengingat', off.status === 200 && cfgAfter === null, `status ${off.status} cfg ${JSON.stringify(cfgAfter)}`);

  console.log('\n── H8 non-admin tidak dapat memicu scan');
  const denied = await call('POST', '/genealogy/admin/burial-haul-scan', { token: S.token });
  check('H8 non-admin 403/401', [401, 403].includes(denied.status), `status ${denied.status}`);

  console.log(`\n═══ ${pass} PASS, ${fail} FAIL ═══`);
  if (fail) console.log('Gagal:', failures.join(', '));

  // bersih-bersih
  const bids = (await prisma.burial.findMany({ where: { personId: { in: cleanup.persons } }, select: { id: true } })).map((b) => b.id);
  await prisma.burialRevision.deleteMany({ where: { burialId: { in: bids } } });
  await prisma.burialPhoto.deleteMany({ where: { burialId: { in: bids } } });
  await prisma.burialProposal.deleteMany({ where: { personId: { in: cleanup.persons } } });
  await prisma.burial.deleteMany({ where: { personId: { in: cleanup.persons } } });
  await prisma.notification.deleteMany({ where: { userId: { in: cleanup.users } } });
  await prisma.parentage.deleteMany({ where: { OR: [{ parentId: { in: cleanup.persons } }, { childId: { in: cleanup.persons } }] } });
  await prisma.personSteward.deleteMany({ where: { personId: { in: cleanup.persons } } });
  await prisma.personRevision.deleteMany({ where: { personId: { in: cleanup.persons } } });
  await prisma.person.deleteMany({ where: { id: { in: cleanup.persons } } });
  for (const uid of cleanup.users) {
    await prisma.userRole.deleteMany({ where: { userId: uid } }).catch(() => undefined);
  }
  await prisma.user.deleteMany({ where: { id: { in: cleanup.users } } });
  await prisma.$disconnect();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error('FATAL', e); await prisma.$disconnect(); process.exit(2); });
