// F5-15 — collapsible legend for the family graph (mirrors the web GraphLegend).
import 'package:flutter/material.dart';

import '../../../core/constants/app_colors.dart';

class GraphLegend extends StatefulWidget {
  const GraphLegend({super.key});

  @override
  State<GraphLegend> createState() => _GraphLegendState();
}

class _GraphLegendState extends State<GraphLegend> {
  bool _open = false;

  @override
  Widget build(BuildContext context) {
    if (!_open) {
      return Material(
        color: Colors.white.withValues(alpha: 0.92),
        borderRadius: BorderRadius.circular(20),
        elevation: 2,
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: () => setState(() => _open = true),
          child: const Padding(
            padding: EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.info_outline, size: 14, color: AppColors.textSecondary),
              SizedBox(width: 4),
              Text('Legenda', style: TextStyle(fontSize: 11, color: AppColors.textSecondary)),
            ]),
          ),
        ),
      );
    }
    return Material(
      color: Colors.white.withValues(alpha: 0.95),
      borderRadius: BorderRadius.circular(12),
      elevation: 3,
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () => setState(() => _open = false),
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: const [
              _Line(label: 'Anak kandung', dash: null, color: Color(0xFF94A3B8)),
              _Line(label: 'Anak angkat', dash: [10, 5], color: Color(0xFF94A3B8)),
              _Line(label: 'Anak tiri/asuh/wali', dash: [2, 4], color: Color(0xFF94A3B8)),
              _Line(label: 'Menunggu konfirmasi', dash: [6, 4], color: AppColors.amber),
              _Line(label: 'Pasangan', dash: null, color: AppColors.pink),
              _Line(label: 'Ikatan berakhir', dash: [6, 4], color: AppColors.pink),
              SizedBox(height: 4),
              Text('† / pudar = wafat', style: TextStyle(fontSize: 10, color: AppColors.textSecondary)),
            ],
          ),
        ),
      ),
    );
  }
}

class _Line extends StatelessWidget {
  final String label;
  final List<double>? dash;
  final Color color;
  const _Line({required this.label, required this.dash, required this.color});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        CustomPaint(size: const Size(28, 4), painter: _SamplePainter(color, dash)),
        const SizedBox(width: 6),
        Text(label, style: const TextStyle(fontSize: 10, color: AppColors.textSecondary)),
      ]),
    );
  }
}

class _SamplePainter extends CustomPainter {
  final Color color;
  final List<double>? dash;
  _SamplePainter(this.color, this.dash);

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.6
      ..color = color;
    if (dash == null) {
      canvas.drawLine(Offset(0, size.height / 2), Offset(size.width, size.height / 2), paint);
      return;
    }
    var x = 0.0;
    var i = 0;
    while (x < size.width) {
      final len = dash![i % dash!.length];
      if (i.isEven) {
        canvas.drawLine(Offset(x, size.height / 2), Offset((x + len).clamp(0, size.width), size.height / 2), paint);
      }
      x += len;
      i++;
    }
  }

  @override
  bool shouldRepaint(_SamplePainter old) => false;
}
