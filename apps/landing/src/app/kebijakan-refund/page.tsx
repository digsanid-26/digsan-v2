import type { Metadata } from 'next';
import { CONTACT } from '../../lib/contact';

export const metadata: Metadata = {
  title: 'Kebijakan Refund — Digsan',
  description: 'Ketentuan pengembalian dana untuk pembayaran yang diproses melalui platform Digsan.',
};

const sections: { title: string; body: (string | string[])[] }[] = [
  {
    title: '1. Cakupan kebijakan ini',
    body: [
      'Kebijakan ini mengatur pembayaran yang diproses melalui gerbang pembayaran resmi platform Digsan, yaitu pembayaran order Digsan Kerja.',
      'Yang berada DI LUAR cakupan, kami nyatakan dengan terang-terangan:',
      [
        'Jual-beli di Market: Market hanya mempertemukan penjual dan pembeli dalam lingkup kekerabatan. Pembayaran dan serah terima dilakukan langsung antara kedua pihak — uang tidak pernah melewati platform, sehingga platform tidak dapat mengembalikan dana yang tidak pernah kami pegang. Perselisihan transaksi Market diselesaikan antara kedua pihak; kami dapat membantu memediasi tetapi tidak berkewajiban mengganti kerugian.',
        'Pembayaran apa pun yang Anda lakukan di luar gerbang pembayaran resmi platform, termasuk transfer langsung ke pihak lain.',
      ],
    ],
  },
  {
    title: '2. Kondisi yang berhak atas refund',
    body: [
      [
        'Pengembalian penuh: order dibatalkan sebelum pekerja memulai pekerjaan; pekerja tidak merespons atau tidak kunjung memulai pekerjaan dalam batas waktu yang disepakati; atau pekerja membatalkan order sepihak.',
        'Pengembalian sebagian atau penuh melalui mediasi: pekerjaan sudah berjalan tetapi tidak diselesaikan, atau hasilnya menyimpang secara material dari kesepakatan tertulis dalam order. Besarannya ditentukan dari bukti kedua pihak.',
        'Tidak dapat direfund: pekerjaan yang sudah selesai dan telah Anda konfirmasi penerimaannya. Konfirmasi penyelesaian adalah persetujuan final bahwa pekerjaan diterima.',
      ],
    ],
  },
  {
    title: '3. Cara mengajukan',
    body: [
      'Ajukan melalui email atau WhatsApp resmi kami (lihat bagian akhir halaman ini) paling lambat 7 hari kalender sejak kendala terjadi, dengan menyertakan:',
      [
        'Alamat email akun Anda dan nomor order,',
        'Kronologi singkat kendalanya,',
        'Bukti pendukung: tangkapan layar percakapan order, foto hasil pekerjaan, atau bukti pembayaran.',
      ],
      'Pengajuan tanpa informasi tersebut tetap kami terima, tetapi prosesnya akan lebih lambat karena kami harus menelusuri datanya terlebih dahulu.',
    ],
  },
  {
    title: '4. Proses dan waktu',
    body: [
      [
        'Kami memeriksa bukti dan, bila perlu, meminta keterangan kedua pihak paling lambat 3 hari kerja sejak pengajuan lengkap diterima.',
        'Keputusan diberitahukan lewat email atau WhatsApp. Bila refund disetujui, dana dikembalikan ke metode pembayaran asal dalam 3–14 hari kerja, bergantung pada kecepatan pemrosesan bank atau penyedia kanal pembayaran Anda — bagian ini di luar kendali kami, dan kami tidak akan menjanjikan lebih cepat dari yang bisa kami penuhi.',
        'Biaya layanan gerbang pembayaran yang sudah terlanjur dibayarkan ke penyedia gerbang tidak dapat dikembalikan karena bukan bagian yang kami kuasai; yang kami kembalikan adalah dana yang kami terima.',
      ],
    ],
  },
  {
    title: '5. Penyalahgunaan',
    body: [
      'Pengajuan refund yang terbukti dibuat dengan itikad tidak baik — misalnya mengklaim pekerjaan tidak dilakukan padahal bukti menunjukkan sebaliknya — dapat menyebabkan penolakan dan peninjauan akun sesuai Syarat & Ketentuan. Ketentuan ini melindungi pekerja yang jujur, sama seperti refund melindungi pelanggan yang jujur.',
    ],
  },
];

export default function KebijakanRefundPage() {
  return (
    <div className="min-h-screen bg-[#05050f] text-white">
      <div className="max-w-screen-md mx-auto px-6 py-14">
        <a href="/" className="text-sm text-white/40 hover:text-white">&larr; Beranda</a>
        <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight mt-4">Kebijakan Refund</h1>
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
          <h2 className="text-lg font-semibold">Mengajukan refund</h2>
          <p className="mt-2 text-white/70">
            Email: <a href={`mailto:${CONTACT.email}?subject=Pengajuan%20Refund`} className="text-blue-400 hover:underline">{CONTACT.email}</a>
            {' '}atau WhatsApp:{' '}
            <a href={CONTACT.waLink} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:underline">{CONTACT.waDisplay}</a>
          </p>
          <p className="mt-2 text-sm text-white/50">{CONTACT.hours}. {CONTACT.responseTime}</p>
        </section>

        <div className="mt-10 flex flex-wrap gap-3 text-sm">
          <a href="/syarat-ketentuan" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Syarat &amp; Ketentuan</a>
          <a href="/faq" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">FAQ</a>
          <a href="/kontak" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Kontak</a>
        </div>
      </div>
    </div>
  );
}
