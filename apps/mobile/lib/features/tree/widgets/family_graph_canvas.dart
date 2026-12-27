import 'dart:ui' as ui;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import '../../../data/models/genealogy_model.dart';
import '../graph/graph_expand.dart';
import '../graph/graph_layout.dart';

const double _pad = 110;
const double _avatar = 56;
const double _cardWidth = 128;

/// F3-04 — the family graph drawn like the web public page (F3-03): one circle
/// per Person, partners side by side, children hanging from their parents, and
/// bubbles that open hidden branches (parents ↑, siblings ←, children ↓, partners →).
class FamilyGraphCanvas extends StatefulWidget {
  final GraphEditor editor;
  final GraphLayout layout;
  final Disclosure disclosure;
  final void Function(String personId) onPersonTap;
  final void Function(Bubble bubble) onBubbleTap;

  const FamilyGraphCanvas({
    super.key,
    required this.editor,
    required this.layout,
    required this.disclosure,
    required this.onPersonTap,
    required this.onBubbleTap,
  });

  @override
  State<FamilyGraphCanvas> createState() => _FamilyGraphCanvasState();
}

class _FamilyGraphCanvasState extends State<FamilyGraphCanvas> {
  final _controller = TransformationController();
  Size? _viewport;
  bool _centred = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Offset _toCanvas(double x, double y) => Offset(x - widget.layout.bounds.minX + _pad, y - widget.layout.bounds.minY + _pad);

  void _centreOnEgo() {
    final vp = _viewport;
    if (vp == null) return;
    final ego = widget.layout.nodes.where((n) => n.id == widget.editor.egoId).firstOrNull;
    final at = ego != null ? _toCanvas(ego.x, ego.y) : Offset.zero;
    _controller.value = Matrix4.identity()..translateByDouble(vp.width / 2 - at.dx, vp.height / 2 - at.dy, 0, 1);
  }

  @override
  Widget build(BuildContext context) {
    final b = widget.layout.bounds;
    final size = Size(b.maxX - b.minX + _pad * 2, b.maxY - b.minY + _pad * 2);
    final persons = {for (final p in widget.editor.persons) p.id: p};
    final d = widget.disclosure;
    final latest = d.branches.length - 1;
    // The latest branch is highlighted; people revealed by older branches are dimmed.
    double opacityOf(String id) {
      final by = d.revealedBy[id] ?? -1;
      return by == -1 || by == latest ? 1 : 0.45;
    }

    return LayoutBuilder(builder: (context, constraints) {
      _viewport = constraints.biggest;
      if (!_centred) {
        _centred = true;
        WidgetsBinding.instance.addPostFrameCallback((_) => _centreOnEgo());
      }
      return Stack(
        children: [
          InteractiveViewer(
            transformationController: _controller,
            constrained: false,
            boundaryMargin: const EdgeInsets.all(400),
            minScale: 0.25,
            maxScale: 2.5,
            child: SizedBox(
              width: size.width,
              height: size.height,
              child: Stack(
                clipBehavior: Clip.none,
                children: [
                  Positioned.fill(
                    child: CustomPaint(painter: _LinesPainter(widget.editor, widget.layout, _toCanvas)),
                  ),
                  for (final n in widget.layout.nodes)
                    if (persons[n.id] != null)
                      Positioned(
                        left: _toCanvas(n.x, n.y).dx - _cardWidth / 2,
                        top: _toCanvas(n.x, n.y).dy - _avatar / 2,
                        width: _cardWidth,
                        child: Opacity(
                          opacity: opacityOf(n.id),
                          child: _PersonNode(person: persons[n.id]!, onTap: () => widget.onPersonTap(n.id)),
                        ),
                      ),
                  for (final bubble in d.bubbles) ..._bubble(bubble),
                ],
              ),
            ),
          ),
          Positioned(
            right: 12,
            bottom: 12,
            child: FloatingActionButton.small(
              heroTag: 'graph-centre',
              backgroundColor: Colors.white,
              foregroundColor: AppColors.primary,
              tooltip: 'Kembali ke saya',
              onPressed: _centreOnEgo,
              child: const Icon(Icons.my_location),
            ),
          ),
        ],
      );
    });
  }

