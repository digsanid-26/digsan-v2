import { familyMembersToGraphDraft, layoutToGraphDraft, type GraphDraft } from './layout-graph.util';
import { buildGraph, checkGraph, relationOf, wouldCreateCycle, type GParentage, type GPerson, relationsOf } from './graph-rules.util';

/** Turn a draft into a rules Graph, using draft keys as person ids. */
function graphOf(d: GraphDraft, extraParentages: GParentage[] = []) {
  const persons: GPerson[] = [...d.persons.values()].map((p) => ({ id: p.key, sex: p.sex, displayName: p.displayName, isPlaceholder: p.isPlaceholder }));
  const parentages: GParentage[] = d.parentages.map((p) => ({ parentId: p.parentKey, childId: p.childKey, kind: 'BIOLOGICAL', birthOrder: p.birthOrder }));
  return buildGraph(persons, [...parentages, ...extraParentages], d.unions.map((u) => ({ aId: u.aKey, bId: u.bKey, status: u.status })));
}

const has = (d: GraphDraft, parent: string, child: string) => d.parentages.some((p) => p.parentKey === parent && p.childKey === child);
const hasUnion = (d: GraphDraft, a: string, b: string) => d.unions.some((u) => (u.aKey === a && u.bKey === b) || (u.aKey === b && u.bKey === a));

