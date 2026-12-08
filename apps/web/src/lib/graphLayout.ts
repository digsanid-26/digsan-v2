/**
 * F3-03 — layout of a family page drawn from the canonical graph (pure, no React).
 *
 * Nodes are Persons (by id). Generations come from the graph itself (parent
 * above child, partners side by side), so the drawing never depends on legacy
 * layout keys like `parent-0` or `self-simbah-P`.
 */

export interface LayoutPerson { id: string; birthDate?: string | null }
export interface LayoutParentage { parentId: string; childId: string; kind: string; birthOrder?: number | null; unionId?: string | null }
export interface LayoutUnion { aId: string; bId: string | null; status?: string; id?: string }

export interface PlacedNode { id: string; x: number; y: number; gen: number }
export interface CoupleLine { a: string; b: string; x1: number; x2: number; y: number; ended: boolean }
export interface ChildLine { childId: string; fromX: number; fromY: number; toX: number; toY: number; kind: string }

export interface GraphLayout {
  nodes: PlacedNode[];
  couples: CoupleLine[];
  children: ChildLine[];
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
}

export const NODE_GAP_X = 150;
export const CLUSTER_GAP_X = 60;
export const GEN_GAP_Y = 190;
const ENDED = new Set(['DIVORCED', 'ANNULLED', 'SEPARATED']);

/** Generation of every reachable person relative to the roots (0); BFS so the nearest path wins. */
export function assignGenerations(ids: string[], parentages: LayoutParentage[], unions: LayoutUnion[], roots: string[]): Map<string, number> {
  const known = new Set(ids);
  const adj = new Map<string, { to: string; d: number }[]>();
  const add = (a: string, b: string, d: number) => {
    if (!known.has(a) || !known.has(b) || a === b) return;
    adj.set(a, [...(adj.get(a) ?? []), { to: b, d }]);
  };
  for (const p of parentages) { add(p.parentId, p.childId, 1); add(p.childId, p.parentId, -1); }
  for (const u of unions) if (u.bId) { add(u.aId, u.bId, 0); add(u.bId, u.aId, 0); }

  const gen = new Map<string, number>();
  const seed = (start: string[], base: number) => {
    const queue = start.filter((r) => known.has(r) && !gen.has(r));
    for (const r of queue) gen.set(r, base);
    for (let i = 0; i < queue.length; i++) {
      const cur = queue[i];
      for (const { to, d } of adj.get(cur) ?? []) {
        if (gen.has(to)) continue;
        gen.set(to, gen.get(cur)! + d);
        queue.push(to);
      }
    }
  };
  seed(roots, 0);
  // Anything not connected to the roots still gets drawn (own island, generation 0).
  for (const id of ids) if (!gen.has(id)) seed([id], 0);
  return gen;
}

