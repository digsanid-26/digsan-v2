import { buildGraph, type GParentage, type GPerson, type GUnion } from './graph-rules.util';
import { PLACEHOLDER_PARENT, canDeletePerson, canEditRelation, planAddRelative, retractEffect, sanitizePositions } from './graph-write.util';

const P = (id: string, sex: GPerson['sex'] = 'UNKNOWN', birthDate?: Date): GPerson => ({ id, sex, birthDate, displayName: id });
const bio = (parentId: string, childId: string): GParentage => ({ parentId, childId, kind: 'BIOLOGICAL', status: 'CONFIRMED', certainty: 'ASSUMED' });
const U = (aId: string, bId: string): GUnion => ({ aId, bId, status: 'ONGOING' });

// ayah + ibu (married) → me; me married to istri
const family = () => buildGraph(
  [P('ayah', 'MALE'), P('ibu', 'FEMALE'), P('me', 'MALE'), P('istri', 'FEMALE')],
  [bio('ayah', 'me'), bio('ibu', 'me')],
  [U('ayah', 'ibu'), U('me', 'istri')],
);

describe('planAddRelative (F3-08)', () => {
  it('child with the partner hangs from their union', () => {
    const r = planAddRelative(family(), { as: 'child', of: 'me', relativeId: 'NEW', otherParentId: 'istri', birthOrder: 0 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.parentages).toEqual([
      { parentId: 'me', childId: 'NEW', kind: 'BIOLOGICAL', birthOrder: 0, union: ['me', 'istri'] },
      { parentId: 'istri', childId: 'NEW', kind: 'BIOLOGICAL', birthOrder: 0, union: ['me', 'istri'] },
    ]);
    expect(r.plan.unions).toEqual([]);
  });

  it('sibling shares all lineage parents, half-sibling only the chosen one', () => {
    const full = planAddRelative(family(), { as: 'sibling', of: 'me', relativeId: 'NEW' });
    expect(full.ok && full.plan.parentages.map((p) => [p.parentId, p.union])).toEqual([['ayah', ['ayah', 'ibu']], ['ibu', ['ayah', 'ibu']]]);
    const half = planAddRelative(family(), { as: 'sibling', of: 'me', relativeId: 'NEW', sharedParentIds: ['ibu'] });
    expect(half.ok && half.plan.parentages.map((p) => [p.parentId, p.union])).toEqual([['ibu', null]]);
    expect(planAddRelative(family(), { as: 'sibling', of: 'me', relativeId: 'NEW', sharedParentIds: ['istri'] }).ok).toBe(false);
  });

  it('sibling kind override: adoptive sibling of biological ego (F5-03)', () => {
    const r = planAddRelative(family(), { as: 'sibling', of: 'me', relativeId: 'NEW', kind: 'ADOPTIVE' });
    expect(r.ok && r.plan.parentages.map((p) => [p.parentId, p.kind])).toEqual([['ayah', 'ADOPTIVE'], ['ibu', 'ADOPTIVE']]);
    const half = planAddRelative(family(), { as: 'sibling', of: 'me', relativeId: 'NEW', kind: 'ADOPTIVE', sharedParentIds: ['ibu'] });
    expect(half.ok && half.plan.parentages).toEqual([{ parentId: 'ibu', childId: 'NEW', kind: 'ADOPTIVE', birthOrder: null, union: null }]);
    // No recorded parents: the placeholder linkage keeps the requested kind for the new sibling only.
    const noParents = planAddRelative(family(), { as: 'sibling', of: 'istri', relativeId: 'NEW', kind: 'ADOPTIVE' });
    expect(noParents.ok && noParents.plan.parentages.map((p) => `${p.childId}:${p.kind}`)).toEqual([`istri:BIOLOGICAL`, `NEW:ADOPTIVE`]);
  });

  it('sibling without a kind override copies the existing parentage kind', () => {
    const g = buildGraph([P('ibu', 'FEMALE'), P('me')], [{ parentId: 'ibu', childId: 'me', kind: 'ADOPTIVE', status: 'CONFIRMED', certainty: 'ASSUMED' }], []);
    const r = planAddRelative(g, { as: 'sibling', of: 'me', relativeId: 'NEW' });
    expect(r.ok && r.plan.parentages[0].kind).toBe('ADOPTIVE');
  });

  it('sibling of someone without parents gets a shared placeholder parent', () => {
    const r = planAddRelative(family(), { as: 'sibling', of: 'istri', relativeId: 'NEW' });
    expect(r.ok && r.plan.placeholderParentId).toBe(PLACEHOLDER_PARENT);
    expect(r.ok && r.plan.parentages.map((p) => `${p.parentId}>${p.childId}`)).toEqual([`${PLACEHOLDER_PARENT}>istri`, `${PLACEHOLDER_PARENT}>NEW`]);
  });

  it('second parent can be partnered with the existing one', () => {
    const g = buildGraph([P('ibu', 'FEMALE'), P('me')], [bio('ibu', 'me')], []);
    const r = planAddRelative(g, { as: 'parent', of: 'me', relativeId: 'NEW', otherParentId: 'ibu' });
    expect(r.ok && r.plan.unions).toEqual([{ aId: 'ibu', bId: 'NEW', status: 'UNKNOWN' }]);
    expect(planAddRelative(g, { as: 'parent', of: 'me', relativeId: 'NEW', otherParentId: 'me' }).ok).toBe(false);
  });

  it('rejects cycles, duplicates, self links and partner-parent unions', () => {
    const g = family();
    expect(planAddRelative(g, { as: 'parent', of: 'ayah', relativeId: 'me' })).toMatchObject({ ok: false });
    expect(planAddRelative(g, { as: 'child', of: 'ayah', relativeId: 'me' })).toMatchObject({ ok: false, error: 'Hubungan ini sudah tercatat' });
    expect(planAddRelative(g, { as: 'partner', of: 'me', relativeId: 'istri' })).toMatchObject({ ok: false });
    expect(planAddRelative(g, { as: 'partner', of: 'me', relativeId: 'me' })).toMatchObject({ ok: false });
    expect(planAddRelative(g, { as: 'partner', of: 'me', relativeId: 'ayah' })).toMatchObject({ ok: false });
  });

  it('a third biological father is allowed but warned as a likely duplicate', () => {
    const r = planAddRelative(family(), { as: 'parent', of: 'me', relativeId: 'NEW', relativeSex: 'MALE' });
    expect(r.ok && r.plan.warnings.map((w) => w.code)).toEqual(['DUPLICATE_PARENT_SUSPECT']);
    expect(planAddRelative(family(), { as: 'parent', of: 'me', relativeId: 'NEW' }).ok).toBe(true);
    const g2 = buildGraph([...family().persons.values(), P('NEW', 'MALE')], family().parentages, family().unions);
    const r2 = planAddRelative(g2, { as: 'parent', of: 'me', relativeId: 'NEW' });
    expect(r2.ok && r2.plan.warnings.map((w) => w.code)).toEqual(['DUPLICATE_PARENT_SUSPECT']);
  });
});

describe('relation authority (F3-08)', () => {
  it('details: approvers always, asserters only when alone', () => {
    expect(canEditRelation({ actorAsserts: false, actorIsApprover: true, otherAsserters: 3 }).ok).toBe(true);
    expect(canEditRelation({ actorAsserts: true, actorIsApprover: false, otherAsserters: 0 }).ok).toBe(true);
    expect(canEditRelation({ actorAsserts: true, actorIsApprover: false, otherAsserters: 1 }).ok).toBe(false);
    expect(canEditRelation({ actorAsserts: false, actorIsApprover: false, otherAsserters: 0 }).ok).toBe(false);
  });

  it('retract withdraws my assertion and rejects when I decide for an end', () => {
    expect(retractEffect({ actorAsserts: true, actorIsApprover: false, otherAsserters: 2 })).toEqual({ ok: true, withdraw: true, reject: false });
    expect(retractEffect({ actorAsserts: false, actorIsApprover: true, otherAsserters: 1 })).toEqual({ ok: true, withdraw: false, reject: true });
    expect(retractEffect({ actorAsserts: false, actorIsApprover: false, otherAsserters: 1 }).ok).toBe(false);
  });

  it('a person is deleted only when nobody else records them', () => {
    const base = { hasAccount: false, stewardUserIds: ['u1'], actorId: 'u1', assertedByOthers: 0, legacyCircles: 0 };
    expect(canDeletePerson(base).ok).toBe(true);
    expect(canDeletePerson({ ...base, hasAccount: true }).ok).toBe(false);
    expect(canDeletePerson({ ...base, actorId: 'u2' }).ok).toBe(false);
    expect(canDeletePerson({ ...base, stewardUserIds: ['u1', 'u2'] }).ok).toBe(false);
    expect(canDeletePerson({ ...base, assertedByOthers: 1 }).ok).toBe(false);
    expect(canDeletePerson({ ...base, legacyCircles: 1 }).ok).toBe(false);
  });
});

describe('sanitizePositions (F3-08)', () => {
  it('keeps finite, rounded coordinates of visible people only', () => {
    expect(sanitizePositions({ a: { x: 1.6, y: -2 }, b: { x: 1, y: 2 }, c: { x: 'NaN', y: 1 }, d: null }, new Set(['a', 'c', 'd']))).toEqual({ a: { x: 2, y: -2 } });
    expect(sanitizePositions('nope', new Set())).toEqual({});
    expect(Object.keys(sanitizePositions({ a: { x: 0, y: 0 }, b: { x: 0, y: 0 } }, new Set(['a', 'b']), 1))).toHaveLength(1);
  });
});
