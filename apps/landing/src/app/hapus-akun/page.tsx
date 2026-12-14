import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Hapus Akun — Digsan',
  description: 'Cara menghapus akun Digsan dan data apa yang dihapus.',
};

const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL || 'https://app.digsan.id';

/** MA-04 — public account-deletion page (Google Play requires a web URL). */
export default function HapusAkunPage() {
  return (
    <div className="min-h-screen bg-[#05050f] text-white">
      <div className="max-w-screen-md mx-auto px-6 py-14">
        <a href="/" className="text-sm text-white/40 hover:text-white">&larr; Beranda</a>
        <h1 className="font-display text-3xl md:text-4xl font-semibold tracking-tight mt-4">Hapus Akun Digsan</h1>

        <section className="mt-8">
          <h2 className="text-lg font-semibold">Cara menghapus akun</h2>
          <ol className="mt-3 list-decimal pl-5 space-y-2 text-white/70">
            <li><strong className="text-white">Aplikasi Android/iOS:</strong> buka tab Profil, ketuk <em>Hapus akun</em> di bagian bawah, masukkan password, lalu ketik <code className="px-1 rounded bg-white/10">HAPUS AKUN SAYA</code>.</li>
            <li><strong className="text-white">Web:</strong> masuk ke <a href={`${WEB_URL}/profile`} className="text-blue-400 hover:underline">{WEB_URL.replace(/^https?:\/\//, '')}/profile</a>, gulir ke bagian <em>Hapus akun</em>, lalu ikuti langkah yang sama.</li>
          </ol>
          <p className="mt-3 text-sm text-white/50">Akun langsung dihapus begitu dikonfirmasi. Bila masih ada order Digsan Kerja yang belum selesai, selesaikan atau batalkan order itu terlebih dahulu.</p>
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-semibold">Data yang dihapus</h2>
          <ul className="mt-3 list-disc pl-5 space-y-1 text-white/70">
            <li>Nama akun, email, nomor telepon, username, foto profil, dan biodata profil</li>
            <li>Password, login Google, seluruh sesi masuk, dan token notifikasi perangkat</li>
            <li>Hak kelola Anda atas profil anggota keluarga</li>
          </ul>
        </section>

        <section className="mt-8">
          <h2 className="text-lg font-semibold">Data yang tetap disimpan</h2>
          <ul className="mt-3 list-disc pl-5 space-y-1 text-white/70">
            <li><strong className="text-white">Profil Anda di silsilah keluarga</strong> tetap ada sebagai anggota keluarga tanpa akun, karena juga menjadi bagian dari pohon keluarga kerabat Anda. Kerabat yang mengelola silsilah dapat memperbaiki atau menghapusnya.</li>
            <li><strong className="text-white">Riwayat order dan pembayaran Digsan Kerja</strong> disimpan tanpa identitas Anda sebagai catatan transaksi, selama diwajibkan oleh ketentuan hukum dan perpajakan.</li>
            <li>Pesan chat yang sudah terkirim tetap terlihat oleh peserta percakapan, dengan pengirim tertulis "Akun dihapus".</li>
          </ul>
        </section>

        <p className="mt-10 text-sm text-white/40">
          Lihat juga <a href="/privasi" className="text-blue-400 hover:underline">Kebijakan Privasi</a>.
        </p>
      </div>
    </div>
  );
}
