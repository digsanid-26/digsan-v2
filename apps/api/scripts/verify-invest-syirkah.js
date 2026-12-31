/**
 * Verifikasi e2e KP-15 — migrasi /invest ke penyertaan bagi-hasil — API dev :4000.
 *
 *   K1..K2  Migrasi: kunci variabel berganti (kebutuhanModal/nisbahPenyerta ada,
 *           investmentAmount/dividendPayout tidak), halaman PUBLISHED turun ke ARCHIVED.
 *   K3..K5  Render endpoint memakai statistik syirkah (kebutuhanModal, nisbahPenyerta,
 *           bagiHasilPoolTotal) — TIDAK ada equityPercent/postMoney/dividends;
 *           matematika pool jujur (rantai rugi tertutup sebelum ada bagi hasil).
 *   K6..K8  Template seed syirkah: terbentuk lengkap dengan kunci baru, CTA contact
 *           menaut ke /koperasi, tidak ada bahasa saham/dividen/pre-money di payload
 *           (penyebutan negatif edukatif «bukan penjualan saham» dikecualikan dengan sadar).
 *
 * Prasyarat: API dev berjalan (`node dist/main`). Run: node scripts/verify-invest-syirkah.js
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

const cleanup = { users: [], pages: [] };

(async () => {
  console.log('── K1..K2 keadaan migrasi di DB');
  const keys = await prisma.investVariable.findMany({ select: { key: true }, distinct: ['key'] });
  const keyList = keys.map((k) => k.key);
  check('K1 kunci syirkah menggantikan kunci lama',
    !keyList.includes('investmentAmount') && !keyList.includes('dividendPayout'),
    `keys: ${keyList.join(',')}`);
  const publishedCount = await prisma.investPage.count({ where: { status: 'PUBLISHED' } });
  check('K2 tidak ada halaman berbahasa lama yang masih PUBLISHED', publishedCount === 0, `published: ${publishedCount}`);

  console.log('\n── setup: admin + halaman syirkah berisi angka');
  const email = `e2e-kp15-${stamp}@test.local`;
  const role = await prisma.role.findUnique({ where: { name: 'admin' } });
  const admin = await prisma.user.create({
    data: {
      email, name: 'KP15', passwordHash: await bcrypt.hash(password, 4), status: 'ACTIVE',
      emailVerified: new Date(),
      phone: `+628${Math.floor(Math.random() * 9000000000 + 1000000000)}`,
      ...(role ? { userRoles: { create: { roleId: role.id } } } : {}),
    },
  });
  cleanup.users.push(admin.id);
  let login = await call('POST', '/auth/login', { body: { email, password } });
  for (let i = 0; i < 4 && login.status === 429; i++) {
    await new Promise((r) => setTimeout(r, 15000));
    login = await call('POST', '/auth/login', { body: { email, password } });
  }
  const token = login.body?.accessToken;

  // halaman uji berisi angka: pendapatan 1200/thn (100 user × 1 imp × 1000/1000 × 12),
  // margin -50,-25,25,50,50 → laba -600,-300,300,600,600 ; nisbah 50 → pool Y5 = 300
  const page = await prisma.investPage.create({
    data: {
      slug: `kp15-uji-${stamp}`,
      title: 'Uji Syirkah',
      status: 'PUBLISHED',
      createdById: admin.id,
      sections: { create: [{ type: 'stats', sortOrder: 0, hidden: false, config: { title: 'Iktisar' } }] },
      variables: {
        create: [
          { key: 'kebutuhanModal', kind: 'money', value: '500000000' },
          { key: 'nisbahPenyerta', kind: 'percent', value: '50' },
          ...[1, 2, 3, 4, 5].map((y) => ({ key: `usersY${y}`, kind: 'number', value: '100' })),
          { key: 'adImpressionsPerUser', kind: 'number', value: '1' },
          { key: 'cpmRate', kind: 'money', value: '1000' },
          ...[-50, -25, 25, 50, 50].map((m, i) => ({ key: `netMarginY${i + 1}`, kind: 'percent', value: String(m) })),
        ],
      },
    },
  });
  cleanup.pages.push(page.id);

  console.log('\n── K3..K5 render memakai statistik syirkah');
  const render = await call('GET', `/invest/kp15-uji-${stamp}`, { token });
  check('K3 halaman terender untuk admin', render.status === 200, `status ${render.status} ${JSON.stringify(render.body).slice(0, 120)}`);
  const stats = render.body?.stats ?? {};
  check('K4 statistik syirkah hadir — kebutuhanModal & nisbah', stats.kebutuhanModal === 500000000 && stats.nisbahPenyerta === 50, JSON.stringify(stats).slice(0, 150));
  check('K4b TIDAK ada sisa statistik ekuitas', !('equityPercent' in stats) && !('postMoney' in stats) && !('dividends' in stats), Object.keys(stats).join(','));
  // pool kolektif (frac=1): hanya Y5 = 300 — rugi awal harus tertutup dulu
  check('K5 matematika pool jujur: rugi tertutup sebelum bagi hasil', stats.bagiHasilPoolTotal === 300, `total ${stats.bagiHasilPoolTotal}`);
  const pools = (stats.projection ?? []).map((y) => y.bagiHasilPool);
  check('K5b proyeksi per tahun benar [0,0,0,0,300]', JSON.stringify(pools) === JSON.stringify([0, 0, 0, 0, 300]), JSON.stringify(pools));

  console.log('\n── K6..K8 template seed syirkah');
  const { execSync } = require('child_process');
  try {
    execSync(`npx ts-node prisma/seed-invest-template.ts kp15-tpl-${stamp}`, { cwd: process.cwd(), stdio: 'pipe', timeout: 120000 });
  } catch (e) {
    console.log('  info: seed stderr', String(e.stderr ?? e).slice(0, 200));
  }
  const tpl = await prisma.investPage.findUnique({
    where: { slug: `kp15-tpl-${stamp}` },
    include: { sections: true, variables: true },
  });
  if (tpl) cleanup.pages.push(tpl.id);
  check('K6 template syirkah terbentuk', !!tpl, 'seed tidak menghasilkan halaman');
  if (tpl) {
    const tplKeys = tpl.variables.map((v) => v.key);
    check('K6b kunci template baru semua', tplKeys.includes('kebutuhanModal') && tplKeys.includes('nisbahPenyerta') && !tplKeys.includes('investmentAmount') && !tplKeys.includes('preMoneyValuation'), tplKeys.slice(0, 5).join(','));
    const contact = tpl.sections.find((s) => s.type === 'contact');
    check('K7 CTA contact mengarah ke jalur koperasi', contact?.config?.href === '/koperasi', JSON.stringify(contact?.config ?? {}).slice(0, 150));
    // K8 — pemindaian bahasa terlarang di seluruh config; «bukan penjualan saham» edukatif dikecualikan sadar
    const allText = JSON.stringify(tpl.sections.map((s) => s.config));
    const forbidden = ['pre-money', 'preMoney', 'dividen', 'Dividen', 'equity', 'Equity', 'post-money', 'RUPS', 'valuasi'];
    const hits = forbidden.filter((w) => allText.includes(w));
    check('K8a tidak ada bahasa dividen/valuasi/equity/RUPS', hits.length === 0, `hits: ${hits.join(',')}`);
    const sahamPositif = (allText.match(/saham/gi) ?? []).length;
    const sahamNegatif = (allText.match(/bukan (penjualan|pembelian) saham/gi) ?? []).length;
    check('K8b «saham» hanya muncul dalam konstruksi negatif edukatif', sahamPositif === sahamNegatif, `total ${sahamPositif} vs negatif ${sahamNegatif}`);
  }

  console.log(`\n═══ KP-15: ${pass} PASS, ${fail} FAIL ═══`);
  if (failures.length) console.log('gagal:', failures.join(', '));
})()
  .catch((e) => { console.error('FATAL', e); fail++; })
  .finally(async () => {
    for (const pid of cleanup.pages) await prisma.investPage.delete({ where: { id: pid } }).catch(() => {});
    for (const id of cleanup.users) {
      await prisma.userAppPreference.deleteMany({ where: { userId: id } }).catch(() => {});
      await prisma.userRole.deleteMany({ where: { userId: id } }).catch(() => {});
      await prisma.user.delete({ where: { id } }).catch(() => {});
    }
    await prisma.$disconnect();
    process.exit(fail ? 1 : 0);
  });
