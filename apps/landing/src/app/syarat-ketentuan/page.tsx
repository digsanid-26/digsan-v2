import type { Metadata } from 'next';
import { CONTACT } from '../../lib/contact';

export const metadata: Metadata = {
  title: 'Syarat & Ketentuan — Digsan',
  description: 'Syarat dan ketentuan penggunaan platform Digsan.',
};

const sections: { title: string; body: (string | string[])[] }[] = [
  {
    title: '1. Tentang layanan',
    body: [
      'Syarat & Ketentuan ini mengatur penggunaan platform Digsan — situs digsan.id, aplikasi web app.digsan.id, serta aplikasi Android dan iOS — yang dikelola oleh tim pengelola Digsan («kami»). Dengan mendaftar atau memakai platform, Anda menyetujui ketentuan ini beserta Kebijakan Privasi dan Kebijakan Refund yang menjadi bagian tak terpisahkan darinya.',
      'Digsan saat ini dioperasikan sebagai layanan tanpa badan hukum tersendiri. Bila status ini berubah, halaman ini akan diperbarui dan perubahannya diumumkan sesuai bagian 11.',
    ],
  },
  {
    title: '2. Akun',
    body: [
      [
        'Anda wajib memberikan data yang benar. Mendaftarkan akun atas nama orang lain tanpa hak, atau memalsukan identitas, adalah pelanggaran serius yang dapat menyebabkan pengakhiran akun.',
        'Anda bertanggung jawab menjaga kerahasiaan kredensial akun Anda. Aktivitas yang terjadi melalui akun Anda menjadi tanggung jawab Anda.',
        'Anak di bawah 18 tahun dapat memiliki akun melalui jalur akses awal yang dikelola oleh orang tua atau wali. Profil anak dalam silsilah selalu anonim bagi orang luar.',
      ],
    ],
  },
  {
    title: '3. Data silsilah dan privasi',
    body: [
      'Data anggota keluarga yang Anda tambahkan ke silsilah mengikuti aturan privasi platform: setiap profil memiliki pengaturan publik, keluarga, atau privat, dan penegakannya dilakukan di server. Rinciannya diatur dalam Kebijakan Privasi.',
      [
        'Anda hanya boleh menambahkan data kerabat yang benar Anda ketahui dan berhak Anda kelola.',
        'Ketika dua atau lebih kerabat mengelola profil orang yang sama, perubahan penting diselesaikan melalui mekanisme persetujuan platform, bukan berdasarkan siapa yang lebih dulu menulis.',
        'Data agama adalah data pribadi spesifik: bawaannya privat mutlak, dan menaikkan visibilitasnya adalah pilihan Anda sendiri yang dapat ditarik kembali kapan pun.',
      ],
    ],
  },
  {
    title: '4. Penggunaan yang dilarang',
    body: [
      [
        'Melanggar hukum yang berlaku di Indonesia, termasuk menyebarkan konten terlarang, penipuan, dan pelanggaran hak kekayaan intelektual.',
        'Mengumpulkan data pengguna lain secara massal (scraping), membocorkan data privat, atau mengakali penegakan privasi platform.',
        'Memperjualbelikan akun, poin, lencana, atau tingkat keanggotaan — ketiganya bukan komoditas.',
        'Menyalahgunakan fitur ibadah, gamifikasi, atau referal untuk memanipulasi sistem — termasuk membuat akun-akun semu.',
        'Memakai fitur AI untuk membuat konten yang melanggar hukum atau merugikan orang lain, termasuk manipulasi wajah tanpa hak.',
      ],
    ],
  },
  {
    title: '5. Digsan Kerja dan pembayaran',
    body: [
      'Pembayaran order Digsan Kerja diproses melalui gerbang pembayaran resmi platform. Hak Anda atas pengembalian dana diatur dalam Kebijakan Refund. Pembayaran yang Anda lakukan di luar gerbang resmi platform adalah risiko Anda sendiri dan berada di luar perlindungan apa pun yang bisa kami berikan.',
    ],
  },
  {
    title: '6. Market',
    body: [
      'Market adalah tempat mempertemukan penjual dan pembeli dalam lingkup kekerabatan. Kami tegaskan sejelasnya:',
      [
        'Platform bukan pihak dalam transaksi. Uang tidak melewati platform; pembayaran dan serah terima adalah urusan langsung antara penjual dan pembeli.',
        'Karena itu platform tidak menjamin kualitas barang, kejujuran pihak lain, maupun pengembalian dana transaksi Market.',
        'Kategori barang terlarang ditolak sistem, dan pelanggaran berulang dapat menyebabkan pengakhiran akun.',
      ],
      'Model ini disengaja dan kami tidak menyamarkannya: pertimbangkan baik-baik sebelum bertransaksi, dan gunakan penilaian Anda sebagaimana bertransaksi dengan kenalan pada umumnya.',
    ],
  },
  {
    title: '7. Poin, lencana, dan gamifikasi',
    body: [
      'Poin dan lencana adalah apresiasi aktivitas di dalam platform. Keduanya tidak dapat diuangkan, dipindahtangankan, diperjualbelikan, dan tidak memiliki nilai moneter. Aturan perolehan dapat berubah dengan pemberitahuan; perubahan tidak berlaku surut terhadap poin yang sudah diperoleh secara sah.',
    ],
  },
  {
    title: '8. Fitur AI',
    body: [
      'Fitur berbasis kecerdasan buatan hanya berjalan setelah persetujuan Anda per fitur, dan dapat dihentikan kapan pun dengan mencabut persetujuan itu. Hasil keluaran AI adalah draf bantuan — Anda bertanggung jawab meninjau kebenarannya sebelum memakai atau membagikannya.',
    ],
  },
  {
    title: '9. Pembatasan tanggung jawab',
    body: [
      'Platform disediakan «sebagaimana adanya». Dalam batas yang diizinkan hukum, kami tidak bertanggung jawab atas kerugian tidak langsung yang timbul dari penggunaan platform, termasuk kehilangan data akibat keadaan di luar kendali wajar kami, dan atas transaksi antarpengguna yang uangnya tidak melewati platform.',
      'Batasan ini tidak mengurangi hak Anda yang dilindungi undang-undang dan tidak dapat dikesampingkan oleh perjanjian.',
    ],
  },
  {
    title: '10. Pengakhiran',
    body: [
      'Anda dapat mengakhiri akun kapan pun melalui prosedur di halaman Hapus Akun. Kami dapat menangguhkan atau mengakhiri akun yang melanggar ketentuan ini, dengan pemberitahuan melalui email atau WhatsApp yang terdaftar, kecuali pelanggaran berat yang mengharuskan tindakan segera.',
    ],
  },
  {
    title: '11. Perubahan ketentuan',
    body: [
      'Ketentuan ini dapat berubah mengikuti perkembangan layanan. Perubahan material akan diumumkan di platform sebelum berlaku; tanggal pembaruan selalu tercantum di bagian atas halaman ini. Pemakaian berkelanjutan setelah perubahan berlaku berarti persetujuan Anda atas versi yang baru.',
    ],
  },
  {
    title: '12. Hukum yang berlaku',
    body: [
      'Ketentuan ini diatur oleh hukum Republik Indonesia. Perselisihan diupayakan diselesaikan secara musyawarah terlebih dahulu.',
    ],
  },
];

