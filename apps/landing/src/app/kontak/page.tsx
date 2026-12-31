import type { Metadata } from 'next';
import { CONTACT } from '../../lib/contact';

export const metadata: Metadata = {
  title: 'Kontak — Digsan',
  description: 'Hubungi tim Digsan melalui email atau WhatsApp.',
};

export default function KontakPage() {
  return (
    <div className="min-h-screen bg-[#05050f] text-white">
      <div className="max-w-screen-md mx-auto px-6 py-14">
        <a href="/" className="text-sm text-white/40 hover:text-white">&larr; Beranda</a>
        <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight mt-4">Kontak Kami</h1>
        <p className="mt-4 text-white/70 leading-relaxed">
          Kami senang mendengar dari Anda — pertanyaan, kendala, masukan, maupun pengajuan refund.
          Sertakan alamat email akun Anda dan tangkapan layar bila melaporkan kendala agar kami bisa menelusurinya lebih cepat.
        </p>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <a
            href={`mailto:${CONTACT.email}`}
            className="block rounded-2xl border border-white/10 p-6 hover:border-white/30 transition-colors"
          >
            <h2 className="font-semibold">Email</h2>
            <p className="mt-2 text-blue-400">{CONTACT.email}</p>
            <p className="mt-1 text-sm text-white/40">Untuk semua keperluan, termasuk pengajuan refund dan permintaan data.</p>
          </a>
          <a
            href={CONTACT.waLink}
            target="_blank"
            rel="noopener noreferrer"
            className="block rounded-2xl border border-white/10 p-6 hover:border-white/30 transition-colors"
          >
            <h2 className="font-semibold">WhatsApp</h2>
            <p className="mt-2 text-blue-400">{CONTACT.waDisplay}</p>
            <p className="mt-1 text-sm text-white/40">Jalur cepat untuk pertanyaan dan kendala mendesak.</p>
          </a>
        </div>

        <section className="mt-8">
          <h2 className="text-lg font-semibold">Jam layanan</h2>
          <p className="mt-2 text-white/70">{CONTACT.hours}</p>
          <p className="mt-1 text-white/70">{CONTACT.responseTime}</p>
          <p className="mt-2 text-sm text-white/50">
            Pesan yang masuk di luar jam layanan tetap kami terima dan dibalas pada hari kerja berikutnya.
          </p>
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-semibold">Sebelum menghubungi kami</h2>
          <p className="mt-2 text-white/70">
            Banyak pertanyaan sudah terjawab di halaman-halaman berikut:
          </p>
          <div className="mt-4 flex flex-wrap gap-3 text-sm">
            <a href="/faq" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Pertanyaan Umum (FAQ)</a>
            <a href="/kebijakan-refund" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Kebijakan Refund</a>
            <a href="/syarat-ketentuan" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Syarat &amp; Ketentuan</a>
            <a href="/privasi" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Kebijakan Privasi</a>
            <a href="/hapus-akun" className="px-4 py-2 rounded-xl border border-white/15 hover:border-white/30">Hapus Akun</a>
          </div>
        </section>
      </div>
    </div>
  );
}
