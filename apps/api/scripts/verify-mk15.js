/**
 * Verifikasi e2e MK-15 — gamifikasi market dengan anti-kecurangan, API dev :4000.
 *
 *   G1  BERI beda rumah selesai → pemilik menerima market_deal_done + market_give,
 *       penerima menerima market_deal_done.
 *   G2  Kesepakatan kedua pemilik yang sama di hari yang sama → pemilik terpotong
 *       batas harian (2/hari), tetapi lawannya tetap menerima — bukti cap hidup.
 *   G3  Kesepakatan SERUMAH (orang tua↔anak) → NOL poin kedua pihak.
 *   G4  Pasangan Z↔Y pertama menghasilkan poin; kesepakatan KEDUA pasangan yang
 *       sama dalam 7 hari → terblokir cooldown, terbukti dari sisi yang belum
 *       kena batas harian.
 *
 * Run: node scripts/verify-mk15.js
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
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json };
}
const d = (r) => r.body?.data ?? r.body;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function mkUser(name) {
  const email = `e2e-mk15-${name}-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: {
      email, name: `MK15 ${name}`, passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(), identityVerifiedAt: new Date(),
      phone: `+62858${stamp.slice(-5)}${name.length}${Math.floor(Math.random() * 900 + 100)}`,
    },
  });
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 4 && login.status === 429; i++) {
    await sleep(15000);
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  return { user, id: user.id, token: login.body?.accessToken ?? login.body?.data?.accessToken };
}

async function marketPoints(userId) {
  const rows = await prisma.point.findMany({ where: { userId } });
  return rows.filter((r) => r.metadata && typeof r.metadata === 'object' && r.metadata.marketRule === 'market');
}
const countByReason = (rows, needle) => rows.filter((r) => (r.reason ?? '').includes(needle)).length;

/** Alur BERI cepat sampai SELESAI: pasang → ajukan → setujui → serah dua pihak. */
async function completeBeri(owner, taker, title) {
  const cl = await call('POST', '/market/listings', {
    token: owner.token,
    body: { mode: 'BERI', title, description: 'uji mk15', circle: 'PUBLIK' },
  });
  if (cl.status !== 200 && cl.status !== 201) throw new Error(`pasang gagal ${cl.status} ${JSON.stringify(cl.body).slice(0, 120)}`);
  const listing = d(cl);
  const rq = await call('POST', `/market/listings/${listing.id}/deals`, { token: taker.token, body: {} });
  if (rq.status !== 200 && rq.status !== 201) throw new Error(`ajukan gagal ${rq.status} ${JSON.stringify(rq.body).slice(0, 160)}`);
  const deal = d(rq);
  const acc = await call('POST', `/market/deals/${deal.id}/accept`, { token: owner.token });
  if (acc.status !== 200 && acc.status !== 201) throw new Error(`setujui gagal ${acc.status} ${JSON.stringify(acc.body).slice(0, 120)}`);
  await call('POST', `/market/deals/${deal.id}/handover/SERAH`, { token: owner.token, body: {} });
  const h2 = await call('POST', `/market/deals/${deal.id}/handover/SERAH`, { token: taker.token, body: {} });
  const st = d(h2)?.dealStatus;
  if (st !== 'SELESAI') throw new Error(`kesepakatan tidak selesai: ${st} ${JSON.stringify(d(h2)).slice(0, 120)}`);
  await sleep(900); // penghargaan api-dan-lupa — beri waktu
  return { listing, deal };
}

