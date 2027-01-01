import 'package:flutter/material.dart';

import '../../theme.dart';
import 'svg_path.dart';

/// One of our own icons ([Ic]), drawn with a round pen on a 24 grid. Decorative: the button or row
/// around it carries the words.
class DsIcon extends StatelessWidget {
  const DsIcon(this.path, {super.key, this.size = 22, this.color, this.stroke = 2, this.filled = false});
  final String path;
  final double size;
  final Color? color;

  /// Pen width on the 24 grid.
  final double stroke;
  final bool filled;

  @override
  Widget build(BuildContext context) {
    final c = color ?? IconTheme.of(context).color ?? DefaultTextStyle.of(context).style.color ?? context.ds.ink;
    return SizedBox.square(
      dimension: size,
      child: CustomPaint(painter: _LinePainter(path, 24, c, stroke, fill: filled ? c : null)),
    );
  }
}

/// The four corners of a viewfinder, around whatever is being looked for.
class Viewfinder extends StatelessWidget {
  const Viewfinder({super.key, required this.size, this.color, this.stroke = 4, this.child});
  final double size;
  final Color? color;
  final double stroke;
  final Widget? child;

  @override
  Widget build(BuildContext context) {
    final c = color ?? DefaultTextStyle.of(context).style.color ?? context.ds.ink;
    return SizedBox.square(
      dimension: size,
      child: CustomPaint(
        painter: _LinePainter(_corners, 128, c, stroke),
        child: Center(child: child),
      ),
    );
  }
}

const _corners = 'M3 30V17A14 14 0 0 1 17 3h13M98 3h13a14 14 0 0 1 14 14v13M125 98v13a14 14 0 0 1-14 14H98M30 125H17a14 14 0 0 1-14-14V98';

class _LinePainter extends CustomPainter {
  const _LinePainter(this.path, this.grid, this.color, this.stroke, {this.fill});
  final String path;
  final double grid, stroke;
  final Color color;
  final Color? fill;

  @override
  void paint(Canvas canvas, Size size) {
    final p = svgPath(path);
    canvas.scale(size.width / grid);
    if (fill != null) canvas.drawPath(p, Paint()..color = fill!);
    canvas.drawPath(
      p,
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
  }

  @override
  bool shouldRepaint(_LinePainter old) => old.path != path || old.color != color || old.stroke != stroke || old.fill != fill;
}

/// Logo B, "The print": a tilted instant print with a round, smiling face in its window.
class LogoMark extends StatelessWidget {
  const LogoMark({super.key, this.size = 34});
  final double size;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Semantics(
      label: 'InFrame',
      image: true,
      child: SizedBox.square(
        dimension: size,
        child: CustomPaint(painter: LogoPainter(plate: c.p, window: c.a, face: c.at)),
      ),
    );
  }
}

/// On a 48 grid. [plate] null leaves the ground out, for Android's adaptive icon.
class LogoPainter extends CustomPainter {
  const LogoPainter({required this.plate, required this.window, required this.face, this.square = false, this.scale = 1});
  final Color? plate;
  final Color window, face;

  /// A full square ground instead of rounded corners (the phone cuts its own shape).
  final bool square;

  /// The print's size around the middle.
  final double scale;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 48);
    if (plate != null) {
      const box = Rect.fromLTWH(0, 0, 48, 48);
      canvas.drawRRect(RRect.fromRectAndRadius(box, Radius.circular(square ? 0 : 14)), Paint()..color = plate!);
    }
    canvas.translate(24, 24);
    canvas.rotate(-8 * 3.141592653589793 / 180);
    canvas.scale(scale);
    canvas.translate(-24, -24);
    RRect r(double x, double y, double w, double h, double rad) => RRect.fromRectAndRadius(Rect.fromLTWH(x, y, w, h), Radius.circular(rad));
    canvas.drawRRect(r(12, 9, 24, 30, 4), Paint()..color = const Color(0xFFFFFFFF));
    canvas.drawRRect(r(15, 12, 18, 18, 2.5), Paint()..color = window);
    canvas.drawCircle(const Offset(24, 21), 6.6, Paint()..color = face);
    canvas.drawPath(
      svgPath('M20.9 22.2q3.1 3.1 6.2 0'),
      Paint()
        ..color = window
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.9
        ..strokeCap = StrokeCap.round,
    );
    canvas.drawCircle(const Offset(21.9, 19.2), 1.1, Paint()..color = window);
    canvas.drawCircle(const Offset(26.1, 19.2), 1.1, Paint()..color = window);
  }

  @override
  bool shouldRepaint(LogoPainter old) => old.plate != plate || old.window != window || old.face != face || old.square != square || old.scale != scale;
}

/// A dashed, rounded outline (the "start something here" cards).
class DashedBox extends StatelessWidget {
  const DashedBox({super.key, required this.child, this.radius, this.color, this.width = 2});
  final Widget child;
  final double? radius;
  final Color? color;
  final double width;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return CustomPaint(foregroundPainter: _DashPainter(color ?? c.line, radius ?? c.rad, width), child: child);
  }
}

class _DashPainter extends CustomPainter {
  const _DashPainter(this.color, this.radius, this.width);
  final Color color;
  final double radius, width;

  @override
  void paint(Canvas canvas, Size size) {
    final box = (Offset.zero & size).deflate(width / 2);
    final path = Path()..addRRect(RRect.fromRectAndRadius(box, Radius.circular(radius.clamp(0, box.shortestSide / 2))));
    final pen = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = width;
    for (final m in path.computeMetrics()) {
      final dashes = (m.length / 11).round().clamp(1, 1000);
      final step = m.length / dashes;
      for (var i = 0; i < dashes; i++) {
        canvas.drawPath(m.extractPath(i * step, i * step + step * .55), pen);
      }
    }
  }

  @override
  bool shouldRepaint(_DashPainter old) => old.color != color || old.radius != radius || old.width != width;
}
