/**
 * F3-08 — pure rules for writing the genealogy graph directly (no legacy
 * layout). The service loads the neighbourhood, asks these functions what to
 * create / whether an action is allowed, then persists. No DB access here.
 */
import { checkGraph, wouldCreateCycle, type GParentage, type GPerson, type GUnion, type Graph, type GraphIssue, type ParentageKindT } from './graph-rules.util';

export type RelativeRole = 'parent' | 'child' | 'partner' | 'sibling';
export type UnionStatusT = 'ONGOING' | 'DIVORCED' | 'WIDOWED' | 'UNKNOWN';

export interface AddRelativeInput {
  as: RelativeRole;
  /** The person the new relative is attached to. */
  of: string;
  /** The relative: a new person's temporary id or an existing personId. */
  relativeId: string;
  /** Sex of a new relative (existing ones are read from the graph). */
  relativeSex?: GPerson['sex'];
  kind?: ParentageKindT;
  /** child: the other parent (of's partner); parent: the existing parent this one is partnered with. */
  otherParentId?: string | null;
  /** sibling: only these parents of `of` are shared (half-siblings). Default: all lineage parents. */
  sharedParentIds?: string[] | null;
  unionStatus?: UnionStatusT;
  birthOrder?: number | null;
}

export interface PlannedParentage { parentId: string; childId: string; kind: ParentageKindT; birthOrder: number | null; union: [string, string] | null }
export interface PlannedUnion { aId: string; bId: string; status: UnionStatusT }

export interface RelativePlan {
  parentages: PlannedParentage[];
  unions: PlannedUnion[];
  /** sibling of someone without recorded parents: the service creates this placeholder first. */
  placeholderParentId: string | null;
  warnings: GraphIssue[];
}

export type PlanResult = { ok: true; plan: RelativePlan } | { ok: false; error: string };

/** Temporary id the service replaces with the placeholder parent it creates. */
export const PLACEHOLDER_PARENT = '__placeholder_parent__';

const LINEAGE: ParentageKindT[] = ['BIOLOGICAL', 'ADOPTIVE'];
const live = (p: GParentage) => p.status !== 'REJECTED' && p.status !== 'RETRACTED';
const hasUnion = (g: Graph, a: string, b: string) => g.unions.some((u) => (u.aId === a && u.bId === b) || (u.aId === b && u.bId === a));
const hasParentage = (g: Graph, parentId: string, childId: string, kind: ParentageKindT) =>
  g.parentages.some((p) => p.parentId === parentId && p.childId === childId && p.kind === kind);
const issueKey = (i: GraphIssue) => `${i.code}:${[...i.personIds].sort().join(',')}`;

