/**
 * Example investment page ("[CONTOH]") — a fully filled, FICTIONAL offer of
 * Rp 2 miliar so an admin can see what a finished page looks like and copy it
 * as a starting point. Every figure lives in the Variables tab; sections only
 * reference them, so the projection, profit, dividend and calculator numbers
 * are all computed by invest-calc.util.ts and stay consistent when edited.
 *
 * Created as DRAFT without any investor access — investors can never see it.
 *
 * Idempotent: does nothing if the slug exists. `--reset` recreates it, but
 * refuses when the page has investor access (then it is no longer a dummy).
 *
 * Usage (from apps/api):
 *   npx ts-node prisma/seed-invest-example.ts [--reset]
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

const SLUG = 'contoh-penawaran-2m';
const RESET = process.argv.includes('--reset');

/** All numbers of the example. Edit here (or later in the Variables tab). */
const VARS: [string, string, string][] = [
  ['investmentAmount', 'money', '2000000000'],
  ['preMoneyValuation', 'money', '8000000000'],
  ['futureValuationY5', 'money', '40000000000'],
  ['usersY1', 'number', '20000'],
  ['usersY2', 'number', '60000'],
  ['usersY3', 'number', '150000'],
  ['usersY4', 'number', '300000'],
  ['usersY5', 'number', '500000'],
  ['conversionRate', 'percent', '3'],
  ['premiumPrice', 'money', '25000'],
  ['clanShare', 'percent', '20'],
  ['clanPrice', 'money', '75000'],
  ['adImpressionsPerUser', 'number', '40'],
  ['cpmRate', 'money', '15000'],
  ['netMarginY1', 'percent', '-250'],
  ['netMarginY2', 'percent', '-60'],
  ['netMarginY3', 'percent', '10'],
  ['netMarginY4', 'percent', '20'],
  ['netMarginY5', 'percent', '25'],
  ['dividendPayout', 'percent', '40'],
  ['useOfFunds.product', 'percent', '45'],
  ['useOfFunds.marketing', 'percent', '30'],
  ['useOfFunds.operations', 'percent', '15'],
  ['useOfFunds.reserve', 'percent', '10'],
  ['companyName', 'text', 'PT Digsan Keluarga Indonesia (contoh)'],
  ['offerDeadline', 'date', '31 Maret 2027'],
];

const md = (lines: string[]) => lines.join('\n');

