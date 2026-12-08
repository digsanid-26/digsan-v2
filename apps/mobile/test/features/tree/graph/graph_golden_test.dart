import 'dart:convert';
import 'dart:io';

import 'package:digsan_mobile/features/tree/graph/graph_expand.dart';
import 'package:digsan_mobile/features/tree/graph/graph_layout.dart';
import 'package:flutter_test/flutter_test.dart';

/// F3-04 — the Dart port must draw exactly what the web draws. The golden file is
/// produced from the web implementation by `apps/web/scripts/export-graph-golden.ts`.
void main() {
  final scenarios = jsonDecode(File('test/fixtures/graph_golden.json').readAsStringSync()) as List;
  const eps = 1e-6;

  for (final raw in scenarios) {
    final s = raw as Map<String, dynamic>;
    test('matches the web layout: ${s['name']}', () {
      final parentages = [
        for (final p in s['parentages'] as List)
          LayoutParentage(p['parentId'] as String, p['childId'] as String, kind: p['kind'] as String, birthOrder: p['birthOrder'] as int?, unionId: p['unionId'] as String?),
      ];
      final unions = [
        for (final u in s['unions'] as List) LayoutUnion(u['aId'] as String, u['bId'] as String?, status: u['status'] as String? ?? 'ONGOING', id: u['id'] as String?),
      ];
      final roots = (s['roots'] as List).cast<String>();
      var persons = (s['persons'] as List).cast<String>();
      var rels = parentages;

      final open = s['open'] as List?;
      if (open != null) {
        final branches = [for (final b in open) Branch(b['personId'] as String, BranchKind.values.byName(b['kind'] as String))];
        final d = disclose(roots, Relatives(parentages, unions), branches);
        final want = s['disclosure'] as Map<String, dynamic>;
        expect(d.visible.toList()..sort(), (want['visible'] as List).cast<String>());
        expect(d.revealedBy, (want['revealedBy'] as Map).cast<String, int>());
        expect([for (final b in d.branches) b.key], [for (final b in want['branches'] as List) '${b['personId']}:${b['kind']}']);
        expect([for (final b in d.bubbles) '${b.personId}:${b.kind.name}:${b.count}'],
            [for (final b in want['bubbles'] as List) '${b['personId']}:${b['kind']}:${b['count']}']);
        persons = d.visible.toList();
        rels = parentages.where((p) => d.visible.contains(p.parentId) && d.visible.contains(p.childId)).toList();
      }

      final birthDates = {
        for (final e in ((s['birthDates'] as Map?) ?? const {}).entries) e.key as String: e.value as String,
      };
      final l = layoutGraph(persons, rels, unions, roots, birthDates: birthDates);
      final want = s['layout'] as Map<String, dynamic>;
      final wantNodes = want['nodes'] as Map<String, dynamic>;
      expect(l.nodes.length, wantNodes.length);
      for (final n in l.nodes) {
        final w = wantNodes[n.id] as List;
        expect(n.x, closeTo((w[0] as num).toDouble(), eps), reason: 'x of ${n.id}');
        expect(n.y, closeTo((w[1] as num).toDouble(), eps), reason: 'y of ${n.id}');
        expect(n.gen, w[2]);
      }
      final wantCouples = want['couples'] as List;
      expect(l.couples.length, wantCouples.length);
      for (var i = 0; i < l.couples.length; i++) {
        final c = l.couples[i], w = wantCouples[i];
        expect([c.a, c.b, c.ended], [w['a'], w['b'], w['ended']]);
        expect(c.x1, closeTo((w['x1'] as num).toDouble(), eps));
        expect(c.x2, closeTo((w['x2'] as num).toDouble(), eps));
      }
      final wantChildren = want['children'] as List;
      expect(l.children.length, wantChildren.length);
      for (var i = 0; i < l.children.length; i++) {
        final c = l.children[i], w = wantChildren[i];
        expect([c.childId, c.kind], [w['childId'], w['kind']]);
        expect(c.fromX, closeTo((w['fromX'] as num).toDouble(), eps));
        expect(c.toX, closeTo((w['toX'] as num).toDouble(), eps));
      }
    });
  }

  test('empty graph has no nodes', () {
    expect(layoutGraph([], [], [], []).nodes, isEmpty);
  });

  test('a bogus cycle never hangs the layout', () {
    final l = layoutGraph(['x', 'y'], const [LayoutParentage('x', 'y'), LayoutParentage('y', 'x')], const [], ['x']);
    expect(l.nodes.length, 2);
  });

  test('closing a branch closes the branches opened from it', () {
    const parentages = [LayoutParentage('gp', 'p'), LayoutParentage('gp', 'aunt'), LayoutParentage('p', 'me'), LayoutParentage('aunt', 'cousin')];
    final rel = Relatives(parentages, const []);
    var open = openBranch(const [], const Branch('p', BranchKind.siblings));
    open = openBranch(open, const Branch('aunt', BranchKind.children));
    expect(disclose(['me'], rel, open).visible, containsAll(['aunt', 'cousin']));
    final closed = disclose(['me'], rel, closeBranch(open, const Branch('p', BranchKind.siblings)));
    expect(closed.visible.contains('cousin'), isFalse);
    expect(closed.branches, isEmpty);
  });
}
