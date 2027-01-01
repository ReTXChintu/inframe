import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../media/actions.dart';
import '../state/session.dart';
import '../theme.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';
import '../widgets/viewer.dart';
import 'event_screen.dart';

/// Plays an event back: a handful of cards, six seconds each.
Future<void> openRecap(BuildContext context, {required String eventId, required String eventName}) => Navigator.of(context, rootNavigator: true).push<void>(
  PageRouteBuilder(
    transitionDuration: stillness(context) ? Duration.zero : const Duration(milliseconds: 260),
    pageBuilder: (_, _, _) => RecapScreen(eventId: eventId, eventName: eventName),
    transitionsBuilder: (_, a, _, child) => FadeTransition(opacity: a, child: child),
  ),
);

enum _Kind { wall, best, adders, hour, last, keep }

class RecapScreen extends StatefulWidget {
  const RecapScreen({super.key, required this.eventId, required this.eventName, this.startAt = 0});
  final String eventId, eventName;
  @visibleForTesting
  final int startAt;

  @override
  State<RecapScreen> createState() => _RecapScreenState();
}

class _RecapScreenState extends State<RecapScreen> with SingleTickerProviderStateMixin {
  late final _clock = AnimationController(vsync: this, duration: const Duration(seconds: 6))..addStatusListener((s) => s == AnimationStatus.completed ? _next() : null);
  Recap? _recap;
  Object? _error;
  String? _notReady;
  List<_Kind> _cards = const [];
  int _i = 0;
  DateTime? _down;
  final _shareCard = GlobalKey();
  bool _sharing = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _clock.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final res = await api.get<Map<String, dynamic>>('/api/events/${widget.eventId}/recap', query: {'today': isoDay(today())});
      if (!mounted) return;
      if (res['ready'] != true) {
        setState(
          () => _notReady = switch (res['reason']) {
            'not-over' => 'It arrives the day after the event ends.',
            'no-dates' => 'Give the event its dates in settings, and the recap arrives the day after it ends.',
            'too-few' => 'It needs a few more photos first.',
            _ => 'The host keeps the full album to themselves, so there is no recap here.',
          },
        );
        return;
      }
      final r = Recap(Map<String, dynamic>.from(res['recap'] as Map));
      setState(() {
        _recap = r;
        _cards = [
          _Kind.wall,
          if (r.best != null) _Kind.best,
          if (r.addedBy.length > 1) _Kind.adders,
          if (r.busiest != null && r.busiest!.hours.length > 1) _Kind.hour,
          if (r.last != null) _Kind.last,
          _Kind.keep,
        ];
        _i = widget.startAt.clamp(0, _cards.length - 1);
      });
      _start();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  /// Nobody is hurried along who asked for less movement, or listens instead of looking.
  bool get _byHand => stillness(context) || MediaQuery.accessibleNavigationOf(context);

  void _start() {
    _clock.value = 0;
    if (_cards[_i] == _Kind.keep || _byHand) {
      _clock.stop();
    } else {
      _clock.forward();
    }
  }

  void _go(int i) {
    if (i < 0 || i >= _cards.length) return;
    HapticFeedback.selectionClick();
    setState(() => _i = i);
    _start();
  }

  void _next() => _go(_i + 1);

  void _hold() {
    _down = DateTime.now();
    _clock.stop();
  }

  void _release() {
    _down = null;
    if (mounted && _cards.isNotEmpty && _cards[_i] != _Kind.keep && !_byHand) _clock.forward();
  }

  void _tap(TapUpDetails d, double width) {
    final held = _down != null && DateTime.now().difference(_down!) > const Duration(milliseconds: 450);
    _release();
    if (held) return;
    d.localPosition.dx < width * .28 ? _go(_i - 1) : _go(_i + 1);
  }

  Future<void> _openPhoto(Photo p, Rect? from) async {
    _clock.stop();
    await openViewer(context, photo: p, from: from, shown: Shown(list: () => [p], titleOf: (_) => widget.eventName, you: context.read<Session?>()?.me?.user.id));
    _release();
  }