describe('layoutToGraphDraft (F1-03)', () => {
  it('turns ego-relative sibling keys into shared parents', () => {
    const d = layoutToGraphDraft({
      ownerUserId: 'user-a', ownerName: 'Adi',
      config: { configured: true, parentCount: 2, olderCount: 0, youngerCount: 1, spouseCount: 0, childCount: 0 },
      members: { 'parent-0': { name: 'Bapak', gender: 'L' }, 'parent-1': { name: 'Ibu' }, 'younger-0': { name: 'Budi', linkedUserId: 'user-b' } },
    });
    expect(d.persons.get('self')!.userId).toBe('user-a');
    expect(d.persons.get('younger-0')!.userId).toBe('user-b');
    for (const parent of ['parent-0', 'parent-1']) {
      expect(has(d, parent, 'self')).toBe(true);
      expect(has(d, parent, 'younger-0')).toBe(true);
    }
    expect(hasUnion(d, 'parent-0', 'parent-1')).toBe(true);
    const order = (k: string) => d.parentages.find((p) => p.parentKey === 'parent-0' && p.childKey === k)!.birthOrder;
    expect(order('self')).toBeLessThan(order('younger-0')!);
    expect(d.persons.get('parent-1')!.sex).toBe('FEMALE');
  });

  it('keeps counted but unnamed slots as placeholders', () => {
    const d = layoutToGraphDraft({
      ownerUserId: 'u', ownerName: 'X', members: {},
      config: { configured: true, spouseCount: 1, childCount: 2, parentCount: 2, olderCount: 0, youngerCount: 0 },
    });
    expect(d.persons.get('child-1')!.isPlaceholder).toBe(true);
    expect(d.persons.get('child-1')!.displayName).toBe('Anak 2');
    // Children of the only spouse belong to both partners.
    expect(has(d, 'spouse-0', 'child-0')).toBe(true);
    expect(d.parentages.find((p) => p.childKey === 'child-0')!.unionKey).toBeTruthy();
  });

  it('applies marriageStatus to the first union and supports multiple spouses', () => {
    const d = layoutToGraphDraft({
      ownerUserId: 'u', ownerName: 'X', marriageStatus: 'DIVORCED',
      config: { configured: true, spouseCount: 2, childCount: 1, parentCount: 0 },
      members: { 'child-0': { name: 'C' } },
    });
    expect(d.unions.find((u) => hasUnion({ ...d, unions: [u] }, 'self', 'spouse-0'))!.status).toBe('DIVORCED');
    // Two spouses: the other parent of child-0 is unknown, so only self is recorded.
    expect(d.parentages.filter((p) => p.childKey === 'child-0').map((p) => p.parentKey)).toEqual(['self']);
  });

  it('resolves grandparents, uncles and the ancestor chain through the right parent', () => {
    const d = layoutToGraphDraft({
      ownerUserId: 'u', ownerName: 'X', config: { configured: true, parentCount: 2, simbahP: 0, simbahM: 2 },
      members: {
        'parent-1': { name: 'Ibu', familyConfig: { olderCount: 1 } },
        'gpM-0': { name: 'Kakek Ibu' },
        'uncleMo-0': { name: 'Pakde dari Ibu' },
        'ancM-0': { name: 'Buyut' },
        'ancM-1': { name: 'Canggah' },
      },
    });
    expect(has(d, 'gpM-0', 'parent-1')).toBe(true);
    expect(has(d, 'gpM-0', 'uncleMo-0')).toBe(true);
    expect(has(d, 'ancM-0', 'gpM-0')).toBe(true);
    expect(has(d, 'ancM-1', 'ancM-0')).toBe(true);
    expect(d.persons.has('gpP-0')).toBe(false); // simbahP = 0 → not drawn
  });

  it('treats tree-UI circles by their stored relations, never by key shape (timestamp ids)', () => {
    const d = layoutToGraphDraft({
      ownerUserId: 'u', ownerName: 'X', config: { configured: true, spouseCount: 1, childCount: 1, parentCount: 0 },
      members: {
        'child-0': { name: 'Anak' },
        'child-1785683950690370': { name: 'Cucu', group: 'child', parentId: 'child-0' },
        'child-7': { name: 'Sisa data lama' }, // childCount = 1 → not drawn
      },
    });
    expect(has(d, 'child-0', 'child-1785683950690370')).toBe(true);
    expect(has(d, 'self', 'child-1785683950690370')).toBe(false);
    for (const p of d.parentages) expect(p.birthOrder == null || p.birthOrder < 1000).toBe(true);
    expect(d.persons.has('child-7')).toBe(false);
    expect(d.unmapped).toContain('child-7');
  });

  it('ignores stale records of undrawn slots even when needed structurally (no cycle from old sync data)', () => {
    // Real case: the old connection sync stored the inviter (the owner's CHILD)
    // as `parent-1` of the owner, while parentCount = 1 so it is not drawn.
    const d = layoutToGraphDraft({
      ownerUserId: 'mother', ownerName: 'Ibu', config: { configured: true, parentCount: 1, olderCount: 1, youngerCount: 0, spouseCount: 0, childCount: 0 },
      members: { 'parent-0': { name: 'Ayah Ibu' }, 'older-0': { name: 'Kakak Ibu' }, 'parent-1': { name: 'Anak', linkedUserId: 'child-account' } },
    });
    expect([...d.persons.values()].some((p) => p.userId === 'child-account')).toBe(false);
    expect(d.persons.has('parent-1')).toBe(false); // only parent-0 is drawn; siblings share it
    expect(has(d, 'parent-0', 'self')).toBe(true);
    expect(has(d, 'parent-0', 'older-0')).toBe(true);
    expect(d.unmapped).toContain('parent-1');
  });

  it('still links siblings through placeholder parents when no parent is drawn', () => {
    const d = layoutToGraphDraft({
      ownerUserId: 'u', ownerName: 'X', config: { configured: true, parentCount: 0, olderCount: 1, spouseCount: 0, childCount: 0 },
      members: { 'older-0': { name: 'Kakak' } },
    });
    expect(has(d, 'parent-0', 'older-0') && has(d, 'parent-0', 'self')).toBe(true);
    expect(d.persons.get('parent-0')!.isPlaceholder).toBe(true);
  });

  it('treats per-node setup counts as totals including relatives already drawn', () => {
    const d = layoutToGraphDraft({
      ownerUserId: 'u', ownerName: 'X',
      config: { configured: true, parentCount: 2, simbahP: 2, simbahM: 0, olderCount: 0, youngerCount: 3, spouseCount: 0, childCount: 0 },
      members: {
        'parent-0': { name: 'Ayah', familyConfig: { olderCount: 3, youngerCount: 2 } },
        'gpP-0': { name: 'Kakek', familyConfig: { spouseCount: 1, childCount: 6 } },
        'gpP-1': { name: 'Nenek', familyConfig: { spouseCount: 1, childCount: 6 } },
        'younger-0': { name: 'Budi', familyConfig: { olderCount: 1, youngerCount: 2 } },
        'gpP-0-fc-child-4': { name: 'Sudah diisi' },
      },
    });
    const fcKeys = [...d.persons.keys()].filter((k) => k.includes('-fc-'));
    // Wife + 6 children already drawn → nothing generated, except the slot the user filled in.
    expect(fcKeys).toEqual(['gpP-0-fc-child-4']);
    expect(d.persons.get('gpP-0-fc-child-4')!.displayName).toBe('Sudah diisi');
  });

  it('carries a chosen existing Person (graphPersonId) on the draft, never for self', () => {
    const d = layoutToGraphDraft({
      ownerUserId: 'u', ownerName: 'X', config: { configured: true, parentCount: 1 },
      members: { self: { name: 'X', graphPersonId: 'evil' }, 'parent-0': { name: 'Pak Slamet', graphPersonId: 'person-123' } },
    });
    expect(d.persons.get('parent-0')!.graphPersonId).toBe('person-123');
    expect(d.persons.get('self')!.graphPersonId).toBeNull();
  });

  it('builds per-node sub-trees from familyConfig (-fc- keys)', () => {
    const d = layoutToGraphDraft({
      ownerUserId: 'u', ownerName: 'X', config: { configured: true, spouseCount: 0, childCount: 1, parentCount: 0 },
      members: {
        'child-0': { name: 'Anak', familyConfig: { spouseCount: 1, childCount: 2 } },
        'child-0-fc-child-1': { name: 'Cucu Kedua' },
      },
    });
    expect(hasUnion(d, 'child-0', 'child-0-fc-spouse-0')).toBe(true);
    expect(has(d, 'child-0', 'child-0-fc-child-1')).toBe(true);
    expect(has(d, 'child-0-fc-spouse-0', 'child-0-fc-child-1')).toBe(true); // only partner → co-parent
    expect(d.persons.get('child-0-fc-child-1')!.displayName).toBe('Cucu Kedua');
    expect(d.persons.get('child-0-fc-child-0')!.isPlaceholder).toBe(true);
  });

  it('maps namespaced keys relative to their own ego (married-in ancestry)', () => {
    const d = layoutToGraphDraft({
      ownerUserId: 'u', ownerName: 'X', config: { configured: true, spouseCount: 1, parentCount: 0 },
      members: { 'spouse-0': { name: 'Istri' }, 'spouse-0-parent-1': { name: 'Mertua' }, 'spouse-0-older-0': { name: 'Kakak Ipar' } },
    });
    expect(has(d, 'spouse-0-parent-1', 'spouse-0')).toBe(true);
    expect(has(d, 'spouse-0-parent-1', 'spouse-0-older-0')).toBe(true);
    expect(has(d, 'spouse-0-parent-1', 'self')).toBe(false);
  });

  it('handles explicit recursive nodes and legacy junk keys', () => {
    const d = layoutToGraphDraft({
      ownerUserId: 'u', ownerName: 'X', config: { configured: true, spouseCount: 0, childCount: 1, parentCount: 0 },
      members: {
        'child-0': { name: 'Anak' },
        'n-1': { name: 'Menantu', group: 'spouse', spouseId: 'child-0' },
        'n-2': { name: 'Cucu', group: 'child', parentId: 'child-0' },
        'child-0-spouse': { name: 'Menantu lama' },
        olderCount: 3,
      },
    });
    expect(hasUnion(d, 'child-0', 'n-1')).toBe(true);
    expect(has(d, 'child-0', 'n-2')).toBe(true);
    expect(has(d, 'n-1', 'n-2')).toBe(false); // child-0 has two partners → co-parent unknown
    expect(hasUnion(d, 'child-0', 'child-0-spouse')).toBe(true);
    expect(d.unmapped).toContain('olderCount');
  });
});

