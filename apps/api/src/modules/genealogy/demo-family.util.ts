/**
 * Keluarga demo publik (/family/family-demo) — satu sumber kebenaran.
 *
 * Demo dikenali dari PERAN akun pembuatnya (`demo_family`), bukan dari nama
 * pengguna atau slug: peran hanya bisa diberikan lewat seed/admin, sehingga
 * pengguna biasa tidak mungkin membuat keluarga nyatanya ikut terbuka publik
 * dengan meniru nama/slug demo. Akun demo berstatus INACTIVE tanpa kata
 * sandi — tidak bisa dipakai login.
 *
 * Semua orang yang dibuat akun itu (`Person.createdById`) adalah data fiktif:
 * - halaman unitnya boleh dibaca tanpa login (hanya unit demo, tidak yang lain);
 * - tidak bisa diklaim («ini saya») dan tidak pernah diusulkan sebagai duplikat
 *   orang nyata — data fiktif tidak boleh bercampur dengan silsilah sungguhan.
 */
import type { Prisma, PrismaClient } from '@prisma/client';

export const DEMO_ROLE = 'demo_family';
export const DEMO_SLUG = 'family-demo';
/** Unit demo lain (pasangan anak/saudara) memakai awalan ini agar tidak menyerobot slug keluarga nyata. */
export const DEMO_SLUG_PREFIX = 'family-demo-';

type Db = PrismaClient | Prisma.TransactionClient;

/** Id akun pembuat keluarga demo (biasanya satu; kosong bila demo belum di-seed). */
export async function demoUserIds(db: Db): Promise<string[]> {
  const rows = await db.userRole.findMany({ where: { role: { name: DEMO_ROLE } }, select: { userId: true } });
  return rows.map((r) => r.userId);
}

/** Pasangan kandidat duplikat yang menyentuh orang demo tidak pernah diusulkan. */
export function withoutDemoPairs<T extends { personAId: string; personBId: string }>(
  pairs: T[],
  isDemo: (personId: string) => boolean,
): T[] {
  return pairs.filter((p) => !isDemo(p.personAId) && !isDemo(p.personBId));
}
