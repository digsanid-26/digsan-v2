/**
 * AKUN-05 — aturan murni aktif/nonaktif aplikasi (tanpa DB).
 *
 * Prinsip yang dijaga:
 * - Pohon silsilah (tree) BUKAN fitur opsional — ia identitas keluarga.
 *   Tidak dapat dimatikan, bahkan lewat API langsung.
 * - Yang dimatikan hanya tampilannya di navigasi. Data tidak pernah
 *   dihapus — menyalakan kembali mengembalikan semuanya utuh.
 * - Diputuskan pemilik produk (2026-12-30): ibadah BOLEH dimatikan.
 */

export interface AppDef {
  key: string;
  label: string;
  /** aplikasi yang tidak dapat dimatikan */
  locked: boolean;
}

/** Daftar kanonik aplikasi — urutan mengikuti navigasi. */
export const APP_DEFS: AppDef[] = [
  { key: 'tree', label: 'Pohon Silsilah', locked: true },
  { key: 'chat', label: 'Chat', locked: false },
  { key: 'kerja', label: 'Kerja', locked: false },
  { key: 'market', label: 'Market', locked: false },
  { key: 'activity', label: 'Aktivitas', locked: false },
  { key: 'ibadah', label: 'Ibadah', locked: false },
  { key: 'koperasi', label: 'Koperasi', locked: false },
  { key: 'keanggotaan', label: 'Keanggotaan', locked: false },
  { key: 'persemayaman', label: 'Persemayaman', locked: false },
  { key: 'ziarah', label: 'Ziarah', locked: false },
  { key: 'invest', label: 'Invest', locked: false },
];

export function isKnownApp(key: string): boolean {
  return APP_DEFS.some((a) => a.key === key);
}

export function canDisable(key: string): boolean {
  const def = APP_DEFS.find((a) => a.key === key);
  return !!def && !def.locked;
}

/**
 * Gabungkan preferensi tersimpan dengan default: tidak ada baris = aktif.
 * Tree selalu aktif — preferensi tersimpan yang menyatakannya nonaktif
 * (mis. ditulis manual ke DB) diabaikan dengan jujur.
 */
export function mergePreferences(stored: { appKey: string; enabled: boolean }[]): { key: string; label: string; locked: boolean; enabled: boolean }[] {
  const byKey = new Map(stored.map((s) => [s.appKey, s.enabled]));
  return APP_DEFS.map((def) => ({
    ...def,
    enabled: def.locked ? true : (byKey.get(def.key) ?? true),
  }));
}
