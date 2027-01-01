import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../theme.dart';

/*
 * How things move. Everything here simply shows its final state when the phone asks for less
 * movement, and nothing carries meaning by moving alone.
 */

/// Runs [builder] from 0 to 1 once, after [delay]. A new [replay] value runs it again.
class Play extends StatefulWidget {
  const Play({super.key, required this.builder, this.duration = const Duration(milliseconds: 320), this.delay = Duration.zero, this.curve = Curves.linear, this.replay, this.enabled = true, this.child});
  final Widget Function(BuildContext context, double t, Widget? child) builder;
  final Duration duration, delay;
  final Curve curve;
  final Object? replay;
  final bool enabled;
  final Widget? child;

  @override
  State<Play> createState() => _PlayState();
}

class _PlayState extends State<Play> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: widget.duration);
  Timer? _wait;
  bool _started = false;

  void _run() {
    _wait?.cancel();
    if (!widget.enabled || stillness(context)) {
      _c.value = 1;
      return;
    }
    _c.value = 0;
    if (widget.delay == Duration.zero) {
      _c.forward();
    } else {
      _wait = Timer(widget.delay, () => mounted ? _c.forward() : null);
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_started) {
      _started = true;
      _run();
    } else if (stillness(context)) {
      _wait?.cancel();
      _c.value = 1;
    }
  }

  @override
  void didUpdateWidget(Play old) {
    super.didUpdateWidget(old);
    if (old.replay != widget.replay) _run();
  }

  @override
  void dispose() {
    _wait?.cancel();
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) =>
      AnimatedBuilder(animation: _c, child: widget.child, builder: (context, child) => widget.builder(context, widget.curve.transform(_c.value), child));
}

/// Slides up a little as it arrives.
class Rise extends StatelessWidget {
  const Rise({super.key, required this.child, this.by = 12, this.delay = Duration.zero, this.duration = const Duration(milliseconds: 320)});
  final Widget child;
  final double by;
  final Duration delay, duration;

  @override
  Widget build(BuildContext context) => Play(
    delay: delay,
    duration: duration,
    curve: Ds.settle,
    child: child,
    builder: (_, t, child) => Transform.translate(offset: Offset(0, by * (1 - t)), child: child),
  );
}

/// Pops in: small, a bit too big, right.
class Pop extends StatelessWidget {
  const Pop({super.key, required this.child, this.replay, this.enabled = true});
  final Widget child;
  final Object? replay;
  final bool enabled;

  static double scaleAt(double t) => t < .6 ? .4 + (1.35 - .4) * Curves.easeOut.transform(t / .6) : 1.35 - .35 * Curves.easeInOut.transform((t - .6) / .4);

  @override
  Widget build(BuildContext context) => Play(
    duration: const Duration(milliseconds: 360),
    replay: replay,
    enabled: enabled,
    child: child,
    builder: (_, t, child) => Transform.scale(scale: scaleAt(t), child: child),
  );
}

/// Grows up from its bottom edge (bars).
class GrowUp extends StatelessWidget {
  const GrowUp({super.key, required this.child, this.delay = Duration.zero, this.duration = const Duration(milliseconds: 650)});
  final Widget child;
  final Duration delay, duration;

  @override
  Widget build(BuildContext context) => Play(
    delay: delay,
    duration: duration,
    curve: const Cubic(.2, 1.2, .4, 1),
    child: child,
    builder: (_, t, child) => Transform(alignment: Alignment.bottomCenter, transform: Matrix4.diagonal3Values(1, .04 + .96 * t, 1), child: child),
  );
}

/// A picture coming up in the tray: pale and washed out, then full colour. [on] false shows it plainly.
class Develop extends StatelessWidget {
  const Develop({super.key, required this.child, this.delay = Duration.zero, this.on = true, this.replay});
  final Widget child;
  final Duration delay;
  final bool on;
  final Object? replay;

  @override
  Widget build(BuildContext context) {
    if (!on) return child;
    return Play(
      delay: delay,
      duration: const Duration(milliseconds: 1500),
      replay: replay,
      child: child,
      builder: (_, t, child) {
        if (t >= 1) return child!;
        // from → 35% → done, easing out within each part.
        final first = t < .35;
        final k = Curves.easeOut.transform(first ? t / .35 : (t - .35) / .65);
        double mix(double a, double b, double c) => first ? a + (b - a) * k : b + (c - b) * k;
        return Tint(saturate: mix(0, .15, 1), brighten: mix(1.75, 1.45, 1), contrast: mix(.5, .65, 1), opacity: mix(.25, 1, 1), child: child!);
      },
    );
  }
}

/// CSS's saturate / brightness / contrast / opacity, in that order, on a picture.
class Tint extends StatelessWidget {
  const Tint({super.key, this.saturate = 1, this.brighten = 1, this.contrast = 1, this.opacity = 1, required this.child});
  final double saturate, brighten, contrast, opacity;
  final Widget child;

  static List<double> matrix(double s, double b, double c, double o) {
    const r = .213, g = .715, bl = .072;
    final k = b * c, lift = (.5 - .5 * c) * 255;
    double on(double w) => (w + (1 - w) * s) * k;
    double off(double w) => (w - w * s) * k;
    return [
      on(r), off(g), off(bl), 0, lift, //
      off(r), on(g), off(bl), 0, lift,
      off(r), off(g), on(bl), 0, lift,
      0, 0, 0, o, 0,
    ];
  }

  @override
  Widget build(BuildContext context) => ColorFiltered(colorFilter: ColorFilter.matrix(matrix(saturate, brighten, contrast, opacity)), child: child);
}