export function planAddRelative(g: Graph, input: AddRelativeInput): PlanResult {
  const { as, of, relativeId: rel } = input;
  const kind = input.kind ?? 'BIOLOGICAL';
  if (!g.persons.has(of)) return { ok: false, error: 'Orang yang dituju tidak ditemukan di keluarga Anda' };
  if (rel === of) return { ok: false, error: 'Tidak bisa menghubungkan orang dengan dirinya sendiri' };
  const birthOrder = input.birthOrder ?? null;
  const parentages: PlannedParentage[] = [];
  const unions: PlannedUnion[] = [];
  let placeholderParentId: string | null = null;

  switch (as) {
    case 'parent': {
      parentages.push({ parentId: rel, childId: of, kind, birthOrder, union: null });
      const other = input.otherParentId;
      if (other) {
        if (!g.parentages.some((p) => p.parentId === other && p.childId === of && live(p))) {
          return { ok: false, error: 'Orang tua pasangan yang dipilih bukan orang tua dari orang ini' };
        }
        if (!hasUnion(g, rel, other)) unions.push({ aId: other, bId: rel, status: input.unionStatus ?? 'UNKNOWN' });
        parentages[0].union = [other, rel];
      }
      break;
    }
    case 'child': {
      parentages.push({ parentId: of, childId: rel, kind, birthOrder, union: null });
      const other = input.otherParentId;
      if (other) {
        if (other === rel) return { ok: false, error: 'Orang tua lain tidak boleh anak itu sendiri' };
        if (!g.persons.has(other)) return { ok: false, error: 'Orang tua lain tidak ditemukan di keluarga Anda' };
        parentages.push({ parentId: other, childId: rel, kind, birthOrder, union: null });
        if (hasUnion(g, of, other)) for (const p of parentages) p.union = [of, other];
      }
      break;
    }
    case 'partner': {
      if (hasUnion(g, of, rel)) return { ok: false, error: 'Keduanya sudah tercatat sebagai pasangan' };
      unions.push({ aId: of, bId: rel, status: input.unionStatus ?? 'ONGOING' });
      break;
    }
    case 'sibling': {
      const parents = g.parentages.filter((p) => p.childId === of && LINEAGE.includes(p.kind) && live(p));
      const shared = input.sharedParentIds?.length ? parents.filter((p) => input.sharedParentIds!.includes(p.parentId)) : parents;
      if (input.sharedParentIds?.length && shared.length !== input.sharedParentIds.length) {
        return { ok: false, error: 'Orang tua bersama yang dipilih bukan orang tua dari orang ini' };
      }
      if (!shared.length) {
        // Siblings are derived from parents: record an unknown parent both share.
        placeholderParentId = PLACEHOLDER_PARENT;
        parentages.push({ parentId: PLACEHOLDER_PARENT, childId: of, kind: 'BIOLOGICAL', birthOrder: null, union: null });
        parentages.push({ parentId: PLACEHOLDER_PARENT, childId: rel, kind: input.kind ?? 'BIOLOGICAL', birthOrder, union: null });
        break;
      }
      const pair = shared.length === 2 && hasUnion(g, shared[0].parentId, shared[1].parentId)
        ? [shared[0].parentId, shared[1].parentId] as [string, string]
        : null;
      for (const p of shared) parentages.push({ parentId: p.parentId, childId: rel, kind: input.kind ?? p.kind, birthOrder, union: pair });
      break;
    }
  }

  for (const p of parentages) {
    if (p.parentId === p.childId) return { ok: false, error: 'Tidak bisa menjadi orang tua dirinya sendiri' };
    if (hasParentage(g, p.parentId, p.childId, p.kind)) return { ok: false, error: 'Hubungan ini sudah tercatat' };
    if (g.persons.has(p.parentId) && g.persons.has(p.childId) && wouldCreateCycle(g, p.parentId, p.childId)) {
      return { ok: false, error: 'Hubungan ini membuat seseorang menjadi leluhurnya sendiri' };
    }
  }

  // Compare invariants before and after: new errors reject, new warnings are reported.
  const before = new Set(checkGraph(g).map(issueKey));
  const after = applyPlan(g, input.relativeId, input.relativeSex ?? 'UNKNOWN', parentages, unions);
  const fresh = checkGraph(after).filter((i) => !before.has(issueKey(i)));
  const error = fresh.find((i) => i.severity === 'error');
  if (error) return { ok: false, error: error.message };
  return { ok: true, plan: { parentages, unions, placeholderParentId, warnings: fresh.filter((i) => i.severity === 'warning') } };
}

function applyPlan(g: Graph, relativeId: string, relativeSex: GPerson['sex'], parentages: PlannedParentage[], unions: PlannedUnion[]): Graph {
  const persons = new Map<string, GPerson>(g.persons);
  for (const id of [relativeId, PLACEHOLDER_PARENT]) {
    if (!persons.has(id) && (id === relativeId || parentages.some((p) => p.parentId === id))) {
      persons.set(id, { id, sex: id === relativeId ? relativeSex : 'UNKNOWN', isPlaceholder: id === PLACEHOLDER_PARENT });
    }
  }
  const newParentages: GParentage[] = parentages.map((p) => ({ parentId: p.parentId, childId: p.childId, kind: p.kind, status: 'PROPOSED', birthOrder: p.birthOrder }));
  const newUnions: GUnion[] = unions.map((u) => ({ aId: u.aId, bId: u.bId, status: u.status }));
  return { persons, parentages: [...g.parentages, ...newParentages], unions: [...g.unions, ...newUnions] };
}

