import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Kebijakan Privasi — Digsan',
  description: 'Bagaimana Digsan mengumpulkan, memakai, dan melindungi data Anda.',
};

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL || 'https://app.digsan.id';

const sections: { title: string; body: (string | string[])[] }[] = [
  {
    title: '1. Data yang kami kumpulkan',
    body: [
      'Data akun: nama, email, nomor telepon/WhatsApp (bila Anda memilih login WhatsApp), password dalam bentuk terenkripsi (hash), dan foto profil bila Anda mengunggahnya.',
      'Data silsilah: profil anggota keluarga yang Anda atau kerabat Anda tambahkan (nama, jenis kelamin, tanggal dan tempat lahir/wafat, hubungan keluarga), serta bukti/dokumen yang Anda unggah.',
      'Data layanan: order, alamat layanan, dan pembayaran Digsan Kerja; pesan chat; poin dan lencana gamifikasi.',
      'Data perangkat: token notifikasi agar kami bisa mengirim pemberitahuan, serta catatan masuk (waktu, perangkat) untuk keamanan akun.',
    ],
  },
  {
    title: '2. Untuk apa data dipakai',
    body: [
      [
        'Menjalankan layanan: membangun dan menampilkan silsilah, menghubungkan kerabat, chat, dan Digsan Kerja.',
        'Keamanan: verifikasi akun, mencegah penyalahgunaan, dan memulihkan akses.',
        'Pemberitahuan yang Anda atur di Pengaturan Notifikasi.',
      ],
      'Kami tidak menjual data pribadi Anda. Data silsilah tidak dipakai untuk menargetkan iklan.',
    ],
  },
  {
    title: '3. Siapa yang bisa melihat data Anda',
    body: [
      'Profil silsilah mengikuti pengaturan privasi: publik, keluarga, atau privat. Anggota keluarga yang masih hidup dan berstatus privat ditampilkan anonim kepada orang di luar keluarga, dan anak di bawah 18 tahun selalu anonim bagi orang luar.',
      'Nomor telepon dan kontak hanya terlihat oleh keluarga. Pesan chat hanya terlihat oleh peserta percakapan.',
      'Kami membagikan data kepada penyedia layanan yang membantu kami (hosting, pengiriman email/WhatsApp, pembayaran, dan notifikasi) sebatas yang diperlukan, atau bila diwajibkan oleh hukum.',
    ],
  },
  {
    title: '4. Pemrosesan AI (fitur Kredit AI)',
    body: [
      'Sebagian fitur memakai kecerdasan buatan (AI) yang diproses oleh penyedia pihak ketiga, OpenRouter, yang berkedudukan di luar Indonesia. Pengiriman data ke penyedia ini merupakan transfer data pribadi lintas negara yang dilakukan dengan dasar persetujuan Anda.',
      [
        'Persetujuan per fitur: setiap fitur AI anggota (penulisan bio, kartu ucapan, pemulihan foto, kisah keluarga, sejarah lisan, terjemahan, asisten) hanya berjalan setelah Anda menyetujuinya satu per satu di halaman Kredit AI. Anda dapat mencabut persetujuan kapan pun dan fitur itu langsung berhenti memproses data Anda.',
        'Tanpa retensi untuk fitur anggota: seluruh fitur AI anggota diproses dengan mode zero data retention — penyedia AI tidak menyimpan, tidak melatih model, dan tidak memakai data Anda untuk tujuan lain.',
        'Data dikirim seperlunya: misalnya kisah keluarga hanya mengirim nama, tahun (bukan tanggal lengkap), dan hubungan keluarga yang Anda pilih; ringkasan wawasan operasional hanya memakai angka agregat tanpa data pribadi apa pun.',
        'Anda yang memilih: foto untuk pemulihan hanya boleh foto diri sendiri, anak yang Anda walikan, atau kerabat yang Anda kelola. Fitur tukar wajah tidak tersedia dan permintaan semacam itu ditolak sistem.',
        'Riwayat percakapan asisten AI tersimpan di server Digsan agar bisa Anda lanjutkan, dan dapat Anda hapus seluruhnya atau per percakapan kapan pun.',
      ],
      'Fitur AI untuk pengelola (draf artikel, moderasi) hanya memproses konten yang dimasukkan pengelola dan tidak memakai data pribadi anggota.',
    ],
  },
  {
    title: '4a. Data ibadah (privat mutlak)',
    body: [
      'Fitur Ibadah adalah catatan muhasabah pribadi. Data ini diperlakukan berbeda dari seluruh data lain di Digsan:',
      [
        'Privat mutlak: tidak ada papan peringkat, tidak dibagikan ke keluarga atau profil publik, dan tidak ditampilkan kepada siapa pun selain Anda. Satu-satunya pengecualian adalah verifikasi yang Anda aktifkan sendiri: orang tua untuk ibadah anak di bawah 18 tahun (hanya catatan ibadah, bukan catatan pengurang) atau pengelola tempat ibadah untuk kehadiran acara (hanya jumlah hadir, nama hanya bila Anda izinkan per acara).',
        'Terenkripsi per pengguna: isi catatan dan muhasabah Anda disimpan dalam bentuk ciphertext dengan kunci yang berbeda untuk setiap pengguna. Kueri langsung ke basis data hanya menampilkan ciphertext, bukan isi catatan.',
        'Terlarang untuk bisnis: data ibadah tidak pernah dipakai untuk analitik, Peta Peluang permodalan, penargetan iklan, maupun fitur AI. Larangan ini ditegakkan di kode dengan uji otomatis, bukan sekadar janji.',
        'Zona bebas iklan: halaman ibadah tidak menampilkan iklan apa pun.',
        'Milik Anda sepenuhnya: Anda dapat mengekspor seluruhnya (JSON) dan menghapus total kapan saja — penghapusan benar-benar menghilangkan baris dari basis data, bukan sekadar menyembunyikan.',
      ],
    ],
  },
  {
    title: '5. Penyimpanan dan keamanan',
    body: [
      'Data disimpan di server yang dikelola Digsan dengan akses terbatas. Password disimpan dalam bentuk hash, dan koneksi ke aplikasi memakai HTTPS.',
      'Riwayat transaksi Digsan Kerja disimpan selama diperlukan untuk kewajiban hukum dan perpajakan.',
      [
        'Durasi sesi login: token akses berlaku 7 hari dan token penyegaran 30 hari. Artinya Anda tidak diminta masuk ulang selama kurang lebih sebulan selama aplikasi dibuka berkala; keluar (logout) mengakhiri sesi saat itu juga di semua perangkat yang keluar.',
        'Penanda lintas situs: bila Anda masuk di app.digsan.id, sebuah cookie penanda di domain digsan.id dipasang agar situs utama dapat menawarkan Anda langsung membuka aplikasi. Cookie ini hanya berisi waktu bertanda tangan — bukan kredensial, tidak memuat nama atau email, tidak dapat dipakai untuk masuk — dan dihapus saat Anda keluar.',
        'Kajian «ingat saya»: kami memutuskan TIDAK menyediakan sesi lebih pendek opsional saat ini — durasi di atas adalah keseimbangan yang kami nilai aman untuk perangkat pribadi; pada perangkat bersama, gunakan tombol keluar. Keputusan ini dapat berubah dan akan diumumkan di halaman ini.',
      ],
    ],
  },
  {
    title: '6. Hak Anda',
    body: [
      'Sesuai UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi, Anda berhak mengakses, memperbaiki, dan menghapus data pribadi Anda, serta menarik persetujuan.',
      [
        'Memperbaiki data: menu Profil di aplikasi atau web.',
        'Menghapus akun: lihat halaman Hapus Akun (tautan di bawah).',
        'Mengatur atau mencabut persetujuan AI: halaman Kredit AI di aplikasi web.',
      ],
    ],
  },
  {
    title: '7. Penghapusan akun',
    body: [
      'Saat akun dihapus, nama, email, nomor telepon, foto profil, dan seluruh akses masuk dihapus. Profil Anda di silsilah tetap ada sebagai anggota keluarga tanpa akun, karena juga menjadi bagian dari pohon keluarga kerabat Anda. Riwayat order Digsan Kerja disimpan tanpa identitas sebagai catatan transaksi.',
    ],
  },
  {
    title: '8. Anak-anak',
    body: [
      'Akun untuk anak di bawah umur dibuat dan dikelola oleh orang tua/wali. Data anak di bawah 18 tahun tidak pernah ditampilkan dengan nama kepada orang di luar keluarga.',
    ],
  },
  {
    title: '9. Perubahan kebijakan',
    body: ['Bila kebijakan ini berubah, kami memperbarui tanggal di bawah dan memberi tahu melalui aplikasi untuk perubahan penting.'],
  },
];