/// Repeats [builder] 0 → 1 for as long as it's on screen. Held at [rest] for people who want less movement.
class Loop extends StatefulWidget {
  const Loop({super.key, required this.duration, required this.builder, this.rest = 0, this.child, this.reverse = false});
  final Duration duration;
  final Widget Function(BuildContext context, double t, Widget? child) builder;
  final double rest;
  final bool reverse;
  final Widget? child;

  @override
  State<Loop> createState() => _LoopState();
}

class _LoopState extends State<Loop> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: widget.duration);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (stillness(context)) {
      _c
        ..stop()
        ..value = widget.rest;
    } else if (!_c.isAnimating) {
      _c.repeat(reverse: widget.reverse);
    }
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(animation: _c, child: widget.child, builder: (context, child) => widget.builder(context, _c.value, child));
}

/// "Happening now": a dot with a ring that keeps leaving it.
class LiveDot extends StatelessWidget {
  const LiveDot({super.key, this.color, this.size = 9});
  final Color? color;
  final double size;

  @override
  Widget build(BuildContext context) {
    final c = color ?? DefaultTextStyle.of(context).style.color ?? context.ds.pk;
    return Loop(
      duration: const Duration(milliseconds: 1800),
      rest: 1,
      builder: (_, t, _) {
        final k = (t / .7).clamp(0.0, 1.0);
        return SizedBox.square(
          dimension: size,
          child: DecoratedBox(
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: c,
              boxShadow: [BoxShadow(color: c.withValues(alpha: .55 * (1 - k)), spreadRadius: 9 * k)],
            ),
          ),
        );
      },
    );
  }
}

/// A slow breath, for something waiting to be tapped.
class Breathe extends StatelessWidget {
  const Breathe({super.key, required this.child, this.on = true});
  final Widget child;
  final bool on;

  @override
  Widget build(BuildContext context) => on
      ? Loop(
          duration: const Duration(milliseconds: 2600),
          child: child,
          builder: (_, t, child) => Transform.scale(scale: 1 + .0175 * (1 - math.cos(2 * math.pi * t)), child: child),
        )
      : child;
}

/// The heart of a favourite: six bits and a ring fly off when it is given.
class HeartBurst extends StatelessWidget {
  const HeartBurst({super.key, required this.burst, required this.child});

  /// Counts up each time; 0 = nothing has happened yet.
  final int burst;
  final Widget child;

  static const _to = [Offset(0, -46), Offset(38, -26), Offset(42, 18), Offset(-38, -26), Offset(-42, 18), Offset(0, 42)];
  static const _colors = [Ds.roseDeep, Ds.sky, Ds.roseDeep, Colors.white, Ds.sky, Ds.roseDeep];

  @override
  Widget build(BuildContext context) {
    if (burst == 0 || stillness(context)) return child;
    return Stack(
      clipBehavior: Clip.none,
      alignment: Alignment.center,
      children: [
        Positioned.fill(
          child: IgnorePointer(
            child: Play(
              replay: burst,
              duration: const Duration(milliseconds: 600),
              builder: (_, t, _) => CustomPaint(painter: _BurstPainter(Curves.easeOut.transform(t))),
            ),
          ),
        ),
        Pop(replay: burst, child: child),
      ],
    );
  }
}

class _BurstPainter extends CustomPainter {
  const _BurstPainter(this.t);
  final double t;

  @override
  void paint(Canvas canvas, Size size) {
    if (t <= 0 || t >= 1) return;
    final c = size.center(Offset.zero);
    for (var i = 0; i < HeartBurst._to.length; i++) {
      canvas.drawCircle(c + HeartBurst._to[i] * t, 4.5 * 1.2 * (1 - t), Paint()..color = HeartBurst._colors[i]);
    }
    canvas.drawCircle(
      c,
      size.shortestSide / 2 * (.3 + 1.8 * t),
      Paint()
        ..color = Ds.rose.withValues(alpha: .9 * (1 - t))
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3 * (.3 + 1.8 * t),
    );
  }

  @override
  bool shouldRepaint(_BurstPainter old) => old.t != t;
}

/// Shrinks a touch while a finger is on it. The tap itself belongs to [child] or [onTap].
class Press extends StatefulWidget {
  const Press({super.key, required this.child, this.to = .96, this.onTap, this.onLongPress, this.label, this.enabled = true});
  final Widget child;
  final double to;
  final VoidCallback? onTap, onLongPress;

  /// What a screen reader says for the whole thing, instead of what's inside.
  final String? label;
  final bool enabled;

  @override
  State<Press> createState() => _PressState();
}

class _PressState extends State<Press> {
  bool _down = false;

  void _set(bool v) {
    if (_down != v && mounted) setState(() => _down = v);
  }

  @override
  Widget build(BuildContext context) {
    Widget w = Listener(
      onPointerDown: widget.enabled ? (_) => _set(true) : null,
      onPointerUp: (_) => _set(false),
      onPointerCancel: (_) => _set(false),
      child: AnimatedScale(
        scale: _down && !stillness(context) ? widget.to : 1,
        duration: const Duration(milliseconds: 120),
        child: widget.child,
      ),
    );
    if (widget.onTap != null || widget.onLongPress != null) {
      w = Semantics(
        button: true,
        label: widget.label,
        excludeSemantics: widget.label != null,
        onTap: widget.onTap,
        child: GestureDetector(behavior: HitTestBehavior.opaque, onTap: widget.onTap, onLongPress: widget.onLongPress, child: w),
      );
    }
    return w;
  }
}
