import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Little painted pictures, for prints that have no photo to show: before you sign in, and before
/// you've joined an event. The colours are the same in every look, like a photo's would be.
enum Scene { sea, lights, faces, flowers, hills }

class ArtPicture extends StatelessWidget {
  const ArtPicture(this.kind, {super.key, this.seed = 0});

  /// The kind of event it stands for. Null: whichever [seed] says.
  final String? kind;
  final int seed;

  Scene get scene => switch (kind) {
    'trip' => Scene.sea,
    'wedding' => Scene.flowers,
    'party' => Scene.lights,
    'other' => Scene.faces,
    _ => const [Scene.sea, Scene.lights, Scene.faces, Scene.flowers, Scene.hills][seed % 5],
  };

  @override
  Widget build(BuildContext context) => ExcludeSemantics(child: CustomPaint(painter: _ScenePainter(scene), size: Size.infinite));
}

class _ScenePainter extends CustomPainter {
  const _ScenePainter(this.scene);
  final Scene scene;

  static const _ink = Color(0xFF26090F), _pink = Color(0xFFFF5C86), _rose = Color(0xFFFFB3C6), _sky = Color(0xFFA9E4FF), _deep = Color(0xFF062A3C), _sun = Color(0xFFFFC94D), _paper = Color(0xFFFFF6F7);

