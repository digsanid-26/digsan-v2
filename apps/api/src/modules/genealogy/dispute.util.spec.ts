import { detectConflicts, resolversFrom, revisionValue, upsertVersion } from './dispute.util';

const now = new Date('2026-11-23T00:00:00Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
const managers = new Set(['adi', 'budi']);

describe('disputes (F2-07)', () => {
  it('reads values from sync diffs and from {from,to} diffs', () => {
    expect(revisionValue({ birthPlace: 'Solo' }, 'birthPlace')).toEqual({ set: true, value: 'Solo' });
    expect(revisionValue({ birthPlace: { from: null, to: 'Klaten' } }, 'birthPlace')).toEqual({ set: true, value: 'Klaten' });
    expect(revisionValue({ photo: 'x' }, 'birthPlace').set).toBe(false);
  });

  it("flags a manager overwriting another manager's recent, different value", () => {
    const revs = [{ actorId: 'adi', source: 'API', createdAt: daysAgo(3), diff: { birthPlace: { from: null, to: 'Klaten' } } }];
    const c = detectConflicts({ birthPlace: { from: 'Klaten', to: 'Solo' } }, revs, 'budi', managers, now);
    expect(c.get('birthPlace')).toMatchObject({ value: 'Klaten', userId: 'adi' });
  });

  it('no dispute when they agree, it was me, it is old, or the other is not a manager', () => {
    const rev = (actorId: string, d: number, to = 'Klaten') => [{ actorId, source: 'API', createdAt: daysAgo(d), diff: { birthPlace: { from: null, to } } }];
    const change = { birthPlace: { from: 'Klaten', to: 'Solo' } };
    expect(detectConflicts({ birthPlace: { from: 'Klaten', to: 'Klaten' } }, rev('adi', 1), 'budi', managers, now).size).toBe(0);
    expect(detectConflicts(change, rev('budi', 1), 'budi', managers, now).size).toBe(0);
    expect(detectConflicts(change, rev('adi', 45), 'budi', managers, now).size).toBe(0);
    expect(detectConflicts(change, rev('citra', 1), 'budi', managers, now).size).toBe(0);
    // Photos are never disputed.
    expect(detectConflicts({ photo: { from: 'a', to: 'b' } }, [{ actorId: 'adi', source: 'API', createdAt: daysAgo(1), diff: { photo: 'a' } }], 'budi', managers, now).size).toBe(0);
  });

  it('keeps one version per person and picks the closest relatives as resolvers', () => {
    const v = upsertVersion([{ value: 'Klaten', userId: 'adi', at: '', source: 'API' }], { value: 'Solo', userId: 'budi', at: '', source: 'API' });
    expect(upsertVersion(v, { value: 'Sragen', userId: 'budi', at: '', source: 'API' }).map((x) => x.value)).toEqual(['Klaten', 'Sragen']);
    expect(resolversFrom({ children: [], partners: ['sari'], siblings: ['tono'], grandchildren: [] })).toEqual(['sari']);
    expect(resolversFrom({ children: [], partners: [], siblings: [], grandchildren: [] })).toEqual([]);
    // Two children disagree: the third child decides; with no third, the next group.
    expect(resolversFrom({ children: ['adi', 'budi', 'citra'], partners: ['ibu'], siblings: [], grandchildren: [] }, new Set(['adi', 'budi']))).toEqual(['citra']);
    expect(resolversFrom({ children: ['adi', 'budi'], partners: ['ibu'], siblings: [], grandchildren: [] }, new Set(['adi', 'budi']))).toEqual(['ibu']);
  });
});
