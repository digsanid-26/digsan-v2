/**
 * Keluarga demo publik (/family/family-demo) — e2e terhadap API dev di :4000.
 *
 * Prasyarat: `npx ts-node prisma/seed-family-demo.ts` sudah dijalankan.
 *   cd apps/api && node scripts/verify-family-demo.js
 * Aman diulang: pengguna uji, orang uji, dan kandidat merge uji dibersihkan.
 */
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const API = 'http://localhost:4000/api';
const stamp = Date.now().toString(36);

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body == null ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* bukan JSON */ }
  return { status: res.status, body: json?.data ?? json, text };
}

let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  PASS ${name}`); } else { fail++; console.log(`  FAIL ${name}  ${detail}`); }
}

(async () => {
  const demoUser = await prisma.user.findUnique({ where: { email: 'keluarga-demo@demo.digsan.invalid' } });
  if (!demoUser) { console.error('Demo belum di-seed: npx ts-node prisma/seed-family-demo.ts'); process.exit(1); }
  const demoPersons = await prisma.person.findMany({ where: { createdById: demoUser.id }, select: { id: true, displayName: true } });
  const demoIds = new Set(demoPersons.map((p) => p.id));
  const byName = (n) => demoPersons.find((p) => p.displayName === n);

  const adminRole = await prisma.role.findUnique({ where: { name: 'admin' } });
  const email = `e2e-demo-${stamp}@test.local`;
  const user = await prisma.user.create({
    data: { email, name: 'Penguji Demo', passwordHash: await bcrypt.hash('VerifyPass1!', 4), status: 'ACTIVE', emailVerified: new Date(), userRoles: { create: { roleId: adminRole.id } } },
  });
  const token = (await call('POST', '/auth/login', { body: { email, password: 'VerifyPass1!' } })).body?.accessToken;
  const cleanup = { persons: [], parentages: [] };

  try {
    console.log('Keluarga demo publik');
    if (!token) throw new Error('login penguji gagal (throttle? tunggu semenit lalu ulangi)');

    // ── Akses tanpa login ──
    const fam = await call('GET', '/public/family/family-demo');
    check('D1 halaman demo terbuka tanpa login, ditandai demo', fam.status === 200 && fam.body?.demo === true && /Demo/.test(fam.body?.name ?? ''), `${fam.status} ${fam.text.slice(0, 160)}`);
    check('D1b demo tidak membocorkan akun pengelola', fam.body?.owner === null);

    const view = await call('GET', '/public/family/view/family-demo');
    const persons = view.body?.persons ?? [];
    const names = persons.map((p) => p.displayName);
    check('D2 graf demo terbuka tanpa login', view.status === 200 && persons.length >= 35, `${view.status} n=${persons.length}`);
    check('D2b empat generasi ke atas sampai buyut (R.M. Wiryodiprojo) tampil', names.includes('R.M. Wiryodiprojo') && names.includes('Kartowiryo') && names.includes('Soedarmo Wiryawan'));
    check('D2c saudara, ipar, sepupu, keponakan tampil', ['Bambang Wiryawan', 'Sri Wahyuni', 'Heru Wiryawan', 'Yoga Wiryawan', 'Rudi Harsono'].every((n) => names.includes(n)), names.join(', ').slice(0, 300));
    const deceased = persons.filter((p) => p.vitalStatus === 'DECEASED').length;
    check('D3 anggota yang telah wafat tercatat', deceased >= 10, `wafat=${deceased}`);
    const unions = view.body?.unions ?? [];
    check('D4 cerai hidup + menikah lagi (Arif: Rina → Dewi) dan cerai mati (Sri: Joko → Teguh)',
      unions.some((u) => u.status === 'DIVORCED') && unions.filter((u) => u.status === 'WIDOWED').length >= 3 && names.includes('Rina Marlina') && names.includes('Teguh Prasetyo'),
      JSON.stringify(unions.map((u) => u.status)));
    check('D4b saudara seibu (Fajar, anak Rina dari pernikahan kedua) ikut tampil', names.includes('Fajar Gunawan'));

    const minors = persons.filter((p) => p.private);
    check('D5 cucu di bawah umur dianonimkan bagi pengunjung — aturan privasi F5-13 tetap berlaku di demo',
      minors.length === 2 && !names.includes('Kirana Wiryawan') && !names.includes('Nayla Pratama') && minors.every((m) => m.photo === null && m.unitSlug === null),
      `private=${minors.length}`);
    check('D5b cucu dewasa tetap bernama', names.includes('Raka Wiryawan') && names.includes('Bima Wiryawan'));

    const slugs = [...new Set(persons.map((p) => p.unitSlug).filter(Boolean))];
    check('D6 semua tautan halaman keluarga mengarah ke unit demo', slugs.length >= 10 && slugs.every((s) => s === 'family-demo' || s.startsWith('family-demo-')), slugs.join(','));
    const other = slugs.find((s) => s !== 'family-demo');
    const otherView = await call('GET', `/public/family/view/${other}`);
    const otherFam = await call('GET', `/public/family/${other}`);
    check('D6b halaman keluarga demo lain juga terbuka tanpa login', otherView.status === 200 && otherFam.status === 200 && otherFam.body?.demo === true, `${other}: ${otherView.status}/${otherFam.status}`);

    // mode tampilan: anak angkat hilang di Nasab, tampil di Hukum
    const nasab = (await call('GET', '/public/family/view/family-demo?mode=nasab')).body?.persons ?? [];
    check('D7 mode Nasab: anak angkat (Eka) tidak dinasabkan; mode Hukum: tampil', !nasab.some((p) => p.displayName === 'Eka Wiryawan') && names.includes('Eka Wiryawan'));

    // ── Keluarga nyata tetap tertutup ──
    const realUnit = await prisma.familyUnit.findFirst({ where: { NOT: { slug: { startsWith: 'family-demo' } }, OR: [{ unionId: { not: null } }, { singlePersonId: { not: null } }] }, select: { slug: true } });
    if (realUnit) {
      const realAnon = await call('GET', `/public/family/${realUnit.slug}`);
      const realAnonView = await call('GET', `/public/family/view/${realUnit.slug}`);
      check('D8 keluarga NYATA tetap menolak pengunjung tanpa login/token (403)', realAnon.status === 403 && realAnonView.status === 403, `${realAnon.status}/${realAnonView.status}`);
      const realAuthed = await call('GET', `/public/family/${realUnit.slug}`, { token });
      check('D8b halaman keluarga graf-murni (tanpa tree lama) terbuka bagi yang login — dulu 404', realAuthed.status === 200 && realAuthed.body?.demo === false, `${realAuthed.status} ${realAuthed.text.slice(0, 120)}`);
    } else {
      console.log('  (lewati D8: tidak ada unit keluarga nyata di DB dev)');
    }
    const ghost = await call('GET', '/public/family/family-demo-tidak-ada');
    check('D8c slug berawalan demo yang tidak ada tetap ditolak (bukan dibuka karena namanya)', ghost.status === 403, `${ghost.status}`);

    // ── Isolasi data fiktif ──
    const bagas = byName('Bagas Wiryawan');
    const claim = await call('POST', `/genealogy/persons/${bagas.id}/claim`, { token });
    const cand = await prisma.mergeCandidate.count({ where: { OR: [{ personAId: bagas.id }, { personBId: bagas.id }] } });
    check('D9 orang demo tidak bisa diklaim («ini saya») dan tidak ada usulan merge tercipta', claim.status === 403 && cand === 0, `${claim.status} cand=${cand}`);

    // Orang NYATA bernama sama yang (dipaksa) berbagi anak dengan orang demo → pasangan
    // ini akan diusulkan sebagai duplikat bila tidak difilter.
    const fake = await prisma.person.create({
      data: { displayName: 'Arif Wiryawan', sex: 'MALE', birthDate: new Date('1958-06-14T00:00:00Z'), birthDatePrecision: 'EXACT', createdById: user.id, privacy: 'FAMILY' },
    });
    cleanup.persons.push(fake.id);
    const pg = await prisma.parentage.create({ data: { parentId: fake.id, childId: bagas.id, kind: 'BIOLOGICAL', status: 'CONFIRMED', proposedById: user.id } });
    cleanup.parentages.push(pg.id);
    const det = await call('POST', '/genealogy/admin/detect-duplicates', { token });
    const touching = await prisma.mergeCandidate.findMany({ where: { OR: [{ personAId: { in: [...demoIds] } }, { personBId: { in: [...demoIds] } }] } });
    check('D10 deteksi duplikat tidak pernah memasangkan orang demo dengan orang nyata', (det.status === 200 || det.status === 201) && touching.length === 0, `${det.status} kandidat=${touching.length}`);

    // ── Akun demo ──
    const demoLogin = await call('POST', '/auth/login', { body: { email: 'keluarga-demo@demo.digsan.invalid', password: 'apa-saja' } });
    check('D11 akun demo tidak bisa dipakai login', demoLogin.status === 401 || demoLogin.status === 403, `${demoLogin.status}`);
    check('D11b akun demo INACTIVE tanpa kata sandi', demoUser.status === 'INACTIVE' && demoUser.passwordHash === null);

    const authedView = await call('GET', '/public/family/view/family-demo', { token });
    check('D12 pengguna login (bukan keluarga) tetap melihat demo dengan aturan privasi yang sama',
      authedView.status === 200 && authedView.body?.viewerIsFamily === false && (authedView.body?.persons ?? []).filter((p) => p.private).length === 2);
  } finally {
    await prisma.mergeCandidate.deleteMany({ where: { OR: [{ personAId: { in: cleanup.persons } }, { personBId: { in: cleanup.persons } }] } });
    await prisma.parentage.deleteMany({ where: { id: { in: cleanup.parentages } } });
    await prisma.person.deleteMany({ where: { id: { in: cleanup.persons } } });
    await prisma.person.deleteMany({ where: { userId: user.id } }).catch(() => {});
    await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
    await prisma.$disconnect();
  }
  console.log(`\n${pass} PASS, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
