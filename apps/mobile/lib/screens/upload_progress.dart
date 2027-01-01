import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../state/prefs.dart';
import '../state/session.dart';
import '../theme.dart';
import '../uploads/upload_queue.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';
import '../widgets/phone_thumb.dart';
import '../widgets/storage.dart';
import '../widgets/upload_pill.dart';

/// Watching photos land: a strip of film being developed, and the roll they fill.
class UploadProgress extends StatefulWidget {
  const UploadProgress({super.key, required this.event, required this.onAgain, required this.onSee});
  final EventDetail? event;
  final VoidCallback onAgain, onSee;

  @override
  State<UploadProgress> createState() => _UploadProgressState();
}

class _UploadProgressState extends State<UploadProgress> {
  /// The ones that didn't go. They stay listed while they're tried again.
  final _bad = <UploadEntry>{};
  bool _finished = false;

  String get _place => switch (widget.event) {
    final e? when e.isOwner => providerNames[e.storageProvider] ?? 'Your storage',
    final e? => "${e.ownerFirst}'s storage",
    _ => 'The storage',
  };

  String get _safe => switch (widget.event) {
    final e? when e.isOwner => switch (e.storageProvider) {
      'gdrive' => 'Safe in Drive',
      'mega' => 'Safe in MEGA',
      _ => 'Safe',
    },
    final e? => 'Safe with ${e.ownerFirst}',
    _ => 'Safe',
  };

  Future<void> _retry(Iterable<UploadEntry> list) async {
    for (final e in list.toList()) {
      try {
        await uploads.retry(e);
      } on ApiException catch (err) {
        if (mounted) say(context, err.message);
        return;
      }
    }
  }

  void _leave(List<UploadEntry> list) {
    uploads.leaveOut(list);
    say(
      context,
      'Left out. ${list.length == 1 ? 'It stays' : 'They stay'} on your phone',
      undo: () {
        uploads.putBack(list);
        if (mounted) setState(() => _bad.addAll(list));
      },
    );
    setState(() => _bad.removeAll(list));
  }

  Future<void> _stop(List<UploadEntry> list) async {
    final done = list.any((e) => !e.active);
    for (final id in {for (final e in list) e.eventId}) {
      await uploads.cancelWaiting(id);
    }
    if (!mounted) return;
    if (!done) {
      Navigator.pop(context);
      say(context, 'Stopped. Nothing was added');
    } else {
      say(context, 'Stopped. What was already sent stays');
    }
  }

  void _close(List<UploadEntry> list) {
    if (_finished && !list.any((e) => e.stage == UploadStage.failed && e.trouble != UploadTrouble.tooBig)) {
      for (final id in {for (final e in list) e.eventId}) {
        uploads.clearFinished(id);
      }
    }
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: uploads, builder: (context, _) => _body(context, uploads.latest));

