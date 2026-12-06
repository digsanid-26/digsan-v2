/// F3-04 — progressive disclosure on the graph (pure, no Flutter). A Dart port
/// of `apps/web/src/lib/graphExpand.ts` (F3-03); keep both in sync.
///
/// The family is explored branch by branch instead of drawing everyone at once:
/// a compact core is shown and every visible person offers "bubbles" (hidden
/// parents, siblings, children, partners) that open that branch.
library;

import 'graph_layout.dart';

enum BranchKind { parents, siblings, children, partners }

const branchLabel = {
  BranchKind.parents: 'Orang tua',
  BranchKind.siblings: 'Saudara',
  BranchKind.children: 'Anak',
  BranchKind.partners: 'Pasangan',
};

class Branch {
  final String personId;
  final BranchKind kind;
  const Branch(this.personId, this.kind);

  String get key => '$personId:${kind.name}';

  @override
  bool operator ==(Object other) => other is Branch && other.key == key;

  @override
  int get hashCode => key.hashCode;
}

class Bubble {
  final String personId;
  final BranchKind kind;
  final int count;
  const Bubble(this.personId, this.kind, this.count);
}

class Relatives {
  final Map<String, List<String>> _up = {};
  final Map<String, List<String>> _down = {};
  final Map<String, List<String>> _pair = {};

  Relatives(List<LayoutParentage> parentages, List<LayoutUnion> unions) {
    void push(Map<String, List<String>> m, String k, String v) {
      final l = m[k] ??= [];
      if (!l.contains(v)) l.add(v);
    }

    for (final p in parentages) {
      push(_up, p.childId, p.parentId);
      push(_down, p.parentId, p.childId);
    }
    for (final u in unions) {
      if (u.bId == null) continue;
      push(_pair, u.aId, u.bId!);
      push(_pair, u.bId!, u.aId);
    }
  }

  List<String> parents(String id) => _up[id] ?? const [];
  List<String> children(String id) => _down[id] ?? const [];
  List<String> partners(String id) => _pair[id] ?? const [];
  List<String> siblings(String id) => parents(id).expand(children).toSet().where((s) => s != id).toList();

  List<String> of(BranchKind kind, String id) => switch (kind) {
        BranchKind.parents => parents(id),
        BranchKind.siblings => siblings(id),
        BranchKind.children => children(id),
        BranchKind.partners => partners(id),
      };
}

/// The compact core: the roots, their descendants (with the descendants' partners) and their parents.
Set<String> coreSet(List<String> members, Relatives rel) {
  final out = <String>{...members};
  final queue = [...members];
  while (queue.isNotEmpty) {
    final cur = queue.removeAt(0);
    for (final c in rel.children(cur)) {
      if (out.add(c)) queue.add(c);
    }
  }
  for (final d in [...out]) {
    if (!members.contains(d)) out.addAll(rel.partners(d));
  }
  for (final m in members) {
    out.addAll(rel.parents(m));
  }
  return out;
}

/// People a branch reveals. Siblings come with the shared parents (so their lines
/// connect), children with their other parent (so they hang from the couple).
List<String> branchMembers(Branch b, Relatives rel) {
  switch (b.kind) {
    case BranchKind.parents:
      return rel.parents(b.personId);
    case BranchKind.partners:
      return rel.partners(b.personId);
    case BranchKind.siblings:
      return [...rel.parents(b.personId), ...rel.siblings(b.personId)];
    case BranchKind.children:
      final kids = rel.children(b.personId);
      return [...kids, ...kids.expand(rel.parents).where((p) => p != b.personId)];
  }
}

class Disclosure {
  final Set<String> visible;

  /// Person → index of the open branch that revealed it (core = -1).
  final Map<String, int> revealedBy;

  /// Open branches still anchored on a visible person (closing one closes its sub-branches).
  final List<Branch> branches;
  final List<Bubble> bubbles;
  const Disclosure(this.visible, this.revealedBy, this.branches, this.bubbles);
}

Disclosure disclose(List<String> members, Relatives rel, List<Branch> open) {
  final visible = coreSet(members, rel);
  final revealedBy = {for (final id in visible) id: -1};
  final branches = <Branch>[];
  for (final b in open) {
    // A branch whose person is no longer visible (its parent branch was closed) closes too.
    if (!visible.contains(b.personId) || branches.contains(b)) continue;
    final idx = branches.length;
    branches.add(b);
    for (final id in branchMembers(b, rel)) {
      if (visible.add(id)) revealedBy[id] = idx;
    }
  }
  final openKeys = branches.map((b) => b.key).toSet();
  final bubbles = <Bubble>[];
  for (final id in visible) {
    for (final kind in BranchKind.values) {
      if (openKeys.contains('$id:${kind.name}')) continue;
      final hidden = rel.of(kind, id).where((r) => !visible.contains(r)).length;
      if (hidden > 0) bubbles.add(Bubble(id, kind, hidden));
    }
  }
  return Disclosure(visible, revealedBy, branches, bubbles);
}

/// Open a branch (or bring it to the front if already open).
List<Branch> openBranch(List<Branch> open, Branch b) => [...open.where((x) => x != b), b];

List<Branch> closeBranch(List<Branch> open, Branch b) => open.where((x) => x != b).toList();
