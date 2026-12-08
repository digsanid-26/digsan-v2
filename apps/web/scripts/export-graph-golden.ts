/**
 * F3-04 — golden output of the web graph layout & branch disclosure, used by the
 * mobile port (`apps/mobile/lib/features/tree/graph/`) to prove both stay identical.
 * Regenerate after changing `graphLayout.ts` / `graphExpand.ts` (in apps/web):
 *   ../api/node_modules/.bin/ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}' scripts/export-graph-golden.ts
 * then run `flutter test test/features/tree/graph` in apps/mobile.
 */
import * as fs from 'fs';
import * as path from 'path';
import { layoutGraph, type LayoutParentage, type LayoutUnion } from '../src/lib/graphLayout';
import { disclose, openBranch, relativesOf, type Branch } from '../src/lib/graphExpand';

interface Scenario { name: string; persons: string[]; parentages: LayoutParentage[]; unions: LayoutUnion[]; roots: string[]; open?: Branch[] }

const bio = (parentId: string, childId: string, birthOrder?: number): LayoutParentage => ({ parentId, childId, kind: 'BIOLOGICAL', birthOrder: birthOrder ?? null });
const f = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/large-family.json'), 'utf8'));
const large = {
  persons: f.persons.map((p: { id: string }) => p.id) as string[],
  parentages: f.parentages.map((p: { parent: string; child: string; order: number | null }) => ({ parentId: p.parent, childId: p.child, kind: 'BIOLOGICAL', birthOrder: p.order })) as LayoutParentage[],
  unions: f.unions.map((u: { a: string; b: string; status?: string }) => ({ aId: u.a, bId: u.b, status: u.status ?? 'ONGOING' })) as LayoutUnion[],
  roots: f.members as string[],
};

const scenarios: Scenario[] = [
  {
    name: 'core',
    persons: ['adi', 'sri', 'ayah', 'ibu', 'mertuaL', 'mertuaP', 'kakak', 'adik', 'citra', 'doni', 'cucu'],
    parentages: [bio('ayah', 'adi', 2), bio('ibu', 'adi', 2), bio('ayah', 'kakak', 1), bio('ibu', 'kakak', 1), bio('ayah', 'adik', 3), bio('ibu', 'adik', 3), bio('mertuaL', 'sri'), bio('mertuaP', 'sri'),
      bio('adi', 'citra'), bio('sri', 'citra'), bio('citra', 'cucu'), bio('doni', 'cucu')],
    unions: [{ aId: 'adi', bId: 'sri', status: 'ONGOING' }, { aId: 'ayah', bId: 'ibu', status: 'ONGOING' }, { aId: 'mertuaL', bId: 'mertuaP', status: 'ONGOING' }, { aId: 'citra', bId: 'doni', status: 'ONGOING' }],
    roots: ['adi', 'sri'],
  },
  {
    name: 'remarriage',
    persons: ['a', 'b', 'c', 'k1', 'k2'],
    parentages: [bio('a', 'k1'), bio('b', 'k1'), bio('a', 'k2'), bio('c', 'k2')],
    unions: [{ aId: 'a', bId: 'b', status: 'DIVORCED' }, { aId: 'a', bId: 'c', status: 'ONGOING' }],
    roots: ['a', 'c'],
  },
  {
    name: 'single parent',
    persons: ['ibu', 'anak', 'angkat'],
    parentages: [bio('ibu', 'anak'), { parentId: 'ibu', childId: 'angkat', kind: 'ADOPTIVE', birthOrder: null }],
    unions: [],
    roots: ['ibu'],
  },
  { name: 'island', persons: ['a', 'b', 'lone'], parentages: [bio('a', 'b')], unions: [], roots: ['a'] },
  {
    // F5-02 — a child whose single recorded parentage names the union hangs from the
    // couple midpoint (exact), not from the one parent (positional fallback).
    name: 'union child',
    persons: ['a', 'b', 'k'],
    parentages: [{ parentId: 'a', childId: 'k', kind: 'BIOLOGICAL', birthOrder: null, unionId: 'u1' }],
    unions: [{ aId: 'a', bId: 'b', status: 'ONGOING', id: 'u1' }],
    roots: ['a', 'b'],
  },
  { name: 'large family', ...large },
  { name: 'large family core', ...large, open: [] },
  { name: 'large family uncles', ...large, open: openBranch([], { personId: 'P5', kind: 'siblings' }) },
  { name: 'large family cousins', ...large, open: openBranch(openBranch([], { personId: 'P5', kind: 'siblings' }), { personId: 'P16', kind: 'children' }) },
];

const out = scenarios.map((s) => {
  let persons = s.persons;
  let parentages = s.parentages;
  let disclosure: object | null = null;
  if (s.open) {
    const d = disclose(s.roots, relativesOf(s.parentages, s.unions), s.open);
    persons = [...d.visible];
    parentages = s.parentages.filter((p) => d.visible.has(p.parentId) && d.visible.has(p.childId));
    disclosure = {
      visible: [...d.visible].sort(),
      revealedBy: Object.fromEntries([...d.revealedBy].sort()),
      branches: d.branches,
      bubbles: d.bubbles,
    };
  }
  const l = layoutGraph(persons.map((id) => ({ id })), parentages, s.unions, s.roots);
  return {
    ...s,
    disclosure,
    layout: {
      nodes: Object.fromEntries(l.nodes.map((n) => [n.id, [n.x, n.y, n.gen]])),
      couples: l.couples,
      children: l.children,
    },
  };
});

const target = path.join(__dirname, '../../mobile/test/fixtures/graph_golden.json');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(out));
console.log(`Wrote ${out.length} scenarios to ${target}`);
