/**
 * Backfill normalisasi telepon — menulis ulang nomor lama ke canonical `+62xx`.
 *
 *   pnpm --filter @digsan/api phone:backfill            # DRY-RUN — hanya laporan, tidak menulis
 *   pnpm --filter @digsan/api phone:backfill -- --apply # menulis
 *
 * Prinsip jujur:
 *  - Logika IDENTIK dengan runtime (normalizePhone yang sama) — tidak ada
 *    implementasi paralel yang bisa menyimpang.
 *  - Nomor yang tidak dapat dinormalisasi DIBIARKAN apa adanya dan dilaporkan —
 *    lebih baik jujur daripada menebak atau menghapus data orang.
 *  - users.phone itu unik: bila dua akun akan bertabrakan ke canonical yang sama
 *    (duplikat identitas legacy), keduanya DILEWATKAN dan dilaporkan — menyelesaikannya
 *    adalah keputusan manusia, bukan skrip.
 *  - Idempoten: aman dijalankan ulang; yang sudah canonical dilewati.
 */
import { PrismaClient } from '@prisma/client';
import { normalizePhone } from '../src/modules/auth/phone.util';

const prisma = new PrismaClient();

interface TableSpec {
  name: string;
  label: string;
  unique?: boolean;
}

// Semua kolom telepon dalam skema — users unik, lainnya kolom kontak/undangan.
const TABLES: TableSpec[] = [
  { name: 'user', label: 'users.phone', unique: true },
  { name: 'familyMember', label: 'family_members.phone' },
  { name: 'personInvite', label: 'person_invites.phone' },
  { name: 'treeInvitation', label: 'tree_invitations.phone' },
  { name: 'guardianConsent', label: 'guardian_consents.target_phone' },
  { name: 'coopMember', label: 'coop_members.heir_phone' },
  { name: 'coopInheritance', label: 'coop_inheritances.heir_phone' },
];

// kolom per tabel (kebanyakan 'phone', dua pengecualian)
const COLUMN: Record<string, string> = {
  user: 'phone',
  familyMember: 'phone',
  personInvite: 'phone',
  treeInvitation: 'phone',
  guardianConsent: 'targetPhone',
  coopMember: 'heirPhone',
  coopInheritance: 'heirPhone',
};

async function main() {
  const apply = process.argv.includes('--apply');
  console.log(`\n== backfill telepon — mode ${apply ? 'APPLY (menulis)' : 'DRY-RUN (hanya laporan)'} ==\n`);

  let totalChanged = 0, totalSkippedInvalid = 0, totalCollisions = 0, totalAlready = 0;

  for (const spec of TABLES) {
    const col = COLUMN[spec.name];
    const model = (prisma as any)[spec.name];
    if (!model) { console.log(`  ?? model ${spec.name} tidak ada di client — dilewati`); continue; }

    const rows = await model.findMany({
      where: { [col]: { not: null } },
      select: { id: true, [col]: true },
    });

    let changed = 0, invalid = 0, already = 0, collisions = 0;
    const invalidSamples: string[] = [];
    const collisionSamples: string[] = [];

    // peta canonical → SEMUA id pemegangnya. Tabrakan sejati: lebih dari satu
    // baris merujuk canonical yang sama — baik karena satu sudah canonical dan
    // lainnya belum, maupun dua baris non-canonical yang berbagi tujuan.
    // Keduanya dilewatkan: memilih pemenang adalah keputusan manusia.
    const canonHolders = new Map<string, string[]>();
    if (spec.unique) {
      for (const r of rows) {
        const c = normalizePhone(r[col]);
        if (!c) continue;
        const list = canonHolders.get(c) ?? [];
        list.push(r.id);
        canonHolders.set(c, list);
      }
    }

    for (const r of rows) {
      const raw: string = r[col];
      const canon = normalizePhone(raw);
      if (!canon) {
        invalid++;
        if (invalidSamples.length < 5) invalidSamples.push(raw);
        continue;
      }
      if (canon === raw) { already++; continue; }

      if (spec.unique) {
        const holders = canonHolders.get(canon) ?? [];
        if (holders.length > 1) {
          collisions++;
          if (collisionSamples.length < 5) collisionSamples.push(`${raw} -> ${canon} (${holders.length} akun berbagi nomor ini)`);
          continue;
        }
      }

      changed++;
      if (apply) {
        try {
          await model.update({ where: { id: r.id }, data: { [col]: canon } });
        } catch (e: any) {
          // mis. tabrakan unik yang lolos deteksi karena baris non-null lain — laporkan jujur
          collisions++;
          if (collisionSamples.length < 5) collisionSamples.push(`${raw} -> ${canon} (gagal tulis: ${e.code ?? e.message})`);
          changed--;
        }
      }
    }

    totalChanged += changed; totalSkippedInvalid += invalid; totalCollisions += collisions; totalAlready += already;
    console.log(`  ${spec.label}: ${rows.length} baris — ${already} sudah canonical, ${changed} ${apply ? 'diubah' : 'akan diubah'}, ${invalid} tidak dapat dinormalisasi, ${collisions} tabrakan unik`);
    if (invalidSamples.length) console.log(`    contoh tidak valid (dibiarkan): ${invalidSamples.join(' | ')}`);
    if (collisionSamples.length) console.log(`    contoh tabrakan (dilewati, perlu keputusan manusia): ${collisionSamples.join(' | ')}`);
  }

  console.log(`\n== TOTAL: ${totalChanged} ${apply ? 'diubah' : 'akan diubah'}, ${totalAlready} sudah canonical, ${totalSkippedInvalid} tidak valid (dibiarkan), ${totalCollisions} tabrakan (dilewati) ==`);
  if (!apply && totalChanged > 0) console.log('jalankan dengan `-- --apply` untuk menulis.');
}

main()
  .catch((e) => { console.error('FATAL', e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