// ─── Changing and removing ─────────────────────────────────────

export interface RelationAuthority {
  /** The actor asserts the relation (directly or through their own tree). */
  actorAsserts: boolean;
  /** The actor decides for one of its ends (account, early-access guardian or steward). */
  actorIsApprover: boolean;
  /** Users other than the actor who assert it. */
  otherAsserters: number;
  isAdmin?: boolean;
}

/**
 * Who may change a relation's details (kind, status, birth order, dates):
 * someone deciding for one of its ends, or the only one asserting it.
 */
export function canEditRelation(a: RelationAuthority): { ok: true } | { ok: false; error: string } {
  if (a.isAdmin || a.actorIsApprover) return { ok: true };
  if (a.actorAsserts && a.otherAsserters === 0) return { ok: true };
  if (a.actorAsserts) return { ok: false, error: 'Hubungan ini juga dicatat orang lain; hanya orang yang bersangkutan atau pengelolanya yang dapat mengubahnya' };
  return { ok: false, error: 'Anda tidak mencatat hubungan ini' };
}

/**
 * Removing a relation from "my" graph: my own assertion is withdrawn; when I
 * decide for one of its ends that also counts as rejecting it (so other
 * people's trees no longer make it confirmed). Others' assertions stay.
 */
export function retractEffect(a: RelationAuthority): { ok: true; withdraw: boolean; reject: boolean } | { ok: false; error: string } {
  if (!a.actorAsserts && !a.actorIsApprover) return { ok: false, error: 'Anda tidak mencatat hubungan ini' };
  return { ok: true, withdraw: a.actorAsserts, reject: a.actorIsApprover };
}

export interface PersonRemoval {
  hasAccount: boolean;
  stewardUserIds: string[];
  actorId: string;
  /** Relations of this person asserted by anyone other than the actor (users or trees). */
  assertedByOthers: number;
  /** Legacy tree circles still mapped to this person. */
  legacyCircles: number;
}

/** A person can be deleted only when nobody but the actor records them. */
export function canDeletePerson(p: PersonRemoval): { ok: true } | { ok: false; error: string } {
  if (p.hasAccount) return { ok: false, error: 'Orang ini memiliki akun dan tidak bisa dihapus; hapus hubungannya saja' };
  if (!p.stewardUserIds.includes(p.actorId)) return { ok: false, error: 'Hanya pengelola data orang ini yang dapat menghapusnya' };
  if (p.stewardUserIds.some((u) => u !== p.actorId) || p.assertedByOthers > 0 || p.legacyCircles > 0) {
    return { ok: false, error: 'Orang ini juga dicatat anggota keluarga lain; hapus hubungannya dari silsilah Anda saja' };
  }
  return { ok: true };
}

// ─── Editor positions (TreeView) ───────────────────────────────

export type Positions = Record<string, { x: number; y: number }>;

/** Keep only finite coordinates of people the user can see; cap the size. */
export function sanitizePositions(input: unknown, visible: ReadonlySet<string>, max = 2000): Positions {
  const out: Positions = {};
  if (!input || typeof input !== 'object') return out;
  for (const [id, v] of Object.entries(input as Record<string, any>)) {
    if (Object.keys(out).length >= max) break;
    if (!visible.has(id) || !v || typeof v !== 'object') continue;
    const x = Number(v.x), y = Number(v.y);
    if (Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < 1e6 && Math.abs(y) < 1e6) out[id] = { x: Math.round(x), y: Math.round(y) };
  }
  return out;
}
