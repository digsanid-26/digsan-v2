/// F3-04 — layout of the family graph (pure, no Flutter). A Dart port of
/// `apps/web/src/lib/graphLayout.ts` (F3-03); keep both in sync.
///
/// Nodes are Persons (by id). Generations come from the graph itself (parent
/// above child, partners side by side), never from legacy layout keys.
library;

import 'dart:math' as math;

class LayoutParentage {
  final String parentId;
  final String childId;
  final String kind;
  final int? birthOrder;
  final String? unionId;
  const LayoutParentage(this.parentId, this.childId, {this.kind = 'BIOLOGICAL', this.birthOrder, this.unionId});
}

class LayoutUnion {
  final String aId;
  final String? bId;
  final String status;
  final String? id;
  const LayoutUnion(this.aId, this.bId, {this.status = 'ONGOING', this.id});
}

class PlacedNode {
  final String id;
  final double x;
  final double y;
  final int gen;
  const PlacedNode(this.id, this.x, this.y, this.gen);
}

class CoupleLine {
  final String a;
  final String b;
  final double x1;
  final double x2;
  final double y;
  final bool ended;
  const CoupleLine(this.a, this.b, this.x1, this.x2, this.y, this.ended);
}

class ChildLine {
  final String childId;
  final String parentId;
  final double fromX;
  final double fromY;
  final double toX;
  final double toY;
  final String kind;
  const ChildLine(this.childId, this.parentId, this.fromX, this.fromY, this.toX, this.toY, this.kind);
}

class Bounds {
  final double minX, maxX, minY, maxY;
  const Bounds(this.minX, this.maxX, this.minY, this.maxY);
}

class GraphLayout {
  final List<PlacedNode> nodes;
  final List<CoupleLine> couples;
  final List<ChildLine> children;
  final Bounds bounds;
  const GraphLayout(this.nodes, this.couples, this.children, this.bounds);
}

const double nodeGapX = 150;
const double clusterGapX = 60;
const double genGapY = 190;
const _ended = {'DIVORCED', 'ANNULLED', 'SEPARATED'};

/// Generation of every reachable person relative to the roots (0); BFS so the nearest path wins.
Map<String, int> assignGenerations(List<String> ids, List<LayoutParentage> parentages, List<LayoutUnion> unions, List<String> roots) {
  final known = ids.toSet();
  final adj = <String, List<(String, int)>>{};
  void add(String a, String b, int d) {
    if (!known.contains(a) || !known.contains(b) || a == b) return;
    (adj[a] ??= []).add((b, d));
  }

  for (final p in parentages) {
    add(p.parentId, p.childId, 1);
    add(p.childId, p.parentId, -1);
  }
  for (final u in unions) {
    if (u.bId != null) {
      add(u.aId, u.bId!, 0);
      add(u.bId!, u.aId, 0);
    }
  }

  final gen = <String, int>{};
  void seed(List<String> start, int base) {
    final queue = start.where((r) => known.contains(r) && !gen.containsKey(r)).toList();
    for (final r in queue) {
      gen[r] = base;
    }
    for (var i = 0; i < queue.length; i++) {
      final cur = queue[i];
      for (final (to, d) in adj[cur] ?? const <(String, int)>[]) {
        if (gen.containsKey(to)) continue;
        gen[to] = gen[cur]! + d;
        queue.add(to);
      }
    }
  }

  seed(roots, 0);
  // Anything not connected to the roots still gets drawn (own island, generation 0).
  for (final id in ids) {
    if (!gen.containsKey(id)) seed([id], 0);
  }
  return gen;
}

