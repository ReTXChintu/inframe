// Not part of the test suite: draws logo B into the launcher icon's source pictures, from the same
// painter the app uses. Then `dart run flutter_launcher_icons` makes the sizes Android wants.
//
//   flutter test tool/icons_test.dart && dart run flutter_launcher_icons
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:inframe/theme.dart';
import 'package:inframe/widgets/ds/ds.dart';

Future<void> _draw(String file, void Function(Canvas c, Size s) paint) async {
  const size = Size(1024, 1024);
  final rec = ui.PictureRecorder();
  paint(Canvas(rec), size);
  final img = await rec.endRecording().toImage(1024, 1024);
  File('assets/icon/$file').writeAsBytesSync((await img.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List());
}

/// One colour, for Android 13's themed icons: what the logo draws light stays, the rest is cut out.
void _oneColour(Canvas canvas, Size size) {
  canvas.saveLayer(Offset.zero & size, Paint());
  canvas.scale(size.width / 48);
  canvas.translate(24, 24);
  canvas.rotate(-8 * 3.141592653589793 / 180);
  canvas.translate(-24, -24);
  RRect r(double x, double y, double w, double h, double rad) => RRect.fromRectAndRadius(Rect.fromLTWH(x, y, w, h), Radius.circular(rad));
  final on = Paint()..color = Colors.white, off = Paint()..blendMode = BlendMode.clear;
  canvas.drawRRect(r(12, 9, 24, 30, 4), on);
  canvas.drawRRect(r(15, 12, 18, 18, 2.5), off);
  canvas.drawCircle(const Offset(24, 21), 6.6, on);
  canvas.drawPath(
    Path()
      ..moveTo(20.9, 22.2)
      ..relativeQuadraticBezierTo(3.1, 3.1, 6.2, 0),
    Paint()
      ..blendMode = BlendMode.clear
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.9
      ..strokeCap = StrokeCap.round,
  );
  canvas.drawCircle(const Offset(21.9, 19.2), 1.1, off);
  canvas.drawCircle(const Offset(26.1, 19.2), 1.1, off);
  canvas.restore();
}

void main() {
  testWidgets('icons', (t) async {
    const c = DsColors.pop;
    await t.runAsync(() async {
      await _draw('icon.png', LogoPainter(plate: c.p, window: c.a, face: c.at).paint);
      // On its own ground: the launcher draws the colour and cuts the shape.
      await _draw('foreground.png', LogoPainter(plate: null, window: c.a, face: c.at).paint);
      await _draw('monochrome.png', _oneColour);
    });
  });
}