  Future<void> _saveAll() async {
    try {
      final all = await everyPhoto('/api/events/${widget.eventId}/photos?view=me');
      if (mounted) await saveToPhone(context, all);
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    }
  }

  /// The wall of prints as one picture, for a chat or a story.
  Future<void> _share() async {
    if (_sharing) return;
    setState(() => _sharing = true);
    try {
      final box = _shareCard.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      final image = await box.toImage(pixelRatio: 3);
      final png = await image.toByteData(format: ui.ImageByteFormat.png);
      image.dispose();
      final file = File('${(await getTemporaryDirectory()).path}/inframe-recap-${widget.eventId}.png');
      await file.writeAsBytes(png!.buffer.asUint8List());
      await SharePlus.instance.share(ShareParams(files: [XFile(file.path, mimeType: 'image/png')], text: '${widget.eventName}: ${_totals(_recap!)} on InFrame'));
    } catch (_) {
      if (mounted) say(context, "Couldn't make the picture to share");
    } finally {
      if (mounted) setState(() => _sharing = false);
    }
  }

  static String _totals(Recap r) => '${plural(r.photos, 'photo')}${r.days > 1 ? ' in ${inWords(r.days).toLowerCase()} days' : ' in one day'}';

  (Color, Color) _colors(DsColors c) => _cards.isEmpty
      ? (c.hero, c.ht)
      : switch (_cards[_i]) {
          _Kind.best || _Kind.hour => (c.a, c.at),
          _Kind.last => (Ds.stage, Colors.white),
          _ => (c.hero, c.ht),
        };

