/**
 * AI-24 — aturan murni deteksi duplikat semantik.
 *
 * Deteksi struktural (merge-rules.util.ts) hanya menangkap duplikat yang
 * tampak dari bentuk graph (anak/orang tua bersama, nama mirip persis).
 * Embeddings menangkap yang lebih halus: ejaan berbeda jauh ("Siti Aminah"
 * vs "Siti Amina"), gelar/singkatan, atau nama yang sama di tempat + tahun
 * lahir yang sama. Kandidat HANYA ditambahkan ke antrean merge — aturan
 * Fase 2 tetap berlaku: tidak pernah menggabung otomatis.
 *
 * Privasi: teks yang di-embed sengaja minimal — nama, tahun lahir (bukan
 * tanggal lengkap), tempat lahir, jenis kelamin. Embedding memakai key
 * anggota (ZDR) karena memuat data pribadi.
 */
import { cosine } from './ai-assistant.util';
import { mergeBlocker, normalizeName, type CandidatePair, type MergePerson } from '../genealogy/merge-rules.util';
import type { Graph } from '../genealogy/graph-rules.util';

export interface EmbeddablePerson {
  id: string;
  displayName?: string | null;
  sex?: string | null;
  birthDate?: Date | null;
  birthDatePrecision?: string | null;
  birthPlace?: string | null;
  mergedIntoId?: string | null;
}

/** Teks minimal yang di-embed untuk satu orang. PII dibatasi tahun + tempat. */
export function personEmbedText(p: EmbeddablePerson): string {
  const parts: string[] = [];
  const name = normalizeName(p.displayName);
  if (name) parts.push(`nama ${name}`);
  if (p.sex === 'MALE') parts.push('laki-laki');
  else if (p.sex === 'FEMALE') parts.push('perempuan');
  if (p.birthDate && p.birthDatePrecision !== 'UNKNOWN') parts.push(`lahir ${p.birthDate.getUTCFullYear()}`);
  if (p.birthPlace) parts.push(`di ${p.birthPlace.trim().toLowerCase()}`);
  return parts.join(', ');
}

/** Orang layak di-embed hanya bila ada nama yang berarti; placeholder tanpa nama tidak memberi sinyal apa pun. */
export function embedWorthy(p: EmbeddablePerson): boolean {
  return !p.mergedIntoId && normalizeName(p.displayName).length >= 3;
}

export interface SemanticItem { id: string; vector: number[] }

/**
 * Pasangan kandidat dari kemiripan vektor. Semua penolak keras Fase 2
 * (mergeBlocker: dua akun nyata, pasangan, leluhur-keturunan, jenis kelamin
 * berbeda) disaring di sini sebelum masuk antrean — kandidat semantik tidak
 * pernah melanggar blocker yang sama dengan kandidat struktural.
 */
export function semanticCandidatePairs(
  items: SemanticItem[],
  graph: Graph,
  persons: Map<string, MergePerson>,
  opts: { threshold?: number; maxPairs?: number } = {},
): CandidatePair[] {
  const threshold = opts.threshold ?? 0.88;
  const maxPairs = opts.maxPairs ?? 200;
  const out: CandidatePair[] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const sim = cosine(items[i].vector, items[j].vector);
      if (sim < threshold) continue;
      const [aId, bId] = [items[i].id, items[j].id].sort();
      if (mergeBlocker(graph, persons, aId, bId)) continue;
      // Nama persis sama di tempat & tahun yang sama memberi skor lebih tinggi
      // daripada sekadar mirip — kemiripan vektor mentah sudah cukup sebagai skor.
      out.push({ personAId: aId, personBId: bId, score: Math.round(sim * 100) / 100, reasons: ['SEMANTIC'] });
    }
  }
  return out.sort((x, y) => y.score - x.score).slice(0, maxPairs);
}

/** Ringkasan aman-log untuk satu pemindaian — tidak memuat nama atau teks embed. */
export function scanSummary(scanned: number, embedded: number, proposed: number, costUsd: number | null): string {
  return `dipindai=${scanned} diembed=${embedded} kandidat=${proposed} biaya=${costUsd == null ? '?' : '$' + costUsd.toFixed(5)}`;
}