const SECTIONS: { type: string; config: object }[] = [
  {
    type: 'hero',
    config: {
      headline: 'Digsan — Menyatukan Keluarga Indonesia dalam Satu Platform',
      subheadline: '[CONTOH — DATA FIKTIF] Penawaran pendanaan tahap awal untuk membangun dan mengembangkan seluruh peta fitur Digsan selama 24 bulan.',
    },
  },
  {
    type: 'narrative',
    config: {
      title: 'Tentang contoh ini (untuk admin)',
      body: md([
        '**Halaman ini adalah contoh berisi data fiktif.** Tujuannya memperlihatkan bentuk penawaran yang sudah jadi, sebagai panduan saat menyusun penawaran sungguhan.',
        '',
        '## Cara memakainya',
        '- Buka **/admin/invest**, buat halaman baru, dan pilih **Gandakan dari** halaman contoh ini.',
        '- Ganti semua angka di tab **Variabel**. Tabel proyeksi, laba, dividen, alokasi dana, dan kalkulator ikut berubah sendiri — tidak ada angka yang perlu diketik ulang di section.',
        '- Sesuaikan teks di tab **Section**. Bagian bertanda [isi] wajib diganti dengan data asli.',
        '- **Hapus section ini** sebelum diterbitkan, lalu atur penerima di tab **Akses**.',
        '',
        '## Yang perlu ditinjau sebelum dipakai sungguhan',
        '- Valuasi dan asumsi proyeksi sebaiknya ditinjau penasihat keuangan.',
        '- Term sheet, instrumen, dan hak investor sebaiknya disusun bersama notaris/konsultan hukum.',
        '- Angka pasar perlu diperbarui dari sumber resmi terbaru.',
      ]),
    },
  },
  {
    type: 'narrative',
    config: {
      title: 'Ringkasan Eksekutif',
      body: md([
        'Digsan adalah platform silsilah dan kehidupan keluarga Indonesia: anggota membangun pohon keluarga, terhubung dengan kerabat, dan memakai layanan yang lahir dari kepercayaan antaranggota keluarga — pasar kekeluargaan, jasa (Digsan Kerja), pencatatan ibadah pribadi, halaman persemayaman, sampai asisten AI.',
        '',
        'Pendanaan ini dipakai selama **24 bulan** untuk menuntaskan seluruh peta fitur, meluncurkan aplikasi Android dan iOS, dan membangun mesin pertumbuhan anggota. Targetnya: Digsan mencapai titik impas pada tahun ke-3 dan mulai membagikan dividen setelah akumulasi rugi tahun-tahun awal tertutup.',
        '',
        '## Mengapa sekarang',
        '- Fondasi teknis sudah berjalan: silsilah berbasis graf, web, aplikasi mobile siap rilis, sistem iklan, dan halaman investasi ini sendiri.',
        '- Keluarga Indonesia makin tersebar karena merantau, tetapi ikatan kekerabatan tetap kuat — kebutuhan untuk tetap terhubung belum dilayani platform khusus.',
        '- Pembayaran digital dan pemakaian ponsel sudah merata hingga ke daerah.',
      ]),
    },
  },
  {
    type: 'narrative',
    config: {
      title: 'Masalah dan Solusi',
      body: md([
        '## Masalah',
        '- Silsilah keluarga tersimpan di ingatan para sesepuh dan hilang bersama mereka.',
        '- Grup percakapan keluarga ramai tetapi tidak terstruktur: siapa anak siapa, siapa yang bisa dimintai tolong, kapan acara keluarga.',
        '- Tolong-menolong antarkeluarga (pinjam barang, cari tukang, jual-beli) berjalan tanpa catatan dan rawan salah paham.',
        '',
        '## Solusi Digsan',
        '- **Silsilah bersama**: satu orang tercatat sekali, dikonfirmasi kerabatnya, hubungan dihitung otomatis (sepupu, ipar, besan, sampai istilah Jawa buyut-canggah-wareng).',
        '- **Layanan berbasis kepercayaan keluarga**: Market kekeluargaan, Digsan Kerja, keanggotaan Agen.',
        '- **Kenangan yang terjaga**: halaman persemayaman, cerita keluarga, pemulihan foto lama dengan AI.',
      ]),
    },
  },
  {
    type: 'narrative',
    config: {
      title: 'Peta Fitur yang Didanai',
      body: md([
        'Porsi **Produk** pada alokasi dana dipakai untuk menuntaskan fitur berikut (persentase dari porsi Produk):',
        '',
        '- **Aplikasi mobile Android dan iOS (20%)** — rilis toko, notifikasi, tautan undangan.',
        '- **Keanggotaan dan Agen Digsan (15%)** — tier, verifikasi identitas, komisi dari pendapatan nyata.',
        '- **Spot iklan santun (10%)** — penempatan iklan yang terukur tanpa mengganggu.',
        '- **Market kekeluargaan (20%)** — jual, beli, tukar, sewa, pinjam, dan beri dalam lingkaran keluarga.',
        '- **Ibadah pribadi (10%)** — pencatatan dan pengingat ibadah lintas agama, privat.',
        '- **Digsan AI (15%)** — kredit AI anggota, pemulihan foto, cerita keluarga, asisten.',
        '- **Permodalan dan lapangan kerja (10%)** — proyek percontohan usaha bersama berbentuk koperasi.',
      ]),
    },
  },
  {
    type: 'narrative',
    config: {
      title: 'Pasar',
      body: md([
        '- Indonesia berpenduduk sekitar 280 juta jiwa dengan lebih dari 220 juta pengguna internet (APJII 2024). [perbarui dengan data terbaru]',
        '- Budaya kekerabatan yang kuat: arisan keluarga, trah, halalbihalal, dan reuni keluarga besar rutin diadakan.',
        '- **Pasar awal**: keluarga perantau di kota besar dan keluarga besar (trah) yang sudah punya grup percakapan aktif — satu keluarga yang bergabung membawa puluhan kerabat.',
        '- **Pesaing**: aplikasi silsilah global (berbahasa Inggris, tanpa konteks budaya Indonesia) dan grup percakapan (tidak terstruktur). Digsan unggul di bahasa, istilah kekerabatan lokal, dan layanan berbasis kepercayaan keluarga.',
      ]),
    },
  },
  {
    type: 'narrative',
    config: {
      title: 'Model Bisnis',
      body: md([
        'Silsilah tetap **gratis selamanya**. Pendapatan datang dari:',
        '',
        '- **Langganan premium** perorangan dan paket keluarga (clan) — fitur lanjutan, kapasitas lebih besar.',
        '- **Iklan santun** — maksimal satu iklan per layar, tidak ada iklan di halaman duka, ibadah, dan anak.',
        '- **Komisi Digsan Kerja** dan **biaya keanggotaan Superagen** (belum dimasukkan dalam proyeksi — potensi tambahan).',
        '- **Kredit AI** berbayar (belum dimasukkan dalam proyeksi).',
        '',
        'Proyeksi di bawah hanya menghitung langganan dan iklan agar tetap konservatif.',
      ]),
    },
  },
  { type: 'stats', config: { title: 'Iktisar Penawaran' } },
  {
    type: 'keyvalue',
    config: {
      title: 'Term Sheet (contoh)',
      rows: [
        { label: 'Penerbit', key: 'companyName', value: '' },
        { label: 'Besar investasi', key: 'investmentAmount', value: '' },
        { label: 'Valuasi pre-money', key: 'preMoneyValuation', value: '' },
        { label: 'Instrumen', key: '', value: 'Saham biasa seri seed' },
        { label: 'Kebijakan dividen', key: 'dividendPayout', value: '' },
        { label: 'Syarat dividen', key: '', value: 'Dari laba bersih setelah akumulasi rugi tertutup, diputuskan RUPS' },
        { label: 'Pencairan dana', key: '', value: '2 tahap: 50% saat penandatanganan, 50% setelah aplikasi mobile 1.0 terbit' },
        { label: 'Hak investor', key: '', value: 'Laporan keuangan triwulanan, 1 kursi komisaris, hak memesan efek terlebih dahulu' },
        { label: 'Perlindungan', key: '', value: 'Tag-along dan drag-along; penyesuaian anti-dilusi berbasis rata-rata tertimbang' },
        { label: 'Batas waktu penawaran', key: 'offerDeadline', value: '' },
      ],
    },
  },
  { type: 'projection', config: { title: 'Proyeksi 5 Tahun — Pendapatan, Laba, dan Dividen' } },
  {
    type: 'narrative',
    config: {
      title: 'Asumsi Proyeksi',
      body: md([
        'Semua angka di tabel dihitung dari asumsi pada tab Variabel — tidak ada yang diketik manual:',
        '',
        '- **Pengguna** tumbuh dari peluncuran aplikasi mobile dan efek jaringan keluarga (satu anggota mengundang kerabatnya).',
        '- **Konversi premium** dan **harga** mengacu pada kemampuan bayar keluarga Indonesia: langganan perorangan setara harga secangkir kopi per bulan; paket keluarga untuk satu rumah tangga.',
        '- **Iklan** dihitung dari jumlah tayangan per pengguna per bulan dan tarif CPM yang wajar untuk pasar Indonesia.',
        '- **Margin laba bersih** negatif di tahun 1–2 karena belanja pengembangan dan pemasaran yang didanai investasi ini; positif mulai tahun ke-3 seiring skala.',
        '- **Dividen** dihitung dari porsi laba yang dibagikan, **hanya setelah akumulasi rugi tertutup** (UU 40/2007 tentang Perseroan Terbatas, Pasal 71 ayat 3). Karena itu tahun ke-3 dan ke-4 sudah laba tetapi belum membagikan dividen: labanya dipakai menutup rugi tahun 1–2 lebih dulu.',
      ]),
    },
  },
  {
    type: 'narrative',
    config: {
      title: 'Mekanisme Bagi Hasil dan Imbal Hasil',
      body: md([
        'Investor memperoleh manfaat dari dua sumber:',
        '',
        '## 1. Dividen tahunan',
        '- Setiap tahun buku, RUPS memutuskan porsi laba bersih yang dibagikan sesuai kebijakan dividen pada term sheet.',
        '- Dividen baru dapat dibagikan setelah saldo laba positif — rugi tahun-tahun awal harus tertutup lebih dulu.',
        '- Investor menerima dividen sebanding persentase sahamnya. Kolom **Dividen dibagikan** di tabel proyeksi adalah total untuk seluruh pemegang saham; bagian investor terlihat di kalkulator.',
        '',
        '## 2. Kenaikan nilai saham',
        '- Nilai saham mengikuti valuasi perusahaan. Kalkulator memperlihatkan nilai saham pada valuasi target tahun ke-5.',
        '- Jalan keluar (exit) yang mungkin: pembelian kembali saham oleh perusahaan atau pendiri setelah tahun ke-5, penjualan ke investor tahap berikutnya atau mitra strategis, atau pencatatan di papan akselerasi Bursa Efek Indonesia.',
        '',
        '## Alternatif instrumen',
        'Bila investor lebih menyukai arus kas daripada kepemilikan, penawaran dapat disusun sebagai **perjanjian bagi pendapatan (revenue sharing)**: persentase tetap dari pendapatan bulanan sampai mencapai kelipatan tertentu dari modal. Struktur ini perlu disusun bersama konsultan hukum.',
      ]),
    },
  },
  { type: 'useOfFunds', config: { title: 'Penggunaan Dana (24 bulan)' } },
  {
    type: 'narrative',
    config: {
      title: 'Tonggak Pencapaian',
      body: md([
        '- **Bulan 1–3**: aplikasi Android dan iOS terbit di toko; notifikasi dan tautan undangan aktif.',
        '- **Bulan 4–6**: keanggotaan dan verifikasi identitas; spot iklan santun dengan pengukuran tayangan.',
        '- **Bulan 7–12**: Market kekeluargaan dan Ibadah pribadi; Digsan AI tahap admin dan kredit AI anggota.',
        '- **Bulan 13–18**: program Agen dan Superagen; pemulihan foto dan cerita keluarga dengan AI.',
        '- **Bulan 19–24**: proyek percontohan Permodalan (koperasi); persiapan pendanaan tahap berikutnya.',
        '',
        'Laporan kemajuan terhadap tonggak ini disampaikan kepada investor setiap triwulan.',
      ]),
    },
  },
  { type: 'calculator', config: { title: 'Kalkulator Investasi dan Bagi Hasil' } },
  {
    type: 'risk',
    config: {
      title: 'Risiko dan Mitigasi',
      items: [
        { risk: 'Pertumbuhan pengguna lebih lambat dari proyeksi', mitigation: 'Program Agen berbasis komisi, undangan antarkerabat, belanja pemasaran bertahap sesuai hasil' },
        { risk: 'Konversi ke premium rendah', mitigation: 'Silsilah tetap gratis; nilai premium diuji bertahap; iklan santun sebagai pendapatan pendamping' },
        { risk: 'Kebocoran atau penyalahgunaan data keluarga', mitigation: 'Privasi berlapis per orang, enkripsi, kepatuhan UU PDP 27/2022, audit keamanan berkala' },
        { risk: 'Perubahan regulasi (data pribadi, fintech, toko aplikasi)', mitigation: 'Uang tidak ditransaksikan di Market; tinjauan hukum sebelum fitur baru' },
        { risk: 'Ketergantungan pada tim inti', mitigation: 'Dokumentasi teknis lengkap, opsi saham karyawan, rekrutmen bertahap' },
        { risk: 'Pendanaan habis sebelum titik impas', mitigation: 'Pencairan dua tahap berbasis tonggak; cadangan dana; pemangkasan belanja bila target meleset' },
      ],
    },
  },
  {
    type: 'swot',
    config: {
      title: 'Analisis SWOT',
      strengths: ['Silsilah berbasis graf dengan istilah kekerabatan Indonesia', 'Produk sudah berjalan di web dan siap rilis di mobile', 'Biaya akuisisi rendah lewat undangan antarkerabat'],
      weaknesses: ['Merek belum dikenal luas', 'Tim masih kecil', 'Pendapatan belum terbukti dalam skala besar'],
      opportunities: ['Belum ada pemain lokal khusus silsilah dan layanan keluarga', 'Diaspora dan perantau membutuhkan cara tetap terhubung', 'AI membuka layanan baru: pemulihan foto, cerita keluarga'],
      threats: ['Platform global menambah fitur keluarga', 'Kekhawatiran masyarakat soal privasi data', 'Perubahan kebijakan toko aplikasi dan iklan digital'],
    },
  },
  {
    type: 'narrative',
    config: {
      title: 'Tim dan Tata Kelola',
      body: md([
        '- **[isi] Nama — Pendiri dan CEO**: latar belakang dan pengalaman.',
        '- **[isi] Nama — CTO**: latar belakang dan pengalaman.',
        '- **[isi] Nama — Kepala Pertumbuhan**: latar belakang dan pengalaman.',
        '',
        '## Tata kelola',
        '- Laporan keuangan triwulanan kepada investor; audit tahunan oleh kantor akuntan publik setelah pendapatan mencapai skala tertentu.',
        '- Investor mendapat satu kursi komisaris sesuai term sheet.',
        '- Belanja di atas batas tertentu memerlukan persetujuan direksi dan komisaris.',
      ]),
    },
  },
  {
    type: 'faq',
    config: {
      title: 'Pertanyaan Umum',
      items: [
        { q: 'Kapan dividen pertama bisa diterima?', a: 'Menurut proyeksi contoh ini, tahun ke-5. Laba tahun ke-3 dan ke-4 masih dipakai menutup rugi tahun 1–2, sehingga saldo laba baru positif pada tahun ke-5. Selama saldo laba negatif, perseroan tidak boleh membagikan dividen.' },
        { q: 'Apakah imbal hasil dijamin?', a: 'Tidak. Semua angka adalah proyeksi ilustratif. Dividen bergantung pada laba nyata dan keputusan RUPS; nilai saham bergantung pada valuasi saat exit.' },
        { q: 'Apakah persentase saham saya bisa berkurang?', a: 'Bisa, bila ada pendanaan tahap berikutnya (dilusi). Hak memesan efek terlebih dahulu memungkinkan investor ikut menambah modal untuk mempertahankan persentasenya. Kalkulator belum memperhitungkan dilusi.' },
        { q: 'Bagaimana saya memantau penggunaan dana?', a: 'Melalui laporan keuangan dan laporan tonggak pencapaian setiap triwulan, serta kursi komisaris.' },
        { q: 'Bisakah saya berinvestasi dengan jumlah lebih kecil?', a: 'Bisa dibicarakan. Gunakan kalkulator untuk melihat persentase saham dan perkiraan bagi hasil untuk jumlah yang berbeda.' },
        { q: 'Bagaimana cara keluar dari investasi?', a: 'Melalui pembelian kembali saham setelah tahun ke-5, penjualan ke investor tahap berikutnya atau mitra strategis, atau pencatatan di bursa. Detailnya diatur dalam perjanjian pemegang saham.' },
      ],
    },
  },
  {
    type: 'contact',
    config: {
      title: 'Tertarik Berdiskusi?',
      body: 'Hubungi tim Digsan untuk menjadwalkan presentasi, meminta data tambahan, atau membahas struktur investasi.',
      email: 'invest@digsan.id',
      buttonLabel: 'Hubungi Tim Investasi',
    },
  },
];