export default function SyaratKetentuanPage() {
  return (
    <div className="min-h-screen bg-[#05050f] text-white">
      <div className="max-w-screen-md mx-auto px-6 py-14">
        <a href="/" className="text-sm text-white/40 hover:text-white">&larr; Beranda</a>
        <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight mt-4">Syarat &amp; Ketentuan</h1>
        <p className="mt-2 text-sm text-white/40">Terakhir diperbarui: 31 Desember 2026</p>

        {sections.map((s) => (
          <section key={s.title} className="mt-8">
            <h2 className="text-lg font-semibold">{s.title}</h2>
            {s.body.map((b, i) =>
              Array.isArray(b) ? (
                <ul key={i} className="mt-2 list-disc pl-5 space-y-1.5 text-white/70">
                  {b.map((li) => <li key={li.slice(0, 40)}>{li}</li>)}
                </ul>
              ) : (
                <p key={i} className="mt-2 text-white/70 leading-relaxed">{b}</p>
              ),
            )}
          </section>
        ))}

        <section className="mt-8 rounded-2xl border border-white/10 p-6">
          <h2 className="text-lg font-semibold">Pertanyaan tentang ketentuan ini</h2>
          <p className="mt-2 text-white/70">
            Email: <a href={`mailto:${CONTACT.email}`} className="text-blue-400 hover:underline">{CONTACT.email}</a>
            {' '}atau WhatsApp:{' '}
            <a href={CONTACT.waLink} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">{CONTACT.waDisplay}</a>
          </p>
        </section>

        <div className="mt-10 flex flex-wrap gap-3 text-sm">
          <a href="/privasi" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Kebijakan Privasi</a>
          <a href="/kebijakan-refund" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Kebijakan Refund</a>
          <a href="/faq" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">FAQ</a>
        </div>
      </div>
    </div>
  );
}
