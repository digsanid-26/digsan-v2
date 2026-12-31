/**
 * KP-15 — one-time seed (NOT a migration): create the syirkah participation
 * template page. Replaces the old equity/PT template entirely — narrative is
 * written inline (tidak lagi membaca docs/investor yang berbahasa penawaran saham).
 *
 * Variable-driven sections (stats/projection/useOfFunds/calculator) ship empty —
 * they render "—" until the admin fills the Variables tab.
 *
 * Idempotent: does nothing if the slug already exists.
 *
 * Usage (from apps/api):
 *   npx ts-node prisma/seed-invest-template.ts [slug]
 */
import * as fs from 'fs';
import * as path from 'path';

const envCandidates = [
  path.resolve(__dirname, '..', '.env'),
  path.resolve(__dirname, '..', '..', '..', '.env'),
  path.resolve(process.cwd(), '.env'),
];
for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
    break;
  }
}

import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const SLUG = process.argv[2] || 'template-penyertaan';

const KNOWN_VARS: [string, string][] = [
  ['kebutuhanModal', 'money'],
  ['nisbahPenyerta', 'percent'],
  ['usersY1', 'number'], ['usersY2', 'number'], ['usersY3', 'number'], ['usersY4', 'number'], ['usersY5', 'number'],
  ['conversionRate', 'percent'],
  ['premiumPrice', 'money'],
  ['clanShare', 'percent'],
  ['clanPrice', 'money'],
  ['adImpressionsPerUser', 'number'],
  ['cpmRate', 'money'],
  ['netMarginY1', 'percent'], ['netMarginY2', 'percent'], ['netMarginY3', 'percent'], ['netMarginY4', 'percent'], ['netMarginY5', 'percent'],
  ['useOfFunds.product', 'percent'],
  ['useOfFunds.marketing', 'percent'],
  ['useOfFunds.operations', 'percent'],
  ['useOfFunds.reserve', 'percent'],
];

const NARASI_AKAD = `## Apa yang ditawarkan

Unit usaha ini membuka **penyertaan modal bagi-hasil (syirkah)** — bukan penjualan saham, bukan penempatan dana berimbal hasil tetap.

Dalam syirkah:

- Anda menyertakan modal ke dalam usaha yang dijalankan di bawah koperasi.
- **Laba dibagi menurut nisbah** yang disepakati di muka — angkanya tertera di term sheet, bukan janji petugas.
- **Kerugian ditanggung pemilik modal secara proporsional** sesuai bagian masing-masing. Tidak ada yang menjamin pokok Anda.
- Pokok penyertaan kembali di akhir akad sesuai ketentuan — ia tidak "tumbuh" dengan sendirinya seperti klaim investasi pada umumnya.

## Mengapa lewat koperasi

Penyertaan ini berjalan di jalur **anggota koperasi** — sesuai prinsip kekeluargaan: usaha dimiliki bersama, hasil dibagi adil menurut akad, dan pembukuan terbuka kepada yang berhak. Tidak ada janji keuntungan tetap, tidak ada skema yang mengambil dari anggota baru untuk membayar anggota lama.

## Sebelum memutuskan

- Baca seluruh dokumen ini, termasuk bagian risiko — ditulis jujur, bukan sekadar formalitas.
- Gunakan kalkulator penyertaan untuk melihat proyeksi — ingat bahwa proyeksi adalah penjumlahan dari asumsi, bukan janji.
- Salurkan pertanyaan lewat jalur koperasi; jawaban tertulis tercatat.`;

const NARASI_TRANSPARANSI = `## Hak Anda sebagai penyerta

- Laporan hasil usaha per periode, dengan angka yang dapat dibandingkan dengan pembukuan.
- Bagi hasil yang dikonfirmasi dua pihak — Anda berhak menolak angka yang tidak Anda kenali.
- Penjelasan bila satu tahun tidak ada bagi hasil: dalam syirkah, laba tidak dibagikan sebelum akumulasi rugi tahun-tahun awal tertutup. Ini bukan penundaan — ini memang akadnya.

## Kewajiban kami sebagai pengelola

- Menjalankan usaha dengan amanah dan tercatat.
- Tidak menjanjikan angka di luar dokumen ini.
- Membuka pembukuan kepada yang berhak sesuai aturan koperasi.`;