  Iterable<Widget> _bubble(Bubble bubble) sync* {
    final n = widget.layout.nodes.where((n) => n.id == bubble.personId).firstOrNull;
    if (n == null) return;
    final c = _toCanvas(n.x, n.y);
    const r = 15.0;
    final at = switch (bubble.kind) {
      BranchKind.parents => Offset(c.dx, c.dy - _avatar / 2 - r - 4),
      BranchKind.children => Offset(c.dx, c.dy + _avatar / 2 + 46 + r),
      BranchKind.siblings => Offset(c.dx - _avatar / 2 - r - 6, c.dy),
      BranchKind.partners => Offset(c.dx + _avatar / 2 + r + 6, c.dy),
    };
    final icon = switch (bubble.kind) {
      BranchKind.parents => Icons.arrow_upward,
      BranchKind.children => Icons.arrow_downward,
      BranchKind.siblings => Icons.swap_horiz,
      BranchKind.partners => Icons.favorite_border,
    };
    yield Positioned(
      left: at.dx - r,
      top: at.dy - r,
      width: r * 2,
      height: r * 2,
      child: Tooltip(
        message: '${branchLabel[bubble.kind]} (${bubble.count})',
        child: Material(
          color: AppColors.secondary,
          shape: const CircleBorder(),
          elevation: 2,
          child: InkWell(
            customBorder: const CircleBorder(),
            onTap: () => widget.onBubbleTap(bubble),
            child: Stack(
              alignment: Alignment.center,
              children: [
                Icon(icon, size: 14, color: Colors.white),
                Positioned(
                  right: 1,
                  bottom: 0,
                  child: Text('${bubble.count}', style: const TextStyle(fontSize: 8, color: Colors.white, fontWeight: FontWeight.w700)),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

Color sexColor(String sex) => switch (sex) {
      'MALE' => AppColors.primary,
      'FEMALE' => AppColors.pink,
      _ => AppColors.textHint,
    };

class PersonAvatar extends StatelessWidget {
  final GraphPerson person;
  final double size;
  const PersonAvatar({super.key, required this.person, this.size = _avatar});

  @override
  Widget build(BuildContext context) {
    final color = person.isDeceased ? AppColors.textHint : sexColor(person.sex);
    final photo = person.photo;
    final initial = person.isPlaceholder || person.displayName.isEmpty ? '?' : person.displayName.characters.first.toUpperCase();
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: color.withValues(alpha: 0.12),
        border: Border.all(color: person.isMe ? AppColors.amber : color, width: person.isMe ? 3 : 2),
      ),
      clipBehavior: Clip.antiAlias,
      alignment: Alignment.center,
      child: photo != null && photo.startsWith('http')
          ? CachedNetworkImage(imageUrl: photo, fit: BoxFit.cover, width: size, height: size)
          : Text(initial, style: TextStyle(fontSize: size * 0.38, fontWeight: FontWeight.w700, color: color)),
    );
  }
}

class _PersonNode extends StatelessWidget {
  final GraphPerson person;
  final VoidCallback onTap;
  const _PersonNode({required this.person, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final label = person.isMe ? 'Saya' : person.relationLabel;
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Stack(
            clipBehavior: Clip.none,
            children: [
              PersonAvatar(person: person),
              if (person.hasAccount)
                const Positioned(right: -2, bottom: -2, child: Icon(Icons.verified, size: 18, color: AppColors.secondary)),
              if (person.isDeceased && person.hasBurial)
                Positioned(
                  left: -3, bottom: -3,
                  child: Tooltip(
                    message: 'Ada data persemayaman',
                    child: Container(
                      padding: const EdgeInsets.all(2),
                      decoration: const BoxDecoration(color: Color(0xFF7C3AED), shape: BoxShape.circle),
                      child: const Icon(Icons.local_florist, size: 12, color: Colors.white),
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            person.displayName,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: person.isPlaceholder ? AppColors.textHint : AppColors.textPrimary,
              fontStyle: person.isPlaceholder ? FontStyle.italic : FontStyle.normal,
            ),
          ),
          if (label != null)
            Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10, color: AppColors.textSecondary)),
        ],
      ),
    );
  }
}

/// Lines: solid = biological, long dash = adoptive, dots = foster/guardian,
/// amber dashes = waiting for confirmation (F2-03), dashed couple line = ended union.
class _LinesPainter extends CustomPainter {
  final GraphEditor editor;
  final GraphLayout layout;
  final Offset Function(double x, double y) at;
  _LinesPainter(this.editor, this.layout, this.at);

  @override
  void paint(Canvas canvas, Size size) {
    final base = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.6
      ..color = const Color(0xFF94A3B8);
    final proposed = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.6
      ..color = AppColors.amber;

    for (final c in layout.couples) {
      final union = editor.unions.where((u) => (u.aId == c.a && u.bId == c.b) || (u.aId == c.b && u.bId == c.a)).firstOrNull;
      final paint = union?.proposed == true ? proposed : (Paint.from(base)..color = AppColors.pink.withValues(alpha: 0.7)..strokeWidth = 2);
      final path = Path()
        ..moveTo(at(c.x1, c.y).dx + _avatar / 2, at(c.x1, c.y).dy)
        ..lineTo(at(c.x2, c.y).dx - _avatar / 2, at(c.x2, c.y).dy);
      _draw(canvas, path, paint, c.ended || union?.proposed == true ? const [6, 4] : null);
      if (c.ended) {
        // F5-15 — explicit '//' break glyph at the midpoint of an ended union.
        final midX = (at(c.x1, c.y).dx + _avatar / 2 + at(c.x2, c.y).dx - _avatar / 2) / 2;
        final tp = TextPainter(
          text: const TextSpan(text: '//', style: TextStyle(color: Color(0x73FFFFFF), fontSize: 13)),
          textDirection: TextDirection.ltr,
        )..layout();
        tp.paint(canvas, Offset(midX - tp.width / 2, at(c.x1, c.y).dy - tp.height / 2));
      }
    }

    final xOf = {for (final n in layout.nodes) n.id: n.x};
    for (final l in layout.children) {
      final rel = editor.parentages.where((p) => p.childId == l.childId && p.parentId == l.parentId).firstOrNull;
      final from = at(l.fromX, l.fromY), to = at(l.toX, l.toY);
      final midY = (from.dy + to.dy) / 2;
      final path = Path()
        // From a couple's midpoint the line starts on the couple line, from a single parent below the circle.
        ..moveTo(from.dx, from.dy + (xOf[l.parentId] == l.fromX ? _avatar / 2 + 34 : 0))
        ..lineTo(from.dx, midY)
        ..lineTo(to.dx, midY)
        ..lineTo(to.dx, to.dy - _avatar / 2);
      final dash = switch (l.kind) {
        'ADOPTIVE' => const [10.0, 5.0],
        'FOSTER' || 'GUARDIAN' => const [2.0, 4.0],
        _ => rel?.proposed == true ? const [6.0, 4.0] : null,
      };
      _draw(canvas, path, rel?.proposed == true ? proposed : base, dash);
    }
  }

  void _draw(Canvas canvas, Path path, Paint paint, List<double>? dash) {
    if (dash == null) {
      canvas.drawPath(path, paint);
      return;
    }
    for (final ui.PathMetric m in path.computeMetrics()) {
      var d = 0.0;
      var on = true;
      var i = 0;
      while (d < m.length) {
        final len = dash[i % dash.length];
        if (on) canvas.drawPath(m.extractPath(d, d + len), paint);
        d += len;
        on = !on;
        i++;
      }
    }
  }

  @override
  bool shouldRepaint(covariant _LinesPainter old) => old.layout != layout || old.editor != editor;
}
