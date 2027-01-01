import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:video_player/video_player.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../media/actions.dart';
import '../theme.dart';
import '../util/format.dart';
import 'ds/ds.dart';
import 'gallery.dart';

/// Where the viewer's photos come from. The page behind keeps the list: hearts, deletions and photos
/// that load later show in both.
class Shown {
  Shown({required this.list, this.changes, this.near, this.update, this.remove, this.titleOf, this.event, this.you});

  final List<Photo> Function() list;
  final Listenable? changes;

  /// The one being looked at, so the page can fetch what comes after it.
  final void Function(Photo photo)? near;
  final void Function(Photo photo)? update;
  final void Function(Set<String> ids)? remove;
  final String? Function(Photo photo)? titleOf;

  /// The event they're all from, when they are.
  final EventDetail? event;
  final String? you;
}

/// Opens [photo] out of [from], the place it was tapped.
Future<void> openViewer(BuildContext context, {required Shown shown, required Photo photo, Rect? from}) {
  hideToast();
  return Navigator.of(context, rootNavigator: true).push<void>(
    PageRouteBuilder(
      opaque: false,
      transitionDuration: Duration.zero,
      reverseTransitionDuration: Duration.zero,
      pageBuilder: (_, _, _) => Viewer(shown: shown, start: photo, from: from),
    ),
  );
}

class Viewer extends StatefulWidget {
  const Viewer({super.key, required this.shown, required this.start, this.from});
  final Shown shown;
  final Photo start;
  final Rect? from;

  @override
  State<Viewer> createState() => _ViewerState();
}

class _ViewerState extends State<Viewer> with SingleTickerProviderStateMixin {
  late List<Photo> _list = widget.shown.list();
  late int _i = math.max(0, _list.indexWhere((p) => p.id == widget.start.id));
  late final _pages = PageController(initialPage: _i);
  late final _strip = ScrollController(initialScrollOffset: _i * 50.0);

  /// 0: in its tile. 1: filling the screen.
  late final _grow = AnimationController(vsync: this, duration: const Duration(milliseconds: 340), reverseDuration: const Duration(milliseconds: 240));
  Rect? _place;
  bool _started = false, _leaving = false;

  bool _bare = false, _zoomed = false;
  double _pull = 0;
  int _burst = 0;

  /// Details only the photo's own page has: album, whether you may delete it.
  final _details = <String, Photo>{};

  Photo get _photo => _list[_i];
  Photo get _full => _details[_photo.id] ?? _photo;

  @override
  void initState() {
    super.initState();
    if (_list.isEmpty) _list = [widget.start];
    _place = widget.from;
    widget.shown.changes?.addListener(_changed);
    _arrive();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    if (_place == null || stillness(context)) {
      _grow.value = 1;
    } else {
      _grow.forward();
    }
  }

  @override
  void dispose() {
    widget.shown.changes?.removeListener(_changed);
    _pages.dispose();
    _strip.dispose();
    _grow.dispose();
    super.dispose();
  }

  /// The page behind has other photos now: stay on the same one.
  void _changed() {
    if (!mounted || _leaving) return;
    final now = widget.shown.list();
    if (now.isEmpty) {
      Navigator.pop(context);
      return;
    }
    final id = _photo.id;
    final at = now.indexWhere((p) => p.id == id);
    final i = at >= 0 ? at : _i.clamp(0, now.length - 1);
    final moved = i != _i;
    setState(() {
      _list = now;
      _i = i;
    });
    if (moved && _pages.hasClients) _pages.jumpToPage(i);
    if (at < 0) _arrive();
  }

  void _arrive() {
    final p = _photo;
    // After the frame: it may make the page behind load more, which rebuilds it.
    WidgetsBinding.instance.addPostFrameCallback((_) => widget.shown.near?.call(p));
    _detail(p);
  }

