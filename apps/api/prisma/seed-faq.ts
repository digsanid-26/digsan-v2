/**
 * Seed butir FAQ (TJ-13) — konten awal disalin kata-demi-kata dari halaman
 * /faq yang sebelumnya hardcoded. Idempoten berdasarkan `question`: butir yang
 * sudah diubah admin tidak ditimpa; butir baru hanya dibuat bila belum ada.
 *
 *   npx ts-node prisma/seed-faq.ts
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const GROUPS: { title: string; items: { q: string; a: string[] }[] }[] = [
  {
    title: 'Umum',
    items: [
      {
        q: 'Apa itu Digsan?',
        a: ['Digsan adalah platform keluarga Indonesia: membangun silsilah keluarga digital, menghubungkan kerabat, mengatur ibadah harian, bertemu jasa profesional lingkungan (Digsan Kerja), serta pasar produk dan jasa antarwarga yang saling mengenal.'],
      },
      {
        q: 'Apakah Digsan gratis?',
        a: ['Ya. Mendaftar dan memakai fitur inti — silsilah, chat keluarga, ibadah, market — gratis. Keanggotaan Agen dan Superagen juga gratis dan terbuka berdasarkan aktivitas nyata, bukan pembayaran. Digsan Family adalah tingkat khusus yang diberikan berdasarkan kontribusi, bukan diperjualbelikan.'],
      },
      {
        q: 'Perangkat apa saja yang didukung?',
        a: ['Aplikasi web di app.digsan.id yang berjalan di semua peramban modern, serta aplikasi Android dan iOS.'],
      },
    ],
  },
  {
    title: 'Akun',
    items: [
      {
        q: 'Bagaimana cara mendaftar?',
        a: ['Tiga cara: email dengan verifikasi tautan, akun Google, atau nomor WhatsApp dengan kode OTP. Pendaftaran lewat WhatsApp diverifikasi langsung lewat kode yang dikirim ke nomor Anda — tidak perlu email.'],
      },
      {
        q: 'Apa itu skor kelengkapan akun?',
        a: ['Skor 0–100 di halaman Atur Akun yang menunjukkan seberapa lengkap profil Anda: nama, foto, biodata, verifikasi email dan telepon, agama, serta koneksi ke silsilah keluarga. Skor ini berkonsekuensi nyata: mencapai 90 membuka lencana «Profil Lengkap», dan verifikasi identitas mensyaratkan skor minimal 60 — karena verifikasi adalah janji bahwa akun ini orang nyata.'],
      },
      {
        q: 'Bagaimana cara mengubah nomor telepon saya?',
        a: ['Buka Atur Akun, tab Profil. Nomor dinormalisasi otomatis ke format internasional. Mengganti nomor akan mereset status verifikasinya — Anda perlu memverifikasi nomor baru dengan kode OTP yang dikirim lewat WhatsApp.'],
      },
      {
        q: 'Bagaimana cara menghapus akun?',
        a: ['Penjelasan lengkap — termasuk data apa yang dihapus dan apa yang tetap disimpan beserta alasannya — ada di halaman Hapus Akun.'],
      },
    ],
  },
  {
    title: 'Silsilah keluarga',
    items: [
      {
        q: 'Siapa yang bisa melihat profil keluarga saya?',
        a: ['Anda yang mengatur. Setiap profil memiliki pengaturan privasi: publik, keluarga, atau privat. Anggota keluarga yang masih hidup dan berstatus privat tampil anonim bagi orang di luar keluarga, dan anak di bawah 18 tahun selalu anonim bagi orang luar — tanpa kecuali.'],
      },
      {
        q: 'Bagaimana cara mengundang kerabat?',
        a: ['Dari editor pohon, pilih orangnya lalu kirim undangan lewat email atau WhatsApp. Penerima yang mendaftar lewat undangan itu langsung terhubung ke profilnya di silsilah Anda.'],
      },
      {
        q: 'Data agama saya diisi di mana, dan siapa yang melihatnya?',
        a: ['Di Atur Akun, tab Profil. Bawaannya privat mutlak — hanya Anda yang tahu. Anda dapat menaikkannya ke keluarga atau publik, dan menurunkannya lagi kapan pun. Pengaturan ini ditegakkan di server, bukan sekadar di tampilan.'],
      },
    ],
  },
  {
    title: 'Digsan Kerja & pembayaran',
    items: [
      {
        q: 'Bagaimana pembayaran order Digsan Kerja bekerja?',
        a: ['Pembayaran diproses melalui gerbang pembayaran resmi platform — bukan transfer langsung ke pekerja. Jalur inilah yang membuat hak refund Anda bisa ditegakkan; pembayaran di luar gerbang resmi berada di luar perlindungan yang bisa kami berikan.'],
      },
      {
        q: 'Bagaimana bila pekerjaan tidak selesai atau mengecewakan?',
        a: ['Anda berhak mengajukan refund sesuai Kebijakan Refund — termasuk pengembalian penuh bila pekerjaan dibatalkan sebelum dimulai atau pekerja tidak merespons. Baca ketentuannya di halaman Kebijakan Refund.'],
      },
    ],
  },
  {
    title: 'Market',
    items: [
      {
        q: 'Apakah jual-beli di Market dibayar lewat platform?',
        a: ['Tidak. Market mempertemukan penjual dan pembeli yang saling mengenal dalam lingkup kekerabatan — pembayaran dan serah terima dilakukan langsung antara kedua pihak. Karena uang tidak pernah melewati platform, transaksi Market berada di luar cakupan Kebijakan Refund. Ini kami nyatakan dengan terang-terangan agar tidak ada ekspektasi keliru.'],
      },
      {
        q: 'Mengapa saya tidak bisa melihat barang orang tertentu?',
        a: ['Visibilitas Market mengikuti kedekatan kekerabatan yang dihitung dari graf silsilah — keluarga dekat, kerabat, hingga lingkup yang lebih luas. Barang dari luar lingkup Anda memang tidak ditampilkan, bukan disembunyikan dari Anda secara khusus.'],
      },
    ],
  },
  {
    title: 'Poin, lencana & fitur AI',
    items: [
      {
        q: 'Untuk apa poin dan lencana?',
        a: ['Poin diperoleh dari aktivitas nyata — melengkapi profil, mengundang kerabat, konsisten ibadah, bertransaksi dengan baik. Lencana menandai pencapaian tertentu seperti «Profil Lengkap». Keduanya adalah apresiasi dalam platform dan tidak dapat diuangkan atau dipindahtangankan.'],
      },
      {
        q: 'Apakah data saya dipakai untuk melatih AI?',
        a: ['Tidak. Fitur AI anggota hanya berjalan setelah Anda menyetujuinya satu per satu, diproses dalam mode zero data retention — penyedia AI tidak menyimpan dan tidak melatih model dengan data Anda. Rincian lengkapnya di Kebijakan Privasi bagian 4.'],
      },
    ],
  },
];

async function main() {
  let created = 0;
  let skipped = 0;
  for (const [gi, g] of GROUPS.entries()) {
    for (const [ii, item] of g.items.entries()) {
      const existing = await prisma.faqItem.findFirst({ where: { question: item.q } });
      if (existing) { skipped++; continue; }
      await prisma.faqItem.create({
        data: {
          groupTitle: g.title,
          question: item.q,
          answer: item.a.join('\n\n'),
          sortOrder: gi * 100 + ii,
        },
      });
      created++;
    }
  }
  console.log(`seed-faq selesai: ${created} dibuat, ${skipped} sudah ada (tidak ditimpa)`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