  @override
  Widget build(BuildContext context) {
    final c = context.ds, r = _recap;
    final (bg, fg) = _colors(c);
    final dark = ThemeData.estimateBrightnessForColor(bg) == Brightness.dark;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness: dark ? Brightness.light : Brightness.dark,
        statusBarBrightness: dark ? Brightness.dark : Brightness.light,
        systemNavigationBarColor: bg,
        systemNavigationBarIconBrightness: dark ? Brightness.light : Brightness.dark,
      ),
      child: Material(
        color: bg,
        child: MediaQuery.withClampedTextScaling(
          maxScaleFactor: 1.15,
          child: DefaultTextStyle(
            style: c.t(16, color: fg),
            child: r == null ? _before(context, fg) : _playing(context, r, bg, fg),
          ),
        ),
      ),
    );
  }

  Widget _before(BuildContext context, Color fg) {
    final c = context.ds;
    return SafeArea(
      child: Stack(
        children: [
          Center(
            child: _error == null && _notReady == null
                ? Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [const LogoMark(size: 64), const SizedBox(height: 22), Spinner(color: fg), const SizedBox(height: 14), Text('Putting it together', style: c.t(15, w: FontWeight.w700, color: fg))],
                  )
                : Padding(
                    padding: const EdgeInsets.all(32),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(_notReady != null ? 'No recap yet' : (isOffline(_error) ? 'No internet' : "The recap didn't load"), textAlign: TextAlign.center, style: c.h(30, color: fg)),
                        const SizedBox(height: 10),
                        Text(_notReady ?? (isOffline(_error) ? 'Check your connection, then try again.' : errorText(_error!)), textAlign: TextAlign.center, style: c.t(15.5, color: fg)),
                        const SizedBox(height: 20),
                        Btn(_notReady != null ? 'Close' : 'Try again', kind: BtnKind.hero, onTap: _notReady != null ? () => Navigator.pop(context) : _load),
                      ],
                    ),
                  ),
          ),
          Positioned(right: 6, top: 6, child: IconBtn(Ic.x, label: 'Close the recap', size: 24, color: fg, onTap: () => Navigator.pop(context))),
        ],
      ),
    );
  }

  Widget _playing(BuildContext context, Recap r, Color bg, Color fg) {
    final c = context.ds, q = MediaQuery.of(context), pad = q.viewPadding, kind = _cards[_i];
    return LayoutBuilder(
      builder: (context, box) {
        final stage = Size(box.maxWidth, box.maxHeight - pad.top - pad.bottom);
        return Stack(
          fit: StackFit.expand,
          children: [
            // Drawn underneath, never seen: what "Share recap" turns into a picture.
            if (kind == _Kind.keep)
              Positioned(
                left: 0,
                top: 0,
                child: RepaintBoundary(key: _shareCard, child: SizedBox(width: 390, height: 693, child: _ShareCard(recap: r, name: widget.eventName))),
              ),
            Positioned.fill(
              child: AnimatedSwitcher(
                duration: stillness(context) ? Duration.zero : const Duration(milliseconds: 320),
                layoutBuilder: (now, before) => Stack(fit: StackFit.expand, children: [...before, ?now]),
                child: ColoredBox(
                  key: ValueKey(_i),
                  color: bg,
                  child: Padding(
                    padding: kind == _Kind.last ? EdgeInsets.zero : EdgeInsets.only(top: pad.top, bottom: pad.bottom),
                    child: switch (kind) {
                      _Kind.wall => _Wall(r),
                      _Kind.best => _Best(r, stage: stage, onOpen: _openPhoto),
                      _Kind.adders => _Adders(r),
                      _Kind.hour => _Hour(r, stage: stage),
                      _Kind.last => _Last(r.last!, inset: pad),
                      _Kind.keep => _Keep(
                        r,
                        stage: stage,
                        sharing: _sharing,
                        onSave: _saveAll,
                        onAgain: () => _go(0),
                        onShare: _share,
                        onOpen: () {
                          final nav = Navigator.of(context);
                          nav.pop();
                          nav.push(MaterialPageRoute(builder: (_) => EventScreen(eventId: widget.eventId)));
                        },
                      ),
                    },
                  ),
                ),
              ),
            ),
            if (kind != _Kind.keep)
              Positioned(
                left: 0,
                right: 0,
                top: pad.top + 64,
                bottom: 0,
                child: Semantics(
                  button: true,
                  label: 'Next card',
                  onTap: _next,
                  child: GestureDetector(
                    behavior: HitTestBehavior.translucent,
                    excludeFromSemantics: true,
                    onTapDown: (_) => _hold(),
                    onTapUp: (d) => _tap(d, box.maxWidth),
                    onTapCancel: _release,
                    onLongPressEnd: (_) => _release(),
                    onLongPress: () {},
                    onVerticalDragEnd: (d) => (d.primaryVelocity ?? 0) > 400 ? Navigator.pop(context) : null,
                    onHorizontalDragEnd: (d) => _go(_i + ((d.primaryVelocity ?? 0) < 0 ? 1 : -1)),
                  ),
                ),
              ),
            // Above the tapping layer: the one print that opens.
            if (kind == _Kind.best) Positioned.fill(top: pad.top, bottom: pad.bottom, child: _BestHit(stage: stage, onOpen: (from) => _openPhoto(r.best!, from))),
            Positioned(
              left: 14,
              right: 14,
              top: pad.top + 12,
              child: Column(
                children: [
                  Semantics(
                    label: 'Card ${_i + 1} of ${_cards.length}',
                    child: AnimatedBuilder(
                      animation: _clock,
                      builder: (_, _) => Row(
                        children: [
                          for (var i = 0; i < _cards.length; i++) ...[
                            if (i > 0) const SizedBox(width: 4),
                            Expanded(
                              child: ClipRRect(
                                borderRadius: BorderRadius.circular(9),
                                child: LinearProgressIndicator(
                                  minHeight: 4,
                                  value: i < _i || (i == _i && (_byHand || kind == _Kind.keep)) ? 1 : (i == _i ? _clock.value : 0),
                                  backgroundColor: fg.withValues(alpha: .3),
                                  color: fg,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          widget.eventName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: c.t(14, w: FontWeight.w700, color: fg).copyWith(shadows: kind == _Kind.last ? const [Shadow(color: Color(0x99000000), blurRadius: 8)] : null),
                        ),
                      ),
                      Transform.translate(
                        offset: const Offset(8, 0),
                        child: IconBtn(Ic.x, label: 'Close the recap', size: 24, color: fg, onTap: () => Navigator.pop(context)),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        );
      },
    );
  }
}

const _wallSpots = [
  Spot(-30, 92, 150, 172, -8),
  Spot(118, 78, 150, 172, 4),
  Spot(256, 98, 150, 172, 9),
  Spot(-14, 258, 146, 168, 6),
  Spot(128, 248, 152, 174, -5),
  Spot(262, 266, 146, 168, -9),
  Spot(60, 412, 150, 172, 7),
  Spot(206, 420, 156, 178, -4),
];

Widget _head(BuildContext context, String title, String sub) {
  final c = context.ds, ink = DefaultTextStyle.of(context).style.color;
  return Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Semantics(header: true, liveRegion: true, child: Text(title, style: c.h(title.length > 34 ? 34 : 42, color: ink, height: 1))),
      const SizedBox(height: 6),
      Text(sub, style: c.t(16, color: ink)),
    ],
  );
}

String _by(BuildContext context, Photo p) {
  final you = context.read<Session?>()?.me?.user.id;
  final who = p.uploaderId != null && p.uploaderId == you
      ? 'You'
      : p.uploaderName == null
      ? null
      : firstName(p.uploaderName!);
  return who == null ? '' : ' $who added it.';
}

/// Prints all over, and how many there were.
class _Wall extends StatelessWidget {
  const _Wall(this.r);
  final Recap r;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    final from = [if (r.people > 1) '${num0(r.people)} people added them', if (r.videos > 0) 'and there are ${plural(r.videos, 'video')} too'];
    final line = from.isEmpty
        ? null
        : r.people > 1
        ? '${from.join(', ')}.'
        : 'And ${plural(r.videos, 'video')} too.';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: LayoutBuilder(
            builder: (_, box) {
              // Drawn for 390 across; the rows close up when the words under them need the room.
              final k = math.min(box.maxWidth / 390, box.maxHeight / 480).clamp(.5, 1.9), off = (box.maxWidth - 390 * k) / 2;
              final ky = ((box.maxHeight - 178 * k) / 420).clamp(.2, k);
              return Stack(
                clipBehavior: Clip.none,
                children: [
                  for (final (i, p) in r.wall.take(8).indexed)
                    Positioned(
                      left: off + _wallSpots[i].x * k,
                      top: 10 + _wallSpots[i].y * ky,
                      child: DropIn(
                        delay: Duration(milliseconds: i * 130),
                        child: Print(
                          width: _wallSpots[i].w * k,
                          height: _wallSpots[i].h * k,
                          turn: _wallSpots[i].turn,
                          child: SizedBox.expand(child: Develop(delay: Duration(milliseconds: i * 130), child: PhotoPic(p, decodeWidth: 190 * k))),
                        ),
                      ),
                    ),
                ],
              );
            },
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 34),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Play(
                duration: const Duration(milliseconds: 1400),
                curve: Curves.easeOut,
                builder: (_, t, _) => Semantics(
                  label: num0(r.photos),
                  excludeSemantics: true,
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text(num0((r.photos * t).round()), style: c.h(92, color: c.ht, height: .9, em: -.045)),
                  ),
                ),
              ),
              const SizedBox(height: 4),
              Text('${r.photos == 1 ? 'photo' : 'photos'} in ${r.days > 1 ? '${inWords(r.days).toLowerCase()} days' : 'one day'}', style: c.h(31, color: c.ht)),
              if (line != null) ...[const SizedBox(height: 8), Text(line, style: c.t(16, color: c.ht))],
            ],
          ),
        ),
      ],
    );
  }
}

({Rect box, double k}) _bestBox(Size s) {
  // Between the words and the bottom, as big as fits.
  final k = math.min(s.width / 390, (s.height - 236) / 500).clamp(.5, 1.7);
  final w = 322 * k, h = 456 * k;
  return (box: Rect.fromLTWH((s.width - w) / 2, math.max(214, s.height - h - 40 - (s.height - 236 - h - 30) / 2), w, h), k: k);
}

/// The one of you.
class _Best extends StatelessWidget {
  const _Best(this.r, {required this.stage, required this.onOpen});
  final Recap r;
  final Size stage;
  final void Function(Photo photo, Rect? from) onOpen;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, p = r.best!, at = _bestBox(stage);
    final when = p.takenAt == null ? '' : '${DateFormat('EEEE').format(p.takenAt!)}, ${clock(p.takenAt!)}.';
    return Stack(
      children: [
        Positioned(left: 20, right: 20, top: 84, child: _head(context, 'Look at you', r.mine == 1 ? "You're in one photo, and it's this one." : "You're in ${num0(r.mine)} photos. This is the one you'll want.")),
        Positioned.fromRect(
          rect: at.box,
          child: DropIn(
            child: Transform.rotate(
              angle: -3 * math.pi / 180,
              child: Container(
                padding: EdgeInsets.all(13 * at.k),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(8), boxShadow: Print.shadows),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Expanded(
                      child: ClipRRect(borderRadius: BorderRadius.circular(3), child: Develop(child: PhotoPic(p, size: PicSize.preview, decodeWidth: at.box.width, behind: PhotoPic(p)))),
                    ),
                    SizedBox(height: 12 * at.k),
                    SizedBox(
                      height: math.max(24, 35 * at.k),
                      child: Text('$when${_by(context, p)}'.trim(), maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(15, w: FontWeight.w700, color: Ds.printInk)),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _BestHit extends StatelessWidget {
  const _BestHit({required this.stage, required this.onOpen});
  final Size stage;
  final void Function(Rect? from) onOpen;

  @override
  Widget build(BuildContext context) => Stack(
    children: [
      Positioned.fromRect(
        rect: _bestBox(stage).box,
        child: Semantics(
          button: true,
          label: 'Open this photo',
          onTap: () => onOpen(null),
          child: Builder(
            builder: (at) => GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () {
                final b = at.findRenderObject()! as RenderBox;
                onOpen((b.localToGlobal(Offset.zero) & b.size).deflate(14));
              },
            ),
          ),
        ),
      ),
    ],
  );
}

/// Who added the most, on a podium.
class _Adders extends StatelessWidget {
  const _Adders(this.r);
  final Recap r;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, by = r.addedBy, top = by.first, max = top.count;
    // The tallest in the middle, the way a podium stands.
    final order = switch (by.length) {
      2 => [0, 1],
      3 => [2, 0, 1],
      _ => [2, 0, 1, 3],
    };
    final self = context.select<Session?, Person?>((s) => s?.me?.self);
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 84, 20, 40),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _head(context, '${top.isYou ? 'You' : firstName(top.name)} never put the phone down', ['Added ${num0(top.count)}.', ?rollsWorth(top.count)].join(' ')),
          const SizedBox(height: 14),
          Expanded(
            child: LayoutBuilder(
              builder: (context, box) {
                final tall = math.max(80.0, math.min(540.0, box.maxHeight) - 82);
                return Row(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              for (final (n, i) in order.indexed) ...[
                if (n > 0) const SizedBox(width: 10),
                Flexible(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 170),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(num0(by[i].count), style: c.h(25, color: c.ht)),
                        const SizedBox(height: 8),
                        GrowUp(
                          duration: const Duration(milliseconds: 700),
                          delay: Duration(milliseconds: i * 180),
                          child: Container(
                            height: math.max(78, tall * by[i].count / max),
                            width: double.infinity,
                            alignment: Alignment.topCenter,
                            padding: const EdgeInsets.only(top: 10),
                            decoration: BoxDecoration(color: i == 0 ? c.a : c.hk, borderRadius: BorderRadius.circular(18)),
                            child: Avatar(name: by[i].name, url: by[i].isYou ? self?.selfieUrl : null, cacheKey: self?.selfieCacheKey, size: 58, rim: Colors.white),
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(by[i].isYou ? 'You' : firstName(by[i].name), maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(13.5, w: FontWeight.w700, color: c.ht)),
                      ],
                    ),
                  ),
                ),
              ],
            ],
          );
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// The hour the most photos came from, among the hours around it.
class _Hour extends StatelessWidget {
  const _Hour(this.r, {required this.stage});
  final Recap r;
  final Size stage;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, b = r.busiest!;
    // Nine bars fit; keep the busy one near the middle.
    final fits = stage.width > 600 ? 18 : 9;
    final all = b.hours, peak = all.indexWhere((h) => h.$1 == b.hour);
    final from = all.length <= fits ? 0 : (peak - fits ~/ 2).clamp(0, all.length - fits);
    final hours = all.skip(from).take(fits).toList();
    final max = hours.fold(1, (m, h) => math.max(m, h.$2));
    final day = b.day == null ? null : DateFormat('EEEE').format(b.day!);
    final k = math.min(stage.width / 390, stage.height / 844).clamp(.6, 1.5);
    final tall = math.min(250.0, stage.height * .3);
    final lit = c.isDark ? Colors.white : c.p, span = hourSpan(b.hour);
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 84, 20, 44),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _head(context, '${span[0].toUpperCase()}${span.substring(1)} was the wild hour', '${plural(b.count, 'photo')}${day == null ? '' : ' on $day'}, in just that hour.'),
          Expanded(
            child: LayoutBuilder(
              builder: (_, box) {
                final pk = math.min(k, (box.maxHeight - 34) / 206);
                if (b.photo == null || pk < .3) return const SizedBox();
                return Align(
                  alignment: const Alignment(1, -.4),
                  child: Padding(
                    padding: EdgeInsets.only(right: 14 * k),
                    child: DropIn(
                      delay: const Duration(milliseconds: 260),
                      child: Print(width: 184 * pk, height: 206 * pk, turn: 5, child: SizedBox.expand(child: Develop(delay: const Duration(milliseconds: 260), child: PhotoPic(b.photo!, decodeWidth: 200 * pk)))),
                    ),
                  ),
                );
              },
            ),
          ),
          Semantics(
            label: 'Photos by the hour${day == null ? '' : ' on $day'}, most between $span',
            excludeSemantics: true,
            child: Column(
              children: [
                SizedBox(
                  height: tall,
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      for (final (i, h) in hours.indexed) ...[
                        if (i > 0) const SizedBox(width: 6),
                        Expanded(
                          child: GrowUp(
                            duration: const Duration(milliseconds: 600),
                            delay: Duration(milliseconds: i * 60),
                            child: Container(
                              height: math.max(5, tall * .76 * h.$2 / max),
                              decoration: BoxDecoration(color: h.$1 == b.hour ? lit : c.at.withValues(alpha: .26), borderRadius: BorderRadius.circular(8)),
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    for (final (i, h) in hours.indexed) ...[
                      if (i > 0) const SizedBox(width: 6),
                      Expanded(
                        child: Text('${h.$1 % 12 == 0 ? 12 : h.$1 % 12}', maxLines: 1, textAlign: TextAlign.center, style: c.t(12.5, w: FontWeight.w700, color: c.at).copyWith(fontFeatures: Ds.tabular)),
                      ),
                    ],
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// The last photo of all, filling the screen.
class _Last extends StatelessWidget {
  const _Last(this.p, {required this.inset});
  final Photo p;
  final EdgeInsets inset;

  @override
  Widget build(BuildContext context) => Stack(
    fit: StackFit.expand,
    children: [
      Play(
        duration: const Duration(seconds: 7),
        curve: Curves.easeOut,
        child: PhotoPic(p, size: PicSize.preview, onDark: true, decodeWidth: MediaQuery.sizeOf(context).height * p.aspect.clamp(.6, 1.6), behind: PhotoPic(p, onDark: true)),
        builder: (_, t, child) => ClipRect(child: Transform.scale(scale: 1 + .14 * t, child: child)),
      ),
      const DecoratedBox(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Color(0x8C09050E), Color(0x0009050E), Color(0x0009050E), Color(0xC209050E)],
            stops: [0, .34, .5, 1],
          ),
        ),
      ),
      Positioned(
        left: 20,
        right: 20,
        bottom: 44 + inset.bottom,
        child: _head(context, 'And then, the last photo', '${p.takenAt == null ? '' : '${DateFormat('EEEE').format(p.takenAt!)}, ${clock(p.takenAt!)}.'}${_by(context, p)}'.trim()),
      ),
    ],
  );
}

/// What to take away.
class _Keep extends StatelessWidget {
  const _Keep(this.r, {required this.stage, required this.sharing, required this.onSave, required this.onAgain, required this.onShare, required this.onOpen});
  final Recap r;
  final Size stage;
  final bool sharing;
  final VoidCallback onSave, onAgain, onShare, onOpen;

  static const _spots = [Spot(14, 30, 150, 176, -9), Spot(222, 16, 150, 176, 8), Spot(20, 190, 150, 176, 7), Spot(216, 186, 150, 176, -7), Spot(118, 208, 150, 176, 3), Spot(116, 14, 150, 176, -2), Spot(120, 108, 150, 176, 4)];

  @override
  Widget build(BuildContext context) {
    final c = context.ds, mine = r.mine > 0 && r.minePhotos.isNotEmpty;
    final photos = (mine ? r.minePhotos : r.wall).take(7).toList();
    // The middle ones go on last, so a few still lie well.
    final spots = photos.length >= 6 ? _spots.sublist(7 - photos.length) : const [Spot(14, 60, 150, 176, -9), Spot(222, 50, 150, 176, 8), Spot(118, 90, 150, 176, -2), Spot(40, 196, 150, 176, 6), Spot(200, 200, 150, 176, -6)];
    final k = math.min(stage.width / 390, (stage.height - 300) / 400).clamp(.4, 1.5), off = (stage.width - 390 * k) / 2;
    return Stack(
      children: [
        for (final (i, p) in photos.indexed)
          Positioned(
            left: off + spots[i].x * k,
            top: 72 + spots[i].y * k,
            child: DropIn(
              delay: Duration(milliseconds: i * 90),
              child: Print(width: 150 * k, height: 176 * k, turn: spots[i].turn, child: SizedBox.expand(child: PhotoPic(p, decodeWidth: 170 * k))),
            ),
          ),
        Positioned(
          left: 20,
          right: 20,
          bottom: 24,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Semantics(header: true, child: Text(mine ? "Keep the ones you're in" : "That's the whole story", style: c.h(38, color: c.ht, height: 1))),
              const SizedBox(height: 14),
              if (mine) Btn(r.mine == 1 ? 'Save it' : 'Save all ${num0(r.mine)}', icon: Ic.save, kind: BtnKind.hero, tall: true, onTap: onSave) else Btn('Open the album', icon: Ic.prints, kind: BtnKind.hero, tall: true, onTap: onOpen),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(child: Btn('Watch again', icon: Ic.again, kind: BtnKind.heroSoft, onTap: onAgain)),
                  const SizedBox(width: 10),
                  Expanded(child: Btn('Share recap', icon: Ic.share, kind: BtnKind.heroSoft, busy: sharing, onTap: onShare)),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// The picture that gets shared: the wall, the name, the count.
class _ShareCard extends StatelessWidget {
  const _ShareCard({required this.recap, required this.name});
  final Recap recap;
  final String name;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return ColoredBox(
      color: c.hero,
      child: ClipRect(
        child: MediaQuery.withNoTextScaling(
          child: Stack(
            children: [
              for (final (i, p) in recap.wall.take(8).indexed)
                Positioned(
                  left: _wallSpots[i].x,
                  top: _wallSpots[i].y - 90,
                  child: Print(width: _wallSpots[i].w, height: _wallSpots[i].h, turn: _wallSpots[i].turn, child: SizedBox.expand(child: PhotoPic(p, decodeWidth: 190))),
                ),
              Positioned(
                left: 20,
                right: 20,
                bottom: 22,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(name, maxLines: 2, overflow: TextOverflow.ellipsis, style: c.h(32, color: c.ht, height: 1)),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(child: Text(_RecapScreenState._totals(recap), style: c.t(17, w: FontWeight.w700, color: c.ht))),
                        const LogoMark(size: 30),
                        const SizedBox(width: 7),
                        Text('InFrame', style: c.h(19, color: c.ht)),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