async function main() {
  const existing = await prisma.investPage.findUnique({ where: { slug: SLUG }, include: { _count: { select: { access: true } } } });
  if (existing) {
    if (!RESET) {
      console.log(`Halaman "${SLUG}" sudah ada (id ${existing.id}) — tidak ada yang diubah. Pakai --reset untuk membuat ulang.`);
      return;
    }
    if (existing._count.access > 0) {
      throw new Error(`Halaman "${SLUG}" sudah punya ${existing._count.access} akses investor — bukan lagi contoh, tidak dihapus.`);
    }
    await prisma.investPage.delete({ where: { id: existing.id } });
    console.log(`Halaman contoh lama dihapus (--reset).`);
  }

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
      title: '[CONTOH] Penawaran Investasi Digsan — Rp 2 Miliar',
      status: 'DRAFT',
      createdById: admin.id,
      sections: { create: SECTIONS.map((s, i) => ({ type: s.type, sortOrder: i, hidden: false, config: s.config })) },
      variables: { create: VARS.map(([key, kind, value]) => ({ key, kind, value })) },
    },
  });

  console.log(`Contoh dibuat: id=${page.id} slug=/${SLUG} — ${SECTIONS.length} section, ${VARS.length} variabel terisi.`);
  console.log('Buka /admin/invest → halaman [CONTOH] → tab Pratinjau. Status DRAFT tanpa akses: investor tidak bisa melihatnya.');
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
