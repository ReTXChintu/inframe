import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../api/models.dart';
import '../theme.dart';
import '../util/format.dart';
import 'ds/ds.dart';

/*
 * Photos in rows of mixed sizes that always fill the width, and choosing several of them.
 */

const tileGap = 3.0;

/// One row: how tall, and which photos at which widths.
class PhotoRow {
  const PhotoRow(this.height, this.tiles, this.first);
  final double height;
  final List<(Photo, double)> tiles;

  /// Place of its first photo in the list it was made from.
  final int first;

  /// The row and the gap under it.
  double get extent => height + tileGap;
}

const _patterns = [
  [1, 2, 3, 2],
  [2, 1, 3, 2],
  [2, 3, 1, 2],
  [1, 3, 2, 3],
];

/// Lays [list] out for [width]. [seed] picks the rhythm, so neighbouring chapters don't look alike.
/// Rows already on screen don't move when more photos are added at the end, except the last ones.
List<PhotoRow> photoRows(List<Photo> list, double width, {int seed = 0}) {
  final pattern = _patterns[seed % 4];
  // Wider screens fit more in a row instead of blowing the photos up.
  final more = width > 1000 ? 4 : width > 760 ? 3 : width > 560 ? 1 : 0;
  final n = list.length, out = <PhotoRow>[];
  var i = 0, k = 0;
  while (i < n) {
    var c = math.min(pattern[k % 4] + more, n - i);
    // Never leave one alone at the end, unless it was going to be a big one anyway.
    if (n - i - c == 1 && pattern[(k + 1) % 4] + more != 1 && c < 3 + more) c++;
    final part = list.sublist(i, i + c);
    final sum = part.fold(0.0, (a, p) => a + p.aspect);
    final (lo, hi) = switch (c) {
      1 => (250.0, math.max(296.0, width * .6)),
      2 => (172.0, 238.0),
      _ => (124.0, 172.0),
    };
    final inner = width - tileGap * (c - 1);
    final h = (inner / sum).clamp(lo, hi).roundToDouble();
    var used = 0.0;
    final tiles = <(Photo, double)>[];
    for (final (j, p) in part.indexed) {
      final w = j == c - 1 ? inner - used : (inner * p.aspect / sum).roundToDouble();
      used += w;
      tiles.add((p, w));
    }
    out.add(PhotoRow(h, tiles, i));
    i += c;
    k++;
  }
  return out;
}

/// Photos chosen for one thing to happen to all of them.
class Choosing extends ChangeNotifier {
  final Map<String, Photo> picked = {};
  bool on = false;

  int get count => picked.length;
  bool has(Photo p) => picked.containsKey(p.id);

  void start([Photo? first]) {
    on = true;
    picked.clear();
    if (first != null) picked[first.id] = first;
    notifyListeners();
  }

  void stop() {
    if (!on && picked.isEmpty) return;
    on = false;
    picked.clear();
    notifyListeners();
  }

  void toggle(Photo p) {
    picked.containsKey(p.id) ? picked.remove(p.id) : picked[p.id] = p;
    notifyListeners();
  }

  void all(Iterable<Photo> photos) {
    for (final p in photos) {
      picked[p.id] = p;
    }
    notifyListeners();
  }

  void drop(Set<String> ids) {
    picked.removeWhere((id, _) => ids.contains(id));
    notifyListeners();
  }
}

/// Where photos are on screen right now, so one that's closing can shrink back into its place.
abstract final class Places {
  static final _at = <String, List<BuildContext>>{};

  static void add(String id, BuildContext c) => (_at[id] ??= []).add(c);
  static void remove(String id, BuildContext c) {
    final l = _at[id];
    l?.remove(c);
    if (l != null && l.isEmpty) _at.remove(id);
  }

  /// The place of photo [id], if it can be seen.
  static Rect? of(String id, Size screen) {
    for (final c in (_at[id] ?? const <BuildContext>[]).reversed) {
      if (!c.mounted || !TickerMode.valuesOf(c).enabled) continue;
      final r = rectOf(c);
      if (r != null && r.overlaps(Offset.zero & screen)) return r;
    }
    return null;
  }

  static Rect? rectOf(BuildContext c) {
    final box = c.findRenderObject();
    if (box is! RenderBox || !box.attached || !box.hasSize) return null;
    return box.localToGlobal(Offset.zero) & box.size;
  }
}

/// Marks where a photo is. Put it around anything that opens one.
class Place extends StatefulWidget {
  const Place(this.id, {super.key, required this.child});
  final String id;
  final Widget child;

  @override
  State<Place> createState() => _PlaceState();
}

