import type { Metadata } from 'next';
import { CONTACT } from '../../lib/contact';

export const metadata: Metadata = {
  title: 'Pertanyaan Umum (FAQ) — Digsan',
  description: 'Jawaban atas pertanyaan yang paling sering diajukan tentang Digsan.',
};

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL || 'https://app.digsan.id';

const groups: { title: string; items: { q: string; a: (string | string[])[] }[] }[] = [
  {
    title: 'Umum',
    items: [
      {
        q: 'Apa itu Digsan?',
        a: [
          'Digsan adalah platform keluarga Indonesia: membangun silsilah keluarga digital, menghubungkan kerabat, mengatur ibadah harian, bertemu jasa profesional lingkungan (Digsan Kerja), serta pasar produk dan jasa antarwarga yang saling mengenal.',
        ],
      },
      {
        q: 'Apakah Digsan gratis?',
        a: [
          'Ya. Mendaftar dan memakai fitur inti — silsilah, chat keluarga, ibadah, market — gratis. Keanggotaan Agen dan Superagen juga gratis dan terbuka berdasarkan aktivitas nyata, bukan pembayaran. Digsan Family adalah tingkat khusus yang diberikan berdasarkan kontribusi, bukan diperjualbelikan.',
        ],
      },
      {
        q: 'Perangkat apa saja yang didukung?',
        a: [
          'Aplikasi web di app.digsan.id yang berjalan di semua peramban modern, serta aplikasi Android dan iOS.',
        ],
      },
    ],
  },
  {
    title: 'Akun',
    items: [
      {
        q: 'Bagaimana cara mendaftar?',
        a: [
          'Tiga cara: email dengan verifikasi tautan, akun Google, atau nomor WhatsApp dengan kode OTP. Pendaftaran lewat WhatsApp diverifikasi langsung lewat kode yang dikirim ke nomor Anda — tidak perlu email.',
        ],
      },
      {
        q: 'Apa itu skor kelengkapan akun?',
        a: [
          'Skor 0–100 di halaman Atur Akun yang menunjukkan seberapa lengkap profil Anda: nama, foto, biodata, verifikasi email dan telepon, agama, serta koneksi ke silsilah keluarga. Skor ini berkonsekuensi nyata: mencapai 90 membuka lencana «Profil Lengkap», dan verifikasi identitas mensyaratkan skor minimal 60 — karena verifikasi adalah janji bahwa akun ini orang nyata.',
        ],
      },
      {
        q: 'Bagaimana cara mengubah nomor telepon saya?',
        a: [
          'Buka Atur Akun, tab Profil. Nomor dinormalisasi otomatis ke format internasional. Mengganti nomor akan mereset status verifikasinya — Anda perlu memverifikasi nomor baru dengan kode OTP yang dikirim lewat WhatsApp.',
        ],
      },
      {
        q: 'Bagaimana cara menghapus akun?',
        a: [
          'Penjelasan lengkap — termasuk data apa yang dihapus dan apa yang tetap disimpan beserta alasannya — ada di halaman Hapus Akun.',
        ],
      },
    ],
  },
  {
    title: 'Silsilah keluarga',
    items: [
      {
        q: 'Siapa yang bisa melihat profil keluarga saya?',
        a: [
          'Anda yang mengatur. Setiap profil memiliki pengaturan privasi: publik, keluarga, atau privat. Anggota keluarga yang masih hidup dan berstatus privat tampil anonim bagi orang di luar keluarga, dan anak di bawah 18 tahun selalu anonim bagi orang luar — tanpa kecuali.',
        ],
      },
      {
        q: 'Bagaimana cara mengundang kerabat?',
        a: [
          'Dari editor pohon, pilih orangnya lalu kirim undangan lewat email atau WhatsApp. Penerima yang mendaftar lewat undangan itu langsung terhubung ke profilnya di silsilah Anda.',
        ],
      },
      {
        q: 'Data agama saya diisi di mana, dan siapa yang melihatnya?',
        a: [
          'Di Atur Akun, tab Profil. Bawaannya privat mutlak — hanya Anda yang tahu. Anda dapat menaikkannya ke keluarga atau publik, dan menurunkannya lagi kapan pun. Pengaturan ini ditegakkan di server, bukan sekadar di tampilan.',
        ],
      },
    ],
  },
  {
    title: 'Digsan Kerja & pembayaran',
    items: [
      {
        q: 'Bagaimana pembayaran order Digsan Kerja bekerja?',
        a: [
          'Pembayaran diproses melalui gerbang pembayaran resmi platform — bukan transfer langsung ke pekerja. Jalur inilah yang membuat hak refund Anda bisa ditegakkan; pembayaran di luar gerbang resmi berada di luar perlindungan yang bisa kami berikan.',
        ],
      },
      {
        q: 'Bagaimana bila pekerjaan tidak selesai atau mengecewakan?',
        a: [
          'Anda berhak mengajukan refund sesuai Kebijakan Refund — termasuk pengembalian penuh bila pekerjaan dibatalkan sebelum dimulai atau pekerja tidak merespons. Baca ketentuannya di halaman Kebijakan Refund.',
        ],
      },
    ],
  },
  {
    title: 'Market',
    items: [
      {
        q: 'Apakah jual-beli di Market dibayar lewat platform?',
        a: [
          'Tidak. Market mempertemukan penjual dan pembeli yang saling mengenal dalam lingkup kekerabatan — pembayaran dan serah terima dilakukan langsung antara kedua pihak. Karena uang tidak pernah melewati platform, transaksi Market berada di luar cakupan Kebijakan Refund. Ini kami nyatakan dengan terang-terangan agar tidak ada ekspektasi keliru.',
        ],
      },
      {
        q: 'Mengapa saya tidak bisa melihat barang orang tertentu?',
        a: [
          'Visibilitas Market mengikuti kedekatan kekerabatan yang dihitung dari graf silsilah — keluarga dekat, kerabat, hingga lingkup yang lebih luas. Barang dari luar lingkup Anda memang tidak ditampilkan, bukan disembunyikan dari Anda secara khusus.',
        ],
      },
    ],
  },
  {
    title: 'Poin, lencana & fitur AI',
    items: [
      {
        q: 'Untuk apa poin dan lencana?',
        a: [
          'Poin diperoleh dari aktivitas nyata — melengkapi profil, mengundang kerabat, konsisten ibadah, bertransaksi dengan baik. Lencana menandai pencapaian tertentu seperti «Profil Lengkap». Keduanya adalah apresiasi dalam platform dan tidak dapat diuangkan atau dipindahtangankan.',
        ],
      },
      {
        q: 'Apakah data saya dipakai untuk melatih AI?',
        a: [
          'Tidak. Fitur AI anggota hanya berjalan setelah Anda menyetujuinya satu per satu, diproses dalam mode zero data retention — penyedia AI tidak menyimpan dan tidak melatih model dengan data Anda. Rincian lengkapnya di Kebijakan Privasi bagian 4.',
        ],
      },
    ],
  },
];

