/**
 * Normalisasi nomor telepon Indonesia ke bentuk canonical `+62xxxxxxxxx`.
 *
 * Masalah yang diselesaikan: sebelumnya nomor disimpan dan dibandingkan mentah,
 * sehingga `0812…`, `62812…`, dan `+62812…` adalah tiga "nomor berbeda" —
 * duplikat identitas lolos saat registrasi, login OTP gagal karena format
 * penulisan berbeda, dan undangan tidak pernah cocok dengan pendaftarnya.
 *
 * Aturan jujur:
 *  - spasi, strip, titik, kurung diabaikan (itu format tampilan, bukan nomor)
 *  - awalan 0 satu digit di depan diganti kode negara (pola penulisan lokal)
 *  - hasil akhir harus nomor seluler Indonesia yang masuk akal:
 *    +62 diikuti 9–12 digit. Di luar itu ditolak (null) — lebih baik jujur
 *    menolak daripada menyimpan nomor yang tidak dapat dihubungi.
 *  - nomor non-Indonesia (awalan + selain 62) dibiarkan utuh apa adanya —
 *    kita tidak berhak memutlakkan pasar, tapi tidak dinormalisasi lebih jauh.
 */

export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  // buang pemisah visual
  let p = raw.trim().replace(/[\s\-().]/g, '');
  if (!p) return null;

  if (p.startsWith('+')) {
    if (p.startsWith('+62')) {
      return validId(p) ? p : null;
    }
    // internasional non-Indonesia — utuh bila bentuknya wajar
    return /^\+\d{9,15}$/.test(p) ? p : null;
  }

  if (p.startsWith('62')) {
    const cand = `+${p}`;
    return validId(cand) ? cand : null;
  }

  if (p.startsWith('0')) {
    const cand = `+62${p.slice(1)}`;
    return validId(cand) ? cand : null;
  }

  // tanpa awalan sama sekali (mis. "812…") — terima sebagai seluler Indonesia
  if (/^8\d{8,11}$/.test(p)) {
    return `+62${p}`;
  }

  return null;
}

function validId(p: string): boolean {
  return /^\+62\d{9,12}$/.test(p);
}

/** true bila dua nomor merujuk nomor yang sama setelah canonical. */
export function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normalizePhone(a);
  const nb = normalizePhone(b);
  return !!na && !!nb && na === nb;
}