class _PlaceState extends State<Place> {
  @override
  void initState() {
    super.initState();
    Places.add(widget.id, context);
  }

  @override
  void didUpdateWidget(Place old) {
    super.didUpdateWidget(old);
    if (old.id != widget.id) {
      Places.remove(old.id, context);
      Places.add(widget.id, context);
    }
  }

  @override
  void dispose() {
    Places.remove(widget.id, context);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

/// One photo in a row.
class Tile extends StatelessWidget {
  const Tile({super.key, required this.photo, required this.width, required this.height, required this.onOpen, this.choosing, this.bloom, this.you, this.showEvent = false});
  final Photo photo;
  final double width, height;

  /// Opens it; the rectangle is where it is now.
  final void Function(Rect? from) onOpen;
  final Choosing? choosing;

  /// Set: it's new, and comes up from pale to colour after this long.
  final Duration? bloom;

  /// Your user id, so a photo you added says so.
  final String? you;
  final bool showEvent;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, pick = choosing, still = stillness(context);
    final picture = PhotoPic(photo, decodeWidth: math.max(width, height * photo.aspect));
    return Place(
      photo.id,
      child: Builder(
        builder: (context) => ListenableBuilder(
          listenable: pick ?? const AlwaysStoppedAnimation(0),
          builder: (_, _) {
            final on = pick?.on ?? false, chosen = on && pick!.has(photo);
            return Semantics(
              button: true,
              selected: on ? chosen : null,
              label: photoLabel(photo, you: you),
              excludeSemantics: true,
              onTap: () => on ? pick!.toggle(photo) : onOpen(Places.rectOf(context)),
              onLongPress: pick == null ? null : () => pick.start(photo),
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () {
                  if (!on) return onOpen(Places.rectOf(context));
                  HapticFeedback.selectionClick();
                  pick!.toggle(photo);
                },
                onLongPress: pick == null || on
                    ? null
                    : () {
                        HapticFeedback.mediumImpact();
                        pick.start(photo);
                      },
                child: Container(
                  width: width,
                  height: height,
                  color: c.soft,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      AnimatedScale(
                        scale: chosen ? .86 : 1,
                        duration: still ? Duration.zero : const Duration(milliseconds: 180),
                        child: AnimatedContainer(
                          duration: still ? Duration.zero : const Duration(milliseconds: 180),
                          clipBehavior: Clip.antiAlias,
                          decoration: BoxDecoration(borderRadius: BorderRadius.circular(chosen ? 14 : 0)),
                          child: bloom == null ? picture : Develop(delay: bloom!, child: picture),
                        ),
                      ),
                      if (showEvent && photo.eventName != null && !on && width > 110)
                        Positioned(
                          left: 0,
                          right: 0,
                          bottom: 0,
                          child: Container(
                            padding: const EdgeInsets.fromLTRB(9, 18, 9, 7),
                            decoration: const BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0x000E0508), Color(0xA60E0508)])),
                            child: Text(photo.eventName!, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(12, w: FontWeight.w700, color: Colors.white, height: 1.2)),
                          ),
                        ),
                      if (photo.isVideo) Positioned(right: 8, bottom: 8, child: Length(photo)),
                      if (photo.favorite && !on && !showEvent)
                        const Positioned(
                          left: 9,
                          bottom: 9,
                          child: DecoratedBox(
                            decoration: BoxDecoration(boxShadow: [BoxShadow(color: Color(0x40000000), blurRadius: 8)]),
                            child: Pop(child: DsIcon(Ic.heart, size: 20, color: Colors.white, filled: true)),
                          ),
                        ),
                      if (on) Positioned(left: 8, top: 8, child: Tick(chosen)),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }
}

/// How long a video is, on its picture.
class Length extends StatelessWidget {
  const Length(this.photo, {super.key});
  final Photo photo;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.fromLTRB(6, 4, 9, 4),
    decoration: BoxDecoration(color: const Color(0x9E0C0608), borderRadius: BorderRadius.circular(99)),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        const DsIcon(Ic.play, size: 13, color: Colors.white, filled: true),
        const SizedBox(width: 4),
        Text(
          photo.durationMs == null ? 'Video' : formatDuration(Duration(milliseconds: photo.durationMs!)),
          style: context.ds.t(12, w: FontWeight.w700, color: Colors.white, height: 1.2).copyWith(fontFeatures: Ds.tabular),
        ),
      ],
    ),
  );
}

