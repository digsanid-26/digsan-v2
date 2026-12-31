/**
 * Satu-satunya sumber kebenaran kontak resmi Digsan.
 * Dirujuk oleh /kontak, /faq, /kebijakan-refund, /syarat-ketentuan, dan footer —
 * ubah di sini, bukan di tiap halaman.
 */
export const CONTACT = {
  email: 'digsanid@gmail.com',
  /** Ditampilkan ke pengguna dalam format lokal yang lazim dibaca. */
  waDisplay: '0853-8503-3834',
  /** wa.me wajib format internasional tanpa tanda baca. */
  waLink: 'https://wa.me/6285385033834',
  hours: 'Senin–Jumat, 09.00–17.00 WIB',
  responseTime: 'Pesan dibalas paling lambat 1×24 jam pada hari kerja.',
} as const;
