/**
 * Seed kategori Market — termasuk kategori TERLARANG (dilarang rancangan §6:
 * senjata, obat keras/narkotika, satwa dilindungi, barang palsu, konten dewasa,
 * rokok/alkohol, akun/data pribadi). Idempoten. Jalankan: npx ts-node prisma/seed-market.ts
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const CATEGORIES: Array<{ slug: string; name: string; forbidden?: boolean; sortOrder: number }> = [
  { slug: 'elektronik', name: 'Elektronik', sortOrder: 1 },
  { slug: 'perabot-rumah', name: 'Perabot Rumah', sortOrder: 2 },
  { slug: 'pakaian', name: 'Pakaian & Tekstil', sortOrder: 3 },
  { slug: 'baju-anak', name: 'Baju & Kebutuhan Anak', sortOrder: 4 },
  { slug: 'kendaraan', name: 'Kendaraan', sortOrder: 5 },
  { slug: 'buku', name: 'Buku & Alat Tulis', sortOrder: 6 },
  { slug: 'alat-pertanian', name: 'Alat Pertanian & Kebun', sortOrder: 7 },
  { slug: 'alat-musik', name: 'Alat Musik', sortOrder: 8 },
  { slug: 'olah-raga', name: 'Alat Olahraga', sortOrder: 9 },
  { slug: 'makanan', name: 'Makanan & Hasil Bumi', sortOrder: 10 },
  { slug: 'tenaga-bantuan', name: 'Bantuan Tenaga (sukarela/gotong royong)', sortOrder: 11 },
  { slug: 'lainnya', name: 'Lainnya', sortOrder: 99 },
  // kategori terlarang — tetap ada agar penolakan eksplisit, bukan diam-diam
  { slug: 'senjata', name: 'Senjata & Benda Tajam', forbidden: true, sortOrder: 200 },
  { slug: 'obat-keras', name: 'Obat Keras & Narkotika', forbidden: true, sortOrder: 201 },
  { slug: 'satwa-dilindungi', name: 'Satwa Dilindungi', forbidden: true, sortOrder: 202 },
  { slug: 'barang-palsu', name: 'Barang Palsu/Bajakan', forbidden: true, sortOrder: 203 },
  { slug: 'konten-dewasa', name: 'Konten Dewasa', forbidden: true, sortOrder: 204 },
  { slug: 'rokok-alkohol', name: 'Rokok & Minuman Keras', forbidden: true, sortOrder: 205 },
  { slug: 'akun-data', name: 'Akun & Data Pribadi', forbidden: true, sortOrder: 206 },
];

async function main() {
  let created = 0;
  for (const c of CATEGORIES) {
    const r = await prisma.marketCategory.upsert({
      where: { slug: c.slug },
      update: { name: c.name, forbidden: c.forbidden ?? false, sortOrder: c.sortOrder },
      create: { slug: c.slug, name: c.name, forbidden: c.forbidden ?? false, sortOrder: c.sortOrder },
    });
    if (r) created++;
  }
  console.log(`kategori: ${CATEGORIES.length} (upsert selesai)`);
}

main().finally(() => prisma.$disconnect());