class Tick extends StatelessWidget {
  const Tick(this.on, {super.key});
  final bool on;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Container(
      width: 24,
      height: 24,
      alignment: Alignment.center,
      decoration: BoxDecoration(shape: BoxShape.circle, color: on ? c.p : const Color(0x590A0608), border: Border.all(color: on ? c.p : Colors.white, width: 2)),
      child: on ? DsIcon(Ic.check, size: 15, stroke: 3.2, color: c.pt) : null,
    );
  }
}

/// A row of tiles.
class PhotoRowView extends StatelessWidget {
  const PhotoRowView(this.row, {super.key, required this.onOpen, this.choosing, this.bloom, this.you, this.showEvent = false});
  final PhotoRow row;
  final void Function(Photo photo, Rect? from) onOpen;
  final Choosing? choosing;

  /// When the photo at this place in the list should come up, if it's new.
  final Duration? Function(Photo photo, int index)? bloom;
  final String? you;
  final bool showEvent;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: tileGap),
    child: Row(
      children: [
        for (final (i, (photo, width)) in row.tiles.indexed) ...[
          if (i > 0) const SizedBox(width: tileGap),
          Tile(
            key: ValueKey(photo.id),
            photo: photo,
            width: width,
            height: row.height,
            choosing: choosing,
            you: you,
            showEvent: showEvent,
            bloom: bloom?.call(photo, row.first + i),
            onOpen: (from) => onOpen(photo, from),
          ),
        ],
      ],
    ),
  );
}

/// A few rows laid straight into a page (for short lists; long ones go in a [SliverPhotoRows]).
class PhotoRows extends StatelessWidget {
  const PhotoRows(this.photos, {super.key, this.seed = 0, required this.onOpen, this.choosing, this.you, this.showEvent = false, this.bloom});
  final List<Photo> photos;
  final int seed;
  final void Function(Photo photo, Rect? from) onOpen;
  final Choosing? choosing;
  final String? you;
  final bool showEvent;
  final Duration? Function(Photo photo, int index)? bloom;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (_, box) => Column(
      children: [
        for (final r in photoRows(photos, box.maxWidth, seed: seed)) PhotoRowView(r, onOpen: onOpen, choosing: choosing, you: you, showEvent: showEvent, bloom: bloom),
      ],
    ),
  );
}

/// The same rows, built only as they come into view. [onEnd] runs when the last ones do.
class SliverPhotoRows extends StatelessWidget {
  const SliverPhotoRows(this.rows, {super.key, required this.onOpen, this.choosing, this.you, this.showEvent = false, this.bloom, this.onEnd});
  final List<PhotoRow> rows;
  final void Function(Photo photo, Rect? from) onOpen;
  final Choosing? choosing;
  final String? you;
  final bool showEvent;
  final Duration? Function(Photo photo, int index)? bloom;
  final VoidCallback? onEnd;

  @override
  Widget build(BuildContext context) => SliverVariedExtentList.builder(
    itemCount: rows.length,
    itemExtentBuilder: (i, _) => i < rows.length ? rows[i].extent : null,
    itemBuilder: (_, i) {
      if (onEnd != null && i >= rows.length - 4) WidgetsBinding.instance.addPostFrameCallback((_) => onEnd!());
      return PhotoRowView(rows[i], onOpen: onOpen, choosing: choosing, you: you, showEvent: showEvent, bloom: bloom);
    },
  );
}

/// What to do with the chosen ones. Sits at the bottom while choosing.
class ChoosingBar extends StatelessWidget {
  const ChoosingBar(this.actions, {super.key, required this.choosing});

  /// Words, icon, what happens.
  final List<(String, String, VoidCallback)> actions;
  final Choosing choosing;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Rise(
      child: Container(
        padding: const EdgeInsets.all(6),
        decoration: BoxDecoration(
          color: c.ink,
          borderRadius: BorderRadius.circular(22),
          boxShadow: const [BoxShadow(color: Color(0x4D14050A), offset: Offset(0, 10), blurRadius: 28)],
        ),
        child: ListenableBuilder(
          listenable: choosing,
          builder: (_, _) => Row(
            children: [
              for (final (label, icon, run) in actions)
                Expanded(
                  child: Opacity(
                    opacity: choosing.count > 0 ? 1 : .5,
                    child: Press(
                      onTap: () => choosing.count > 0 ? run() : say(context, 'Tap a photo to choose it first'),
                      child: Container(
                        constraints: const BoxConstraints(minHeight: 58),
                        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 2),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            DsIcon(icon, color: c.bg),
                            const SizedBox(height: 4),
                            Text(label, textAlign: TextAlign.center, style: c.t(12.5, w: FontWeight.w700, color: c.bg, height: 1.2)),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
