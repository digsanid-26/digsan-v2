import { fillProfile, filterViewByMode, planUnit, preferredUnitSlug, type UnitInput, type UnitRef } from './family-unit.util';

const unit = (id: string, over: Partial<UnitRef> = {}): UnitRef => ({
  id, slug: `${id}-fam`, unionId: null, singlePersonId: null, treeId: `t-${id}`, createdAt: new Date('2025-01-01'), ...over,
});
const base = (over: Partial<UnitInput> = {}): UnitInput => ({
  treeId: 't-ego', treeSlug: null, unionId: null, unionUnit: null, egoSingle: null, spouseSingle: null,
  egoUnionUnit: null, headTreeIds: new Set(), takenSlugs: new Set(), ...over,
});

describe('planUnit (F3-01)', () => {
  it('a person without partner gets a personal page that reuses their tree slug', () => {
    const plan = planUnit(base({ treeSlug: 'adi-fam' }), 'p-ego')!;
    expect(plan).toMatchObject({ keepId: null, slug: 'adi-fam', set: { unionId: null, singlePersonId: 'p-ego', treeId: 't-ego' } });
  });

  it('does not reuse a tree slug already taken by another unit or alias', () => {
    expect(planUnit(base({ treeSlug: 'adi-fam', takenSlugs: new Set(['adi-fam']) }), 'p-ego')!.slug).toBeNull();
  });

  it('a couple without any page yet gets one unit for their union', () => {
    const plan = planUnit(base({ treeSlug: 'adi-fam', unionId: 'u1' }), 'p-ego')!;
    expect(plan).toMatchObject({ keepId: null, slug: 'adi-fam', set: { unionId: 'u1', singlePersonId: null } });
  });

  it('marrying turns the personal page into the couple page (same slug)', () => {
    const own = unit('ego', { singlePersonId: 'p-ego', slug: 'adi-fam' });
    const plan = planUnit(base({ treeSlug: 'adi-fam', unionId: 'u1', egoSingle: own }), 'p-ego')!;
    expect(plan).toMatchObject({ keepId: 'ego', set: { unionId: 'u1', singlePersonId: null }, absorb: [], aliases: [] });
  });

  it('two partners with their own pages: the household head wins, the other becomes an alias', () => {
    const husband = unit('h', { singlePersonId: 'p-h', treeId: 't-h', createdAt: new Date('2025-06-01') });
    const wife = unit('w', { singlePersonId: 'p-w', treeId: 't-ego', createdAt: new Date('2025-01-01') });
    const plan = planUnit(base({ unionId: 'u1', egoSingle: wife, spouseSingle: husband, headTreeIds: new Set(['t-h']) }), 'p-w')!;
    expect(plan.keepId).toBe('h');
    expect(plan.absorb).toEqual(['w']);
  });

  it('without a head, the oldest page wins', () => {
    const a = unit('a', { singlePersonId: 'p-a', createdAt: new Date('2025-06-01') });
    const b = unit('b', { singlePersonId: 'p-b', createdAt: new Date('2024-01-01') });
    expect(planUnit(base({ unionId: 'u1', egoSingle: a, spouseSingle: b }), 'p-a')!.keepId).toBe('b');
  });

  it('a partner whose tree slug differs from the couple page gets it as an alias', () => {
    const couple = unit('c', { unionId: 'u1', slug: 'budi-fam' });
    const plan = planUnit(base({ treeSlug: 'sri-fam', unionId: 'u1', unionUnit: couple }), 'p-ego')!;
    expect(plan).toMatchObject({ keepId: 'c', aliases: ['sri-fam'], absorb: [] });
  });

  it('is a no-op when everything is already in place', () => {
    const couple = unit('c', { unionId: 'u1', slug: 'adi-fam' });
    expect(planUnit(base({ treeSlug: 'adi-fam', unionId: 'u1', unionUnit: couple }), 'p-ego')).toBeNull();
    const own = unit('o', { singlePersonId: 'p-ego', slug: 'adi-fam' });
    expect(planUnit(base({ treeSlug: 'adi-fam', egoSingle: own }), 'p-ego')).toBeNull();
  });

  it('a married child keeps their own page, never folded into the parents (temuan A)', () => {
    // The child's tree draws their spouse → their own union unit, independent of the parents' unit.
    const plan = planUnit(base({ treeSlug: 'anak-fam', unionId: 'u-child', headTreeIds: new Set(['t-parents']) }), 'p-child')!;
    expect(plan).toMatchObject({ keepId: null, slug: 'anak-fam', set: { unionId: 'u-child' } });
  });

  it('a partner whose tree draws no spouse still belongs to the couple page', () => {
    const couple = unit('c', { unionId: 'u1', slug: 'budi-fam' });
    const plan = planUnit(base({ treeSlug: 'sri-fam', egoUnionUnit: couple }), 'p-ego')!;
    expect(plan).toMatchObject({ keepId: 'c', aliases: ['sri-fam'], set: { unionId: 'u1', singlePersonId: null } });
  });
});

describe('fillProfile', () => {
  it('only fills empty fields', () => {
    expect(fillProfile({ familyBio: '', coverImage: 'a.jpg' }, { familyBio: 'Bio', coverImage: 'b.jpg' })).toEqual({ familyBio: 'Bio' });
  });
});