/** Partners in the same generation form a cluster, ordered as a chain (B – A – C for a remarriage). */
function clustersOf(members: string[], unions: LayoutUnion[]): string[][] {
  const inGen = new Set(members);
  const partners = new Map<string, string[]>();
  for (const u of unions) {
    if (!u.bId || !inGen.has(u.aId) || !inGen.has(u.bId)) continue;
    partners.set(u.aId, [...(partners.get(u.aId) ?? []), u.bId]);
    partners.set(u.bId, [...(partners.get(u.bId) ?? []), u.aId]);
  }
  const seen = new Set<string>();
  const out: string[][] = [];
  for (const m of members) {
    if (seen.has(m)) continue;
    const comp: string[] = [];
    const stack = [m];
    seen.add(m);
    while (stack.length) {
      const cur = stack.pop()!;
      comp.push(cur);
      for (const p of partners.get(cur) ?? []) if (!seen.has(p)) { seen.add(p); stack.push(p); }
    }
    // Chain order: start from an end (one partner) and walk; the hub of a star ends up in the middle.
    const deg = (id: string) => (partners.get(id) ?? []).filter((p) => comp.includes(p)).length;
    if (comp.length > 2) {
      const hub = [...comp].sort((a, b) => deg(b) - deg(a))[0];
      const rest = comp.filter((c) => c !== hub);
      const half = Math.ceil(rest.length / 2);
      out.push([...rest.slice(0, half), hub, ...rest.slice(half)]);
    } else {
      out.push(comp);
    }
  }
  return out;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Place clusters left to right near their desired x without overlaps, then
 * shift so the clusters anchored to already-placed relatives stay on target
 * (unanchored ones must never drag the row away from them).
 */
function packRow(clusters: { ids: string[]; want: number; anchored: boolean }[], tieBreak?: (ids: string[]) => number): Map<string, number> {
  const widthOf = (c: { ids: string[] }) => (c.ids.length - 1) * NODE_GAP_X;
  const sorted = [...clusters].sort((a, b) => a.want - b.want || (tieBreak ? tieBreak(a.ids) - tieBreak(b.ids) : 0));
  const lefts: number[] = [];
  let right = -Infinity;
  for (const c of sorted) {
    const left = Math.max(c.want - widthOf(c) / 2, right + NODE_GAP_X + CLUSTER_GAP_X);
    lefts.push(left);
    right = left + widthOf(c);
  }
  const drivers = sorted.map((c, i) => ({ c, i })).filter(({ c }) => c.anchored);
  const ref = drivers.length ? drivers : sorted.map((c, i) => ({ c, i }));
  const shift = mean(ref.map(({ c, i }) => c.want - (lefts[i] + widthOf(c) / 2)));
  const out = new Map<string, number>();
  sorted.forEach((c, i) => c.ids.forEach((id, j) => out.set(id, lefts[i] + shift + j * NODE_GAP_X)));
  return out;
}

export function layoutGraph(persons: LayoutPerson[], parentages: LayoutParentage[], unions: LayoutUnion[], roots: string[]): GraphLayout {
  const ids = [...new Set(persons.map((p) => p.id))];
  const known = new Set(ids);
  const rels = parentages.filter((p) => known.has(p.parentId) && known.has(p.childId) && p.parentId !== p.childId);
  const gen = assignGenerations(ids, rels, unions, roots);
  const gens = [...new Set(gen.values())].sort((a, b) => a - b);
  const byGen = new Map<number, string[]>(gens.map((g) => [g, ids.filter((id) => gen.get(id) === g)]));
  const parentsOf = (id: string) => rels.filter((p) => p.childId === id).map((p) => p.parentId);
  const childrenOf = (id: string) => rels.filter((p) => p.parentId === id).map((p) => p.childId);

  // F5-11 — sibling order within a parent group: explicit birthOrder first, then
  // birthDate, then id for stability. Ranks tie-break equal `want`s in packRow, so
  // children of a couple (and of different unions sharing a parent) line up eldest
  // left, youngest right regardless of input order.
  const bdOf = new Map(persons.map((p) => [p.id, p.birthDate ?? null]));
  const sibRank = new Map<string, number>();
  {
    const groups = new Map<string, string[]>();
    for (const id of ids) {
      const key = parentsOf(id).sort().join('+');
      if (!key) continue;
      groups.set(key, [...(groups.get(key) ?? []), id]);
    }
    const rankKey = (id: string): [number, number, string] => {
      const bo = rels.filter((p) => p.childId === id).map((p) => p.birthOrder).find((v) => v !== null && v !== undefined);
      const bd = bdOf.get(id);
      const t = bd ? Date.parse(bd) : Number.NaN;
      return [bo ?? Number.MAX_SAFE_INTEGER, Number.isNaN(t) ? Number.MAX_SAFE_INTEGER : t, id];
    };
    for (const g of groups.values()) {
      const sortedSibs = [...g].sort((a, b) => {
        const ka = rankKey(a), kb = rankKey(b);
        return ka[0] - kb[0] || ka[1] - kb[1] || (ka[2] < kb[2] ? -1 : ka[2] > kb[2] ? 1 : 0);
      });
      sortedSibs.forEach((id, i) => sibRank.set(id, i));
    }
  }
  const rankOfCluster = (cids: string[]) => Math.min(...cids.map((id) => sibRank.get(id) ?? Number.MAX_SAFE_INTEGER));

  const x = new Map<string, number>();
  const spine = new Set<string>(roots);
  const shareParent = (a: string, b: string) => a !== b && parentsOf(a).some((p) => parentsOf(b).includes(p));
  const birth = (id: string) => rels.find((p) => p.childId === id && p.birthOrder !== null && p.birthOrder !== undefined)?.birthOrder ?? null;

  /**
   * Lay out one generation. `anchorOf` gives a cluster's desired x from relatives
   * already placed (null = none). Clusters without an anchor sit beside a sibling
   * that has one (older left, younger right); the rest go to the far right.
   */
  const placeRow = (members: string[], anchorOf: (ids: string[]) => number | null, sideOf?: (sibling: string, siblingWant: number) => -1 | 1 | null) => {
    const cls = clustersOf(members, unions).map((ids) => {
      const want = anchorOf(ids);
      return { ids, want: want ?? Number.NaN, anchored: want !== null };
    });
    const anchored = cls.filter((c) => c.anchored);
    for (const c of anchored) for (const id of c.ids) spine.add(id);
    cls.forEach((c, idx) => {
      if (c.anchored) return;
      for (const a of anchored) {
        for (const id of c.ids) {
          const sib = a.ids.find((aid) => shareParent(id, aid));
          if (!sib) continue;
          const bo = birth(id), bs = birth(sib);
          const side = sideOf?.(sib, a.want) ?? (bo !== null && bs !== null && bo < bs ? -1 : 1);
          // Keep birth order within a side: eldest furthest left, youngest furthest right.
          c.want = a.want + side * (0.5 + 0.001 * (side < 0 ? (bs ?? 0) - (bo ?? 0) : (bo ?? idx)));
          return;
        }
      }
      c.want = 10_000 + idx;
    });
    for (const [id, v] of packRow(cls, rankOfCluster)) x.set(id, v);
  };
  const anchoredOn = (related: (id: string) => string[]) => (ids: string[]) => {
    const anchors = ids.flatMap(related).filter((r) => x.has(r)).map((r) => x.get(r)!);
    return anchors.length ? mean(anchors) : null;
  };

  // 1. The page's own people (roots) in the middle.
  const row0 = byGen.get(0) ?? [];
  const rootCluster = clustersOf(row0, unions).filter((c) => c.some((r) => roots.includes(r))).flat();
  placeRow(rootCluster, () => 0);
  const fixedRoots = new Map(rootCluster.map((id) => [id, x.get(id)!]));
  const rootCentre = mean([...fixedRoots.values()]);
  // A partner's siblings stay on that partner's side of the couple (no crossing lines).
  const sideOfRoot = (r: string): -1 | 1 | null =>
    rootCluster.length < 2 ? null : (fixedRoots.get(r)! < rootCentre ? -1 : 1);

  // 2. Ancestors above their (already placed) children. Their siblings go to the
  //    outer side (husband's family left, wife's right), so both partners'
  //    parents stay right above the couple however large the families are.
  const outward = (_sib: string, want: number): -1 | 1 | null => (Math.abs(want - rootCentre) < 1 ? null : want < rootCentre ? -1 : 1);
  // Ancestors line up over their descendant on the direct line, not over the
  // average of all their children (a big sibling group would pull them away).
  const lineageAnchor = (ids: string[]) => {
    const kids = ids.flatMap(childrenOf).filter((k) => x.has(k));
    const direct = kids.filter((k) => spine.has(k));
    const use = direct.length ? direct : kids;
    return use.length ? mean(use.map((k) => x.get(k)!)) : null;
  };
  for (const g of gens.filter((g) => g < 0).reverse()) placeRow(byGen.get(g) ?? [], lineageAnchor, outward);

  // 3. The rest of the roots' generation: the roots' siblings beside them,
  //    cousins under their own parents.
  if (row0.length > rootCluster.length) {
    placeRow(
      row0,
      (ids) => {
        if (ids.some((id) => fixedRoots.has(id))) return rootCentre;
        if (ids.some((id) => rootCluster.some((r) => shareParent(id, r)))) return null;
        return anchoredOn(parentsOf)(ids);
      },
      (sib) => (fixedRoots.has(sib) ? sideOfRoot(sib) : null),
    );
    const d = mean(rootCluster.map((r) => fixedRoots.get(r)! - x.get(r)!));
    for (const id of row0) x.set(id, x.get(id)! + d);
  }

  // 4. Descendants under their parents.
  for (const g of gens.filter((g) => g > 0)) placeRow(byGen.get(g) ?? [], anchoredOn(parentsOf));

  const nodes: PlacedNode[] = ids.map((id) => ({ id, x: x.get(id) ?? 0, y: (gen.get(id) ?? 0) * GEN_GAP_Y, gen: gen.get(id) ?? 0 }));
  const pos = new Map(nodes.map((n) => [n.id, n]));

  const couples: CoupleLine[] = [];
  for (const u of unions) {
    const a = u.bId ? pos.get(u.aId) : undefined;
    const b = u.bId ? pos.get(u.bId) : undefined;
    if (!a || !b || a.gen !== b.gen) continue;
    couples.push({ a: a.id, b: b.id, x1: Math.min(a.x, b.x), x2: Math.max(a.x, b.x), y: a.y, ended: ENDED.has(u.status ?? '') });
  }

  // A child hangs from the midpoint of the union it belongs to (F5-02 — exact
  // when the parentage names its union), or of its two parents when they are a
  // couple, else from its one parent.
  const unionById = new Map(unions.filter((u) => u.id && u.bId).map((u) => [u.id!, u]));
  const children: ChildLine[] = [];
  for (const c of ids) {
    const child = pos.get(c)!;
    const ps = rels.filter((p) => p.childId === c && pos.get(p.parentId)!.gen < child.gen);
    const done = new Set<string>();
    for (const p of ps) {
      if (done.has(p.parentId)) continue;
      const parent = pos.get(p.parentId)!;
      let partner: { parentId: string } | undefined;
      const exact = p.unionId ? unionById.get(p.unionId) : undefined;
      if (exact?.bId) {
        const otherEnd = exact.aId === p.parentId ? exact.bId : exact.aId;
        if (otherEnd && otherEnd !== p.parentId && !done.has(otherEnd) && pos.get(otherEnd) && pos.get(otherEnd)!.gen < child.gen) {
          partner = { parentId: otherEnd };
        }
      }
      if (!partner) {
        partner = ps.find((q) => q.parentId !== p.parentId && !done.has(q.parentId)
          && couples.some((cl) => (cl.a === p.parentId && cl.b === q.parentId) || (cl.b === p.parentId && cl.a === q.parentId)));
      }
      const fromX = partner ? (parent.x + pos.get(partner.parentId)!.x) / 2 : parent.x;
      done.add(p.parentId);
      if (partner) done.add(partner.parentId);
      children.push({ childId: c, fromX, fromY: parent.y, toX: child.x, toY: child.y, kind: p.kind });
    }
  }

  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  return {
    nodes, couples, children,
    bounds: nodes.length
      ? { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
      : { minX: 0, maxX: 0, minY: 0, maxY: 0 },
  };
}
