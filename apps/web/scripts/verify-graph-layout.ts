/**
 * F3-03 — sanity check for the graph layout of family pages.
 * Run (in apps/web):
 *   ../api/node_modules/.bin/ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}' scripts/verify-graph-layout.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import { layoutGraph, NODE_GAP_X, type LayoutParentage, type LayoutUnion } from '../src/lib/graphLayout';
import { closeBranch, disclose, openBranch, relativesOf, type Branch } from '../src/lib/graphExpand';

let failures = 0;
const check = (label: string, ok: boolean, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) failures++;
};
const P = (ids: string[]) => ids.map((id) => ({ id }));
const bio = (parentId: string, childId: string, birthOrder?: number): LayoutParentage => ({ parentId, childId, kind: 'BIOLOGICAL', birthOrder });

function generic(label: string, ids: string[], parentages: LayoutParentage[], unions: LayoutUnion[], roots: string[]) {
  const l = layoutGraph(P(ids), parentages, unions, roots);
  const pos = new Map(l.nodes.map((n) => [n.id, n]));
  check(`${label}: every person placed once`, l.nodes.length === ids.length && new Set(l.nodes.map((n) => n.id)).size === ids.length);
  const rows = new Map<number, number[]>();
  for (const n of l.nodes) rows.set(n.y, [...(rows.get(n.y) ?? []), n.x]);
  const overlap = [...rows.values()].some((xs) => xs.sort((a, b) => a - b).some((x, i) => i > 0 && x - xs[i - 1] < NODE_GAP_X - 0.01));
  check(`${label}: no overlapping cards in a generation`, !overlap);
  const upsideDown = parentages.filter((p) => pos.has(p.parentId) && pos.has(p.childId) && pos.get(p.parentId)!.y >= pos.get(p.childId)!.y);
  check(`${label}: parents above children`, upsideDown.length === 0, upsideDown.map((p) => `${p.parentId}->${p.childId}`).join(','));
  return { l, pos };
}

// 1. Nuclear family + grandparents on both sides + a married child.
{
  const ids = ['adi', 'sri', 'ayah', 'ibu', 'mertuaL', 'mertuaP', 'kakak', 'adik', 'citra', 'doni', 'cucu'];
  const parentages = [bio('ayah', 'adi', 2), bio('ibu', 'adi', 2), bio('ayah', 'kakak', 1), bio('ibu', 'kakak', 1), bio('ayah', 'adik', 3), bio('ibu', 'adik', 3), bio('mertuaL', 'sri'), bio('mertuaP', 'sri'),
    bio('adi', 'citra'), bio('sri', 'citra'), bio('citra', 'cucu'), bio('doni', 'cucu')];
  const unions = [{ aId: 'adi', bId: 'sri' }, { aId: 'ayah', bId: 'ibu' }, { aId: 'mertuaL', bId: 'mertuaP' }, { aId: 'citra', bId: 'doni' }];
  const { l, pos } = generic('core', ids, parentages, unions, ['adi', 'sri']);
  check('core: partners side by side', Math.abs(pos.get('adi')!.x - pos.get('sri')!.x) === NODE_GAP_X);
  check('core: four generations', new Set(l.nodes.map((n) => n.gen)).size === 4);
  check('core: Adi\'s parents sit on Adi\'s side', (pos.get('ayah')!.x + pos.get('ibu')!.x) / 2 < (pos.get('mertuaL')!.x + pos.get('mertuaP')!.x) / 2
    === pos.get('adi')!.x < pos.get('sri')!.x);
  check('core: child hangs from the couple midpoint', l.children.some((c) => c.childId === 'citra' && c.fromX === (pos.get('adi')!.x + pos.get('sri')!.x) / 2));
  check('core: sibling on the same generation', pos.get('kakak')!.gen === pos.get('adi')!.gen);
  // A partner's siblings stay on that partner's side (no lines crossing the couple), eldest outermost.
  check('core: siblings stay on the side of their own partner', [pos.get('kakak')!.x, pos.get('adik')!.x].every((sx) => (sx < pos.get('sri')!.x) === (pos.get('adi')!.x < pos.get('sri')!.x)));
  check('core: older sibling further out than the younger', Math.abs(pos.get('kakak')!.x - pos.get('adi')!.x) > Math.abs(pos.get('adik')!.x - pos.get('adi')!.x));
}

// 2. Remarriage: B – A – C, a child from each union, ended first marriage drawn as ended.
{
  const ids = ['a', 'b', 'c', 'k1', 'k2'];
  const unions = [{ aId: 'a', bId: 'b', status: 'DIVORCED' }, { aId: 'a', bId: 'c', status: 'ONGOING' }];
  const { l, pos } = generic('remarriage', ids, [bio('a', 'k1'), bio('b', 'k1'), bio('a', 'k2'), bio('c', 'k2')], unions, ['a', 'c']);
  const xs = ['b', 'a', 'c'].map((id) => pos.get(id)!.x);
  check('remarriage: A between both partners', (xs[0] < xs[1] && xs[1] < xs[2]) || (xs[0] > xs[1] && xs[1] > xs[2]));
  check('remarriage: first union drawn as ended', l.couples.find((c) => [c.a, c.b].includes('b'))?.ended === true);
  check('remarriage: each child under its own parents', pos.get('k1')!.x !== pos.get('k2')!.x);
}

// 3. Single parent, unknown father, adopted child (non-bio line kept).
{
  const { l } = generic('single parent', ['ibu', 'anak', 'angkat'], [bio('ibu', 'anak'), { parentId: 'ibu', childId: 'angkat', kind: 'ADOPTIVE' }], [], ['ibu']);
  check('single parent: adoptive line kept with its kind', l.children.some((c) => c.childId === 'angkat' && c.kind === 'ADOPTIVE'));
}

// 4. Disconnected person and a bogus cycle never hang the layout.
{
  generic('island', ['a', 'b', 'lone'], [bio('a', 'b')], [], ['a']);
  const l = layoutGraph(P(['x', 'y']), [bio('x', 'y'), bio('y', 'x')], [], ['x']);
  check('cycle: still placed', l.nodes.length === 2);
}

// 5. A real, large family (anonymised production data, 73 people): 16 uncles/aunts,
//    a mother with a second partner, step-children, in-laws with 6 siblings. The
//    direct line must stay straight however wide the side branches get.
{
  const f = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/large-family.json'), 'utf8'));
  const parentages: LayoutParentage[] = f.parentages.map((p: { parent: string; child: string; order: number | null }) => ({ parentId: p.parent, childId: p.child, kind: 'BIOLOGICAL', birthOrder: p.order }));
  const unions: LayoutUnion[] = f.unions.map((u: { a: string; b: string; status?: string }) => ({ aId: u.a, bId: u.b, status: u.status }));
  const { pos } = generic('large family', f.persons.map((p: { id: string }) => p.id), parentages, unions, f.members);
  const mid = (a: string, b: string) => (pos.get(a)!.x + pos.get(b)!.x) / 2;
  const near = (a: number, b: number, slots = 2) => Math.abs(a - b) <= slots * NODE_GAP_X;
  check('large family: own parents above the couple', near(mid('P5', 'P6'), mid('P1', 'P2')), `${mid('P5', 'P6')} vs ${mid('P1', 'P2')}`);
  check('large family: in-laws above the couple', near(mid('P55', 'P56'), mid('P1', 'P2')), `${mid('P55', 'P56')}`);
  check('large family: husband’s parents on his side, wife’s on hers', mid('P5', 'P6') < mid('P55', 'P56'));
  // Three couples compete for the space above the parents here (both sets of
  // grandparents and a second recorded father of the mother), so allow a bit more.
  check('large family: paternal grandparents above the father', near(mid('P10', 'P11'), pos.get('P5')!.x, 2.5), `${mid('P10', 'P11')} vs ${pos.get('P5')!.x}`);
  check('large family: maternal grandparents above the mother', near(mid('P12', 'P13'), pos.get('P6')!.x, 2.5), `${mid('P12', 'P13')} vs ${pos.get('P6')!.x}`);
  check('large family: children under the couple', near(mid('P3', 'P4'), mid('P1', 'P2')));
}

// 6. Branch-by-branch exploration on the same family (legacy-style interaction).
{
  const f = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/large-family.json'), 'utf8'));
  const parentages: LayoutParentage[] = f.parentages.map((p: { parent: string; child: string; order: number | null }) => ({ parentId: p.parent, childId: p.child, kind: 'BIOLOGICAL', birthOrder: p.order }));
  const unions: LayoutUnion[] = f.unions.map((u: { a: string; b: string }) => ({ aId: u.a, bId: u.b }));
  const rel = relativesOf(parentages, unions);
  const bubble = (d: ReturnType<typeof disclose>, id: string, kind: string) => d.bubbles.find((b) => b.personId === id && b.kind === kind)?.count ?? 0;

  const core = disclose(f.members, rel, []);
  const coreIds = ['P1', 'P2', 'P3', 'P4', 'P53', 'P54', 'P5', 'P6', 'P55', 'P56'];
  check('explore: core = couple, children, both sets of parents', core.visible.size === coreIds.length && coreIds.every((id) => core.visible.has(id)), [...core.visible].join(','));
  check('explore: bubble for the husband’s siblings (3 + 2 half)', bubble(core, 'P1', 'siblings') === 5, String(bubble(core, 'P1', 'siblings')));
  check('explore: bubble for the father’s parents and siblings', bubble(core, 'P5', 'parents') === 2 && bubble(core, 'P5', 'siblings') === 7);
  check('explore: no bubble for already visible people', bubble(core, 'P1', 'children') === 0 && bubble(core, 'P1', 'partners') === 0);

  let open: Branch[] = openBranch([], { personId: 'P5', kind: 'siblings' });
  const uncles = disclose(f.members, rel, open);
  check('explore: opening the father’s siblings shows them with the grandparents', ['P10', 'P11', 'P15', 'P16', 'P45'].every((id) => uncles.visible.has(id)) && !uncles.visible.has('P12'));
  check('explore: newly revealed people belong to that branch', uncles.revealedBy.get('P16') === 0 && uncles.revealedBy.get('P1') === -1);
  open = openBranch(open, { personId: 'P16', kind: 'children' });
  const cousins = disclose(f.members, rel, open);
  check('explore: a revealed aunt opens her children (with her partner)', ['P40', 'P44', 'P39'].every((id) => cousins.visible.has(id)) && cousins.revealedBy.get('P40') === 1);
  const l = layoutGraph([...cousins.visible].map((id) => ({ id })), parentages.filter((p) => cousins.visible.has(p.parentId) && cousins.visible.has(p.childId)), unions, f.members);
  check('explore: far fewer people drawn than the whole family', l.nodes.length < 30 && l.nodes.length === cousins.visible.size, String(l.nodes.length));
  const closed = disclose(f.members, rel, closeBranch(open, { personId: 'P5', kind: 'siblings' }));
  check('explore: closing a branch closes the branches opened from it', !closed.visible.has('P16') && !closed.visible.has('P40') && closed.branches.length === 0);
  check('explore: re-opening an open branch brings it to the front', openBranch(open, { personId: 'P5', kind: 'siblings' }).at(-1)!.personId === 'P5');
}

// 7. Empty.
check('empty: no nodes', layoutGraph([], [], [], []).nodes.length === 0);

console.log(failures ? `\n${failures} FAILED` : '\nAll graph layout checks passed');
process.exit(failures ? 1 : 0);