describe('familyMembersToGraphDraft (F1-05)', () => {
  it('maps parentId/spouseId and the creator to the owner account', () => {
    const base = { gender: null, deathDate: null, photo: null, childOrder: null, userId: null };
    const d = familyMembersToGraphDraft([
      { ...base, id: 'a', name: 'Saya', isCreator: true, parentId: null, spouseId: 'b' },
      { ...base, id: 'b', name: 'Istri', isCreator: false, parentId: null, spouseId: 'a' },
      { ...base, id: 'c', name: 'Anak', isCreator: false, parentId: 'a', spouseId: null, childOrder: 1 },
    ], 'owner');
    expect(d.persons.get('fm:a')!.userId).toBe('owner');
    expect(has(d, 'fm:a', 'fm:c')).toBe(true);
    expect(has(d, 'fm:b', 'fm:c')).toBe(true);
    expect(d.unions).toHaveLength(1);
  });
});

describe('graph invariants (F1-07)', () => {
  it('detects cycles before they are inserted', () => {
    const g = buildGraph([{ id: 'a', sex: 'MALE' }, { id: 'b', sex: 'MALE' }], [{ parentId: 'a', childId: 'b', kind: 'BIOLOGICAL' }], []);
    expect(wouldCreateCycle(g, 'b', 'a')).toBe(true);
    expect(wouldCreateCycle(g, 'a', 'b')).toBe(false);
  });

  it('flags siblings who drew their father twice as a duplicate suspect', () => {
    const g = buildGraph(
      [{ id: 'b', sex: 'MALE' }, { id: 'f1', sex: 'MALE', displayName: 'Bapak' }, { id: 'f2', sex: 'MALE', displayName: 'Bapak' }],
      [{ parentId: 'f1', childId: 'b', kind: 'BIOLOGICAL', certainty: 'ASSUMED' }, { parentId: 'f2', childId: 'b', kind: 'BIOLOGICAL', certainty: 'ASSUMED' }],
      [],
    );
    const issues = checkGraph(g);
    expect(issues.map((i) => i.code)).toContain('DUPLICATE_PARENT_SUSPECT');
    expect(issues.find((i) => i.code === 'DUPLICATE_PARENT_SUSPECT')!.personIds).toEqual(['b', 'f1', 'f2']);
  });

  it('rejects partner = own parent', () => {
    const g = buildGraph([{ id: 'a', sex: 'MALE' }, { id: 'b', sex: 'FEMALE' }], [{ parentId: 'a', childId: 'b', kind: 'BIOLOGICAL' }], [{ aId: 'a', bId: 'b' }]);
    expect(checkGraph(g).map((i) => i.code)).toContain('UNION_WITH_PARENT_OR_CHILD');
  });
});