export default function PrivasiPage() {
  return (
    <div className="min-h-screen bg-[#05050f] text-white">
      <div className="max-w-screen-md mx-auto px-6 py-14">
        <a href="/" className="text-sm text-white/40 hover:text-white">&larr; Beranda</a>
        <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight mt-4">Kebijakan Privasi</h1>
        <p className="mt-2 text-sm text-white/40">Terakhir diperbarui: 19 Desember 2026</p>
        <p className="mt-6 text-white/70 leading-relaxed">
          Kebijakan ini menjelaskan bagaimana Digsan (situs digsan.id, aplikasi web app.digsan.id, serta aplikasi Android dan iOS) mengumpulkan, memakai, dan melindungi data Anda.
        </p>
        {sections.map((s) => (
          <section key={s.title} className="mt-8">
            <h2 className="text-lg font-semibold">{s.title}</h2>
            {s.body.map((b, i) =>
              Array.isArray(b) ? (
                <ul key={i} className="mt-2 list-disc pl-5 space-y-1 text-white/70">
                  {b.map((li) => <li key={li}>{li}</li>)}
                </ul>
              ) : (
                <p key={i} className="mt-2 text-white/70 leading-relaxed">{b}</p>
              ),
            )}
          </section>
        ))}
        <div className="mt-10 flex gap-3 text-sm">
          <a href="/hapus-akun" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Hapus Akun</a>
          <a href={`${WEB_URL}/profile`} className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Buka Profil</a>
        </div>
      </div>
    </div>
  );
}
