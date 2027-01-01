import 'dart:ui';

/// The small part of SVG path syntax our own drawings use (M L H V C S Q T A Z, both cases).
/// Parsed paths are kept: the same few dozen icons are drawn over and over.
Path svgPath(String d) => _cache[d] ??= _parse(d);

final _cache = <String, Path>{};
final _token = RegExp(r'[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)');

Path _parse(String d) {
  final t = _token.allMatches(d).map((m) => m[0]!).toList();
  final path = Path();
  var i = 0, cmd = '';
  var x = 0.0, y = 0.0, startX = 0.0, startY = 0.0;
  Offset? lastControl; // for S and T
  bool isCommand(String s) => RegExp(r'[a-zA-Z]').hasMatch(s);
  double n() => double.parse(t[i++]);

  while (i < t.length) {
    if (isCommand(t[i])) cmd = t[i++];
    final rel = cmd == cmd.toLowerCase();
    final ox = rel ? x : 0.0, oy = rel ? y : 0.0;
    Offset? control;
    switch (cmd.toUpperCase()) {
      case 'M':
        x = ox + n();
        y = oy + n();
        path.moveTo(x, y);
        startX = x;
        startY = y;
        cmd = rel ? 'l' : 'L'; // more pairs after a move are lines
      case 'L':
        x = ox + n();
        y = oy + n();
        path.lineTo(x, y);
      case 'H':
        x = ox + n();
        path.lineTo(x, y);
      case 'V':
        y = oy + n();
        path.lineTo(x, y);
      case 'C' || 'S':
        final smooth = cmd.toUpperCase() == 'S';
        final c1 = smooth ? (lastControl == null ? Offset(x, y) : Offset(2 * x - lastControl.dx, 2 * y - lastControl.dy)) : Offset(ox + n(), oy + n());
        final c2 = Offset(ox + n(), oy + n());
        x = ox + n();
        y = oy + n();
        path.cubicTo(c1.dx, c1.dy, c2.dx, c2.dy, x, y);
        control = c2;
      case 'Q' || 'T':
        final smooth = cmd.toUpperCase() == 'T';
        final c = smooth ? (lastControl == null ? Offset(x, y) : Offset(2 * x - lastControl.dx, 2 * y - lastControl.dy)) : Offset(ox + n(), oy + n());
        x = ox + n();
        y = oy + n();
        path.quadraticBezierTo(c.dx, c.dy, x, y);
        control = c;
      case 'A':
        final rx = n(), ry = n(), turn = n(), large = n() != 0, sweep = n() != 0;
        x = ox + n();
        y = oy + n();
        path.arcToPoint(Offset(x, y), radius: Radius.elliptical(rx, ry), rotation: turn, largeArc: large, clockwise: sweep);
      case 'Z':
        path.close();
        x = startX;
        y = startY;
      default:
        throw FormatException('Unknown path command "$cmd"', d);
    }
    lastControl = control;
  }
  return path;
}
