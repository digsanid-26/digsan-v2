/**
 * Keluarga demo publik — https://app.digsan.id/family/family-demo
 *
 * Silsilah FIKTIF empat generasi+ yang menampilkan kompleksitas nyata:
 * wafat, cerai hidup, cerai mati lalu menikah lagi, saudara seayah/seibu,
 * kembar, anak angkat, sepupu, ipar, dan cucu di bawah umur (yang sengaja
 * tetap dianonimkan bagi pengunjung — aturan privasi F5-13 ikut diperagakan).
 *
 * Keamanan (lihat src/modules/genealogy/demo-family.util.ts):
 * - dibuat oleh akun berperan `demo_family`, INACTIVE, tanpa kata sandi;
 * - hanya unit demo yang terbuka tanpa login; tidak bisa diklaim; tidak
 *   pernah diusulkan sebagai duplikat orang nyata.
 *
 * Idempoten: menjalankan ulang menghapus lalu membangun ulang seluruh demo.
 * Menolak berjalan bila slug `family-demo` sudah dipakai keluarga nyata.
 *
 *   npx ts-node prisma/seed-family-demo.ts            # bangun / bangun ulang
 *   npx ts-node prisma/seed-family-demo.ts --remove   # hapus demo sepenuhnya
 */
import { PrismaClient, type DatePrecision, type ParentageKind, type Sex, type UnionEndReason, type UnionStatus } from '@prisma/client';
import { DEMO_ROLE, DEMO_SLUG, DEMO_SLUG_PREFIX, demoUserIds } from '../src/modules/genealogy/demo-family.util';

const prisma = new PrismaClient();

const DEMO_EMAIL = 'keluarga-demo@demo.digsan.invalid';
const DEMO_USERNAME = 'keluarga-demo';

type P = {
  name: string; sex: Sex; born: string; bornP?: DatePrecision; died?: string; diedP?: DatePrecision;
  place?: string; twin?: string;
};

