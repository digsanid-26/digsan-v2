/**
 * IB-04 — Seed agama & template ibadah draf. Idempotent.
 * Run: npx ts-node prisma/seed-ibadah.ts
 *
 * PENTING (rancangan §1 pagar 4): bobot bawaan sengaja SERAGAM 1.
 * Pengembang tidak menetapkan "nilai pahala" — bobot relatif disusun
 * dewan peninjau per agama (IB-10) sebelum rilis publik. Semua template
 * berstatus draf (approvedByBoardAt null = "menunggu peninjau") dan
 * pengguna selalu bisa mengatur bobot pribadinya sendiri.
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface T { key: string; name: string; kind: 'PLUS' | 'MINUS' | 'REPENT'; unit?: string }

const PLUS = 'PLUS' as const;
const REPENT = 'REPENT' as const;
const MINUS = 'MINUS' as const;

const RELIGIONS: Array<{ key: string; name: string; templates: T[] }> = [
  {
    key: 'ISLAM', name: 'Islam',
    templates: [
      { key: 'salat_fardu', name: 'Salat fardu', kind: PLUS, unit: 'waktu' },
      { key: 'salat_sunah', name: 'Salat sunah', kind: PLUS, unit: 'waktu' },
      { key: 'tilawah', name: 'Tilawah Al-Qur’an', kind: PLUS, unit: 'halaman' },
      { key: 'dzikir', name: 'Dzikir', kind: PLUS },
      { key: 'puasa', name: 'Puasa (wajib/sunah)', kind: PLUS, unit: 'hari' },
      { key: 'sedekah', name: 'Sedekah', kind: PLUS },
      { key: 'zakat', name: 'Zakat', kind: PLUS },
      { key: 'kajian', name: 'Menghadiri kajian', kind: PLUS },
      { key: 'istighfar', name: 'Istighfar & taubat', kind: REPENT },
      { key: 'muhasabah_kurang', name: 'Muhasabah kekurangan diri', kind: MINUS },
    ],
  },
  {
    key: 'PROTESTAN', name: 'Kristen Protestan',
    templates: [
      { key: 'doa_pagi', name: 'Doa pagi', kind: PLUS },
      { key: 'doa_malam', name: 'Doa malam', kind: PLUS },
      { key: 'saat_teduh', name: 'Saat teduh / baca Alkitab', kind: PLUS, unit: 'pasal' },
      { key: 'ibadah_minggu', name: 'Ibadah Minggu', kind: PLUS },
      { key: 'persekutuan', name: 'Persekutuan doa', kind: PLUS },
      { key: 'pelayanan', name: 'Pelayanan', kind: PLUS },
      { key: 'persembahan', name: 'Persembahan', kind: PLUS },
      { key: 'pengakuan', name: 'Pengakuan dosa & pertobatan', kind: REPENT },
      { key: 'muhasabah_kurang', name: 'Evaluasi kekurangan diri', kind: MINUS },
    ],
  },
  {
    key: 'KATOLIK', name: 'Katolik',
    templates: [
      { key: 'doa_harian', name: 'Doa harian', kind: PLUS },
      { key: 'rosario', name: 'Rosario', kind: PLUS },
      { key: 'misa', name: 'Misa (Minggu/harian)', kind: PLUS },
      { key: 'adorasi', name: 'Adorasi', kind: PLUS },
      { key: 'amal_kasih', name: 'Amal kasih', kind: PLUS },
      { key: 'pengakuan', name: 'Pengakuan dosa (rekonsiliasi)', kind: REPENT },
      { key: 'muhasabah_kurang', name: 'Pemeriksaan batin', kind: MINUS },
    ],
  },
  {
    key: 'HINDU', name: 'Hindu',
    templates: [
      { key: 'tri_sandhya', name: 'Tri Sandhya', kind: PLUS, unit: 'waktu' },
      { key: 'sembahyang_pura', name: 'Sembahyang di pura', kind: PLUS },
      { key: 'canang', name: 'Canang / banten', kind: PLUS },
      { key: 'yoga_meditasi', name: 'Yoga / meditasi', kind: PLUS },
      { key: 'punia', name: 'Punia (dana)', kind: PLUS },
      { key: 'prayascitta', name: 'Prayascitta (penyucian diri)', kind: REPENT },
      { key: 'muhasabah_kurang', name: 'Evaluasi kekurangan diri', kind: MINUS },
    ],
  },
  {
    key: 'BUDDHA', name: 'Buddha',
    templates: [
      { key: 'puja_bakti', name: 'Puja bakti', kind: PLUS },
      { key: 'meditasi', name: 'Meditasi', kind: PLUS, unit: 'menit' },
      { key: 'paritta', name: 'Membaca paritta/sutra', kind: PLUS },
      { key: 'dana', name: 'Dana', kind: PLUS },
      { key: 'uposatha', name: 'Menjaga sila (Uposatha)', kind: PLUS },
      { key: 'kamma_baik', name: 'Menyadari & memperbaiki kesalahan', kind: REPENT },
      { key: 'muhasabah_kurang', name: 'Refleksi kekurangan diri', kind: MINUS },
    ],
  },
  {
    key: 'KHONGHUCU', name: 'Khonghucu',
    templates: [
      { key: 'sembahyang_tian', name: 'Sembahyang kepada Tian & leluhur', kind: PLUS },
      { key: 'baca_sishu', name: 'Membaca Si Shu (kitab)', kind: PLUS },
      { key: 'kebaktian_litang', name: 'Kebaktian di litang', kind: PLUS },
      { key: 'kebajikan', name: 'Perbuatan kebajikan (ren)', kind: PLUS },
      { key: 'perbaikan_diri', name: 'Perbaikan diri (chan hui)', kind: REPENT },
      { key: 'muhasabah_kurang', name: 'Intropeksi diri (xing)', kind: MINUS },
    ],
  },
  {
    // Rancangan §3: daftar disusun bersama organisasi penghayat —
    // sengaja kosong, pengguna memakai ibadah kustom sampai dewan terbentuk.
    key: 'PENGHAYAT', name: 'Penghayat Kepercayaan',
    templates: [],
  },
];

async function main() {
  let religions = 0;
  let templates = 0;
  for (const r of RELIGIONS) {
    await prisma.religion.upsert({ where: { key: r.key }, update: { name: r.name }, create: { key: r.key, name: r.name } });
    religions++;
    for (const t of r.templates) {
      // Versi 1 draf; bila sudah ada (apapun statusnya) jangan ditimpa —
      // perubahan template berjalan lewat kenaikan versi (IB-10).
      const existing = await prisma.worshipTemplate.findFirst({
        where: { religionKey: r.key, key: t.key, version: 1 },
      });
      if (!existing) {
        await prisma.worshipTemplate.create({
          data: {
            religionKey: r.key,
            key: t.key,
            name: t.name,
            kind: t.kind,
            defaultWeight: 1, // seragam — menunggu dewan peninjau (lihat header)
            unit: t.unit ?? null,
          },
        });
        templates++;
      }
    }
  }
  console.log(`seed-ibadah selesai: ${religions} agama, ${templates} template draf baru`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
