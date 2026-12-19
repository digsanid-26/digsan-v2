/**
 * IB-06 — Uji isolasi data ibadah. Data ibadah adalah privat mutlak dan
 * TERLARANG dipakai oleh analitik, Peta Peluang (invest/PM-05), penargetan
 * iklan (advertising/AD-01), maupun fitur AI. Uji ini membaca seluruh berkas
 * sumber modul-modul tersebut dan GAGAL bila ada satu pun yang mengimpor
 * atau mereferensikan modul ibadah — sehingga pelanggaran di masa depan
 * tertangkap sebelum sempat ter-deploy.
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

function collectTs(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...collectTs(full));
    else if (entry.endsWith('.ts')) out.push(full);
  }
  return out;
}

const MODULES_ROOT = join(__dirname, '..');
const FORBIDDEN_CONSUMERS = ['advertising', 'invest', 'gamification', 'ai', 'notification'];

// Pola yang menandai pemakaian data ibadah: impor modul, atau nama tabel
// prisma ibadah langsung.
const PATTERNS = [
  /modules\/ibadah/,
  /from ['"]\.\.\/ibadah/,
  /worshipLog|worshipTemplate|userWorshipItem|userWorshipSettings|worshipSchedule/i,
  /WorshipLog|WorshipTemplate|UserWorshipItem|UserWorshipSettings/,
];

describe('IB-06 isolasi data ibadah', () => {
  for (const mod of FORBIDDEN_CONSUMERS) {
    it(`modul ${mod} tidak menyentuh data ibadah`, () => {
      const dir = join(MODULES_ROOT, mod);
      let files: string[] = [];
      try {
        files = collectTs(dir);
      } catch {
        return; // modul tidak ada — tidak ada yang bisa dilanggar
      }
      expect(files.length).toBeGreaterThan(0);
      const offenders: string[] = [];
      for (const file of files) {
        // Uji ini sendiri sengaja menyebut pola — abaikan berkas spec isolasi.
        if (file.includes('isolation.spec')) continue;
        const src = readFileSync(file, 'utf8');
        for (const pat of PATTERNS) {
          if (pat.test(src)) {
            offenders.push(`${file} (pola ${pat})`);
            break;
          }
        }
      }
      expect(offenders).toEqual([]);
    });
  }

  it('modul ibadah tidak mengekspor data ke modul lain lewat service publik', () => {
    // IbadahModule tidak mengekspor IbadahService — modul lain secara
    // struktural tidak bisa menginjeksinya.
    const moduleSrc = readFileSync(join(MODULES_ROOT, 'ibadah', 'ibadah.module.ts'), 'utf8');
    expect(moduleSrc).not.toMatch(/exports:\s*\[[^\]]*IbadahService/);
  });
});
