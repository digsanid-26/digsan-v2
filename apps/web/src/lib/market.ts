// Tipe & label bersama untuk UI Market (MK-05). Selaras dengan rancangan §3/§4.

export type MarketMode = 'JUAL' | 'CARI' | 'TUKAR' | 'SEWA' | 'PINJAM' | 'BERI';

export const MODE_LABELS: Record<MarketMode, string> = {
  JUAL: 'Jual',
  CARI: 'Dicari',
  TUKAR: 'Tukar',
  SEWA: 'Sewa',
  PINJAM: 'Pinjam',
  BERI: 'Berikan',
};

export const MODE_DESCS: Record<MarketMode, string> = {
  JUAL: 'Jual barang kepada keluarga',
  CARI: 'Mencari barang atau bantuan tenaga',
  TUKAR: 'Barter barang/tenaga (boleh dengan selisih uang)',
  SEWA: 'Sewakan barang dengan tarif per periode',
  PINJAM: 'Pinjamkan tanpa biaya — ada pengembalian',
  BERI: 'Hibahkan — lungsuran, perabot, relawan',
};

export const CIRCLE_LABELS_UI: Record<string, string> = {
  INTI: 'Keluarga inti',
  BESAR: 'Keluarga besar',
  KERABAT_N: 'Kerabat terdekat',
  VERIFIED: 'Anggota terverifikasi',
  PUBLIK: 'Semua anggota',
};

export const CIRCLE_DESCS: Record<string, string> = {
  INTI: 'Hanya pasangan dan anak/orang tua serumah',
  BESAR: 'Kerabat sampai sepupu derajat satu (bawaan)',
  KERABAT_N: 'Kerabat sampai jumlah langkah yang Anda pilih',
  VERIFIED: 'Semua anggota yang akunnya terverifikasi',
  PUBLIK: 'Semua anggota Digsan (bukan internet)',
};

export const DEAL_STATUS_LABELS: Record<string, string> = {
  DIAJUKAN: 'Diajukan',
  DISEPAKATI: 'Disepakati',
  BERLANGSUNG: 'Berlangsung',
  SELESAI: 'Selesai',
  BATAL: 'Batal',
  MUSYAWARAH: 'Musyawarah',
  DIADMIN: 'Ditangani admin',
};

export const DEAL_STATUS_COLORS: Record<string, string> = {
  DIAJUKAN: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/20',
  DISEPAKATI: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/20',
  BERLANGSUNG: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/20',
  SELESAI: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20',
  BATAL: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-500/10 dark:text-slate-400 dark:border-slate-500/20',
  MUSYAWARAH: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/10 dark:text-orange-300 dark:border-orange-500/20',
  DIADMIN: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/20',
};

export function formatRupiah(n: number | string | null | undefined): string {
  if (n == null) return '';
  const v = typeof n === 'string' ? parseFloat(n) : n;
  if (isNaN(v)) return '';
  return 'Rp ' + v.toLocaleString('id-ID');
}

export type ListingCard = {
  id: string;
  mode: MarketMode;
  objectKind: string;
  title: string;
  description: string;
  price: string | null;
  priceUnit: string | null;
  condition: string | null;
  circle: string;
  district: string | null;
  status: string;
  createdAt: string;
  photos: Array<{ id: string; url: string }>;
  category: { id: string; name: string } | null;
  owner?: { id: string; name: string; avatar: string | null };
  relationLabel?: string | null;
  kinSteps?: number | null;
  isOwner?: boolean;
};

export function priceLabel(l: { mode: string; price: string | null; priceUnit: string | null }): string {
  if (l.mode === 'BERI') return 'Gratis — diberikan';
  if (l.mode === 'PINJAM') return 'Gratis — dipinjamkan';
  if (l.mode === 'TUKAR') return 'Barter';
  if (!l.price) return 'Harga terbuka';
  return formatRupiah(l.price) + (l.priceUnit ? ` ${l.priceUnit}` : '');
}
