import 'dart:async';
import 'dart:io';
import 'dart:math' as math;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../state/changes.dart';
import '../state/nav.dart';
import '../state/session.dart';
import '../theme.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';

enum SelfieEnd {
  /// The face was saved.
  saved,

  /// …and they want to see its photos in the event it was opened from.
  see,
}

/// One clear photo of someone, then every photo they're in, dropping onto the table one by one.
/// [person] null: you. [first]: right after signing up.
Future<SelfieEnd?> openSelfie(BuildContext context, {Person? person, String? eventId, bool first = false}) async {
  final session = context.read<Session>();
  var who = person ?? session.me?.self;
  if (who == null) {
    await session.reloadMe();
    who = session.me?.self;
    if (who == null) {
      if (context.mounted) say(context, "Couldn't reach InFrame. Check your connection");
      return null;
    }
  }
  if (!context.mounted) return null;
  final end = await Navigator.of(context, rootNavigator: true).push<SelfieEnd>(upRoute(SelfieFlow(person: who, eventId: eventId, first: first)));
  if (end != null) {
    session.reloadMe();
    changes.bump();
  }
  return end;
}

enum _Step { ready, look, pile, grid, none }

class SelfieFlow extends StatefulWidget {
  const SelfieFlow({super.key, required this.person, this.eventId, this.first = false, this.pick});
  final Person person;
  final String? eventId;
  final bool first;

  /// Tests hand over a photo instead of opening the camera.
  @visibleForTesting
  final Future<String?> Function(bool camera)? pick;

  @override
  State<SelfieFlow> createState() => _SelfieFlowState();
}

class _SelfieFlowState extends State<SelfieFlow> with TickerProviderStateMixin {
  _Step _step = _Step.ready;
  String? _file, _problem;
  bool _saved = false;

  /// How many photos there are to look through, and a few of them to show going by.
  int _all = 0;
  List<Photo> _passing = [];

  // What was found
  List<Photo> _photos = [];
  int _total = 0, _n = 0;
  String _where = '';
  bool _here = false;
  Timer? _count;