  Future<void> _detail(Photo p) async {
    if (_details.containsKey(p.id)) return;
    try {
      final res = await api.get<Map<String, dynamic>>('/api/photos/${p.id}');
      if (mounted) setState(() => _details[p.id] = Photo(Map<String, dynamic>.from(res['photo'] as Map)));
    } on ApiException {
      // What's known already is enough to look at it.
    }
  }

  void _onPage(int i) {
    setState(() {
      _i = i;
      _burst = 0;
      _zoomed = false;
    });
    if (_strip.hasClients) {
      stillness(context) ? _strip.jumpTo(i * 50.0) : _strip.animateTo(i * 50.0, duration: const Duration(milliseconds: 280), curve: Ds.settle);
    }
    _arrive();
  }

  void _step(int by) {
    final to = _i + by;
    if (to < 0 || to >= _list.length) return;
    _goto(to);
  }

  void _goto(int to) {
    if (stillness(context) || (to - _i).abs() > 1) {
      _pages.jumpToPage(to);
    } else {
      _pages.animateToPage(to, duration: const Duration(milliseconds: 240), curve: Ds.settle);
    }
  }

  Future<void> _close() async {
    if (_leaving) return;
    final still = stillness(context);
    _place = Places.of(_photo.id, MediaQuery.sizeOf(context));
    setState(() {
      _leaving = true;
      _bare = true;
    });
    if (!still && _place != null) await _grow.reverse();
    if (mounted) Navigator.pop(context);
  }

  Future<void> _heart() async {
    final p = _photo, on = !p.favorite;
    HapticFeedback.lightImpact();
    _put(p.copyWith({'favorite': on}));
    setState(() => _burst = on ? _burst + 1 : 0);
    try {
      await setFavorite([p.id], on);
    } on ApiException catch (e) {
      _put(p);
      if (mounted) say(context, e.message);
    }
  }

  void _put(Photo p) {
    final i = _list.indexWhere((x) => x.id == p.id);
    if (i >= 0) setState(() => _list = [..._list]..[i] = p);
    if (_details[p.id] case final d?) _details[p.id] = d.copyWith({'favorite': p.favorite});
    widget.shown.update?.call(p);
  }

  String? get _where => switch (widget.shown.event) {
    null => null,
    final e => e.isOwner ? 'your ${providerName(e.storageProvider)}' : "${e.ownerFirst}'s storage",
  };

  Future<void> _delete() async {
    final p = _full;
    final gone = await deletePhotos(context, [p], eventName: widget.shown.event?.name ?? p.eventName, storage: _where);
    if (gone.isEmpty || !mounted) return;
    if (widget.shown.remove != null) {
      widget.shown.remove!(gone);
    } else {
      Navigator.pop(context);
    }
  }

  Future<void> _cover() async {
    final e = widget.shown.event!, was = e.coverPhotoId, id = _photo.id;
    Future<bool> set(String? photo) async {
      try {
        await api.patch<dynamic>('/api/events/${e.id}', {'coverPhotoId': photo});
        coverChanged.value++;
        return true;
      } on ApiException catch (err) {
        if (mounted) say(context, err.message);
        return false;
      }
    }

    if (await set(id) && mounted) say(context, 'This is the cover now', undo: () => set(was));
  }

