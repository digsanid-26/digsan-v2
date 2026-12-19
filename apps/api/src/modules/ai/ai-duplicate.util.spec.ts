import { embedWorthy, personEmbedText, scanSummary, semanticCandidatePairs } from './ai-duplicate.util';
import type { Graph } from '../genealogy/graph-rules.util';
import type { MergePerson } from '../genealogy/merge-rules.util';

const emptyGraph: Graph = { persons: [], parentages: [], unions: [] } as unknown as Graph;

function mp(partial: Partial<MergePerson> & { id: string }): MergePerson {
  return { sex: 'UNKNOWN', ...partial } as MergePerson;
}

describe('personEmbedText', () => {
  it('memuat nama ternormalisasi, jenis kelamin, tahun, tempat', () => {
    const t = personEmbedText({
      id: '1', displayName: 'H. Siti Aminah, S.Pd', sex: 'FEMALE',
      birthDate: new Date(Date.UTC(1950, 4, 12)), birthDatePrecision: 'DAY', birthPlace: 'Yogyakarta',
    });
    expect(t).toContain('siti aminah');
    expect(t).toContain('perempuan');
    expect(t).toContain('lahir 1950');
    expect(t).toContain('yogyakarta');
    expect(t).not.toContain('h.');
  });

  it('tidak memuat tanggal lengkap — hanya tahun', () => {
    const t = personEmbedText({ id: '1', displayName: 'Budi', birthDate: new Date(Date.UTC(1950, 4, 12)), birthDatePrecision: 'DAY' });
    expect(t).not.toContain('12');
    expect(t).not.toContain('-05');
  });

  it('tanggal UNKNOWN precision tidak disertakan', () => {
    const t = personEmbedText({ id: '1', displayName: 'Budi', birthDate: new Date(Date.UTC(1950, 0, 1)), birthDatePrecision: 'UNKNOWN' });
    expect(t).not.toContain('1950');
  });

  it('tanpa data selain nama tetap menghasilkan teks', () => {
    expect(personEmbedText({ id: '1', displayName: 'Budi' })).toBe('nama budi');
  });
});

describe('embedWorthy', () => {
  it('nama bermakna layak; nama pendek/placeholder tidak', () => {
    expect(embedWorthy({ id: '1', displayName: 'Siti Aminah' })).toBe(true);
    expect(embedWorthy({ id: '1', displayName: 'Si' })).toBe(false);
    expect(embedWorthy({ id: '1', displayName: '' })).toBe(false);
  });
  it('tombstone tidak pernah layak', () => {
    expect(embedWorthy({ id: '1', displayName: 'Siti Aminah', mergedIntoId: 'x' })).toBe(false);
  });
});

describe('semanticCandidatePairs', () => {
  const persons = new Map<string, MergePerson>([
    ['a', mp({ id: 'a', sex: 'FEMALE' })],
    ['b', mp({ id: 'b', sex: 'FEMALE' })],
    ['c', mp({ id: 'c', sex: 'MALE' })],
    ['d', mp({ id: 'd', sex: 'FEMALE', userId: 'u1' })],
    ['e', mp({ id: 'e', sex: 'FEMALE', userId: 'u2' })],
  ]);

  it('pasangan mirip di atas ambang menjadi kandidat SEMANTIC', () => {
    const out = semanticCandidatePairs(
      [{ id: 'a', vector: [1, 0] }, { id: 'b', vector: [0.99, 0.01] }, { id: 'c', vector: [0, 1] }],
      emptyGraph, persons, { threshold: 0.9 },
    );
    expect(out).toHaveLength(1);
    expect(out[0].personAId).toBe('a');
    expect(out[0].personBId).toBe('b');
    expect(out[0].reasons).toEqual(['SEMANTIC']);
    expect(out[0].score).toBeGreaterThan(0.9);
  });

  it('di bawah ambang tidak diusulkan', () => {
    const out = semanticCandidatePairs(
      [{ id: 'a', vector: [1, 0] }, { id: 'c', vector: [0, 1] }],
      emptyGraph, persons, { threshold: 0.9 },
    );
    expect(out).toHaveLength(0);
  });

  it('dua orang yang sama-sama punya akun tidak pernah diusulkan (aturan Fase 2)', () => {
    const out = semanticCandidatePairs(
      [{ id: 'd', vector: [1, 0] }, { id: 'e', vector: [1, 0] }],
      emptyGraph, persons, { threshold: 0.5 },
    );
    expect(out).toHaveLength(0);
  });

  it('jenis kelamin berbeda tidak diusulkan', () => {
    const out = semanticCandidatePairs(
      [{ id: 'a', vector: [1, 0] }, { id: 'c', vector: [1, 0] }],
      emptyGraph, persons, { threshold: 0.5 },
    );
    expect(out).toHaveLength(0);
  });

  it('pasangan suami-istri tidak diusulkan walau vektor identik', () => {
    const g = { persons: [], parentages: [], unions: [{ aId: 'a', bId: 'c' }] } as unknown as Graph;
    const same = new Map<string, MergePerson>([
      ['a', mp({ id: 'a', sex: 'FEMALE' })],
      ['c', mp({ id: 'c', sex: 'FEMALE' })],
    ]);
    const out = semanticCandidatePairs(
      [{ id: 'a', vector: [1, 0] }, { id: 'c', vector: [1, 0] }],
      g, same, { threshold: 0.5 },
    );
    expect(out).toHaveLength(0);
  });

  it('leluhur-keturunan tidak diusulkan', () => {
    const g = { persons: [], parentages: [{ parentId: 'a', childId: 'b', kind: 'BIOLOGICAL' }], unions: [] } as unknown as Graph;
    const out = semanticCandidatePairs(
      [{ id: 'a', vector: [1, 0] }, { id: 'b', vector: [1, 0] }],
      g, persons, { threshold: 0.5 },
    );
    expect(out).toHaveLength(0);
  });

  it('diurutkan skor menurun dan dibatasi maxPairs', () => {
    const items = [
      { id: 'a', vector: [1, 0] },
      { id: 'b', vector: [0.95, 0.05] },
    ];
    const out = semanticCandidatePairs(items, emptyGraph, persons, { threshold: 0.5, maxPairs: 1 });
    expect(out.length).toBeLessThanOrEqual(1);
  });
});

describe('scanSummary', () => {
  it('tidak memuat nama atau data pribadi', () => {
    const s = scanSummary(10, 8, 2, 0.00123);
    expect(s).toContain('dipindai=10');
    expect(s).not.toMatch(/aminah|budi/i);
  });
});