async function main() {
  const existing = await prisma.investPage.findUnique({ where: { slug: SLUG } });
  if (existing) {
    console.log(`Halaman "${SLUG}" sudah ada (id ${existing.id}) — tidak ada yang diubah.`);
    return;
  }

  let order = 0;
  const sections = [
    {
      type: 'hero', sortOrder: order++, hidden: false,
      config: { headline: 'Penyertaan Bagi-Hasil Kekeluargaan', subheadline: 'Penawaran syirkah unit usaha koperasi — rahasia, khusus penerima.' },
    },
    { type: 'narrative', sortOrder: order++, hidden: false, config: { title: 'Akad & Prinsip', body: NARASI_AKAD } },
    { type: 'stats', sortOrder: order++, hidden: false, config: { title: 'Iktisar Penawaran' } },
    {
      type: 'keyvalue', sortOrder: order++, hidden: false,
      config: {
        title: 'Term Sheet',
        rows: [
          { label: 'Kebutuhan modal penyertaan', key: 'kebutuhanModal', value: '' },
          { label: 'Nisbah untuk penyerta (kolektif)', key: 'nisbahPenyerta', value: '' },
          { label: 'Akad', key: '', value: 'Syirkah — bagi hasil menurut nisbah, rugi ditanggung proporsional modal' },
          { label: 'Pokok penyertaan', key: '', value: 'Kembali di akhir akad sesuai ketentuan — tidak tumbuh dengan sendirinya' },
          { label: 'Jalur kepesertaan', key: '', value: 'Anggota koperasi — bukan pembelian saham' },
        ],
      },
    },
    { type: 'projection', sortOrder: order++, hidden: false, config: { title: 'Proyeksi 5 Tahun (ilustratif, bukan janji)' } },
    { type: 'useOfFunds', sortOrder: order++, hidden: false, config: { title: 'Penggunaan Dana' } },
    { type: 'calculator', sortOrder: order++, hidden: false, config: { title: 'Kalkulator Penyertaan' } },
    { type: 'narrative', sortOrder: order++, hidden: false, config: { title: 'Hak & Kewajiban', body: NARASI_TRANSPARANSI } },
    {
      type: 'risk', sortOrder: order++, hidden: false,
      config: {
        title: 'Risiko — ditulis jujur',
        items: [
          { risk: 'Usaha merugi — kerugian ditanggung pemilik modal secara proporsional, termasuk Anda', mitigation: 'proyeksi memakai margin konservatif dan rugi tahun awal diakui terbuka' },
          { risk: 'Tidak ada bagi hasil di tahun-tahun awal — rugi harus tertutup lebih dulu sesuai akad', mitigation: 'rantai saldo laba ditampilkan apa adanya di tabel proyeksi' },
          { risk: 'Pokok tidak dijamin siapa pun — berbeda dengan simpanan berjangka', mitigation: 'hanya sertakan dana yang memang ikhlas untuk usaha' },
        ],
      },
    },
    {
      type: 'contact', sortOrder: order++, hidden: false,
      config: { title: 'Tertarik?', body: 'Penyertaan berjalan lewat jalur anggota koperasi. Mulai dari halaman Koperasi — pengurus akan menghubungi Anda untuk akad tertulis.', href: '/koperasi', buttonLabel: 'Lewat Jalur Koperasi' },
    },
  ];

  let admin = await prisma.user.findFirst({
    where: { userRoles: { some: { role: { name: { in: ['admin', 'super_admin'] } } } } },
    select: { id: true },
  });
  if (!admin) {
    admin = await prisma.user.findFirst({ select: { id: true } });
    if (!admin) throw new Error('Database belum punya user sama sekali.');
    console.log('PERINGATAN: tidak ada admin — createdBy memakai user pertama yang ada.');
  }

  const page = await prisma.investPage.create({
    data: {
      slug: SLUG,
      title: 'Template Penawaran Penyertaan',
      status: 'DRAFT',
      createdById: admin.id,
      sections: { create: sections },
      variables: { create: KNOWN_VARS.map(([key, kind]) => ({ key, kind, value: '' })) },
    },
  });

  console.log(`Template dibuat: id=${page.id} slug=/${SLUG} — ${sections.length} section, ${KNOWN_VARS.length} variabel kosong.`);
  console.log('Buka /admin/invest untuk mengisi variabel, lalu terbitkan dan gandakan per penyerta.');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
