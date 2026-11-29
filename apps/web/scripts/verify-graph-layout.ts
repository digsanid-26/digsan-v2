/**
 * F3-03 — sanity check for the graph layout of family pages.
 * Run (in apps/web):
 *   ../api/node_modules/.bin/ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}' scripts/verify-graph-layout.ts
 */
import { layoutGraph, NODE_GAP_X, type LayoutParentage, type LayoutUnion } from '../src/lib/graphLayout';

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
  check('core: older sibling left of Adi', pos.get('kakak')!.x < pos.get('adi')!.x);
  check('core: younger sibling right of the couple', pos.get('adik')!.x > Math.max(pos.get('adi')!.x, pos.get('sri')!.x));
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

// 5. Empty.
check('empty: no nodes', layoutGraph([], [], [], []).nodes.length === 0);

console.log(failures ? `\n${failures} FAILED` : '\nAll graph layout checks passed');
process.exit(failures ? 1 : 0);