  /// The ring around the face: runs ahead slowly and completes when the answer is in.
  late final _ring = AnimationController(vsync: this, duration: const Duration(seconds: 9));
  late final _settle = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100));

  bool get _self => widget.person.isSelf;
  String get _name => _self ? 'you' : widget.person.name;

  @override
  void initState() {
    super.initState();
    _peek();
  }

  @override
  void dispose() {
    _count?.cancel();
    _ring.dispose();
    _settle.dispose();
    super.dispose();
  }

  Future<void> _peek() async {
    try {
      final res = await api.get<Map<String, dynamic>>('/api/events', query: {'today': isoDay(today())});
      final all = [for (final e in res['events'] as List) EventSummary(Map<String, dynamic>.from(e as Map))];
      if (!mounted) return;
      setState(() {
        _all = all.fold(0, (n, e) => n + e.photoCount - e.videoCount);
        _passing = [for (final e in all) ...e.photos.where((p) => !p.isVideo)].take(12).toList();
      });
    } on ApiException {
      // The words do without the number.
    }
  }

  Future<String?> _take(bool camera) async {
    if (widget.pick != null) return widget.pick!(camera);
    final f = await ImagePicker().pickImage(source: camera ? ImageSource.camera : ImageSource.gallery, preferredCameraDevice: CameraDevice.front, maxWidth: 1600, maxHeight: 1600, imageQuality: 90);
    return f?.path;
  }

  Future<void> _shoot(bool camera) async {
    String? path;
    try {
      path = await _take(camera);
    } on PlatformException {
      if (mounted) setState(() => _problem = camera ? 'Let InFrame use your camera, or pick a photo you have.' : "Couldn't open your photos.");
      return;
    }
    if (path == null || !mounted) return;
    HapticFeedback.mediumImpact();
    final began = DateTime.now(), still = stillness(context);
    setState(() {
      _file = path;
      _problem = null;
      _step = _Step.look;
    });
    still ? _ring.value = .9 : _ring.animateTo(.92, curve: Curves.easeOutCubic);
    try {
      await api.upload<Map<String, dynamic>>('/api/people/${widget.person.id}/selfie', () => FormData.fromMap({'file': MultipartFile.fromFileSync(path!, filename: 'selfie.jpg')}));
      _saved = true;
      await _findPhotos();
      // Long enough to read what's happening, however quick the server was.
      final left = const Duration(milliseconds: 1400) - DateTime.now().difference(began);
      if (!still && left > Duration.zero) await Future<void>.delayed(left);
      if (!mounted) return;
      if (!still) await _ring.animateTo(1, duration: const Duration(milliseconds: 260));
      if (!mounted) return;
      if (_total == 0) return setState(() => _step = _Step.none);
      _show();
    } on ApiException catch (e) {
      if (!mounted) return;
      _ring.value = 0;
      setState(() {
        // Saved, but what was found didn't come through: say only what's sure.
        if (_saved) _all = 0;
        _step = _saved ? _Step.none : _Step.ready;
        _problem = _saved ? null : e.message;
      });
    }
  }

  Future<void> _findPhotos() async {
    final res = await api.get<Map<String, dynamic>>('/api/me/found', query: {'personId': widget.person.id, 'each': 10});
    final found = Found(res);
    final here = found.events.where((e) => e.id == widget.eventId && e.count > 0).firstOrNull;
    if (here != null) {
      _here = true;
      _total = here.count;
      _photos = here.photos.take(10).toList();
      _where = 'in ${here.name}';
      return;
    }
    _total = found.total;
    // A few from each event, taking turns.
    final out = <Photo>[];
    for (var i = 0; out.length < 10 && i < 10; i++) {
      for (final e in found.events) {
        if (i < e.photos.length && out.length < 10) out.add(e.photos[i]);
      }
    }
    _photos = out;
    _where = found.events.length == 1 ? 'in ${found.events.first.name}' : 'in ${num0(found.events.length)} events';
  }

  void _show() {
    _count?.cancel();
    _settle.value = 0;
    if (stillness(context)) {
      _settle.value = 1;
      setState(() {
        _n = _total;
        _step = _Step.grid;
      });
      return;
    }
    setState(() {
      _n = 0;
      _step = _Step.pile;
    });
    // About four seconds for however many there are: a few at a time when there are lots.
    final ticks = math.min(_total, 56), every = Duration(milliseconds: math.max(70, 3900 ~/ math.max(ticks, _photos.length)));
    var tick = 0;
    _count = Timer.periodic(every, (t) {
      if (!mounted) return t.cancel();
      tick++;
      setState(() => _n = math.min(_total, (_total * tick / ticks).ceil()));
      if (_n < _total) return;
      t.cancel();
      _count = Timer(const Duration(milliseconds: 800), () {
        if (!mounted) return;
        HapticFeedback.mediumImpact();
        setState(() => _step = _Step.grid);
        _settle.forward();
      });
    });
  }

  void _close() => Navigator.pop(context, _saved ? SelfieEnd.saved : null);

  void _see() {
    if (_here) return Navigator.pop(context, SelfieEnd.see);
    Navigator.pop(context, SelfieEnd.saved);
    youPerson.value = _self ? null : widget.person.id;
    goHome(HomeTab.you);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.ds, cam = _step == _Step.ready || _step == _Step.look;
    final fg = cam ? Colors.white : c.ht;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (done, _) => done ? null : _close(),
      child: AnnotatedRegion<SystemUiOverlayStyle>(
        value: Ds.bars(c, onPhoto: cam || c.look != DsLook.pop).copyWith(systemNavigationBarColor: cam ? Ds.booth : c.hero),
        child: AnimatedContainer(
          duration: stillness(context) ? Duration.zero : const Duration(milliseconds: 500),
          color: cam ? Ds.booth : c.hero,
          child: Material(
            type: MaterialType.transparency,
            child: SafeArea(
              child: DefaultTextStyle(
                style: c.t(16, color: fg),
                child: switch (_step) {
                  _Step.ready || _Step.look => _camera(context),
                  _Step.none => _none(context),
                  _ => _found(context),
                },
              ),
            ),
          ),
        ),
      ),
    );
  }

  // ─── The camera ──────────────────────────────────────────────────────────

  Widget _camera(BuildContext context) {
    final c = context.ds, ready = _step == _Step.ready;
    final first = firstName(context.select<Session, String>((s) => s.me?.user.name ?? ''));
    return LayoutBuilder(
      builder: (context, box) => SingleChildScrollView(
        child: ConstrainedBox(
          constraints: BoxConstraints(minHeight: box.maxHeight),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(8, 10, 8, 0),
                child: Row(
                  children: [
                    if (ready) IconBtn(Ic.x, label: 'Close', size: 24, color: Colors.white, onTap: _close) else const SizedBox(height: 44),
                    const Spacer(),
                    if (widget.first && ready) TextLink('Not now', size: 14.5, color: Colors.white, pad: const EdgeInsets.symmetric(horizontal: 12), onTap: _close),
                  ],
                ),
              ),
              Padding(padding: const EdgeInsets.symmetric(vertical: 20), child: _face(context, box, ready)),
              if (ready)
                Padding(
                  padding: const EdgeInsets.fromLTRB(24, 0, 24, 20),
                  child: Rise(
                    child: Column(
                      children: [
                        Semantics(
                          header: true,
                          child: Text(
                            !_self
                                ? 'A clear photo of ${widget.person.name}'
                                : widget.first && first.isNotEmpty
                                ? 'Hi $first. Show us your face'
                                : 'Fill the circle',
                            textAlign: TextAlign.center,
                            style: c.h(32, color: Colors.white),
                          ),
                        ),
                        const SizedBox(height: 14),
                        Text(
                          _self ? 'We only use it to find your photos. Other guests never see it.' : "We only use it to find ${widget.person.name}'s photos. Nobody else sees it.",
                          textAlign: TextAlign.center,
                          style: c.t(15, color: Ds.onDark),
                        ),
                        const SizedBox(height: 14),
                        if (_problem != null) ...[
                          Semantics(
                            liveRegion: true,
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                              decoration: BoxDecoration(color: Ds.rosePale, borderRadius: BorderRadius.circular(16)),
                              child: Row(
                                children: [
                                  const DsIcon(Ic.alert, size: 20, color: Ds.printInk),
                                  const SizedBox(width: 10),
                                  Expanded(child: Text(_problem!, style: c.t(14, w: FontWeight.w700, color: Ds.printInk))),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(height: 14),
                        ],
                        Wrap(
                          alignment: WrapAlignment.center,
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            for (final t in ['Face the light', 'No sunglasses', _self ? 'Just you' : 'Just ${widget.person.name}'])
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
                                decoration: BoxDecoration(color: const Color(0x21FFFFFF), borderRadius: BorderRadius.circular(99)),
                                child: Text(t, style: c.t(13, w: FontWeight.w600, color: Colors.white)),
                              ),
                          ],
                        ),
                        const SizedBox(height: 22),
                        Press(
                          to: .92,
                          label: 'Take the photo',
                          onTap: () => _shoot(true),
                          child: Container(
                            width: 84,
                            height: 84,
                            padding: const EdgeInsets.all(5),
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              border: Border.all(color: Colors.white, width: 5),
                            ),
                            child: const DecoratedBox(decoration: BoxDecoration(shape: BoxShape.circle, color: Ds.roseDeep)),
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextLink('Use a photo I have', size: 14.5, color: Colors.white, pad: const EdgeInsets.symmetric(horizontal: 16), onTap: () => _shoot(false)),
                      ],
                    ),
                  ),
                )
              else
                Column(
                  children: [
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 24),
                      child: Semantics(
                        liveRegion: true,
                        child: Text(_all > 1 ? 'Looking through ${num0(_all)} photos' : 'Learning ${_self ? 'your' : "${widget.person.name}'s"} face', textAlign: TextAlign.center, style: c.h(34, color: Colors.white)),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(_all > 1 ? 'In every event you are part of' : 'This takes a moment', style: c.t(17, w: FontWeight.w700, color: Ds.rosePale)),
                    const SizedBox(height: 44),
                    SizedBox(height: 92, child: _passing.isEmpty ? null : _Stream(_passing)),
                    const SizedBox(height: 60),
                  ],
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _face(BuildContext context, BoxConstraints box, bool ready) {
    // What's under it, down to the button, is worth more than a big circle.
    final under = 258 + 215 * MediaQuery.textScalerOf(context).scale(1);
    final size = math.min(300.0, math.max(120.0, math.min(box.maxHeight * .37, box.maxHeight - under)));
    final k = size / 300;
    final had = widget.person.selfieUrl;
    final Widget picture = _file != null
        ? Image.file(File(_file!), fit: BoxFit.cover, errorBuilder: (_, _, _) => const _NoFace())
        : had != null
        ? Opacity(opacity: .55, child: NetPic(had, cacheKey: widget.person.selfieCacheKey, onDark: true, align: const Alignment(0, -.4)))
        : const _NoFace();
    return SizedBox.square(
      dimension: size,
      child: Stack(
        fit: StackFit.expand,
        children: [
          Padding(
            padding: EdgeInsets.all(17 * k),
            child: Breathe(on: ready, child: ClipOval(child: ColoredBox(color: Ds.unexposed, child: picture))),
          ),
          AnimatedBuilder(animation: _ring, builder: (_, _) => CustomPaint(painter: _RingPainter(ready ? 0 : _ring.value))),
          if (!ready)
            Padding(
              padding: EdgeInsets.all(17 * k),
              child: IgnorePointer(
                child: Play(
                  duration: const Duration(milliseconds: 600),
                  curve: Curves.easeOut,
                  builder: (_, t, _) => Opacity(opacity: .95 * (1 - t), child: const DecoratedBox(decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white))),
                ),
              ),
            ),
        ],
      ),
    );
  }

  // ─── Found ───────────────────────────────────────────────────────────────

  static const _pile = [(14.0, 22.0, -10.0), (188.0, 6.0, 8.0), (100.0, 84.0, -3.0), (6.0, 262.0, 7.0), (196.0, 254.0, -8.0), (96.0, 326.0, 5.0), (40.0, 150.0, 11.0), (176.0, 132.0, -6.0), (22.0, 336.0, -5.0), (110.0, 190.0, 3.0)];

  /// How many in each row once they settle, by how many there are.
  static const _rows = [
    <int>[],
    [1],
    [1, 1],
    [1, 2],
    [2, 2],
    [1, 2, 2],
    [2, 2, 2],
    [2, 3, 2],
    [2, 3, 3],
    [2, 3, 2, 2],
    [2, 3, 2, 3],
  ];
  static const _heights = [
    <double>[],
    [420.0],
    [278.0, 278.0],
    [310.0, 220.0],
    [270.0, 250.0],
    [210.0, 150.0, 130.0],
    [190.0, 180.0, 170.0],
    [205.0, 150.0, 180.0],
    [205.0, 170.0, 160.0],
    [170.0, 138.0, 128.0, 114.0],
    [170.0, 138.0, 128.0, 114.0],
  ];

  static List<Rect> _places(int n) {
    final out = <Rect>[];
    var y = 0.0;
    for (final (r, k) in _rows[n].indexed) {
      final h = _heights[n][r];
      final widths = switch (k) {
        1 => [358.0],
        2 => r.isEven && r > 0 ? [160.0, 195.0] : [184.0, 171.0],
        _ => [118.0, 118.0, 116.0],
      };
      var x = 16.0;
      for (final w in widths) {
        out.add(Rect.fromLTWH(x, y, w, h));
        x += w + 3;
      }
      y += h + 3;
    }
    return out;
  }

  Widget _found(BuildContext context) {
    final c = context.ds, grid = _step == _Step.grid, len = _photos.length;
    final shown = grid ? len : (_n / math.max(1, _total) * len).ceil().clamp(0, len);
    final places = _places(len);
    return LayoutBuilder(
      builder: (context, box) {
        final k = math.min(box.maxWidth / 390, (box.maxHeight - 100 - 146) / 566).clamp(.4, 1.6);
        final left = (box.maxWidth - 390 * k) / 2;
        return Stack(
          fit: StackFit.expand,
          clipBehavior: Clip.hardEdge,
          children: [
            Positioned(
              left: left,
              top: 100,
              width: 390 * k,
              height: 566 * k,
              child: AnimatedBuilder(
                animation: _settle,
                builder: (context, _) => Stack(
                  clipBehavior: Clip.none,
                  children: [for (var i = 0; i < shown; i++) _print(context, i, k, places[i])],
                ),
              ),
            ),
            Positioned(
              left: 20,
              right: 130,
              top: 12,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Play(
                    replay: grid,
                    duration: const Duration(milliseconds: 420),
                    curve: const Cubic(.2, 1.25, .4, 1),
                    builder: (_, t, child) => Transform.scale(scale: .86 + .14 * t, alignment: Alignment.centerLeft, child: child),
                    child: Semantics(
                      header: true,
                      liveRegion: true,
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: Text(grid ? 'Found $_name' : 'Is this $_name?', style: c.h(grid ? 41 : 36, color: c.ht)),
                      ),
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    grid
                        ? _where
                        : _n < math.min(8, _total * .3)
                        ? "Here's one"
                        : _n < _total * .6
                        ? 'And another'
                        : 'Nearly there',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: c.t(16, color: c.ht),
                  ),
                ],
              ),
            ),
            Positioned(
              right: 20,
              top: 2,
              child: ExcludeSemantics(
                excluding: !grid,
                child: MediaQuery.withNoTextScaling(child: Text(num0(_n), style: c.h(_total > 999 ? 52 : 78, color: c.ht, height: 1, em: -.05))),
              ),
            ),
            if (grid)
              Positioned(
                left: 20,
                right: 20,
                bottom: 16,
                child: Rise(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Btn(_total == 1 ? 'See it' : 'See all ${num0(_total)}', kind: BtnKind.hero, tall: true, onTap: _see),
                      const SizedBox(height: 10),
                      Btn('Watch again', icon: Ic.again, kind: BtnKind.heroSoft, onTap: _show),
                    ],
                  ),
                ),
              )
            else
              Positioned(right: 12, bottom: 12, child: TextLink('Skip', size: 14.5, color: c.ht, pad: const EdgeInsets.symmetric(horizontal: 12), onTap: _skip)),
          ],
        );
      },
    );
  }

  void _skip() {
    _count?.cancel();
    setState(() {
      _n = _total;
      _step = _Step.grid;
    });
    _settle.forward();
  }

  Widget _print(BuildContext context, int i, double k, Rect to) {
    final (x, y, turn) = _pile[i];
    final from = Rect.fromLTWH(x, y, 190, 224);
    // 35 ms after the one before it, three quarters of a second each.
    final ms = _settle.value * 1100, raw = ((ms - i * 35) / 750).clamp(0.0, 1.0);
    final t = const Cubic(.3, 1.05, .4, 1).transform(raw), flat = t.clamp(0.0, 1.0);
    final r = Rect.lerp(from, to, t)!;
    return Positioned(
      key: ValueKey(_photos[i].id),
      left: r.left * k,
      top: r.top * k,
      child: DropIn(
        child: Print(
          width: r.width * k,
          height: r.height * k,
          turn: turn * (1 - t),
          pad: EdgeInsets.lerp(const EdgeInsets.fromLTRB(8, 8, 8, 24), EdgeInsets.zero, flat)!,
          radius: 7 - 4 * flat,
          shadow: flat < .5,
          child: SizedBox.expand(child: Develop(child: PhotoPic(_photos[i], decodeWidth: 220))),
        ),
      ),
    );
  }

  Widget _none(BuildContext context) {
    final c = context.ds;
    return Column(
      children: [
        Expanded(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 24),
              child: Rise(
                child: Column(
                  children: [
                    Pop(
                      child: Container(
                        width: 96,
                        height: 96,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(shape: BoxShape.circle, color: c.ht),
                        child: DsIcon(Ic.check, size: 48, stroke: 2.6, color: c.hero),
                      ),
                    ),
                    const SizedBox(height: 14),
                    Semantics(header: true, child: Text('Face saved', style: c.h(34, color: c.ht))),
                    const SizedBox(height: 12),
                    Text(
                      _all > 0 ? "$_capName not in any photo yet. We'll look in every new one as it arrives." : "We'll look for $_name in every photo from now on.",
                      textAlign: TextAlign.center,
                      style: c.t(16, color: c.ht),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        Padding(padding: const EdgeInsets.fromLTRB(20, 0, 20, 20), child: SizedBox(width: double.infinity, child: Btn('Done', kind: BtnKind.hero, tall: true, onTap: _close))),
      ],
    );
  }

  String get _capName => _self ? "You're" : '${widget.person.name} is';
}

class _NoFace extends StatelessWidget {
  const _NoFace();

  @override
  Widget build(BuildContext context) => const Center(child: DsIcon(Ic.user, size: 120, stroke: 1, color: Colors.white));
}

class _RingPainter extends CustomPainter {
  const _RingPainter(this.t);
  final double t;

  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 300, c = size.center(Offset.zero);
    final pen = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 7 * k
      ..strokeCap = StrokeCap.round;
    canvas.drawCircle(c, 143 * k, pen..color = const Color(0x33FFFFFF));
    if (t > 0) canvas.drawArc(Rect.fromCircle(center: c, radius: 143 * k), -math.pi / 2, 2 * math.pi * t, false, pen..color = Ds.rose);
  }

  @override
  bool shouldRepaint(_RingPainter old) => old.t != t;
}

/// The event photos being looked through, going by.
class _Stream extends StatelessWidget {
  const _Stream(this.photos);
  final List<Photo> photos;

  @override
  Widget build(BuildContext context) {
    final lap = photos.length * 80.0;
    final times = (MediaQuery.sizeOf(context).width / lap).ceil() + 1;
    final strip = Row(
      children: [
        for (var n = 0; n < times; n++)
          for (final p in photos)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: Container(
                width: 72,
                height: 88,
                padding: const EdgeInsets.all(3),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(6)),
                child: ClipRRect(borderRadius: BorderRadius.circular(3), child: Tint(saturate: .15, brighten: 1.25, contrast: .75, child: PhotoPic(p, size: PicSize.thumb, onDark: true, decodeWidth: 80))),
              ),
            ),
      ],
    );
    return ExcludeSemantics(
      child: ClipRect(
        child: Loop(
          duration: Duration(milliseconds: (lap * 11).round()),
          child: OverflowBox(alignment: Alignment.centerLeft, maxWidth: double.infinity, child: strip),
          builder: (_, t, child) => Transform.translate(offset: Offset(-lap * t, 0), child: child),
        ),
      ),
    );
  }
}