/// Partners in the same generation form a cluster, ordered as a chain (B – A – C for a remarriage).
List<List<String>> _clustersOf(List<String> members, List<LayoutUnion> unions) {
  final inGen = members.toSet();
  final partners = <String, List<String>>{};
  for (final u in unions) {
    final b = u.bId;
    if (b == null || !inGen.contains(u.aId) || !inGen.contains(b)) continue;
    (partners[u.aId] ??= []).add(b);
    (partners[b] ??= []).add(u.aId);
  }
  final seen = <String>{};
  final out = <List<String>>[];
  for (final m in members) {
    if (seen.contains(m)) continue;
    final comp = <String>[];
    final stack = [m];
    seen.add(m);
    while (stack.isNotEmpty) {
      final cur = stack.removeLast();
      comp.add(cur);
      for (final p in partners[cur] ?? const <String>[]) {
        if (seen.add(p)) stack.add(p);
      }
    }
    // Chain order: start from an end (one partner) and walk; the hub of a star ends up in the middle.
    int deg(String id) => (partners[id] ?? const <String>[]).where(comp.contains).length;
    if (comp.length > 2) {
      final sorted = [...comp];
      _stableSort(sorted, (a, b) => deg(b) - deg(a));
      final hub = sorted.first;
      final rest = comp.where((c) => c != hub).toList();
      final half = (rest.length / 2).ceil();
      out.add([...rest.sublist(0, half), hub, ...rest.sublist(half)]);
    } else {
      out.add(comp);
    }
  }
  return out;
}

/// `List.sort` is not stable in Dart; the web version relies on a stable sort.
void _stableSort<T>(List<T> list, int Function(T a, T b) compare) {
  final indexed = [for (var i = 0; i < list.length; i++) (i, list[i])];
  indexed.sort((a, b) {
    final c = compare(a.$2, b.$2);
    return c != 0 ? c : a.$1 - b.$1;
  });
  for (var i = 0; i < list.length; i++) {
    list[i] = indexed[i].$2;
  }
}

double _mean(Iterable<double> xs) => xs.reduce((a, b) => a + b) / xs.length;

class _Cluster {
  final List<String> ids;
  double want;
  final bool anchored;
  _Cluster(this.ids, this.want, this.anchored);
  double get width => (ids.length - 1) * nodeGapX;
}

/// Place clusters left to right near their desired x without overlaps, then
/// shift so the clusters anchored to already-placed relatives stay on target
/// (unanchored ones must never drag the row away from them).
Map<String, double> _packRow(List<_Cluster> clusters, [double Function(List<String>)? tieBreak]) {
  final sorted = [...clusters];
  _stableSort(sorted, (a, b) {
    final w = a.want.compareTo(b.want);
    if (w != 0) return w;
    if (tieBreak == null) return 0;
    return tieBreak(a.ids).compareTo(tieBreak(b.ids));
  });
  final lefts = <double>[];
  var right = double.negativeInfinity;
  for (final c in sorted) {
    final left = math.max(c.want - c.width / 2, right + nodeGapX + clusterGapX);
    lefts.add(left);
    right = left + c.width;
  }
  final all = [for (var i = 0; i < sorted.length; i++) i];
  final drivers = all.where((i) => sorted[i].anchored).toList();
  final ref = drivers.isNotEmpty ? drivers : all;
  final shift = ref.isEmpty ? 0.0 : _mean(ref.map((i) => sorted[i].want - (lefts[i] + sorted[i].width / 2)));
  final out = <String, double>{};
  for (var i = 0; i < sorted.length; i++) {
    for (var j = 0; j < sorted[i].ids.length; j++) {
      out[sorted[i].ids[j]] = lefts[i] + shift + j * nodeGapX;
    }
  }
  return out;
}

