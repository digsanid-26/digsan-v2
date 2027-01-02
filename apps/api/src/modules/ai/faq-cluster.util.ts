/**
 * TJ-13: pengelompokan pertanyaan «belum ditemukan» — murni, tanpa DB/jaringan.
 *
 * Greedy cosine clustering: urutkan pertanyaan, tiap pertanyaan masuk ke
 * kelompok pertama yang wakilnya cukup mirip (≥ ambang), atau membentuk
 * kelompok baru. Wakil kelompok = pertanyaan pertama (terbanyak diamati
 * diproses lebih dulu bila frekuensi diketahui). Deterministik untuk input
 * yang sama — penting agar hasil analisis bisa dipertanggungjawabkan.
 */

export interface ClusterInput { question: string; vector: number[]; count: number }

export interface Cluster {
  representative: string;
  examples: string[];
  count: number;
  memberIndices: number[];
}

function cosine(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0; let na = 0; let nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

export const CLUSTER_THRESHOLD = 0.72;
/** Kelompok berisi satu pertanyaan tunggal tidak ditampilkan sebagai usulan — sinyalnya terlalu lemah. */
export const MIN_CLUSTER_SIZE = 2;

export function clusterQuestions(inputs: ClusterInput[], threshold = CLUSTER_THRESHOLD): Cluster[] {
  // Terbanyak dulu: wakil kelompok besar cenderung pertanyaan kanoniknya.
  const sorted = [...inputs].sort((a, b) => b.count - a.count);
  const clusters: (Cluster & { vec: number[] })[] = [];
  sorted.forEach((inp, originalIdx) => {
    let best: (Cluster & { vec: number[] }) | null = null;
    let bestScore = threshold;
    for (const c of clusters) {
      const score = cosine(inp.vector, c.vec);
      if (score >= bestScore) { best = c; bestScore = score; }
    }
    if (best) {
      best.count += inp.count;
      if (inp.question !== best.representative && !best.examples.includes(inp.question)) best.examples.push(inp.question);
      best.memberIndices.push(originalIdx);
    } else {
      clusters.push({ representative: inp.question, examples: [], count: inp.count, memberIndices: [originalIdx], vec: inp.vector });
    }
  });
  return clusters
    .map(({ vec: _vec, ...c }) => c)
    .sort((a, b) => b.count - a.count);
}

/**
 * Gabungkan pertanyaan berulang (persis, setelah dinormalisasi) sebelum
 * clustering — pengunjung berbeda sering mengetik pertanyaan yang sama.
 */
export function dedupeQuestions(questions: string[]): { question: string; count: number }[] {
  const acc = new Map<string, { question: string; count: number }>();
  for (const q of questions) {
    const key = q.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!key) continue;
    const cur = acc.get(key);
    if (cur) cur.count++;
    else acc.set(key, { question: q.trim(), count: 1 });
  }
  return [...acc.values()];
}
