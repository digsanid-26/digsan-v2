/**
 * MK-02 — visibilitas tawaran berdasar lingkaran kepercayaan. MURNI.
 * Rancangan: docs/build-fitur-market.md §P3.
 *
 * Lingkaran (dari dalam ke luar):
 *  INTI      — rumah tangga pemilik: pasangan + anak (jarak rumah tangga)
 *  BESAR     — keluarga besar: kerabat sedarah/menantu sampai 4 langkah
 *              (sepupu derajat satu = naik 2 + turun 2). Default tawaran.
 *  KERABAT_N — kerabat sampai n langkah yang dipilih pemasang
 *  VERIFIED  — semua anggota yang akunnya terverifikasi (MK-13, tahap 3)
 *  PUBLIK    — semua orang, termasuk belum login? TIDAK — tetap anggota
 *              (keputusan: publik di sini = semua anggota Digsan)
 *
 * Aturan emas: orang di luar lingkaran TIDAK PERNAH melihat tawaran —
 * baik di pencarian maupun akses langsung.
 */

export type Circle = 'INTI' | 'BESAR' | 'KERABAT_N' | 'VERIFIED' | 'PUBLIK';
export const CIRCLES: Circle[] = ['INTI', 'BESAR', 'KERABAT_N', 'VERIFIED', 'PUBLIK'];

/** Batas langkah keluarga besar (sepupu derajat satu). */
export const BESAR_MAX_STEPS = 4;

export interface ViewerRelation {
  /** pemilik tawaran itu sendiri */
  isOwner: boolean;
  /** serumah tangga dengan pemilik (pasangan/anak/orang tua satu atap) */
  sameHousehold: boolean;
  /**
   * Jarak kekerabatan dalam langkah graf (naik+turun dari kinship calc),
   * null bila tidak ada hubungan darah/saumuran sama sekali.
   * Pasangan dihitung 1 langkah.
   */
  kinSteps: number | null;
  /** akun penonton sudah terverifikasi (KTP+HP, MB-05) */
  isVerified: boolean;
  /** penonton admin (moderasi — melihat semua, tetapi bukan anggota lingkaran) */
  isAdmin?: boolean;
}

export interface CircleSpec {
  circle: Circle;
  circleDepth?: number | null; // wajib untuk KERABAT_N
}

export function visibleTo(spec: CircleSpec, viewer: ViewerRelation): boolean {
  // Pemilik selalu melihat tawarannya; admin melihat untuk moderasi.
  if (viewer.isOwner || viewer.isAdmin) return true;

  switch (spec.circle) {
    case 'PUBLIK':
      return true;
    case 'VERIFIED':
      return viewer.isVerified;
    case 'INTI':
      return viewer.sameHousehold;
    case 'BESAR':
      return viewer.kinSteps !== null && viewer.kinSteps <= BESAR_MAX_STEPS;
    case 'KERABAT_N': {
      const depth = spec.circleDepth ?? 0;
      if (depth <= 0) return false; // KERABAT_N tanpa kedalaman tidak valid
      return viewer.kinSteps !== null && viewer.kinSteps <= depth;
    }
    default:
      return false;
  }
}

/** Urutan lingkaran dari tersempit — untuk label UI dan default. */
export const CIRCLE_LABELS: Record<Circle, string> = {
  INTI: 'Keluarga inti',
  BESAR: 'Keluarga besar',
  KERABAT_N: 'Kerabat terdekat',
  VERIFIED: 'Anggota terverifikasi',
  PUBLIK: 'Semua anggota',
};

/** Validasi pasangan mode/objek sesuai rancangan §3. */
export const VALID_MODE_OBJECTS: Record<string, string[]> = {
  JUAL: ['BARANG'],
  CARI: ['BARANG', 'TENAGA'],
  TUKAR: ['BARANG', 'TENAGA'],
  SEWA: ['BARANG'],
  PINJAM: ['BARANG', 'TENAGA'],
  BERI: ['BARANG', 'TENAGA'],
};

export function validModeObject(mode: string, objectKind: string): boolean {
  return (VALID_MODE_OBJECTS[mode] ?? []).includes(objectKind);
}

/** Field yang wajib per mode (MK-07 SEWA dst. — aturan dasar sudah ditegakkan sejak awal). */
export function missingRequiredFields(input: {
  mode: string;
  price?: number | null;
  priceUnit?: string | null;
  startAt?: Date | null;
  dueAt?: Date | null;
}): string[] {
  const missing: string[] = [];
  if (input.mode === 'JUAL' || input.mode === 'SEWA') {
    if (input.price == null || input.price <= 0) missing.push('harga');
  }
  if (input.mode === 'SEWA') {
    if (!input.priceUnit) missing.push('satuan harga (per hari/minggu/bulan)');
  }
  return missing;
}