// ── Orang ──────────────────────────────────────────────────────────────
// Tanggal lengkap = EXACT; tahun saja ('1872') = YEAR; awalan '~' = CIRCA.
const PEOPLE: Record<string, P> = {
  // Generasi buyut
  wiryo: { name: 'R.M. Wiryodiprojo', sex: 'MALE', born: '~1872', died: '1938', place: 'Yogyakarta' },
  sumirah: { name: 'Nyai Sumirah', sex: 'FEMALE', born: '~1878', died: '1941', place: 'Bantul' },
  // Generasi kakek-nenek
  karto: { name: 'Kartowiryo', sex: 'MALE', born: '1901-04-02', died: '1972-11-20', place: 'Yogyakarta' },
  sastro: { name: 'Sastrowati', sex: 'FEMALE', born: '1906', died: '1980-02-14', place: 'Sleman' },
  suginem: { name: 'Suginem', sex: 'FEMALE', born: '1904', died: '1969', place: 'Yogyakarta' },
  hadi: { name: 'Hadi Prayitno', sex: 'MALE', born: '1905-08-17', died: '1975-06-01', place: 'Klaten' },
  ngatini: { name: 'Ngatini', sex: 'FEMALE', born: '1910', died: '1990-09-09', place: 'Klaten' },
  // Generasi orang tua
  darmo: { name: 'Soedarmo Wiryawan', sex: 'MALE', born: '1930-01-15', died: '2005-03-30', place: 'Yogyakarta' },
  aminah: { name: 'Siti Aminah', sex: 'FEMALE', born: '1934-05-21', died: '2019-12-02', place: 'Klaten' },
  kardi: { name: 'Soekardi Wiryawan', sex: 'MALE', born: '1933-07-07', died: '1999-10-10', place: 'Yogyakarta' },
  warsini: { name: 'Warsini', sex: 'FEMALE', born: '1936', died: '2001', place: 'Magelang' },
  harsono: { name: 'Harsono Adiwijaya', sex: 'MALE', born: '1935-02-11', died: '2015-08-23', place: 'Solo' },
  kartini: { name: 'Kartini Harsono', sex: 'FEMALE', born: '1938-04-21', place: 'Solo' },
  // Generasi ego (Arif) — saudara, pasangan, ipar, sepupu
  bambang: { name: 'Bambang Wiryawan', sex: 'MALE', born: '1955-09-03', place: 'Yogyakarta' },
  ratna: { name: 'Ratna Sari', sex: 'FEMALE', born: '1957-12-12', place: 'Purworejo' },
  arif: { name: 'Arif Wiryawan', sex: 'MALE', born: '1958-06-14', place: 'Yogyakarta' },
  rina: { name: 'Rina Marlina', sex: 'FEMALE', born: '1960-03-08', place: 'Bandung' },
  hendra: { name: 'Hendra Gunawan', sex: 'MALE', born: '1956-11-30', place: 'Bandung' },
  dewi: { name: 'Dewi Lestari Harsono', sex: 'FEMALE', born: '1961-10-05', place: 'Solo' },
  sri: { name: 'Sri Wahyuni', sex: 'FEMALE', born: '1962-02-28', place: 'Yogyakarta' },
  joko: { name: 'Joko Santoso', sex: 'MALE', born: '1957-05-19', died: '2010-01-07', place: 'Semarang' },
  teguh: { name: 'Teguh Prasetyo', sex: 'MALE', born: '1955-08-08', place: 'Semarang' },
  heru: { name: 'Heru Wiryawan', sex: 'MALE', born: '1960-04-04', place: 'Magelang' },
  lilis: { name: 'Lilis Suryani', sex: 'FEMALE', born: '1963-09-15', place: 'Magelang' },
  rudi: { name: 'Rudi Harsono', sex: 'MALE', born: '1964-01-20', place: 'Solo' },
  maya: { name: 'Maya Kusuma', sex: 'FEMALE', born: '1966-07-01', place: 'Surabaya' },
  // Generasi anak, keponakan, menantu
  yoga: { name: 'Yoga Wiryawan', sex: 'MALE', born: '1980-03-03', place: 'Yogyakarta' },
  mira: { name: 'Mira Handayani', sex: 'FEMALE', born: '1982-06-06', place: 'Jakarta' },
  yuni: { name: 'Yuni Wiryawan', sex: 'FEMALE', born: '1983-11-11', place: 'Yogyakarta' },
  bagas: { name: 'Bagas Wiryawan', sex: 'MALE', born: '1983-02-17', place: 'Bandung' },
  intan: { name: 'Intan Permata', sex: 'FEMALE', born: '1986-05-25', place: 'Jakarta' },
  fajar: { name: 'Fajar Gunawan', sex: 'MALE', born: '1990-08-09', place: 'Bandung' },
  citra: { name: 'Citra Wiryawan', sex: 'FEMALE', born: '1988-04-12', place: 'Yogyakarta' },
  galih: { name: 'Galih Pratama', sex: 'MALE', born: '1985-12-01', place: 'Malang' },
  dimas: { name: 'Dimas Wiryawan', sex: 'MALE', born: '1992-09-19', place: 'Yogyakarta', twin: 'kembar-dimas-dinda' },
  dinda: { name: 'Dinda Wiryawan', sex: 'FEMALE', born: '1992-09-19', place: 'Yogyakarta', twin: 'kembar-dimas-dinda' },
  anisa: { name: 'Anisa Rahmawati', sex: 'FEMALE', born: '1994-02-02', place: 'Bogor' },
  eka: { name: 'Eka Wiryawan', sex: 'FEMALE', born: '1996-07-17', place: 'Surakarta' },
  fikri: { name: 'Fikri Ramadhan', sex: 'MALE', born: '1995-01-30', place: 'Padang' },
  putri: { name: 'Putri Santoso', sex: 'FEMALE', born: '1987-10-10', place: 'Semarang' },
  sinta: { name: 'Sinta Harsono', sex: 'FEMALE', born: '1990-12-24', place: 'Solo' },
  // Generasi cucu (dua di bawah umur → dianonimkan bagi pengunjung)
  bima: { name: 'Bima Wiryawan', sex: 'MALE', born: '2007-05-05', place: 'Jakarta' },
  raka: { name: 'Raka Wiryawan', sex: 'MALE', born: '2007-11-21', place: 'Jakarta' },
  kirana: { name: 'Kirana Wiryawan', sex: 'FEMALE', born: '2014-03-14', place: 'Jakarta' },
  nayla: { name: 'Nayla Pratama', sex: 'FEMALE', born: '2015-08-08', place: 'Malang' },
};

type U = {
  a: string; b: string; status: UnionStatus; start: string; end?: string; endReason?: UnionEndReason;
  orderA?: number; orderB?: number; slug?: string;
};