describe('relationOf — kinship calculator (F1-09)', () => {
  // Family: grandparents G1+G2 → father F (+mother M) → ego E, sister S (older), half-brother H (F + M2)
  //         G1+G2 → uncle U → cousin C; E married W, W's mother WM; E's child K married KS, KS's father KF.
  const P = (id: string, sex: GPerson['sex']): GPerson => ({ id, sex });
  const bio = (parentId: string, childId: string, birthOrder: number | null = null): GParentage => ({ parentId, childId, kind: 'BIOLOGICAL', birthOrder });
  const g = buildGraph(
    [P('G1', 'MALE'), P('G2', 'FEMALE'), P('F', 'MALE'), P('M', 'FEMALE'), P('M2', 'FEMALE'), P('E', 'MALE'), P('S', 'FEMALE'),
      P('H', 'MALE'), P('U', 'MALE'), P('C', 'FEMALE'), P('W', 'FEMALE'), P('WM', 'FEMALE'), P('K', 'MALE'), P('KS', 'FEMALE'),
      P('KF', 'MALE'), P('A', 'FEMALE'), P('FC', 'MALE'), P('GD', 'FEMALE')],
    [
      bio('G1', 'F'), bio('G2', 'F'), bio('G1', 'U'), bio('G2', 'U'), bio('U', 'C'),
      bio('F', 'S', 0), bio('M', 'S', 0), bio('F', 'E', 1), bio('M', 'E', 1), bio('F', 'H', 2), bio('M2', 'H', 2),
      bio('WM', 'W'), bio('E', 'K'), bio('W', 'K'), bio('KF', 'KS'),
      { parentId: 'E', childId: 'A', kind: 'ADOPTIVE' },
      { parentId: 'E', childId: 'FC', kind: 'FOSTER' },
      { parentId: 'E', childId: 'GD', kind: 'GUARDIAN' },
    ],
    [{ aId: 'F', bId: 'M' }, { aId: 'F', bId: 'M2' }, { aId: 'E', bId: 'W', status: 'ONGOING' }, { aId: 'K', bId: 'KS' }],
  );
  const rel = (other: string) => relationOf(g, 'E', other)?.label;

  it('labels direct and collateral blood relatives', () => {
    expect(rel('F')).toBe('Ayah');
    expect(rel('G2')).toBe('Nenek (pihak ayah)');
    expect(rel('S')).toBe('Kakak kandung');
    expect(rel('H')).toBe('Adik (seayah)');
    expect(rel('U')).toBe('Paman (pihak ayah)');
    expect(rel('C')).toBe('Sepupu (pihak ayah)');
    expect(rel('K')).toBe('Anak');
    expect(relationOf(g, 'C', 'E')?.label).toBe('Sepupu (pihak ayah)');
  });

  it('labels foster and guardian children as care relations, not blood (F5-06)', () => {
    const all = ['BIOLOGICAL', 'ADOPTIVE', 'FOSTER', 'GUARDIAN', 'STEP'] as const;
    const relAll = (other: string) => relationOf(g, 'E', other, [...all])?.label;
    expect(relAll('FC')).toBe('Anak asuh');
    expect(relAll('GD')).toBe('Anak wali');
    // reverse direction: the child sees the guardian as Wali, the foster parent as parent-asuh
    expect(relationOf(g, 'GD', 'E', [...all])?.label).toBe('Wali');
    expect(relationOf(g, 'FC', 'E', [...all])?.label).toBe('Ayah asuh');
    // care kinds are outside the default lineage kinds — invisible without sosial mode
    expect(rel('FC')).toBeUndefined();
    expect(rel('GD')).toBeUndefined();
  });

  it('labels relations by marriage', () => {
    expect(rel('W')).toBe('Istri');
    expect(rel('WM')).toBe('Ibu mertua');
    expect(rel('KS')).toBe('Menantu');
    expect(rel('KF')).toBe('Besan');
    expect(relationOf(g, 'H', 'M')?.label).toBe('Ibu tiri');
  });

  it('distinguishes adoption and lineage mode', () => {
    expect(rel('A')).toBe('Anak angkat');
    expect(relationOf(g, 'E', 'A', ['BIOLOGICAL'])).toBeNull();
  });

  it('labels adoptive and step siblings', () => {
    const step = buildGraph(
      [P('F', 'MALE'), P('M', 'FEMALE'), P('SP', 'FEMALE'), P('E', 'MALE'), P('AS', 'FEMALE'), P('ST', 'MALE')],
      [
        bio('F', 'E'), bio('M', 'E'),
        { parentId: 'F', childId: 'AS', kind: 'ADOPTIVE' },
        bio('SP', 'ST'),
      ],
      [{ aId: 'F', bId: 'M' }, { aId: 'F', bId: 'SP' }],
    );
    expect(relationOf(step, 'E', 'AS')?.label).toBe('Saudara angkat');
    expect(relationOf(step, 'E', 'ST')?.label).toBe('Saudara tiri');
  });

  it('computes deep cousin degrees (12th cousin)', () => {
    const persons: GPerson[] = [P('root', 'MALE')];
    const parentages: GParentage[] = [];
    for (const side of ['x', 'y']) {
      let prev = 'root';
      for (let i = 1; i <= 13; i++) {
        const id = `${side}${i}`;
        persons.push(P(id, 'MALE'));
        parentages.push(bio(prev, id));
        prev = id;
      }
    }
    const deep = buildGraph(persons, parentages, []);
    // The chain runs through x13's father (all male) → paternal side.
    expect(relationOf(deep, 'x13', 'y13')?.label).toBe('Sepupu derajat 12 (pihak ayah)');
    // y11 is two generations closer to the common ancestor → an older generation.
    expect(relationOf(deep, 'x13', 'y11')?.label).toBe('Sepupu derajat 10, 2 generasi di atas (pihak ayah)');
  });

  it('labels the Javanese ancestor chain up to Gropak senthe (F5-16)', () => {
    const persons: GPerson[] = [];
    const parentages: GParentage[] = [];
    let prev = 'ego';
    persons.push(P('ego', 'MALE'));
    for (let i = 1; i <= 8; i++) {
      persons.push(P(`a${i}`, 'MALE'));
      parentages.push(bio(`a${i}`, prev));
      prev = `a${i}`;
    }
    const deep = buildGraph(persons, parentages, []);
    const up = (n: number) => relationOf(deep, 'ego', `a${n}`)?.label;
    // Direct ancestors carry the side label on purpose — it distinguishes
    // kakek/nenek pihak ayah from pihak ibu in mixed families (all-male chain
    // here → always pihak ayah).
    expect(up(1)).toBe('Ayah');
    expect(up(2)).toBe('Kakek (pihak ayah)');
    expect(up(3)).toBe('Buyut (pihak ayah)');
    expect(up(4)).toBe('Canggah (pihak ayah)');
    expect(up(5)).toBe('Wareng (pihak ayah)');
    expect(up(6)).toBe('Udheg-udheg (pihak ayah)');
    expect(up(7)).toBe('Gantung siwur (pihak ayah)');
    expect(up(8)).toBe('Gropak senthe (pihak ayah)');
  });

  it('labels descendants and sibling children (F5-16)', () => {
    const persons: GPerson[] = [P('ego', 'MALE'), P('sib', 'FEMALE'), P('f', 'MALE'), P('k1', 'MALE'), P('k2', 'MALE'), P('k3', 'MALE'), P('k4', 'MALE'), P('np', 'FEMALE')];
    const parentages: GParentage[] = [
      bio('f', 'ego'), bio('f', 'sib'),
      bio('ego', 'k1'), bio('k1', 'k2'), bio('k2', 'k3'), bio('k3', 'k4'),
      bio('sib', 'np'),
    ];
    const g2 = buildGraph(persons, parentages, []);
    const rel2 = (other: string) => relationOf(g2, 'ego', other)?.label;
    expect(rel2('k1')).toBe('Anak');
    expect(rel2('k2')).toBe('Cucu');
    expect(rel2('k3')).toBe('Cicit');
    expect(rel2('k4')).toBe('Piut');
    expect(rel2('np')).toBe('Keponakan');
  });

  it('F5-12 — returns every applicable relation in a collapsed pedigree', () => {
    // Ego marries his cousin W (her mother WF is ego's uncle's child... here simply:
    // shared grandparents G1/G2 → ego via F, W via U). W is both wife and cousin.
    const persons: GPerson[] = [P('G1', 'MALE'), P('G2', 'FEMALE'), P('F', 'MALE'), P('M', 'FEMALE'), P('U', 'MALE'), P('ego', 'MALE'), P('W', 'FEMALE')];
    const parentages: GParentage[] = [
      bio('G1', 'F'), bio('G2', 'F'), bio('G1', 'U'), bio('G2', 'U'),
      bio('F', 'ego'), bio('M', 'ego'), bio('U', 'W'),
    ];
    const g4 = buildGraph(persons, parentages, [{ aId: 'ego', bId: 'W' }]);
    const all = relationsOf(g4, 'ego', 'W');
    expect(all.map((k) => k.label)).toEqual(['Sepupu (pihak ayah)', 'Istri']);
    // singular keeps the closest-first behaviour for backwards compatibility
    expect(relationOf(g4, 'ego', 'W')?.label).toBe('Sepupu (pihak ayah)');
    // unrelated people yield nothing either way
    expect(relationsOf(g4, 'F', 'M')).toEqual([]);
  });

  it('labels ipar for the partner of a sibling and the sibling of a partner (F5-16)', () => {
    const persons: GPerson[] = [P('ego', 'MALE'), P('sib', 'FEMALE'), P('f', 'MALE'), P('sibsp', 'MALE'), P('wife', 'FEMALE'), P('wsib', 'MALE'), P('wf', 'MALE')];
    const parentages: GParentage[] = [bio('f', 'ego'), bio('f', 'sib'), bio('wf', 'wife'), bio('wf', 'wsib')];
    const g3 = buildGraph(persons, parentages, [{ aId: 'sib', bId: 'sibsp' }, { aId: 'ego', bId: 'wife' }]);
    expect(relationOf(g3, 'ego', 'sibsp')?.label).toBe('Ipar');
    expect(relationOf(g3, 'ego', 'wsib')?.label).toBe('Ipar');
  });

  it('never labels a blood relative as tiri — step labels are fallback-only (F5-12 regression)', () => {
    // Exactly the user's tree: ego with both parents married to each other, a full
    // sibling, and children with his own wife. "Tiri" must never appear next to the
    // blood label, because these people ARE blood relatives.
    const persons: GPerson[] = [P('ego', 'MALE'), P('ayah', 'MALE'), P('ibu', 'FEMALE'), P('adik', 'MALE'), P('istri', 'FEMALE'), P('anak', 'FEMALE')];
    const parentages: GParentage[] = [
      bio('ayah', 'ego', 0), bio('ibu', 'ego', 0),
      bio('ayah', 'adik', 1), bio('ibu', 'adik', 1),
      bio('ego', 'anak'), bio('istri', 'anak'),
    ];
    const g5 = buildGraph(persons, parentages, [{ aId: 'ayah', bId: 'ibu' }, { aId: 'ego', bId: 'istri' }]);
    const labels = (other: string) => relationsOf(g5, 'ego', other).map((k) => k.label);
    expect(labels('ayah')).toEqual(['Ayah']);
    expect(labels('ibu')).toEqual(['Ibu']);
    expect(labels('adik')).toEqual(['Adik kandung']);
    expect(labels('anak')).toEqual(['Anak']);
  });

  it('still labels genuine step relations when no blood tie exists', () => {
    // Ayah tiri: mother's new husband who is not ego's parent.
    // Anak tiri: wife's child from a previous marriage, not ego's.
    // Saudara tiri: parents are partners but share no parent with ego.
    const persons: GPerson[] = [P('ego', 'MALE'), P('ibu', 'FEMALE'), P('ayahkandung', 'MALE'), P('aytiri', 'MALE'),
      P('istri', 'FEMALE'), P('mantan', 'MALE'), P('antiri', 'FEMALE'), P('stiri', 'MALE')];
    const parentages: GParentage[] = [
      bio('ayahkandung', 'ego', 0), bio('ibu', 'ego', 0),
      bio('mantan', 'antiri'), bio('istri', 'antiri'),
      bio('aytiri', 'stiri', 1), bio('ibu', 'stiri', 1),
    ];
    const g6 = buildGraph(persons, parentages, [
      { aId: 'ibu', bId: 'aytiri' }, { aId: 'ibu', bId: 'ayahkandung', status: 'DIVORCED' },
      { aId: 'ego', bId: 'istri' }, { aId: 'istri', bId: 'mantan', status: 'DIVORCED' },
    ]);
    const labels = (other: string) => relationsOf(g6, 'ego', other).map((k) => k.label);
    expect(labels('aytiri')).toEqual(['Ayah tiri']);
    expect(labels('antiri')).toEqual(['Anak tiri']);
    // stiri shares mother ibu with ego → half-sibling, never step.
    expect(labels('stiri')).toEqual(['Adik (seibu)']);
    const persons2: GPerson[] = [P('ego', 'MALE'), P('ibu', 'FEMALE'), P('aytiri', 'MALE'), P('stiri2', 'MALE'), P('ibutiri', 'FEMALE')];
    const parentages2: GParentage[] = [bio('ibu', 'ego'), bio('aytiri', 'stiri2'), bio('ibutiri', 'stiri2')];
    const g7 = buildGraph(persons2, parentages2, [{ aId: 'ibu', bId: 'aytiri' }]);
    expect(relationsOf(g7, 'ego', 'stiri2').map((k) => k.label)).toEqual(['Saudara tiri']);
  });
});
