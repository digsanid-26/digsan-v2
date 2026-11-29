/**
 * F3-03 — progressive disclosure on the graph view (pure, no React).
 *
 * Like the legacy page, the family is explored branch by branch instead of
 * drawing everyone at once: a compact core is shown and every visible person
 * offers "bubbles" (hidden parents, siblings, children, partners) that open
 * that branch. Works on the graph, so any depth and any shape (remarriage,
 * step/half siblings) can be explored.
 */
import type { LayoutParentage, LayoutUnion } from './graphLayout';

export type BranchKind = 'parents' | 'siblings' | 'children' | 'partners';
export interface Branch { personId: string; kind: BranchKind }
export interface Bubble { personId: string; kind: BranchKind; count: number }

export const branchKey = (b: Branch) => `${b.personId}:${b.kind}`;

export interface Relatives {
  parents: (id: string) => string[];
  children: (id: string) => string[];
  partners: (id: string) => string[];
  siblings: (id: string) => string[];
}

export function relativesOf(parentages: LayoutParentage[], unions: LayoutUnion[]): Relatives {
  const up = new Map<string, string[]>();
  const down = new Map<string, string[]>();
  const pair = new Map<string, string[]>();
  const push = (m: Map<string, string[]>, k: string, v: string) => { if (!(m.get(k) ?? []).includes(v)) m.set(k, [...(m.get(k) ?? []), v]); };
  for (const p of parentages) { push(up, p.childId, p.parentId); push(down, p.parentId, p.childId); }
  for (const u of unions) if (u.bId) { push(pair, u.aId, u.bId); push(pair, u.bId, u.aId); }
  const parents = (id: string) => up.get(id) ?? [];
  const children = (id: string) => down.get(id) ?? [];
  return {
    parents,
    children,
    partners: (id) => pair.get(id) ?? [],
    siblings: (id) => [...new Set(parents(id).flatMap(children))].filter((s) => s !== id),
  };
}

/** The compact core: the page's partners, their descendants (with the descendants' partners) and their parents. */
export function coreSet(members: string[], rel: Relatives): Set<string> {
  const out = new Set(members);
  const queue = [...members];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const c of rel.children(cur)) if (!out.has(c)) { out.add(c); queue.push(c); }
  }
  for (const d of [...out]) if (!members.includes(d)) for (const p of rel.partners(d)) out.add(p);
  for (const m of members) for (const p of rel.parents(m)) out.add(p);
  return out;
}

/**
 * People a branch reveals. Siblings come with the shared parents (so their lines
 * connect), children with their other parent (so they hang from the couple).
 */
export function branchMembers(b: Branch, rel: Relatives): string[] {
  switch (b.kind) {
    case 'parents': return rel.parents(b.personId);
    case 'partners': return rel.partners(b.personId);
    case 'siblings': return [...rel.parents(b.personId), ...rel.siblings(b.personId)];
    case 'children': {
      const kids = rel.children(b.personId);
      return [...kids, ...kids.flatMap(rel.parents).filter((p) => p !== b.personId)];
    }
  }
}

export interface Disclosure {
  visible: Set<string>;
  /** Person → index of the open branch that revealed it (core = -1). */
  revealedBy: Map<string, number>;
  /** Open branches still anchored on a visible person (closing one closes its sub-branches). */
  branches: Branch[];
  bubbles: Bubble[];
}

export function disclose(members: string[], rel: Relatives, open: Branch[]): Disclosure {
  const visible = coreSet(members, rel);
  const revealedBy = new Map<string, number>([...visible].map((id) => [id, -1]));
  const branches: Branch[] = [];
  for (const b of open) {
    // A branch whose person is no longer visible (its parent branch was closed) closes too.
    if (!visible.has(b.personId) || branches.some((x) => branchKey(x) === branchKey(b))) continue;
    const idx = branches.length;
    branches.push(b);
    for (const id of branchMembers(b, rel)) if (!visible.has(id)) { visible.add(id); revealedBy.set(id, idx); }
  }
  const openKeys = new Set(branches.map(branchKey));
  const bubbles: Bubble[] = [];
  for (const id of visible) {
    for (const kind of ['parents', 'siblings', 'children', 'partners'] as BranchKind[]) {
      if (openKeys.has(`${id}:${kind}`)) continue;
      const hidden = (kind === 'siblings' ? rel.siblings(id) : rel[kind](id)).filter((r) => !visible.has(r));
      if (hidden.length) bubbles.push({ personId: id, kind, count: hidden.length });
    }
  }
  return { visible, revealedBy, branches, bubbles };
}

/** Open a branch (or bring it to the front if already open). */
export function openBranch(open: Branch[], b: Branch): Branch[] {
  return [...open.filter((x) => branchKey(x) !== branchKey(b)), b];
}

export function closeBranch(open: Branch[], b: Branch): Branch[] {
  return open.filter((x) => branchKey(x) !== branchKey(b));
}

export const BRANCH_LABEL: Record<BranchKind, string> = {
  parents: 'Orang tua',
  siblings: 'Saudara',
  children: 'Anak',
  partners: 'Pasangan',
};