  Widget _body(BuildContext context, List<UploadEntry> list) {
    final c = context.ds;
    if (list.isEmpty) {
      return Column(
        children: [
          Align(alignment: Alignment.centerRight, child: Padding(padding: const EdgeInsets.fromLTRB(16, 8, 16, 0), child: TextLink('Close', onTap: () => Navigator.pop(context)))),
          Expanded(child: Center(child: Blank(icon: Ic.prints, title: 'Nothing on its way', text: 'Choose some photos to add.', action: 'Add photos', onTap: widget.onAgain))),
        ],
      );
    }
    final n = list.length, done = list.where((e) => e.stage == UploadStage.done).toList();
    if (list.every((e) => e.finished)) {
      _finished = true;
      _bad.addAll(list.where((e) => e.stage == UploadStage.failed));
    } else if (list.any((e) => !e.finished && !_bad.contains(e))) {
      // More were added: back to watching.
      _finished = false;
      _bad.clear();
    }
    _bad.removeWhere((e) => !list.contains(e));
    final waiting = !_finished && uploads.waitingForWifi, busy = !_finished && !waiting;
    final open = _bad.where((e) => e.stage != UploadStage.done).toList();
    final again = open.where((e) => e.trouble != UploadTrouble.tooBig).toList();
    final still = again.where((e) => e.stage == UploadStage.failed).toList();
    final mine = done.where((e) => e.hasMe).length, name = widget.event?.name ?? 'the event';
    final looks = (widget.event?.canFaceSearch ?? true) && (context.watch<Session?>()?.me?.self?.hasSelfie ?? false);
    final events = {for (final e in list) e.eventId}.length;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Row(
            children: [
              Expanded(
                child: Text(events > 1 ? 'Adding to $events events' : 'Adding to $name', maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(13, w: FontWeight.w600, color: c.sub)),
              ),
              if (busy) TextLink('Add more', pad: const EdgeInsets.symmetric(horizontal: 12), onTap: widget.onAgain),
              TextLink(_finished ? 'Close' : 'Hide', onTap: () => _close(list)),
            ],
          ),
        ),
        Expanded(
          child: PageScroll(
            pad: const EdgeInsets.fromLTRB(0, 4, 0, 20),
            gap: 18,
            children: [
              if (busy)
                _In([
                  Semantics(liveRegion: true, child: Text('${num0(done.length)} of ${num0(n)}', style: c.h(44))),
                  const SizedBox(height: 2),
                  Text(
                    looks && mine > 0
                        ? "You're in ${num0(mine)} so far."
                        : looks
                        ? 'Reading faces as they land.'
                        : 'Everyone sees them as they land.',
                    style: c.t(14.5, color: c.sub),
                  ),
                ]),
              if (waiting)
                _In([
                  Container(
                    width: 64,
                    height: 64,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: c.a, borderRadius: BorderRadius.circular(20)),
                    child: const _WifiArcs(),
                  ),
                  const SizedBox(height: 12),
                  Text('Waiting for Wi-Fi', style: c.h(36)),
                  const SizedBox(height: 6),
                  Text("${countFiles(list)}, about ${formatBytes(list.fold(0, (s, e) => s! + e.size))}. They start by themselves when you're on Wi-Fi.", style: c.t(15.5)),
                ]),
              if (_finished)
                _In([
                  Play(
                    duration: const Duration(milliseconds: 420),
                    curve: const Cubic(.2, 1.25, .4, 1),
                    builder: (_, t, child) => Transform.translate(
                      offset: Offset(0, 26 * (1 - t)),
                      child: Transform.scale(scale: .86 + .14 * t, alignment: Alignment.centerLeft, child: child),
                    ),
                    child: Semantics(
                      liveRegion: true,
                      child: Text(open.isEmpty ? '${num0(done.length)} added. ${rollLine(done.length)}' : "${num0(done.length)} added. ${num0(open.length)} didn't go.", style: c.h(38)),
                    ),
                  ),
                  const SizedBox(height: 6),
                  if (done.isNotEmpty) Text('${looks && mine > 0 ? "You're in ${num0(mine)} of them. " : ''}Everyone in $name can see them now.', style: c.t(15.5)),
                ]),
              if (_finished && _bad.isNotEmpty) ...[
                _In([
                  LineCard([for (final e in _bad) _Bad(entry: e, place: _place, onRetry: () => _retry([e]), onLeave: () => _leave([e]))]),
                  if (still.length > 1) ...[
                    const SizedBox(height: 10),
                    Btn(still.length == 2 ? 'Try both again' : 'Try all ${num0(still.length)} again', icon: Ic.again, onTap: () => _retry(still)),
                  ],
                ]),
              ] else
                _Film(list: list, safe: _safe, waiting: waiting, finished: _finished),
              if (!waiting) _In([_Roll(done)]),
              if (waiting)
                _In([
                  Card1(
                    pad: const EdgeInsets.symmetric(horizontal: 14),
                    child: Line(title: 'Add on Wi-Fi only', sub: 'You can also change this in Me', on: true, onTap: () => prefs.setWifiOnly(false)),
                  ),
                ]),
              if (busy) const _In([Note(lead: DsIcon(Ic.phone), text: 'You can leave this screen or lock your phone. It carries on by itself.')]),
            ],
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(16, 10, 16, 16 + MediaQuery.viewPaddingOf(context).bottom),
          child: Row(
            children: [
              if (busy) ...[
                Expanded(child: Btn('Stop the rest', kind: BtnKind.soft, onTap: () => _stop(list))),
                const SizedBox(width: 10),
                Expanded(child: Btn('Leave it running', onTap: () => Navigator.pop(context))),
              ],
              if (waiting) ...[
                Expanded(child: Btn("Don't add them", kind: BtnKind.soft, onTap: () => _stop(list))),
                const SizedBox(width: 10),
                Expanded(
                  child: Btn(
                    'Use mobile data',
                    onTap: () {
                      uploads.useMobileData();
                      say(context, 'Using mobile data this time');
                    },
                  ),
                ),
              ],
              if (_finished) ...[
                Expanded(
                  child: again.isNotEmpty
                      ? Btn(again.length == 1 ? 'Leave it out' : 'Leave them out', kind: BtnKind.soft, onTap: () => _leave(again))
                      : Btn('Add more', kind: BtnKind.soft, onTap: widget.onAgain),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Btn(
                    done.isEmpty ? 'Close' : 'See them',
                    kind: still.length > 1 ? BtnKind.soft : BtnKind.main,
                    onTap: () {
                      if (done.isEmpty) return _close(list);
                      widget.onSee();
                      if (again.isEmpty) {
                        for (final id in {for (final e in list) e.eventId}) {
                          uploads.clearFinished(id);
                        }
                      }
                    },
                  ),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

/// 16 px in from the sides, unlike the film.
class _In extends StatelessWidget {
  const _In(this.children);
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(horizontal: 16),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [for (final w in children) w is Text || w is SizedBox || w is Container ? w : SizedBox(width: double.infinity, child: w)]),
  );
}

/// Where a frame is on its way: 0 next up, 1 sending, 2 stored, 3 faces, 4 done.
int _step(UploadEntry e) => switch (e.stage) {
  UploadStage.queued => 0,
  UploadStage.uploading || UploadStage.received || UploadStage.storing => 1,
  UploadStage.processing => 2,
  UploadStage.findingFaces => 3,
  UploadStage.done || UploadStage.failed => 4,
};

/// The strip of film: each frame goes from pale to colour as its photo gets there.
class _Film extends StatelessWidget {
  const _Film({required this.list, required this.safe, required this.waiting, required this.finished});
  final List<UploadEntry> list;
  final String safe;
  final bool waiting, finished;

  static const _pitch = 162.0;

  @override
  Widget build(BuildContext context) {
    final n = list.length;
    final settled = list.where((e) => e.finished).length;
    final first = list.indexWhere((e) => !e.finished);
    final focus = waiting
        ? math.min(.85, n - 1.0)
        : finished || first < 0
        ? math.max(0.0, n - 1.7)
        : math.max(first.toDouble(), settled - 1.0).clamp(0.0, n - 1.0);
    final scale = MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.3);
    return MediaQuery(
      data: MediaQuery.of(context).copyWith(textScaler: scale),
      child: Container(
        height: 262,
        color: Ds.film,
        child: ClipRect(
          child: LayoutBuilder(
            builder: (context, box) => TweenAnimationBuilder<double>(
              tween: Tween(end: focus),
              duration: stillness(context) ? Duration.zero : const Duration(milliseconds: 600),
              curve: Curves.easeInOut,
              builder: (context, at, _) {
                final x = box.maxWidth / 2 - 77 - at * _pitch;
                final reach = (box.maxWidth / 2 / _pitch).ceil() + 1;
                return Stack(
                  children: [
                    Positioned(left: 0, right: 0, top: 7, child: CustomPaint(size: const Size(double.infinity, 9), painter: _Sprockets(x))),
                    Positioned(left: 0, right: 0, bottom: 7, child: CustomPaint(size: const Size(double.infinity, 9), painter: _Sprockets(x))),
                    for (var i = math.max(0, at.floor() - reach); i < math.min(n, at.ceil() + reach + 1); i++)
                      Positioned(
                        key: ValueKey(list[i].assetId + list[i].batch.toString()),
                        left: x + i * _pitch,
                        top: 25,
                        width: 154,
                        height: 214,
                        child: _Frame(list[i], safe: safe, waiting: waiting),
                      ),
                  ],
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}

class _Sprockets extends CustomPainter {
  const _Sprockets(this.shift);
  final double shift;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..color = const Color(0xD9FFF6F7);
    for (var x = shift % 26 - 26; x < size.width; x += 26) {
      canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(x + 9, 0, 12, 9), const Radius.circular(2)), paint);
    }
  }

  @override
  bool shouldRepaint(_Sprockets old) => old.shift != shift;
}

class _Frame extends StatelessWidget {
  const _Frame(this.e, {required this.safe, required this.waiting});
  final UploadEntry e;
  final String safe;
  final bool waiting;

  /// saturate, brighten, contrast, opacity at each step.
  static const _looks = [(0.0, 1.5, .45, .55), (.1, 1.45, .55, 1.0), (.45, 1.2, .8, 1.0), (.75, 1.08, .92, 1.0), (1.0, 1.0, 1.0, 1.0)];

  @override
  Widget build(BuildContext context) {
    final c = context.ds, step = _step(e), bad = e.stage == UploadStage.failed;
    final (label, ink) = waiting
        ? ('Ready to go', Colors.white)
        : bad
        ? ("Didn't go", Ds.rosePale)
        : switch (step) {
            0 => ('Next up', const Color(0xFFC9AEB6)),
            1 => (e.stage == UploadStage.uploading && e.progress > .02 ? 'Sending ${(e.progress * 100).round()}%' : 'Sending', Colors.white),
            2 => (safe, Colors.white),
            3 => (e.isVideo ? 'Nearly done' : 'Looking for faces', Colors.white),
            _ => ('Done', const Color(0xFF8FE3B8)),
          };
    final pic = PhoneThumb(e.assetId, isVideo: e.isVideo, onDark: true, px: 400);
    return Column(
      children: [
        SizedBox(
          width: 154,
          height: 180,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: ColoredBox(
              color: Ds.unexposed,
              child: Stack(
                fit: StackFit.expand,
                children: [
                  if (waiting)
                    Tint(saturate: .55, brighten: .72, child: pic)
                  else if (bad)
                    Tint(saturate: .1, brighten: .6, child: pic)
                  else
                    TweenAnimationBuilder<double>(
                      tween: Tween(end: step.toDouble()),
                      duration: stillness(context) ? Duration.zero : const Duration(milliseconds: 600),
                      child: pic,
                      builder: (_, v, child) {
                        final lo = v.floor().clamp(0, 4), hi = v.ceil().clamp(0, 4), k = v - lo;
                        if (lo == 4) return child!;
                        final (a, b, d, o) = _looks[lo];
                        final (a2, b2, d2, o2) = _looks[hi];
                        double mix(double x, double y) => x + (y - x) * k;
                        return Tint(saturate: mix(a, a2), brighten: mix(b, b2), contrast: mix(d, d2), opacity: mix(o, o2), child: child!);
                      },
                    ),
                  if (step == 3 && !e.isVideo && !bad) const Center(child: Loop(duration: Duration(milliseconds: 1400), reverse: true, builder: _finder)),
                  if (step == 4 && !bad && e.hasMe) const Positioned(left: 7, bottom: 7, child: Pop(child: Tag("You're in it"))),
                ],
              ),
            ),
          ),
        ),
        const SizedBox(height: 7),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            if (step == 4 && !bad) ...[DsIcon(Ic.check, size: 15, stroke: 3, color: ink), const SizedBox(width: 5)],
            if (bad) ...[DsIcon(Ic.alert, size: 15, stroke: 2.6, color: ink), const SizedBox(width: 5)],
            Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(13, w: FontWeight.w700, color: ink, height: 1.3).copyWith(fontFeatures: Ds.tabular))),
          ],
        ),
      ],
    );
  }

  static Widget _finder(BuildContext context, double t, Widget? _) => Transform.scale(scale: 1 - .08 * t, child: const Viewfinder(size: 82, stroke: 6, color: Colors.white));
}

/// 36 little frames, filled as photos land.
class _Roll extends StatelessWidget {
  const _Roll(this.done);
  final List<UploadEntry> done;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, n = done.length, extra = n - rollSize;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(child: Text(n >= rollSize ? 'One full roll' : 'This roll', style: c.t(14.5, w: FontWeight.w700))),
            Text('${math.min(rollSize, n)} of $rollSize', style: c.t(13, w: FontWeight.w700, color: c.sub).copyWith(fontFeatures: Ds.tabular)),
          ],
        ),
        const SizedBox(height: 10),
        LayoutBuilder(
          builder: (context, box) {
            // Nine across on a phone; the whole roll in fewer rows when there's room.
            final cols = box.maxWidth > 640 ? 18 : 9, w = (box.maxWidth - 4 * (cols - 1)) / cols;
            return ExcludeSemantics(
              child: Wrap(
                spacing: 4,
                runSpacing: 4,
                children: [
                  for (var i = 0; i < rollSize; i++)
                    ClipRRect(
                      borderRadius: BorderRadius.circular(6),
                      child: Container(
                        width: w - .01,
                        height: 35,
                        color: c.soft,
                        child: i < n ? Develop(key: ValueKey(done[i].assetId), child: PhoneThumb(done[i].assetId, isVideo: done[i].isVideo, px: 120)) : null,
                      ),
                    ),
                ],
              ),
            );
          },
        ),
        if (extra > 0) ...[const SizedBox(height: 10), Text('${num0(extra)} more ${extra == 1 ? 'starts' : 'start'} the next roll.', style: c.subText)],
      ],
    );
  }
}