GraphLayout layoutGraph(List<String> personIds, List<LayoutParentage> parentages, List<LayoutUnion> unions, List<String> roots, {Map<String, String?> birthDates = const {}}) {
  final ids = personIds.toSet().toList();
  final known = ids.toSet();
  final rels = parentages.where((p) => known.contains(p.parentId) && known.contains(p.childId) && p.parentId != p.childId).toList();
  final gen = assignGenerations(ids, rels, unions, roots);
  final gens = gen.values.toSet().toList()..sort();
  final byGen = {for (final g in gens) g: ids.where((id) => gen[id] == g).toList()};
  List<String> parentsOf(String id) => [for (final p in rels) if (p.childId == id) p.parentId];
  List<String> childrenOf(String id) => [for (final p in rels) if (p.parentId == id) p.childId];

  // F5-11 — sibling order within a parent group: explicit birthOrder first, then
  // birthDate, then id for stability (mirror of graphLayout.ts; keep in sync).
  final sibRank = <String, double>{};
  {
    final groups = <String, List<String>>{};
    for (final id in ids) {
      final ps = parentsOf(id)..sort();
      final key = ps.join('+');
      if (key.isEmpty) continue;
      groups.putIfAbsent(key, () => []).add(id);
    }
    const big = 9007199254740991.0; // 2^53-1, matching Number.MAX_SAFE_INTEGER
    List<dynamic> rankKey(String id) {
      int? bo;
      for (final p in rels) {
        if (p.childId == id && p.birthOrder != null) { bo = p.birthOrder; break; }
      }
      final bd = birthDates[id];
      final t = bd == null ? null : DateTime.tryParse(bd)?.millisecondsSinceEpoch;
      return [(bo ?? big).toDouble(), (t ?? big).toDouble(), id];
    }
    for (final g in groups.values) {
      final sortedSibs = [...g];
      sortedSibs.sort((a, b) {
        final ka = rankKey(a), kb = rankKey(b);
        final c0 = (ka[0] as double).compareTo(kb[0] as double);
        if (c0 != 0) return c0;
        final c1 = (ka[1] as double).compareTo(kb[1] as double);
        if (c1 != 0) return c1;
        return (ka[2] as String).compareTo(kb[2] as String);
      });
      for (var i = 0; i < sortedSibs.length; i++) {
        sibRank[sortedSibs[i]] = i.toDouble();
      }
    }
  }
  double rankOfCluster(List<String> cids) =>
      cids.map((id) => sibRank[id] ?? 9007199254740991.0).reduce(math.min);

  final x = <String, double>{};
  final spine = <String>{...roots};
  bool shareParent(String a, String b) => a != b && parentsOf(a).any(parentsOf(b).contains);
  int? birth(String id) {
    for (final p in rels) {
      if (p.childId == id && p.birthOrder != null) return p.birthOrder;
    }
    return null;
  }

  /// Lay out one generation. `anchorOf` gives a cluster's desired x from relatives
  /// already placed (null = none). Clusters without an anchor sit beside a sibling
  /// that has one (older left, younger right); the rest go to the far right.
  void placeRow(List<String> members, double? Function(List<String>) anchorOf, [int? Function(String sibling, double siblingWant)? sideOf]) {
    final cls = _clustersOf(members, unions).map((ids) {
      final want = anchorOf(ids);
      return _Cluster(ids, want ?? double.nan, want != null);
    }).toList();
    final anchored = cls.where((c) => c.anchored).toList();
    for (final c in anchored) {
      spine.addAll(c.ids);
    }
    for (var idx = 0; idx < cls.length; idx++) {
      final c = cls[idx];
      if (c.anchored) continue;
      var placed = false;
      for (final a in anchored) {
        for (final id in c.ids) {
          final sib = a.ids.where((aid) => shareParent(id, aid)).firstOrNull;
          if (sib == null) continue;
          final bo = birth(id), bs = birth(sib);
          final side = sideOf?.call(sib, a.want) ?? (bo != null && bs != null && bo < bs ? -1 : 1);
          // Keep birth order within a side: eldest furthest left, youngest furthest right.
          c.want = a.want + side * (0.5 + 0.001 * (side < 0 ? (bs ?? 0) - (bo ?? 0) : (bo ?? idx)));
          placed = true;
          break;
        }
        if (placed) break;
      }
      if (!placed) c.want = 10000.0 + idx;
    }
    x.addAll(_packRow(cls, rankOfCluster));
  }

  double? Function(List<String>) anchoredOn(List<String> Function(String) related) => (ids) {
        final anchors = ids.expand(related).where(x.containsKey).map((r) => x[r]!).toList();
        return anchors.isEmpty ? null : _mean(anchors);
      };

  // 1. The page's own people (roots) in the middle.
  final row0 = byGen[0] ?? const <String>[];
  final rootCluster = _clustersOf(row0, unions).where((c) => c.any(roots.contains)).expand((c) => c).toList();
  placeRow(rootCluster, (_) => 0);
  final fixedRoots = {for (final id in rootCluster) id: x[id]!};
  final rootCentre = fixedRoots.isEmpty ? 0.0 : _mean(fixedRoots.values);
  // A partner's siblings stay on that partner's side of the couple (no crossing lines).
  int? sideOfRoot(String r) => rootCluster.length < 2 ? null : (fixedRoots[r]! < rootCentre ? -1 : 1);

  // 2. Ancestors above their (already placed) children; their siblings go to the
  //    outer side (husband's family left, wife's right).
  int? outward(String _, double want) => (want - rootCentre).abs() < 1 ? null : (want < rootCentre ? -1 : 1);
  // Ancestors line up over their descendant on the direct line, not over the
  // average of all their children.
  double? lineageAnchor(List<String> ids) {
    final kids = ids.expand(childrenOf).where(x.containsKey).toList();
    final direct = kids.where(spine.contains).toList();
    final use = direct.isNotEmpty ? direct : kids;
    return use.isEmpty ? null : _mean(use.map((k) => x[k]!));
  }

  for (final g in gens.where((g) => g < 0).toList().reversed) {
    placeRow(byGen[g] ?? const [], lineageAnchor, outward);
  }

  // 3. The rest of the roots' generation: the roots' siblings beside them,
  //    cousins under their own parents.
  if (row0.length > rootCluster.length) {
    placeRow(
      row0,
      (ids) {
        if (ids.any(fixedRoots.containsKey)) return rootCentre;
        if (ids.any((id) => rootCluster.any((r) => shareParent(id, r)))) return null;
        return anchoredOn(parentsOf)(ids);
      },
      (sib, _) => fixedRoots.containsKey(sib) ? sideOfRoot(sib) : null,
    );
    if (rootCluster.isNotEmpty) {
      final d = _mean(rootCluster.map((r) => fixedRoots[r]! - x[r]!));
      for (final id in row0) {
        x[id] = x[id]! + d;
      }
    }
  }

  // 4. Descendants under their parents.
  for (final g in gens.where((g) => g > 0)) {
    placeRow(byGen[g] ?? const [], anchoredOn(parentsOf));
  }

  final nodes = [for (final id in ids) PlacedNode(id, x[id] ?? 0, (gen[id] ?? 0) * genGapY, gen[id] ?? 0)];
  final pos = {for (final n in nodes) n.id: n};

  final couples = <CoupleLine>[];
  for (final u in unions) {
    final a = u.bId != null ? pos[u.aId] : null;
    final b = u.bId != null ? pos[u.bId] : null;
    if (a == null || b == null || a.gen != b.gen) continue;
    couples.add(CoupleLine(a.id, b.id, math.min(a.x, b.x), math.max(a.x, b.x), a.y, _ended.contains(u.status)));
  }
  bool isCouple(String p, String q) => couples.any((cl) => (cl.a == p && cl.b == q) || (cl.b == p && cl.a == q));

  // A child hangs from the midpoint of the union it belongs to (F5-02 — exact
  // when the parentage names its union), or of its two parents when they are a
  // couple, else from its one parent.
  final unionById = <String, LayoutUnion>{for (final u in unions.where((u) => u.id != null && u.bId != null)) u.id!: u};
  final children = <ChildLine>[];
  for (final c in ids) {
    final child = pos[c]!;
    final ps = rels.where((p) => p.childId == c && pos[p.parentId]!.gen < child.gen).toList();
    final done = <String>{};
    for (final p in ps) {
      if (done.contains(p.parentId)) continue;
      final parent = pos[p.parentId]!;
      LayoutParentage? partner;
      final exact = p.unionId != null ? unionById[p.unionId] : null;
      if (exact != null && exact.bId != null) {
        final otherEnd = exact.aId == p.parentId ? exact.bId! : exact.aId;
        if (otherEnd != p.parentId && !done.contains(otherEnd) && pos[otherEnd] != null && pos[otherEnd]!.gen < child.gen) {
          partner = ps.where((q) => q.parentId == otherEnd).firstOrNull ?? LayoutParentage(otherEnd, c);
        }
      }
      partner ??= ps.where((q) => q.parentId != p.parentId && !done.contains(q.parentId) && isCouple(p.parentId, q.parentId)).firstOrNull;
      final fromX = partner != null ? (parent.x + pos[partner.parentId]!.x) / 2 : parent.x;
      done.add(p.parentId);
      if (partner != null) done.add(partner.parentId);
      children.add(ChildLine(c, p.parentId, fromX, parent.y, child.x, child.y, p.kind));
    }
  }

  if (nodes.isEmpty) return GraphLayout(nodes, couples, children, const Bounds(0, 0, 0, 0));
  final xs = nodes.map((n) => n.x);
  final ys = nodes.map((n) => n.y);
  return GraphLayout(nodes, couples, children, Bounds(xs.reduce(math.min), xs.reduce(math.max), ys.reduce(math.min), ys.reduce(math.max)));
}