export default function FaqPage() {
  return (
    <div className="min-h-screen bg-[#05050f] text-white">
      <div className="max-w-screen-md mx-auto px-6 py-14">
        <a href="/" className="text-sm text-white/40 hover:text-white">&larr; Beranda</a>
        <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight mt-4">Pertanyaan Umum</h1>
        <p className="mt-4 text-white/70 leading-relaxed">
          Belum menemukan jawaban? Hubungi kami di{' '}
          <a href={`mailto:${CONTACT.email}`} className="text-blue-400 hover:underline">{CONTACT.email}</a>
          {' '}atau{' '}
          <a href={CONTACT.waLink} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">
            WhatsApp {CONTACT.waDisplay}
          </a>.
        </p>

        {groups.map((g) => (
          <section key={g.title} className="mt-10">
            <h2 className="text-lg font-semibold border-b border-white/10 pb-2">{g.title}</h2>
            <div className="mt-4 space-y-6">
              {g.items.map((item) => (
                <div key={item.q}>
                  <h3 className="font-semibold text-white/90">{item.q}</h3>
                  {item.a.map((p, i) => (
                    <p key={i} className="mt-1.5 text-white/70 leading-relaxed text-[15px]">{p}</p>
                  ))}
                </div>
              ))}
            </div>
          </section>
        ))}

        <div className="mt-10 flex flex-wrap gap-3 text-sm">
          <a href={`${WEB_URL}/register`} className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Daftar Sekarang</a>
          <a href="/kebijakan-refund" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Kebijakan Refund</a>
          <a href="/kontak" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Kontak</a>
        </div>
      </div>
    </div>
  );
}
