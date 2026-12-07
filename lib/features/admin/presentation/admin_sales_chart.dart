import 'package:flutter/material.dart';

import '../../../core/theme/app_theme.dart';
import '../domain/admin_models.dart';
import 'admin_widgets.dart';

/// Native Flutter bar chart painted from real paid orders only.
/// No external chart package and no synthetic data.
class AdminSalesChart extends StatelessWidget {
  const AdminSalesChart({
    super.key,
    required this.points,
    this.height = 236,
    this.showFees = false,
  });

  final List<AdminDailySales> points;
  final double height;
  final bool showFees;

  @override
  Widget build(BuildContext context) {
    if (points.isEmpty) {
      return const AdminEmptyState(
        title: 'No sales to chart',
        message: 'There were no paid orders in this date window.',
        icon: Icons.bar_chart_outlined,
      );
    }
    final max = points.fold<int>(
      0,
      (current, point) =>
          current > point.revenueKobo ? current : point.revenueKobo,
    );
    return AdminCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.bar_chart_rounded, size: 18, color: AppTheme.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  showFees ? 'Fees collected per period' : 'Revenue per period',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              Container(
                width: 10,
                height: 10,
                decoration: BoxDecoration(
                  color: showFees ? AppTheme.primaryLight : AppTheme.primary,
                  borderRadius: BorderRadius.circular(3),
                ),
              ),
              const SizedBox(width: 5),
              Text(
                showFees ? 'GOKEYA fees' : 'Paid orders',
                style: const TextStyle(fontSize: 11, color: Color(0xFF6B6480)),
              ),
            ],
          ),
          const SizedBox(height: 18),
          SizedBox(
            height: height,
            child: CustomPaint(
              painter: _AdminBarPainter(points: points, maxValue: max, showFees: showFees),
              child: const SizedBox.expand(),
            ),
          ),
        ],
      ),
    );
  }
}

class _AdminBarPainter extends CustomPainter {
  _AdminBarPainter({
    required this.points,
    required this.maxValue,
    required this.showFees,
  });

  final List<AdminDailySales> points;
  final int maxValue;
  final bool showFees;

  static const _axisColor = Color(0xFFE7E0F5);
  static const _labelColor = Color(0xFF8B849D);

  @override
  void paint(Canvas canvas, Size size) {
    final baseline = size.height - 26;
    final top = 12.0;
    final drawableHeight = baseline - top;

    final gridPaint = Paint()
      ..color = _axisColor
      ..strokeWidth = 1;
    for (var line = 0; line <= 3; line++) {
      final y = top + drawableHeight * line / 3;
      canvas.drawLine(Offset(0, y), Offset(size.width, y), gridPaint);
    }

    final slot = size.width / points.length;
    final double barWidth = (slot * 0.58).clamp(3.0, 34.0).toDouble();
    final gradient = LinearGradient(
      begin: Alignment.bottomCenter,
      end: Alignment.topCenter,
      colors: showFees
          ? [AppTheme.primary, AppTheme.primaryLight]
          : [AppTheme.primaryDeep, AppTheme.primary],
    );
    final barPaint = Paint()..shader = gradient.createShader(
          Rect.fromLTWH(0, top, size.width, drawableHeight),
        );

    final ceiling = maxValue <= 0 ? 1 : maxValue;
    for (var index = 0; index < points.length; index++) {
      final point = points[index];
      final raw = showFees ? point.feeKobo : point.revenueKobo;
      final barHeight = raw <= 0 ? 0.0 : drawableHeight * (raw / ceiling);
      final center = slot * index + slot / 2;
      if (barHeight > 0) {
        final rect = Rect.fromLTWH(
          center - barWidth / 2,
          baseline - barHeight,
          barWidth,
          barHeight,
        );
        canvas.drawRRect(
          RRect.fromRectAndRadius(rect, const Radius.circular(4)),
          barPaint,
        );
      }

      final step = (points.length / 16).ceil().clamp(1, 12).toInt();
      if (index % step == 0 || index == points.length - 1) {
        _drawLabel(
          canvas,
          point.label,
          Offset(center, size.height - 20),
          slot.toDouble(),
        );
      }
    }

    canvas.drawLine(
      Offset(0, baseline),
      Offset(size.width, baseline),
      Paint()..color = AppTheme.softLavender..strokeWidth = 1.5,
    );
  }

  void _drawLabel(Canvas canvas, String text, Offset center, double maxWidth) {
    final painter = TextPainter(
      text: TextSpan(
        text: text,
        style: const TextStyle(
          color: _labelColor,
          fontSize: 10,
          fontFamily: 'Inter',
        ),
      ),
      textDirection: TextDirection.ltr,
      maxLines: 1,
    )..layout(maxWidth: maxWidth);
    painter.paint(
      canvas,
      Offset(center.dx - painter.width / 2, center.dy),
    );
  }

  @override
  bool shouldRepaint(covariant _AdminBarPainter oldDelegate) =>
      oldDelegate.points != points ||
      oldDelegate.maxValue != maxValue ||
      oldDelegate.showFees != showFees;
}