// ── Pasangan ───────────────────────────────────────────────────────────
// a = suami, b = istri. Pasangan yang berakhir karena wafat tetap WIDOWED
// (halaman keluarganya tetap ada); cerai hidup DIVORCED (tanpa halaman).
const UNIONS: Record<string, U> = {
  wiryo_sumirah: { a: 'wiryo', b: 'sumirah', status: 'WIDOWED', start: '1898', end: '1938', endReason: 'DEATH_OF_A' },
  karto_sastro: { a: 'karto', b: 'sastro', status: 'WIDOWED', start: '1927', end: '1972-11-20', endReason: 'DEATH_OF_A' },
  hadi_ngatini: { a: 'hadi', b: 'ngatini', status: 'WIDOWED', start: '1930', end: '1975-06-01', endReason: 'DEATH_OF_A' },
  darmo_aminah: { a: 'darmo', b: 'aminah', status: 'WIDOWED', start: '1953-09-12', end: '2005-03-30', endReason: 'DEATH_OF_A' },
  kardi_warsini: { a: 'kardi', b: 'warsini', status: 'WIDOWED', start: '1958', end: '1999-10-10', endReason: 'DEATH_OF_A' },
  harsono_kartini: { a: 'harsono', b: 'kartini', status: 'WIDOWED', start: '1959-06-20', end: '2015-08-23', endReason: 'DEATH_OF_A' },
  bambang_ratna: { a: 'bambang', b: 'ratna', status: 'ONGOING', start: '1978-08-17' },
  // Arif: cerai hidup dengan Rina, lalu menikah dengan Dewi (pernikahan ke-2).
  arif_rina: { a: 'arif', b: 'rina', status: 'DIVORCED', start: '1981-05-10', end: '1985-09-01', endReason: 'DIVORCE', orderA: 1, orderB: 1 },
  arif_dewi: { a: 'arif', b: 'dewi', status: 'ONGOING', start: '1987-06-14', orderA: 2, orderB: 1, slug: DEMO_SLUG },
  // Rina menikah lagi — Fajar adalah saudara seibu Bagas.
  hendra_rina: { a: 'hendra', b: 'rina', status: 'ONGOING', start: '1988-02-20', orderA: 1, orderB: 2 },
  // Sri: suami pertama wafat (cerai mati), lalu menikah lagi.
  joko_sri: { a: 'joko', b: 'sri', status: 'WIDOWED', start: '1985-12-01', end: '2010-01-07', endReason: 'DEATH_OF_A', orderB: 1 },
  teguh_sri: { a: 'teguh', b: 'sri', status: 'ONGOING', start: '2014-04-04', orderB: 2 },
  heru_lilis: { a: 'heru', b: 'lilis', status: 'ONGOING', start: '1986-10-10' },
  rudi_maya: { a: 'rudi', b: 'maya', status: 'ONGOING', start: '1989-03-03' },
  yoga_mira: { a: 'yoga', b: 'mira', status: 'ONGOING', start: '2006-01-15' },
  bagas_intan: { a: 'bagas', b: 'intan', status: 'ONGOING', start: '2006-09-09' },
  galih_citra: { a: 'galih', b: 'citra', status: 'ONGOING', start: '2012-11-11' },
  dimas_anisa: { a: 'dimas', b: 'anisa', status: 'ONGOING', start: '2019-07-07' },
  fikri_eka: { a: 'fikri', b: 'eka', status: 'ONGOING', start: '2021-10-10' },
};

// ── Orang tua → anak ───────────────────────────────────────────────────
// [ayah, ibu, anak-anak, jenis]; ayah/ibu null bila tidak tercatat.
const CHILDREN: [string | null, string | null, string[], ParentageKind?][] = [
  ['wiryo', 'sumirah', ['suginem', 'karto']],
  ['karto', 'sastro', ['darmo', 'kardi']],
  ['hadi', 'ngatini', ['aminah']],
  ['darmo', 'aminah', ['bambang', 'arif', 'sri']],
  ['kardi', 'warsini', ['heru']],
  ['harsono', 'kartini', ['dewi', 'rudi']],
  ['bambang', 'ratna', ['yoga', 'yuni']],
  ['arif', 'rina', ['bagas']],
  ['hendra', 'rina', ['fajar']],
  ['arif', 'dewi', ['citra', 'dimas', 'dinda']],
  ['arif', 'dewi', ['eka'], 'ADOPTIVE'],
  ['joko', 'sri', ['putri']],
  ['rudi', 'maya', ['sinta']],
  ['yoga', 'mira', ['bima']],
  ['bagas', 'intan', ['raka', 'kirana']],
  ['galih', 'citra', ['nayla']],
];