async function main() {
  console.log('\n-- MK-15 gamifikasi market --');
  const X = await mkUser('pemilik');
  const Y = await mkUser('anak');
  const Z = await mkUser('tetangga');
  const W = await mkUser('kerabat');
  if (!X.token || !Y.token || !Z.token || !W.token) throw new Error('login gagal — API dev/rate limit?');

  // X orang tua Y — serumah tangga (kinSteps 1)
  const pX = await prisma.person.create({ data: { userId: X.id, displayName: 'Pemilik', sex: 'MALE', createdById: X.id } });
  const pY = await prisma.person.create({ data: { userId: Y.id, displayName: 'Anak', sex: 'FEMALE', createdById: Y.id } });
  await prisma.parentage.create({ data: { parentId: pX.id, childId: pY.id, kind: 'BIOLOGICAL', proposedById: X.id } });

  const before = {};
  for (const u of [X, Y, Z, W]) before[u.id] = (await marketPoints(u.id)).length;

  // ── G1: BERI beda rumah X→Z ──
  await completeBeri(X, Z, 'Beras 5kg untuk tetangga');
  const xG1 = await marketPoints(X.id);
  const zG1 = await marketPoints(Z.id);
  check('G1 pemilik menerima market_deal_done + market_give (2 penghargaan)',
    xG1.length - before[X.id] === 2 && countByReason(xG1, 'Memberi tanpa imbalan') === 1,
    `xPoints=${xG1.length - before[X.id]}`);
  check('G1b penerima menerima market_deal_done (1)', zG1.length - before[Z.id] === 1, `z=${zG1.length - before[Z.id]}`);

  // ── G2: kesepakatan kedua X di hari sama — X kena batas harian, W tetap ──
  await completeBeri(X, W, 'Panci untuk kerabat');
  const xG2 = await marketPoints(X.id);
  const wG2 = await marketPoints(W.id);
  check('G2 batas harian hidup — pemilik tidak menambah poin ketiga di hari sama',
    xG2.length === xG1.length, `x ${xG1.length}→${xG2.length}`);
  check('G2b lawan baru tetap menerima bagiannya', wG2.length - before[W.id] === 1, `w=${wG2.length - before[W.id]}`);

  // ── G3: serumah X→Y — nol poin ──
  await completeBeri(X, Y, 'Buku untuk anak');
  const xG3 = await marketPoints(X.id);
  const yG3 = await marketPoints(Y.id);
  check('G3 transaksi serumah (orang tua↔anak) tidak menghasilkan poin sama sekali',
    xG3.length === xG2.length && yG3.length === before[Y.id],
    `x ${xG2.length}→${xG3.length}, y ${before[Y.id]}→${yG3.length}`);

  // ── G4: pasangan Z↔Y dua kali — yang kedua terblokir cooldown ──
  await completeBeri(Z, Y, 'Sayur untuk keluarga anak');
  const yMid = await marketPoints(Y.id);
  check('G4 pasangan baru pertama tetap menghasilkan poin', yMid.length - yG3.length === 1,
    `y ${yG3.length}→${yMid.length}`);
  await completeBeri(Z, Y, 'Sayur lagi untuk keluarga anak');
  const yEnd = await marketPoints(Y.id);
  check('G4b kesepakatan kedua pasangan sama dalam 7 hari terblokir cooldown',
    yEnd.length === yMid.length, `y ${yMid.length}→${yEnd.length}`);

  // bersih-bersih
  const ids = [X, Y, Z, W].map((u) => u.id);
  await prisma.point.deleteMany({ where: { userId: { in: ids } } });
  const listings = await prisma.marketListing.findMany({ where: { ownerId: { in: ids } }, select: { id: true } });
  const lids = listings.map((l) => l.id);
  const deals = await prisma.marketDeal.findMany({ where: { listingId: { in: lids } }, select: { id: true } });
  const dids = deals.map((x) => x.id);
  await prisma.marketHandover.deleteMany({ where: { dealId: { in: dids } } });
  await prisma.marketDeal.deleteMany({ where: { id: { in: dids } } });
  await prisma.marketListing.deleteMany({ where: { id: { in: lids } } });
  await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
  await prisma.parentage.deleteMany({ where: { OR: [{ parentId: pX.id }, { childId: pY.id }] } });
  await prisma.person.deleteMany({ where: { id: { in: [pX.id, pY.id] } } });
  await prisma.userRole.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });

  console.log(`\n${pass} PASS, ${fail} FAIL`);
  if (fail > 0) { console.log('Gagal:', failures.join(', ')); process.exit(1); }
}

main().catch((e) => { console.error('FATAL', e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