  void _more() {
    final p = _full, e = widget.shown.event;
    final what = p.isVideo ? 'video' : 'photo';
    choose(
      context,
      title: 'This $what',
      choices: [
        Choice(p.favorite ? 'Remove from favourites' : 'Add to favourites', Ic.heart, _heart),
        Choice('Save to your phone', Ic.save, () => saveToPhone(context, [p])),
        if (e != null && e.isHost && !p.isVideo) Choice('Use as the event cover', Ic.pic, _cover, on: e.coverPhotoId == p.id),
        if (p.canDelete) Choice('Delete for everyone', Ic.trash, _delete, danger: true),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final q = MediaQuery.of(context), size = q.size;
    // The part of the screen photos rest in, clear of the bars above and below.
    final stage = Rect.fromLTRB(0, q.viewPadding.top + 58, size.width, size.height - q.viewPadding.bottom - 148);
    return PopScope(
      canPop: _leaving || _place == null,
      onPopInvokedWithResult: (done, _) => done ? null : _close(),
      child: AnnotatedRegion<SystemUiOverlayStyle>(
        value: Ds.bars(context.ds, onPhoto: true),
        child: ToastArea(
          lift: 150,
          onPhoto: true,
          child: Builder(
            builder: (context) => Material(
              color: Colors.transparent,
              child: DefaultTextStyle(
                style: context.ds.t(14, color: Colors.white),
                child: AnimatedBuilder(
                  animation: _grow,
                  builder: (context, _) {
                    final t = Ds.settle.transform(_grow.value), full = _grow.isCompleted && !_leaving;
                    final fade = (1 - (_pull / 420)).clamp(.35, 1.0);
                    return Stack(
                      fit: StackFit.expand,
                      children: [
                        Opacity(opacity: (_grow.value * fade).clamp(0, 1), child: _Backdrop(_photo)),
                        if (full)
                          Transform.translate(
                            offset: Offset(0, _pull),
                            child: Transform.scale(scale: 1 - math.min(.25, _pull / 1400), child: _pager(stage)),
                          )
                        else if (_place != null)
                          _flying(stage, t),
                        if (!_bare && full) ..._chrome(context, q),
                      ],
                    );
                  },
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// The photo on its way between its tile and the stage.
  Widget _flying(Rect stage, double t) {
    final to = fitted(_photo.aspect, stage).shift(Offset(0, _pull));
    final r = Rect.lerp(_place, to, t)!;
    return Positioned.fromRect(
      rect: r,
      child: ClipRect(child: PhotoPic(_photo, onDark: true, align: Alignment.lerp(const Alignment(0, -.24), Alignment.center, t)!)),
    );
  }

  Widget _pager(Rect stage) => GestureDetector(
    onVerticalDragUpdate: _zoomed ? null : (d) => setState(() => _pull = math.max(0, _pull + d.delta.dy)),
    onVerticalDragEnd: _zoomed
        ? null
        : (d) {
            if (_pull > 100 || (d.primaryVelocity ?? 0) > 900 && _pull > 20) {
              _close();
            } else {
              setState(() => _pull = 0);
            }
          },
    // A little air between photos while swiping.
    child: OverflowBox(
      maxWidth: stage.width + 16,
      child: PageView.builder(
        controller: _pages,
        physics: _zoomed ? const NeverScrollableScrollPhysics() : const PageScrollPhysics(),
        itemCount: _list.length,
        onPageChanged: _onPage,
        itemBuilder: (_, i) {
          final p = _list[i];
          void tap() => setState(() => _bare = !_bare);
          return Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: p.isVideo
                ? VideoPage(key: ValueKey(p.id), photo: p, stage: stage, active: i == _i, onTap: tap)
                : _PhotoPage(key: ValueKey(p.id), photo: p, stage: stage, onTap: tap, onZoom: (z) => z == _zoomed ? null : setState(() => _zoomed = z)),
          );
        },
      ),
    ),
  );

  List<Widget> _chrome(BuildContext context, MediaQueryData q) {
    final c = context.ds, p = _photo, full = _full, w = q.size.width;
    final by = p.uploaderId != null && p.uploaderId == widget.shown.you
        ? 'from you'
        : full.uploaderName != null
        ? 'from ${firstName(full.uploaderName!)}'
        : null;
    final title = widget.shown.titleOf?.call(p) ?? p.eventName ?? (p.isVideo ? 'Video' : 'Photo');
    final arrows = [const Shadow(color: Color(0xB3000000), blurRadius: 4, offset: Offset(0, 1))];
    Widget arrow(String icon, String label, int by, bool can) => Opacity(
      opacity: can ? .9 : .25,
      child: DecoratedBox(
        decoration: BoxDecoration(shape: BoxShape.circle, boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: .22), blurRadius: arrows.first.blurRadius * 3)]),
        child: IconBtn(icon, label: label, size: 26, color: Colors.white, onTap: can ? () => _step(by) : null),
      ),
    );
    return [
      Positioned(
        left: 0,
        right: 0,
        top: 0,
        child: _Fade(
          child: Padding(
            padding: EdgeInsets.fromLTRB(8, 10 + q.viewPadding.top, 8, 0),
            child: Row(
              children: [
                IconBtn(Ic.x, label: 'Close', size: 24, color: Colors.white, onTap: _close),
                const SizedBox(width: 4),
                Expanded(
                  child: Press(
                    to: .98,
                    onTap: () => showDetails(context, full, shown: widget.shown),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minHeight: 44),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(15, w: FontWeight.w700, color: Colors.white, height: 1.3)),
                          Text([takenLine(p.takenAt), ?by].join(' · '), maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(12.5, color: Ds.onDark, height: 1.3)),
                        ],
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 4),
                IconBtn(Ic.more, label: 'More for this ${p.isVideo ? 'video' : 'photo'}', size: 24, stroke: 3.4, color: Colors.white, onTap: _more),
              ],
            ),
          ),
        ),
      ),
      if (_list.length > 1) ...[
        Positioned(left: 6, top: q.size.height * .43 - 22, child: arrow(Ic.back, 'Photo before', -1, _i > 0)),
        Positioned(right: 6, top: q.size.height * .43 - 22, child: arrow(Ic.next, 'Next photo', 1, _i < _list.length - 1)),
      ],
      Positioned(
        left: 0,
        right: 0,
        bottom: 0,
        child: _Fade(
          child: Padding(
            padding: EdgeInsets.only(bottom: 14 + q.viewPadding.bottom),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (_list.length > 1)
                  SizedBox(
                    height: 58,
                    child: ListView.builder(
                      controller: _strip,
                      scrollDirection: Axis.horizontal,
                      itemExtent: 50,
                      padding: EdgeInsets.symmetric(horizontal: math.max(0, w / 2 - 25)),
                      itemCount: _list.length,
                      itemBuilder: (_, i) {
                        final on = i == _i;
                        return Semantics(
                          selected: on,
                          child: Press(
                            label: 'Go to photo ${i + 1}',
                            onTap: () => _goto(i),
                            child: Center(
                              child: AnimatedOpacity(
                                opacity: on ? 1 : .55,
                                duration: const Duration(milliseconds: 200),
                                child: Container(
                                  width: 46,
                                  height: 54,
                                  foregroundDecoration: BoxDecoration(borderRadius: BorderRadius.circular(9), border: Border.all(color: on ? Colors.white : Colors.transparent, width: 2.5)),
                                  clipBehavior: Clip.antiAlias,
                                  decoration: BoxDecoration(borderRadius: BorderRadius.circular(9)),
                                  child: PhotoPic(_list[i], size: PicSize.thumb, onDark: true, decodeWidth: 54),
                                ),
                              ),
                            ),
                          ),
                        );
                      },
                    ),
                  ),
                const SizedBox(height: 10),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  child: Row(
                    children: [
                      Expanded(
                        child: Semantics(
                          selected: p.favorite,
                          child: _Act(
                            'Favourite',
                            HeartBurst(burst: _burst, child: DsIcon(Ic.heart, size: 28, color: p.favorite ? Ds.rose : Colors.white, filled: p.favorite)),
                            _heart,
                          ),
                        ),
                      ),
                      Expanded(child: _Act('Save', const DsIcon(Ic.save, size: 26, color: Colors.white), () => saveToPhone(context, [p]))),
                      Expanded(child: _Act('Share', const DsIcon(Ic.share, size: 26, color: Colors.white), () => sharePhoto(context, p))),
                      Expanded(child: _Act('Details', const DsIcon(Ic.info, size: 26, color: Colors.white), () => showDetails(context, full, shown: widget.shown))),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    ];
  }
}

/// Bumped when a photo became an event's cover, so pages showing it look again.
final coverChanged = ValueNotifier<int>(0);

String providerName(String? provider) => switch (provider) {
  'gdrive' => 'Google Drive',
  'mega' => 'MEGA',
  _ => 'storage',
};

/// The biggest box of this shape that fits in [stage].
Rect fitted(double aspect, Rect stage) {
  final w = math.min(stage.width, stage.height * aspect);
  return Rect.fromCenter(center: stage.center, width: w, height: w / aspect);
}

class _Fade extends StatelessWidget {
  const _Fade({required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) => Play(duration: const Duration(milliseconds: 220), child: child, builder: (_, t, child) => Opacity(opacity: t, child: child));
}

/// Near black, with a breath of the photo's own colours.
class _Backdrop extends StatelessWidget {
  const _Backdrop(this.photo);
  final Photo photo;

  @override
  Widget build(BuildContext context) => ColoredBox(
    color: Ds.stage,
    child: RepaintBoundary(
      child: ClipRect(
        child: Opacity(
          opacity: .22,
          child: Transform.scale(
            scale: 1.2,
            child: ImageFiltered(
              imageFilter: ui.ImageFilter.blur(sigmaX: 34, sigmaY: 34, tileMode: TileMode.mirror),
              child: PhotoPic(photo, size: PicSize.thumb, onDark: true, decodeWidth: 120),
            ),
          ),
        ),
      ),
    ),
  );
}

class _Act extends StatelessWidget {
  const _Act(this.label, this.icon, this.onTap);
  final String label;
  final Widget icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Press(
    onTap: onTap,
    child: ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 56),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          SizedBox(height: 28, child: Center(child: icon)),
          const SizedBox(height: 4),
          Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: context.ds.t(12, w: FontWeight.w600, color: Colors.white, height: 1.3)),
        ],
      ),
    ),
  );
}

class _PhotoPage extends StatefulWidget {
  const _PhotoPage({super.key, required this.photo, required this.stage, required this.onTap, required this.onZoom});
  final Photo photo;
  final Rect stage;
  final VoidCallback onTap;
  final ValueChanged<bool> onZoom;

  @override
  State<_PhotoPage> createState() => _PhotoPageState();
}

class _PhotoPageState extends State<_PhotoPage> {
  final _view = TransformationController();
  Offset _at = Offset.zero;
  bool _in = false;

  @override
  void dispose() {
    _view.dispose();
    super.dispose();
  }

  void _tell() {
    final z = _view.value.getMaxScaleOnAxis() > 1.02;
    if (z != _in) setState(() => _in = z);
    widget.onZoom(z);
  }

  void _double() {
    _view.value = _in ? Matrix4.identity() : (Matrix4.identity()..translateByDouble(-_at.dx * 1.5, -_at.dy * 1.5, 0, 1)..scaleByDouble(2.5, 2.5, 1, 1));
    _tell();
  }

  @override
  Widget build(BuildContext context) => GestureDetector(
    onTap: widget.onTap,
    onDoubleTapDown: (d) => _at = d.localPosition,
    onDoubleTap: _double,
    child: InteractiveViewer(
      transformationController: _view,
      maxScale: 5,
      panEnabled: _in,
      onInteractionUpdate: (_) => _tell(),
      onInteractionEnd: (_) => _tell(),
      child: Stack(
        fit: StackFit.expand,
        children: [
          Positioned.fromRect(
            rect: fitted(widget.photo.aspect, widget.stage),
            child: PhotoPic(
              widget.photo,
              size: PicSize.preview,
              onDark: true,
              align: Alignment.center,
              // The small one it was opened from, until the big one is here.
              behind: PhotoPic(widget.photo, onDark: true, align: Alignment.center),
            ),
          ),
        ],
      ),
    ),
  );
}

/// A video: its picture first, then streams the original (seeking works through HTTP ranges) once
/// someone taps play.
class VideoPage extends StatefulWidget {
  const VideoPage({super.key, required this.photo, required this.stage, required this.active, required this.onTap});
  final Photo photo;
  final Rect stage;
  final bool active;
  final VoidCallback onTap;

  @override
  State<VideoPage> createState() => _VideoPageState();
}

class _VideoPageState extends State<VideoPage> {
  VideoPlayerController? _video;
  bool _failed = false;

  @override
  void didUpdateWidget(VideoPage old) {
    super.didUpdateWidget(old);
    // Swiped away: stop, and free the decoder.
    if (!widget.active && _video != null) {
      _video!.dispose();
      _video = null;
    }
  }

  @override
  void dispose() {
    _video?.dispose();
    super.dispose();
  }

  void _changed() {
    if (mounted) setState(() {});
  }

  Future<void> _play() async {
    final now = _video;
    if (now != null && now.value.isInitialized) {
      now.value.isPlaying ? await now.pause() : await now.play();
      return;
    }
    final url = widget.photo.originalUrl;
    if (url == null) return;
    final v = VideoPlayerController.networkUrl(Uri.parse(api.resolve(url)));
    setState(() {
      _video = v;
      _failed = false;
    });
    try {
      await v.initialize();
      if (_video != v) return;
      v.addListener(_changed);
      await v.play();
    } catch (_) {
      if (mounted && _video == v) {
        _video = null;
        unawaited(v.dispose());
        setState(() => _failed = true);
      }
    }
    _changed();
  }

  @override
  Widget build(BuildContext context) {
    final v = _video, ready = v != null && v.value.isInitialized, playing = ready && v.value.isPlaying;
    final p = widget.photo, box = fitted(ready ? v.value.aspectRatio : p.aspect, widget.stage);
    final time = context.ds.t(12.5, w: FontWeight.w700, color: Colors.white, height: 1.2).copyWith(fontFeatures: Ds.tabular, shadows: const [Shadow(color: Color(0xB3000000), blurRadius: 4, offset: Offset(0, 1))]);
    final length = ready ? v.value.duration : Duration(milliseconds: p.durationMs ?? 0);
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: widget.onTap,
      child: Stack(
        fit: StackFit.expand,
        children: [
          Positioned.fromRect(
            rect: box,
            child: Stack(
              fit: StackFit.expand,
              children: [
                if (ready) VideoPlayer(v) else PhotoPic(p, size: PicSize.preview, onDark: true, align: Alignment.center, behind: PhotoPic(p, onDark: true, align: Alignment.center)),
                Center(
                  child: _failed
                      ? Container(
                          margin: const EdgeInsets.all(20),
                          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                          decoration: BoxDecoration(color: const Color(0xB30C0608), borderRadius: BorderRadius.circular(16)),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text("This video didn't play", style: context.ds.t(14.5, w: FontWeight.w700, color: Colors.white)),
                              TextLink('Try again', color: Ds.rosePale, onTap: _play),
                            ],
                          ),
                        )
                      : v != null && !ready
                      ? const Spinner(size: 44, color: Colors.white)
                      : AnimatedOpacity(
                          opacity: playing ? 0 : 1,
                          duration: const Duration(milliseconds: 250),
                          child: IconBtn(playing ? Ic.pause : Ic.play, label: playing ? 'Pause' : 'Play', box: 76, size: 34, color: Colors.white, fill: const Color(0x8C0C0608), onTap: _play),
                        ),
                ),
                Positioned(
                  left: 14,
                  right: 14,
                  bottom: 4,
                  child: Row(
                    children: [
                      Text(formatDuration(ready ? v.value.position : Duration.zero), style: time),
                      const SizedBox(width: 10),
                      Expanded(
                        child: ready
                            ? VideoProgressIndicator(
                                v,
                                allowScrubbing: true,
                                padding: const EdgeInsets.symmetric(vertical: 14),
                                colors: const VideoProgressColors(playedColor: Colors.white, bufferedColor: Color(0x73FFFFFF), backgroundColor: Color(0x59FFFFFF)),
                              )
                            : Padding(
                                padding: const EdgeInsets.symmetric(vertical: 14),
                                child: Container(height: 4, decoration: BoxDecoration(color: const Color(0x59FFFFFF), borderRadius: BorderRadius.circular(9))),
                              ),
                      ),
                      if (length > Duration.zero) ...[const SizedBox(width: 10), Text(formatDuration(length), style: time)],
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Who added it, when it was taken, and who of your people is in it.
Future<void> showDetails(BuildContext context, Photo p, {Shown? shown}) => openSheet<void>(
  context,
  title: 'About this ${p.isVideo ? 'video' : 'photo'}',
  builder: (context) {
    final c = context.ds;
    final yours = p.uploaderId != null && p.uploaderId == shown?.you;
    final e = shown?.event, name = p.uploaderName;
    final day = p.takenAt == null || e == null ? null : When(e.startsOn, e.endsOn).nth(DateTime.utc(p.takenAt!.year, p.takenAt!.month, p.takenAt!.day));
    final size = [
      if (p.isVideo && p.durationMs != null) formatDuration(Duration(milliseconds: p.durationMs!)),
      if (!p.isVideo && p.width != null && p.height != null) '${p.width} × ${p.height}',
      if (p.sizeBytes != null) formatBytes(p.sizeBytes),
    ].join(' · ');
    final rows = [
      if (p.folderName != null) ('Album', p.folderName!),
      if (p.folderName == null && day != null && When(e!.startsOn, e.endsOn).days > 1) ('Day', 'Day $day of ${When(e.startsOn, e.endsOn).days}'),
      if ((e?.name ?? p.eventName) case final n?) ('Event', n),
      (
        'Faces',
        p.isVideo
            ? "Videos aren't searched"
            : switch (p.faceStatus) {
                'done' => p.faceCount > 0 ? '${p.faceCount} found' : 'None found',
                'failed' => "Couldn't look",
                'skipped' => 'Not searched',
                _ => 'Still looking',
              },
      ),
      if (size.isNotEmpty) (p.isVideo ? 'Length' : 'Size', size),
      ('File', p.originalName),
    ];
    return SheetBody([
      Row(
        children: [
          if (name != null || yours) Avatar(name: name ?? 'You', size: 52) else const Disc(Ic.folder, size: 52, iconSize: 24),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(yours ? 'You added this' : name != null ? '${firstName(name)} added this' : 'From the storage folder', style: c.t(17, w: FontWeight.w700, height: 1.3)),
                Text(p.takenAt == null ? "Taken on a day the file doesn't say" : 'Taken ${takenLine(p.takenAt, withYear: true)}', style: c.subText),
              ],
            ),
          ),
        ],
      ),
      Card1(
        pad: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
        child: Column(
          children: [
            for (final (i, (k, v)) in rows.indexed) ...[
              if (i > 0) const Divider(height: 1),
              Container(
                constraints: const BoxConstraints(minHeight: 48),
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(
                  children: [
                    Text(k, style: c.subText),
                    const SizedBox(width: 16),
                    Expanded(child: Text(v, textAlign: TextAlign.end, maxLines: 2, overflow: TextOverflow.ellipsis, style: c.t(14, w: FontWeight.w700))),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
      Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Your people in it', style: c.t(14.5, w: FontWeight.w700)),
          const SizedBox(height: 8),
          if (p.people.isEmpty)
            Text(p.isVideo ? 'We only look for faces in photos.' : 'Nobody you look for is in this one.', style: c.subText)
          else
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final who in p.people)
                  Builder(
                    builder: (_) {
                      final self = who['kind'] == 'self', n = self ? 'You' : '${who['name']}';
                      final person = e?.people.where((x) => x.id == who['id']).firstOrNull;
                      return Container(
                        padding: const EdgeInsets.fromLTRB(5, 5, 16, 5),
                        decoration: BoxDecoration(color: c.a, borderRadius: BorderRadius.circular(99)),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (person != null) Avatar.person(person) else Avatar(name: n),
                            const SizedBox(width: 8),
                            Flexible(child: Text(n, style: c.t(14.5, w: FontWeight.w700, color: c.at))),
                          ],
                        ),
                      );
                    },
                  ),
              ],
            ),
        ],
      ),
    ]);
  },
);
