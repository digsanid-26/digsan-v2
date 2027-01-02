import type { UnitView, UnitViewPerson } from '@/lib/tree';

/**
 * Dummy silsilah untuk beranda & dasbor — mencerminkan struktur keluarga demo
 * publik /family/family-demo (seed-family-demo.ts), murni data statis tanpa
 * panggilan API. Semua nama fiktif. Bila seed demo berubah, sesuaikan di sini.
 */

// [kunci, nama, jenis kelamin, wafat?]
const PEOPLE: [string, string, 'MALE' | 'FEMALE', boolean?][] = [
  ['wiryo', 'R.M. Wiryodiprojo', 'MALE', true],
  ['sumirah', 'Nyai Sumirah', 'FEMALE', true],
  ['suginem', 'Suginem', 'FEMALE', true],
  ['karto', 'Kartowiryo', 'MALE', true],
  ['sastro', 'Sastrowati', 'FEMALE', true],
  ['hadi', 'Hadi Prayitno', 'MALE', true],
  ['ngatini', 'Ngatini', 'FEMALE', true],
  ['darmo', 'Soedarmo Wiryawan', 'MALE', true],
  ['aminah', 'Siti Aminah', 'FEMALE', true],
  ['kardi', 'Soekardi Wiryawan', 'MALE', true],
  ['warsini', 'Warsini', 'FEMALE', true],
  ['harsono', 'Harsono Adiwijaya', 'MALE', true],
  ['kartini', 'Kartini Harsono', 'FEMALE'],
  ['bambang', 'Bambang Wiryawan', 'MALE'],
  ['ratna', 'Ratna Sari', 'FEMALE'],
  ['arif', 'Arif Wiryawan', 'MALE'],
  ['rina', 'Rina Marlina', 'FEMALE'],
  ['hendra', 'Hendra Gunawan', 'MALE'],
  ['dewi', 'Dewi Lestari Harsono', 'FEMALE'],
  ['sri', 'Sri Wahyuni', 'FEMALE'],
  ['joko', 'Joko Santoso', 'MALE', true],
  ['teguh', 'Teguh Prasetyo', 'MALE'],
  ['heru', 'Heru Wiryawan', 'MALE'],
  ['lilis', 'Lilis Suryani', 'FEMALE'],
  ['rudi', 'Rudi Harsono', 'MALE'],
  ['maya', 'Maya Kusuma', 'FEMALE'],
  ['yoga', 'Yoga Wiryawan', 'MALE'],
  ['mira', 'Mira Handayani', 'FEMALE'],
  ['yuni', 'Yuni Wiryawan', 'FEMALE'],
  ['bagas', 'Bagas Wiryawan', 'MALE'],
  ['intan', 'Intan Permata', 'FEMALE'],
  ['fajar', 'Fajar Gunawan', 'MALE'],
  ['citra', 'Citra Wiryawan', 'FEMALE'],
  ['galih', 'Galih Pratama', 'MALE'],
  ['dimas', 'Dimas Wiryawan', 'MALE'],
  ['dinda', 'Dinda Wiryawan', 'FEMALE'],
  ['anisa', 'Anisa Rahmawati', 'FEMALE'],
  ['eka', 'Eka Wiryawan', 'FEMALE'],
  ['fikri', 'Fikri Ramadhan', 'MALE'],
  ['putri', 'Putri Santoso', 'FEMALE'],
  ['sinta', 'Sinta Harsono', 'FEMALE'],
  ['bima', 'Bima Wiryawan', 'MALE'],
  ['raka', 'Raka Wiryawan', 'MALE'],
  ['kirana', 'Kirana Wiryawan', 'FEMALE'],
  ['nayla', 'Nayla Pratama', 'FEMALE'],
];

// [suami, istri, status]
const UNIONS: [string, string, 'ONGOING' | 'WIDOWED' | 'DIVORCED'][] = [
  ['wiryo', 'sumirah', 'WIDOWED'],
  ['karto', 'sastro', 'WIDOWED'],
  ['hadi', 'ngatini', 'WIDOWED'],
  ['darmo', 'aminah', 'WIDOWED'],
  ['kardi', 'warsini', 'WIDOWED'],
  ['harsono', 'kartini', 'WIDOWED'],
  ['bambang', 'ratna', 'ONGOING'],
  ['arif', 'rina', 'DIVORCED'],
  ['arif', 'dewi', 'ONGOING'],
  ['hendra', 'rina', 'ONGOING'],
  ['joko', 'sri', 'WIDOWED'],
  ['teguh', 'sri', 'ONGOING'],
  ['heru', 'lilis', 'ONGOING'],
  ['rudi', 'maya', 'ONGOING'],
  ['yoga', 'mira', 'ONGOING'],
  ['bagas', 'intan', 'ONGOING'],
  ['galih', 'citra', 'ONGOING'],
  ['dimas', 'anisa', 'ONGOING'],
  ['fikri', 'eka', 'ONGOING'],
];

// [ayah, ibu, anak-anak, jenis]
const CHILDREN: [string | null, string | null, string[], ('BIOLOGICAL' | 'ADOPTIVE')?][] = [
  ['wiryo', 'sumirah', ['suginem', 'karto']],
  ['karto', 'sastro', ['darmo', 'kardi']],
  ['hadi', 'ngatini', ['aminah']],
  ['darmo', 'aminah', ['bambang', 'arif', 'sri']],
  ['kardi', 'warsini', ['heru']],
  ['harsono', 'kartini', ['dewi', 'rudi']],
  ['bambang', 'ratna', ['yoga', 'yuni']],
  ['arif', 'rina', ['bagas']],
  ['hendra', 'rina', ['fajar']],
  ['arif', 'dewi', ['citra', 'dimas', 'dinda']],
  ['arif', 'dewi', ['eka'], 'ADOPTIVE'],
  ['joko', 'sri', ['putri']],
  ['rudi', 'maya', ['sinta']],
  ['yoga', 'mira', ['bima']],
  ['bagas', 'intan', ['raka', 'kirana']],
  ['galih', 'citra', ['nayla']],
];

// Hampir semua orang dewasa di demo punya halaman keluarganya sendiri (cincin
// hijau putus-putus pada yang di luar inti) — cucu di bawah umur tidak.
const MINORS = new Set(['bima', 'raka', 'kirana', 'nayla']);

const persons: UnitViewPerson[] = PEOPLE.map(([id, name, sex, deceased]) => ({
  id,
  displayName: name,
  sex,
  vitalStatus: deceased ? 'DECEASED' : 'LIVING',
  photo: null,
  isPlaceholder: false,
  privacy: 'PUBLIC',
  hasAccount: false,
  relation: null,
  unitSlug: MINORS.has(id) ? null : `demo-${id}`,
  nodeId: null,
}));

const parentages = CHILDREN.flatMap(([father, mother, kids, kind]) =>
  kids.flatMap((child) =>
    [father, mother]
      .filter((p): p is string => !!p)
      .map((parent) => ({ parentId: parent, childId: child, kind: kind ?? 'BIOLOGICAL' })),
  ),
);

const unions = UNIONS.map(([a, b, status], i) => ({ aId: a, bId: b, status, id: `u${i}` }));

/** UnitView statis keluarga demo — halaman Arif & Dewi (akar family-demo). */
export const DEMO_FAMILY_VIEW: UnitView = {
  unit: { slug: 'family-demo', name: 'Keluarga Arif & Dewi', redirectTo: null, members: ['arif', 'dewi'] },
  egoId: 'arif',
  viewerIsFamily: false,
  mode: 'hukum',
  persons,
  parentages,
  unions,
};