describe('preferredUnitSlug', () => {
  const d = (s: string) => new Date(s);
  it('prefers an ongoing couple page, then an ended one, then the personal page', () => {
    expect(preferredUnitSlug([
      { slug: 'single', kind: 'SINGLE', ended: false, createdAt: d('2026-01-01') },
      { slug: 'first-marriage', kind: 'COUPLE', ended: true, createdAt: d('2020-01-01') },
      { slug: 'second-marriage', kind: 'COUPLE', ended: false, createdAt: d('2024-01-01') },
    ])).toBe('second-marriage');
    expect(preferredUnitSlug([
      { slug: 'single', kind: 'SINGLE', ended: false, createdAt: d('2026-01-01') },
      { slug: 'divorced', kind: 'COUPLE', ended: true, createdAt: d('2020-01-01') },
    ])).toBe('divorced');
    expect(preferredUnitSlug([])).toBeNull();
  });
  it('graph-derived couples (F3-08b): no tree, a fresh page is minted without a slug reuse', () => {
    const plan = planUnit(base({ treeId: null, treeSlug: null, unionId: 'u1' }), 'p-a')!;
    expect(plan).toMatchObject({ keepId: null, slug: null, set: { unionId: 'u1', singlePersonId: null, treeId: null } });
  });

  it("graph-derived: a partner's legacy personal page converts to the couple page and keeps its tree", () => {
    const own = unit('ego', { singlePersonId: 'p-a', treeId: 't-a' });
    const plan = planUnit(base({ treeId: null, unionId: 'u1', egoSingle: own }), 'p-a')!;
    expect(plan).toMatchObject({ keepId: 'ego', set: { unionId: 'u1', treeId: 't-a' } });
  });

});

describe('filterViewByMode (F5-07)', () => {
  // ayah+ibu (union) → ego biological, anak angkat adoptive; suami ibu-2 → anak tiri (STEP not needed: tiri is child of step-parent)
  const persons = (ids: string[]) => ids.map((id) => ({ id }));
  const pa = (parentId: string, childId: string, kind = 'BIOLOGICAL') => ({ parentId, childId, kind });
  const u = (aId: string, bId: string) => ({ aId, bId });
  const NASAB = ['BIOLOGICAL'];
  const HUKUM = ['BIOLOGICAL', 'ADOPTIVE'];

  it('nasab drops adoptive parentages and the people only connected through them', () => {
    const r = filterViewByMode(
      persons(['ayah', 'ibu', 'ego', 'angkat', 'istri']),
      [pa('ayah', 'ego'), pa('ibu', 'ego'), pa('ayah', 'angkat', 'ADOPTIVE'), pa('ibu', 'angkat', 'ADOPTIVE')],
      [u('ayah', 'ibu'), u('ego', 'istri')],
      ['ayah', 'ibu'],
      NASAB,
    );
    expect(r.persons.map((p) => p.id).sort()).toEqual(['ayah', 'ego', 'ibu', 'istri']);
    expect(r.parentages.every((p) => p.kind === 'BIOLOGICAL')).toBe(true);
    // The wife stays: unions are not lineage.
    expect(r.unions).toEqual([{ aId: 'ayah', bId: 'ibu' }, { aId: 'ego', bId: 'istri' }]);
  });

  it('hukum keeps the adopted child; sosial-only kinds still drop', () => {
    const input = filterViewByMode(
      persons(['ayah', 'ibu', 'ego', 'angkat', 'asuh']),
      [pa('ayah', 'ego'), pa('ibu', 'ego'), pa('ayah', 'angkat', 'ADOPTIVE'), pa('ayah', 'asuh', 'FOSTER')],
      [u('ayah', 'ibu')],
      ['ayah', 'ibu'],
      HUKUM,
    );
    expect(input.persons.map((p) => p.id).sort()).toEqual(['angkat', 'ayah', 'ego', 'ibu']);
  });

  it('a step-child connected only through the union of their parent stays in nasab', () => {
    // Step-sibling case: ego child of ayah+ibu; step-child is child of ibu's new partner — blood of nobody in the unit.
    const r = filterViewByMode(
      persons(['ayah', 'ibu', 'ego', 'baru', 'tiri']),
      [pa('ayah', 'ego'), pa('ibu', 'ego'), pa('baru', 'tiri')],
      [u('ayah', 'ibu'), u('ibu', 'baru')],
      ['ayah', 'ibu'],
      NASAB,
    );
    expect(r.persons.map((p) => p.id).sort()).toEqual(['ayah', 'baru', 'ego', 'ibu', 'tiri']);
  });

  it('unions without both ends and half-linked islands drop consistently', () => {
    const r = filterViewByMode(
      persons(['a', 'x', 'y']),
      [pa('x', 'y', 'ADOPTIVE')],
      [u('x', 'y')],
      ['a'],
      NASAB,
    );
    expect(r.persons.map((p) => p.id)).toEqual(['a']);
    expect(r.unions).toEqual([]);
    expect(r.parentages).toEqual([]);
  });
});
