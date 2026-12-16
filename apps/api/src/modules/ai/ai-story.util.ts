/**
 * Perakitan fakta kisah keluarga (AI-20) — murni, teruji.
 *
 * Aturan keras (DoD):
 * - hubungan berasal dari graph (relationsOf), bukan ditebak AI
 * - orang hidup ber-privasi PRIVATE tidak pernah terkirim — bukan disamarkan,
 *   tapi DIHILANGKAN dari data (F2-09), kecuali penanya memang keluarga
 * - fakta hanya nama/peran/tahun — tidak ada kontak, tidak ada akun
 */

export interface StoryPerson {
  id: string;
  displayName: string;
  sex: string;
  birthYear?: number | null;
  deathYear?: number | null;
  vitalStatus: string; // LIVING | DECEASED | UNKNOWN
  privacy: string; // FAMILY | PRIVATE | PUBLIC
  /** Label hubungan dari relationsOf — mis. "ayah", "anak laki-laki". */
  relationLabel?: string | null;
}

/** Apakah orang ini boleh muncul dalam prompt untuk penanya. */
export function mayIncludeInStory(
  person: Pick<StoryPerson, 'vitalStatus' | 'privacy'>,
  opts: { viewerIsFamily: boolean; viewerIsSelf: boolean },
): boolean {
  if (opts.viewerIsSelf) return true;
  if (person.vitalStatus !== 'LIVING') return true; // almarhum tidak dibatasi privasi orang hidup
  if (person.privacy === 'PRIVATE') return opts.viewerIsFamily;
  return true;
}

function yearsOf(p: StoryPerson): string {
  if (p.birthYear && p.deathYear) return `${p.birthYear}–${p.deathYear}`;
  if (p.birthYear) return p.vitalStatus === 'DECEASED' ? `${p.birthYear}–?` : `lahir ${p.birthYear}`;
  return '';
}

/**
 * Susun fakta menjadi teks data untuk prompt. Orang yang tidak lolos
 * mayIncludeInStory tidak muncul sama sekali — bahkan tidak sebagai "seseorang".
 */
export function buildStoryFacts(
  ego: StoryPerson,
  relatives: StoryPerson[],
  opts: { viewerIsFamily: boolean },
): string {
  const lines: string[] = [];
  lines.push(`Tokoh utama: ${ego.displayName}${yearsOf(ego) ? ` (${yearsOf(ego)})` : ''}`);
  for (const r of relatives) {
    if (!mayIncludeInStory(r, { viewerIsFamily: opts.viewerIsFamily, viewerIsSelf: r.id === ego.id })) continue;
    const rel = r.relationLabel ? `${r.relationLabel} dari tokoh utama` : 'kerabat';
    const yr = yearsOf(r);
    lines.push(`- ${r.displayName}: ${rel}${yr ? `, ${yr}` : ''}${r.vitalStatus === 'DECEASED' ? ', almarhum/ah' : ''}`);
  }
  return lines.join('\n');
}