function date(s: string): { at: Date; p: DatePrecision } {
  const circa = s.startsWith('~');
  const v = circa ? s.slice(1) : s;
  if (/^\d{4}$/.test(v)) return { at: new Date(`${v}-07-01T00:00:00Z`), p: circa ? 'CIRCA' : 'YEAR' };
  return { at: new Date(`${v}T00:00:00Z`), p: circa ? 'CIRCA' : 'EXACT' };
}

async function demoUnitSlugs(): Promise<string[]> {
  return (await prisma.familyUnit.findMany({
    where: { OR: [{ slug: DEMO_SLUG }, { slug: { startsWith: DEMO_SLUG_PREFIX } }] },
    select: { slug: true },
  })).map((u) => u.slug);
}

/** Hapus seluruh data demo — hanya milik akun demo, tidak pernah data lain. */
async function removeDemo(demoUserId: string) {
  const persons = await prisma.person.findMany({ where: { createdById: demoUserId }, select: { id: true } });
  const ids = persons.map((p) => p.id);
  const unions = await prisma.union.findMany({ where: { OR: [{ partnerAId: { in: ids } }, { partnerBId: { in: ids } }] }, select: { id: true } });
  await prisma.familyUnit.deleteMany({
    where: { OR: [{ unionId: { in: unions.map((u) => u.id) } }, { singlePersonId: { in: ids } }] },
  });
  await prisma.graphAssertion.deleteMany({ where: { userId: demoUserId } });
  await prisma.mergeCandidate.deleteMany({ where: { OR: [{ personAId: { in: ids } }, { personBId: { in: ids } }] } });
  await prisma.person.deleteMany({ where: { id: { in: ids } } }); // parentage/union/steward ikut (cascade)
  return ids.length;
}