/// One that didn't go: why, and what to do about it.
class _Bad extends StatelessWidget {
  const _Bad({required this.entry, required this.place, required this.onRetry, required this.onLeave});
  final UploadEntry entry;
  final String place;
  final VoidCallback onRetry, onLeave;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, e = entry, ok = e.stage == UploadStage.done, bad = e.stage == UploadStage.failed, big = e.trouble == UploadTrouble.tooBig;
    final (title, sub) = ok
        ? ('Added', 'Everyone can see it now.')
        : !bad
        ? ('Trying again', 'This takes a moment.')
        : switch (e.trouble) {
            UploadTrouble.network => ('No internet', 'We tried a few times.'),
            UploadTrouble.storage => ("$place didn't take it", 'It is still on your phone.'),
            UploadTrouble.tooBig => ('Too big to add', e.isVideo ? 'It is ${formatBytes(e.size)}. The limit is 4 GB.' : 'It is ${formatBytes(e.size)}. The limit is 50 MB.'),
            UploadTrouble.other => ("It didn't go", e.error ?? 'It is still on your phone.'),
          };
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 76),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: SizedBox.square(dimension: 56, child: ok ? PhoneThumb(e.assetId, isVideo: e.isVideo) : Tint(saturate: .15, child: PhoneThumb(e.assetId, isVideo: e.isVideo))),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Semantics(
                liveRegion: true,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [Text(title, style: c.t(14.5, w: FontWeight.w700)), Text(sub, style: c.subText)],
                ),
              ),
            ),
            const SizedBox(width: 10),
            if (ok) Pop(child: DsIcon(Ic.check, size: 26, stroke: 2.8, color: c.good)) else if (!bad) const Spinner() else Btn(big ? 'Leave it out' : 'Try again', small: true, kind: BtnKind.soft, onTap: big ? onLeave : onRetry),
          ],
        ),
      ),
    );
  }
}

/// Wi-Fi arcs lighting up one after the other.
class _WifiArcs extends StatelessWidget {
  const _WifiArcs();

  static const _arcs = ['M12 19.7h.01', 'M8.9 16.4a4.5 4.5 0 0 1 6.2 0', 'M5.7 13a9.2 9.2 0 0 1 12.6 0', 'M2.5 9.5a14 14 0 0 1 19 0'];

  @override
  Widget build(BuildContext context) => Loop(
    duration: const Duration(milliseconds: 1800),
    builder: (context, t, _) => Stack(
      children: [
        for (final (i, d) in _arcs.indexed)
          Opacity(
            opacity: stillness(context) || i == 0 ? 1 : .25 + .75 * (.5 + .5 * math.cos(2 * math.pi * (t - i * .16))),
            child: DsIcon(d, size: 38, stroke: 2.2, color: context.ds.at),
          ),
      ],
    ),
  );
}
