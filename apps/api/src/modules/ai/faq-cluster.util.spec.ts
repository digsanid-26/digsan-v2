import { clusterQuestions, dedupeQuestions, CLUSTER_THRESHOLD } from './faq-cluster.util';

// Vektor tiruan sederhana: basis orthonormal per "topik" + sedikit derau.
const vec = (dim: number, len = 8) => Array.from({ length: len }, (_, i) => (i === dim ? 1 : 0));
const blend = (a: number[], b: number[], wa: number) => a.map((v, i) => v * wa + (b[i] ?? 0) * (1 - wa));

describe('dedupeQuestions', () => {
  it('menggabungkan pertanyaan sama persis setelah normalisasi kapital/spasi', () => {
    const out = dedupeQuestions(['Apakah Digsan gratis?', 'apakah digsan gratis?', 'Apakah  Digsan   gratis?']);
    expect(out).toHaveLength(1);
    expect(out[0].count).toBe(3);
  });
  it('mempertahankan pertanyaan berbeda', () => {
    expect(dedupeQuestions(['cara daftar', 'cara hapus akun'])).toHaveLength(2);
  });
  it('mengabaikan string kosong', () => {
    expect(dedupeQuestions(['', '   '])).toHaveLength(0);
  });
});

describe('clusterQuestions', () => {
  it('pertanyaan setema masuk satu kelompok', () => {
    const refund = vec(0);
    const dekat = blend(vec(0), vec(1), 0.9); // 0.9 mirip topik refund
    const lain = vec(3);
    const out = clusterQuestions([
      { question: 'bagaimana refund bekerja', vector: refund, count: 5 },
      { question: 'kalau pekerja kabur uang kembali?', vector: dekat, count: 2 },
      { question: 'cara mengubah nomor telepon', vector: lain, count: 4 },
    ]);
    expect(out).toHaveLength(2);
    const big = out[0];
    expect(big.representative).toBe('bagaimana refund bekerja');
    expect(big.count).toBe(7);
    expect(big.examples).toContain('kalau pekerja kabur uang kembali?');
  });

  it('pertanyaan berbeda topik tidak digabung', () => {
    const out = clusterQuestions([
      { question: 'a', vector: vec(0), count: 1 },
      { question: 'b', vector: vec(1), count: 1 },
      { question: 'c', vector: vec(2), count: 1 },
    ]);
    expect(out).toHaveLength(3);
  });

  it('wakil kelompok adalah pertanyaan terbanyak, bukan yang pertama diproses', () => {
    const v = vec(0);
    const out = clusterQuestions([
      { question: 'jarang', vector: v, count: 1 },
      { question: 'sering', vector: v, count: 9 },
    ]);
    expect(out[0].representative).toBe('sering');
  });

  it('deterministik untuk input yang sama', () => {
    const input = [
      { question: 'x', vector: vec(0), count: 2 },
      { question: 'y', vector: blend(vec(0), vec(1), 0.85), count: 3 },
      { question: 'z', vector: vec(2), count: 1 },
    ];
    expect(clusterQuestions(input)).toEqual(clusterQuestions(input));
  });

  it('di bawah ambang cosine tidak bergabung', () => {
    const jauh = blend(vec(0), vec(1), 0.5); // cosine < CLUSTER_THRESHOLD terhadap vec(0)
    const out = clusterQuestions([
      { question: 'x', vector: vec(0), count: 1 },
      { question: 'y', vector: jauh, count: 1 },
    ]);
    const cosim = 0.5 / Math.sqrt(0.5 * 0.5 + 0.5 * 0.5);
    expect(cosim).toBeLessThan(CLUSTER_THRESHOLD);
    expect(out).toHaveLength(2);
  });
});