async function main() {
  const remove = process.argv.includes('--remove');

  // Pagar: slug demo yang sudah dipakai keluarga NYATA tidak pernah diambil alih.
  const existing = await prisma.familyUnit.findUnique({ where: { slug: DEMO_SLUG }, select: { unionId: true, singlePersonId: true } });
  const demoIdsBefore = await demoUserIds(prisma);
  if (existing) {
    const union = existing.unionId ? await prisma.union.findUnique({ where: { id: existing.unionId }, select: { partnerAId: true, partnerBId: true } }) : null;
    const members = [union?.partnerAId, union?.partnerBId, existing.singlePersonId].filter((x): x is string => !!x);
    const owners = await prisma.person.findMany({ where: { id: { in: members } }, select: { createdById: true } });
    if (!owners.length || owners.some((o) => !demoIdsBefore.includes(o.createdById))) {
      throw new Error(`Slug «${DEMO_SLUG}» sudah dipakai keluarga yang bukan demo — seed dibatalkan, tidak ada yang diubah.`);
    }
  }

  const role = await prisma.role.upsert({
    where: { name: DEMO_ROLE },
    update: {},
    create: { name: DEMO_ROLE, description: 'Akun pemilik keluarga demo publik (data fiktif). Jangan diberikan ke pengguna.' },
  });
  let user = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });

  if (remove) {
    if (!user) { console.log('Demo belum ada — tidak ada yang dihapus.'); return; }
    const n = await removeDemo(user.id);
    console.log(`Demo dihapus: ${n} orang, unit & relasi ikut terhapus. Akun demo (INACTIVE) dibiarkan.`);
    return;
  }

  if (!user) {
    user = await prisma.user.create({
      data: {
        email: DEMO_EMAIL, name: 'Keluarga Demo Digsan', username: DEMO_USERNAME,
        status: 'INACTIVE', passwordHash: null,
      },
    });
  } else if (user.status !== 'INACTIVE' || user.passwordHash) {
    // Akun demo tidak boleh pernah bisa dipakai login.
    user = await prisma.user.update({ where: { id: user.id }, data: { status: 'INACTIVE', passwordHash: null } });
  }
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: role.id } },
    update: {},
    create: { userId: user.id, roleId: role.id },
  });

  const removed = await removeDemo(user.id);
  if (removed) console.log(`Demo lama dibersihkan (${removed} orang).`);
  const leftover = await demoUnitSlugs();
  if (leftover.length) await prisma.familyUnit.deleteMany({ where: { slug: { in: leftover } } });

  const uid = user.id;
  const id: Record<string, string> = {};
  for (const [key, p] of Object.entries(PEOPLE)) {
    const b = date(p.born);
    const d = p.died ? date(p.died) : null;
    const person = await prisma.person.create({
      data: {
        displayName: p.name, sex: p.sex,
        birthDate: b.at, birthDatePrecision: b.p, birthPlace: p.place ?? null,
        deathDate: d?.at ?? null, deathDatePrecision: d?.p ?? 'UNKNOWN',
        vitalStatus: d ? 'DECEASED' : 'LIVING',
        multipleBirthGroup: p.twin ?? null,
        privacy: 'PUBLIC', createdById: uid,
        stewards: { create: { userId: uid, role: 'OWNER' } },
        names: { create: { kind: 'BIRTH', value: p.name, isPrimary: true } },
      },
    });
    id[key] = person.id;
  }

  const unionId: Record<string, string> = {};
  for (const [key, u] of Object.entries(UNIONS)) {
    const s = date(u.start);
    const e = u.end ? date(u.end) : null;
    const union = await prisma.union.create({
      data: {
        partnerAId: id[u.a], partnerBId: id[u.b], kind: 'MARRIAGE_RELIGIOUS', status: u.status,
        orderForA: u.orderA ?? null, orderForB: u.orderB ?? null,
        startDate: s.at, startDatePrecision: s.p, endDate: e?.at ?? null, endReason: u.endReason ?? null,
        visibility: 'PUBLIC', confirmStatus: 'CONFIRMED', proposedById: uid,
        events: {
          create: [
            { type: 'MARRIED', date: s.at, datePrecision: s.p },
            ...(e ? [{ type: u.status === 'DIVORCED' ? 'DIVORCED' : 'WIDOWED', date: e.at, datePrecision: e.p }] : []),
          ],
        },
      },
    });
    unionId[key] = union.id;
    await prisma.graphAssertion.create({ data: { userId: uid, kind: 'UNION', targetId: union.id } });
  }

  const unionOf = (f: string | null, m: string | null) =>
    Object.entries(UNIONS).find(([, u]) => u.a === f && u.b === m)?.[0];
  for (const [father, mother, kids, kind = 'BIOLOGICAL'] of CHILDREN) {
    const uKey = unionOf(father, mother);
    for (const [i, kid] of kids.entries()) {
      for (const parent of [father, mother].filter((x): x is string => !!x)) {
        const pg = await prisma.parentage.create({
          data: {
            parentId: id[parent], childId: id[kid], kind, certainty: 'CONFIRMED',
            unionId: uKey ? unionId[uKey] : null, birthOrder: i + 1,
            ...(kind === 'ADOPTIVE' ? { startDate: new Date('1998-03-01T00:00:00Z'), isLegal: true } : {}),
            visibility: 'PUBLIC', status: 'CONFIRMED', proposedById: uid, confirmedAt: new Date(),
          },
        });
        await prisma.graphAssertion.create({ data: { userId: uid, kind: 'PARENTAGE', targetId: pg.id } });
      }
    }
  }

  // Halaman keluarga untuk setiap pasangan yang tidak bercerai (sama dengan
  // aturan FamilyUnitService.syncUnionsFor), dengan slug berawalan demo.
  const first = (key: string) => PEOPLE[key].name.replace(/^R\.M\. /, '').split(' ')[0];
  let units = 0;
  for (const [key, u] of Object.entries(UNIONS)) {
    if (u.status === 'DIVORCED') continue;
    const main = u.slug === DEMO_SLUG;
    const slug = u.slug ?? `${DEMO_SLUG_PREFIX}${first(u.a)}-${first(u.b)}`.toLowerCase().replace(/[^a-z0-9-]/g, '');
    await prisma.familyUnit.create({
      data: main
        ? {
            slug, unionId: unionId[key], treeId: null,
            name: 'Keluarga Wiryawan (Demo)',
            headName: PEOPLE.arif.name,
            marriageDate: date(u.start).at,
            marriageStatus: 'ONGOING',
            familyBio:
              'Keluarga contoh untuk menjelajah fitur silsilah Digsan — semua nama, tanggal, dan tempat di sini FIKTIF. ' +
              'Di dalamnya ada empat generasi ke atas, saudara dan sepupu, anggota yang telah wafat, cerai hidup, ' +
              'cerai mati lalu menikah lagi, saudara seibu, anak kembar, dan anak angkat. Coba ganti mode Nasab/Hukum/Sosial/KHI di atas silsilah.',
          }
        : { slug, unionId: unionId[key], treeId: null, name: `Keluarga ${first(u.a)} & ${first(u.b)} (Demo)` },
    });
    units++;
  }

  console.log(`Keluarga demo siap: ${Object.keys(id).length} orang, ${Object.keys(unionId).length} pasangan, ${units} halaman keluarga.`);
  console.log(`Buka: /family/${DEMO_SLUG}`);
}

main()
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
