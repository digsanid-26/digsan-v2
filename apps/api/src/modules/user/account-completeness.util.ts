/**
 * AKUN-03 — skor kelengkapan akun (aturan murni, tanpa DB).
 *
 * Prinsip jujur: skor bukan angka dekoratif. Setiap komponen berbobot eksplisit
 * dan daftar kekurangan ditampilkan apa adanya — pengguna tahu persis apa yang
 * belum diisi dan mengapa itu berarti. Skor ini kelak menjadi syarat verifikasi
 * dan syarat badge, jadi aturannya harus dapat diuji tanpa database.
 */

export interface CompletenessInput {
  name: string | null;
  avatar: string | null;
  bio: string | null;
  phone: string | null;
  emailVerified: Date | null;
  phoneVerified: Date | null;
  birthDate: Date | null;
  birthPlace: string | null;
  education: string | null;
  occupation: string | null;
  hobbies: string | null;
  /** agama — data pribadi spesifik; diisi sukarela, visibilitas diatur pemilik */
  religion: string | null;
  /** punya Person dalam graf silsilah (akun terhubung ke data kekerabatan) */
  hasGraphPerson: boolean;
}

export interface CompletenessItem {
  key: string;
  label: string;
  weight: number;
  filled: boolean;
}

export interface CompletenessResult {
  /** 0–100, jumlah bobot komponen yang terisi */
  score: number;
  items: CompletenessItem[];
  /** label komponen yang belum terisi — ditampilkan jujur ke pengguna */
  missing: string[];
}

const filled = (v: string | null | undefined) => !!(v && v.trim().length > 0);

/** Bobot berjumlah tepat 100 — uji unit menjaga invariant ini. */
export function completenessOf(u: CompletenessInput): CompletenessResult {
  const items: CompletenessItem[] = [
    { key: 'name', label: 'Nama lengkap', weight: 5, filled: filled(u.name) },
    { key: 'emailVerified', label: 'Email terverifikasi', weight: 15, filled: !!u.emailVerified },
    { key: 'phoneVerified', label: 'Telepon terverifikasi', weight: 10, filled: !!u.phoneVerified },
    { key: 'avatar', label: 'Foto profil', weight: 15, filled: filled(u.avatar) },
    { key: 'birthDate', label: 'Tanggal lahir', weight: 10, filled: !!u.birthDate },
    { key: 'birthPlace', label: 'Tempat lahir', weight: 5, filled: filled(u.birthPlace) },
    { key: 'occupation', label: 'Pekerjaan', weight: 10, filled: filled(u.occupation) },
    { key: 'bio', label: 'Bio singkat', weight: 5, filled: filled(u.bio) },
    { key: 'education', label: 'Pendidikan', weight: 5, filled: filled(u.education) },
    { key: 'hobbies', label: 'Hobi', weight: 5, filled: filled(u.hobbies) },
    { key: 'religion', label: 'Agama', weight: 5, filled: filled(u.religion) },
    { key: 'kinship', label: 'Terhubung ke pohon keluarga', weight: 10, filled: u.hasGraphPerson },
  ];
  const score = items.reduce((s, it) => s + (it.filled ? it.weight : 0), 0);
  return {
    score,
    items,
    missing: items.filter((it) => !it.filled).map((it) => it.label),
  };
}