  @override
  void paint(Canvas canvas, Size size) {
    // Drawn on a 100-wide sheet; taller prints show more sky and ground.
    final k = size.width / 100, h = size.height / k;
    canvas.save();
    canvas.clipRect(Offset.zero & size);
    canvas.scale(k);
    final all = Rect.fromLTWH(0, 0, 100, h);
    void ground(List<Color> colors) => canvas.drawRect(all, Paint()..shader = LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: colors).createShader(all));
    void dot(double x, double y, double r, Color c) => canvas.drawCircle(Offset(x, y), r, Paint()..color = c);
    switch (scene) {
      case Scene.sea:
        ground(const [_sky, Color(0xFFFFE3D2), _rose]);
        dot(68, h * .36, 13, _sun);
        canvas.drawRect(Rect.fromLTWH(0, h * .52, 100, h), Paint()..color = const Color(0xFF2E93B8));
        for (final (i, y) in const [.57, .63, .69].indexed) {
          canvas.drawLine(Offset(52.0 - i * 6, h * y), Offset(84.0 - i * 3, h * y), Paint()
            ..color = _sun.withValues(alpha: .8)
            ..strokeWidth = 1.8
            ..strokeCap = StrokeCap.round);
        }
        canvas.drawPath(
          Path()
            ..moveTo(0, h * .78)
            ..quadraticBezierTo(45, h * .68, 100, h * .82)
            ..lineTo(100, h)
            ..lineTo(0, h)
            ..close(),
          Paint()..color = const Color(0xFFFFD9A8),
        );
        // A palm leaning in from the side.
        final trunk = Paint()
          ..color = _deep
          ..style = PaintingStyle.stroke
          ..strokeWidth = 3.4
          ..strokeCap = StrokeCap.round;
        final top = Offset(25, h * .36);
        canvas.drawPath(
          Path()
            ..moveTo(10, h * .86)
            ..quadraticBezierTo(12, h * .55, top.dx, top.dy),
          trunk,
        );
        for (final a in const [-2.9, -2.2, -1.2, -.4, .25]) {
          canvas.drawPath(
            Path()
              ..moveTo(top.dx, top.dy)
              ..quadraticBezierTo(top.dx + 11 * math.cos(a), top.dy + 11 * math.sin(a) - 5, top.dx + 20 * math.cos(a), top.dy + 17 * math.sin(a) + 5),
            trunk..strokeWidth = 3,
          );
        }
      case Scene.lights:
        ground(const [Color(0xFF2B1034), Color(0xFF7A2350), Color(0xFFE0567A)]);
        for (final (x, y, r, c) in const [(16.0, .62, 9.0, _sun), (44.0, .74, 13.0, _pink), (78.0, .6, 11.0, _sky), (88.0, .86, 9.0, _sun), (20.0, .9, 11.0, _rose), (62.0, .92, 7.0, _sky)]) {
          dot(x, h * y, r, c.withValues(alpha: .42));
        }
        for (final (y, sag) in const [(.1, .16), (.26, .2)]) {
          final a = Offset(-4, h * y), m = Offset(50, h * (y + sag)), b = Offset(104, h * (y - .02));
          canvas.drawPath(
            Path()
              ..moveTo(a.dx, a.dy)
              ..quadraticBezierTo(m.dx, m.dy, b.dx, b.dy),
            Paint()
              ..color = const Color(0x99FFFFFF)
              ..style = PaintingStyle.stroke
              ..strokeWidth = 1,
          );
          for (var i = 1; i < 8; i++) {
            final t = i / 8, u = 1 - t;
            final p = a * (u * u) + m * (2 * u * t) + b * (t * t);
            dot(p.dx, p.dy + 3, 5.5, _sun.withValues(alpha: .28));
            dot(p.dx, p.dy + 3, 2.8, const Color(0xFFFFF0BF));
          }
        }
      case Scene.faces:
        ground(const [_sky, Color(0xFFCFF0FF)]);
        for (final (x, y, r, c) in const [(20.0, .5, 17.0, _sun), (79.0, .46, 18.0, _rose), (49.0, .66, 23.0, _pink)]) {
          final at = Offset(x, h * y);
          // Shoulders, then the face.
          canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(x - r * 1.15, at.dy + r * .8, r * 2.3, h), Radius.circular(r)), Paint()..color = Color.lerp(c, _deep, .55)!);
          dot(at.dx, at.dy, r, c);
          for (final e in const [-1, 1]) {
            dot(at.dx + e * r * .34, at.dy - r * .16, r * .11, _ink);
          }
          canvas.drawArc(Rect.fromCircle(center: at + Offset(0, r * .05), radius: r * .48), .35, math.pi - .7, false, Paint()
            ..color = _ink
            ..style = PaintingStyle.stroke
            ..strokeWidth = r * .15
            ..strokeCap = StrokeCap.round);
        }
      case Scene.flowers:
        ground(const [Color(0xFFFFE1E8), Color(0xFFFFC2D0)]);
        // Marigolds on strings.
        for (final (n, x) in const [10.0, 30.0, 50.0, 70.0, 90.0].indexed) {
          final long = .5 + .2 * math.sin(n * 1.9 + .6);
          canvas.drawLine(Offset(x, 0), Offset(x, h * long), Paint()
            ..color = const Color(0xFF2F7D4F)
            ..strokeWidth = 1.4);
          for (var y = 6.0, i = 0; y < h * long; y += 13, i++) {
            final c = (i + n).isEven ? const Color(0xFFFF9A2E) : _sun;
            for (var a = 0; a < 8; a++) {
              dot(x + 4.6 * math.cos(a * math.pi / 4), y + 4.6 * math.sin(a * math.pi / 4), 2.7, c);
            }
            dot(x, y, 3.6, Color.lerp(c, const Color(0xFFB4470B), .35)!);
          }
        }
        // Two rings underneath.
        for (final x in const [41.0, 58.0]) {
          canvas.drawCircle(Offset(x, h * .84), 12, Paint()
            ..color = const Color(0xFFC98A17)
            ..style = PaintingStyle.stroke
            ..strokeWidth = 3.4);
        }
      case Scene.hills:
        ground(const [Color(0xFFFF9DB5), Color(0xFFFFD6B8), _paper]);
        dot(28, h * .32, 11, _paper);
        for (final (top, lift, c) in const [(.52, .2, Color(0xFF7F5A86)), (.64, .14, Color(0xFF51406F)), (.79, .1, _deep)]) {
          canvas.drawPath(
            Path()
              ..moveTo(0, h * top)
              ..cubicTo(26, h * (top - lift), 38, h * (top + lift * .3), 56, h * (top - lift * .25))
              ..cubicTo(74, h * (top - lift), 88, h * (top - lift * .1), 100, h * (top - lift * .5))
              ..lineTo(100, h)
              ..lineTo(0, h)
              ..close(),
            Paint()..color = c,
          );
        }
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_ScenePainter old) => old.scene != scene;
}
