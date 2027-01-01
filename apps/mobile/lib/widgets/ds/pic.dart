import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../api/api.dart';
import '../../api/models.dart';
import '../../theme.dart';
import '../../util/format.dart';
import 'art.dart';
import 'icon_paths.dart';
import 'motion.dart';

/// A picture from the server. Signed links change every few hours, so what's kept on the phone is
/// filed under the part that doesn't: the photo and its size.
class NetPic extends StatelessWidget {
  const NetPic(this.url, {super.key, required this.cacheKey, this.fit = BoxFit.cover, this.align = Alignment.center, this.onDark = false, this.behind, this.decodeWidth});
  final String? url;
  final String cacheKey;
  final BoxFit fit;
  final Alignment align;
  final bool onDark;

  /// Shown until the picture arrives, instead of a plain fill.
  final Widget? behind;

  /// Logical width it's shown at, so the phone doesn't unpack more than it draws.
  final double? decodeWidth;

  /// Tests hand over pictures of their own instead of reaching a server.
  @visibleForTesting
  static ImageProvider? Function(String cacheKey)? stand;

  @override
  Widget build(BuildContext context) {
    final blank = ColoredBox(color: onDark ? Ds.unexposed : context.ds.soft);
    if (url == null) return blank;
    final own = stand?.call(cacheKey);
    if (own != null) return Image(image: own, fit: fit, alignment: align, gaplessPlayback: true, errorBuilder: (_, _, _) => blank);
    final w = decodeWidth;
    return CachedNetworkImage(
      imageUrl: api.resolve(url!),
      cacheKey: cacheKey,
      fit: fit,
      alignment: align,
      memCacheWidth: w == null || !w.isFinite ? null : (w * MediaQuery.devicePixelRatioOf(context)).round().clamp(64, 2400),
      fadeInDuration: stillness(context) ? Duration.zero : const Duration(milliseconds: 180),
      fadeOutDuration: const Duration(milliseconds: 80),
      placeholder: (_, _) => behind ?? blank,
      errorWidget: (_, _, _) =>
          behind ??
          ColoredBox(
            color: onDark ? Ds.unexposed : context.ds.soft,
            child: Center(child: DsIcon(Ic.pic, color: onDark ? Ds.onDark : context.ds.sub)),
          ),
    );
  }
}

/// How much of a photo to fetch.
enum PicSize { thumb, tile, preview }

/// One of an event's photos. Faces tend to sit above the middle, so that's what a crop keeps.
class PhotoPic extends StatelessWidget {
  const PhotoPic(this.photo, {super.key, this.size = PicSize.tile, this.fit = BoxFit.cover, this.align = const Alignment(0, -.24), this.onDark = false, this.behind, this.decodeWidth});
  final Photo photo;
  final PicSize size;
  final BoxFit fit;
  final Alignment align;
  final bool onDark;
  final Widget? behind;
  final double? decodeWidth;

  /// The best link there is at [size], and the name it's kept under.
  static (String?, String) source(Photo p, PicSize size) => switch (size) {
    PicSize.preview => (p.previewUrl, '${p.id}:preview'),
    PicSize.tile when p.tileUrl != null => (p.tileUrl, '${p.id}:tile'),
    _ => (p.thumbUrl, '${p.id}:thumb'),
  };

  @override
  Widget build(BuildContext context) {
    final (url, key) = source(photo, size);
    return NetPic(url, cacheKey: key, fit: fit, align: align, onDark: onDark, behind: behind, decodeWidth: decodeWidth);
  }
}

/// A person: their selfie if it's one of yours, else the first letter of their name.
class Avatar extends StatelessWidget {
  const Avatar({super.key, required this.name, this.url, this.cacheKey, this.size = 34, this.rim, this.rimWidth = 2.5});
  Avatar.person(Person p, {super.key, this.size = 34, this.rim, this.rimWidth = 2.5}) : name = p.name, url = p.selfieUrl, cacheKey = p.selfieCacheKey;
  final String name;
  final String? url, cacheKey;
  final double size;
  final Color? rim;
  final double rimWidth;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: c.a,
        boxShadow: rim == null ? null : [BoxShadow(color: rim!, spreadRadius: rimWidth)],
      ),
      clipBehavior: Clip.antiAlias,
      child: url != null
          ? NetPic(url, cacheKey: cacheKey ?? url!.split('?').first, align: const Alignment(0, -.4), decodeWidth: size)
          : Center(
              child: MediaQuery.withNoTextScaling(
                child: Text(
                  name.trim().isEmpty ? '?' : name.trim().characters.first.toUpperCase(),
                  style: c.t(size * .4, w: FontWeight.w800, color: c.at, height: 1),
                ),
              ),
            ),
    );
  }
}

/// A few people, overlapping. [you] is your own person, so your circle can be your face.
class Avatars extends StatelessWidget {
  const Avatars(this.faces, {super.key, this.size = 34, this.rim, this.you, this.max = 5});
  final List<Face> faces;
  final double size;
  final Color? rim;
  final Person? you;
  final int max;

  @override
  Widget build(BuildContext context) {
    final shown = faces.take(max).toList();
    final step = size - 9;
    return ExcludeSemantics(
      child: SizedBox(
        width: shown.isEmpty ? 0 : size + step * (shown.length - 1),
        height: size,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            for (final (i, f) in shown.indexed)
              Positioned(
                left: i * step,
                child: Avatar(name: f.name, url: f.isYou ? you?.selfieUrl : null, cacheKey: you?.selfieCacheKey, size: size, rim: rim ?? context.ds.bg),
              ),
          ],
        ),
      ),
    );
  }
}

/// An instant print: white paper, a deeper edge at the bottom, a soft shadow.
class Print extends StatelessWidget {
  const Print({
    super.key,
    required this.width,
    required this.height,
    required this.child,
    this.turn = 0,
    this.pad = const EdgeInsets.fromLTRB(7, 7, 7, 20),
    this.radius = 7,
    this.inner = 3,
    this.shadow = true,
  });

  /// The little ones beside a line of text.
  const Print.mini({super.key, this.width = 52, this.height = 60, required this.child, this.turn = 0, this.shadow = true})
    : pad = const EdgeInsets.fromLTRB(3, 3, 3, 9),
      radius = 4,
      inner = 2;

  final double width, height;
  final Widget child;

  /// Degrees.
  final double turn;
  final EdgeInsets pad;
  final double radius, inner;
  final bool shadow;

  static const shadows = [
    BoxShadow(color: Color(0x4726090F), offset: Offset(0, 10), blurRadius: 24),
    BoxShadow(color: Color(0x3326090F), offset: Offset(0, 1), blurRadius: 3),
  ];

  @override
  Widget build(BuildContext context) => Transform.rotate(
    angle: turn * 0.017453292519943295,
    child: Container(
      width: width,
      height: height,
      padding: pad,
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(radius), boxShadow: shadow ? shadows : null),
      child: ClipRRect(borderRadius: BorderRadius.circular(inner), child: child),
    ),
  );
}

/// A print landing on the table: from above, a bit turned, a bit big.
class DropIn extends StatelessWidget {
  const DropIn({super.key, required this.child, this.delay = Duration.zero});
  final Widget child;
  final Duration delay;

  @override
  Widget build(BuildContext context) => Play(
    delay: delay,
    duration: const Duration(milliseconds: 500),
    child: child,
    builder: (_, t, child) {
      final k = Ds.bounce.transform(t);
      return Opacity(
        opacity: Curves.easeOut.transform(t).clamp(0, 1),
        child: Transform.translate(
          offset: Offset(0, -46 * (1 - k)),
          child: Transform.rotate(angle: .244 * (1 - k), child: Transform.scale(scale: 1 + .16 * (1 - k), child: child)),
        ),
      );
    },
  );
}

/// Where one print lies on a [Table].
class Spot {
  const Spot(this.x, this.y, this.w, this.h, this.turn);
  final double x, y, w, h, turn;
}

/// Loose prints on a table drawn [width] wide, scaled to the space there is.
class PrintTable extends StatelessWidget {
  const PrintTable({super.key, required this.width, required this.height, required this.children, this.grow = 1.3});
  final double width, height;
  final List<Widget> children;

  /// How much bigger than drawn it may get on a wide screen.
  final double grow;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final k = (box.maxWidth / width).clamp(.5, grow);
      return Center(
        heightFactor: 1,
        child: SizedBox(
          width: width * k,
          height: height * k,
          child: FittedBox(
            fit: BoxFit.fill,
            child: SizedBox(
              width: width,
              height: height,
              child: MediaQuery.withNoTextScaling(child: Stack(clipBehavior: Clip.none, children: children)),
            ),
          ),
        ),
      );
    },
  );
}

/// Three small prints fanned out beside a line of text.
class MiniPrints extends StatelessWidget {
  const MiniPrints(this.photos, {super.key, this.width = 92, this.height = 72, this.develop = false, this.spots = _spots});
  final List<Photo> photos;
  final double width, height;
  final bool develop;
  final List<Spot> spots;

  static const _spots = [Spot(0, 6, 52, 60, -9), Spot(20, 0, 52, 60, 3), Spot(40, 8, 52, 60, 11)];

  /// The wider fan on the "You're in 31" card and on alerts.
  static const wide = [Spot(0, 5, 50, 60, -8), Spot(25, 0, 50, 60, 3), Spot(52, 7, 50, 60, 9)];

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: SizedBox(
      width: width,
      height: height,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          for (final (i, p) in photos.take(3).indexed)
            Positioned(
              left: spots[i].x,
              top: spots[i].y,
              child: Print.mini(
                width: spots[i].w,
                height: spots[i].h,
                turn: spots[i].turn,
                child: SizedBox.expand(
                  child: develop ? Develop(delay: Duration(milliseconds: 300 + i * 250), child: PhotoPic(p, size: PicSize.thumb, decodeWidth: 60)) : PhotoPic(p, size: PicSize.thumb, decodeWidth: 60),
                ),
              ),
            ),
        ],
      ),
    ),
  );
}

/// What a kind of event looks like when there's no photo to show.
String kindIcon(String kind) => switch (kind) {
  'trip' => Ic.palm,
  'wedding' => Ic.ringic,
  'party' => Ic.cake,
  _ => Ic.star,
};

/// "Photo by Zoya, 6:21 pm": what a screen reader says for a tile.
String photoLabel(Photo p, {String? you}) {
  final by = p.uploaderId != null && p.uploaderId == you ? 'you' : p.uploaderName;
  return [
    '${p.isVideo ? 'Video' : 'Photo'}${by == null ? '' : ' by ${firstName(by)}'}',
    if (p.takenAt != null) takenLine(p.takenAt),
    if (p.hasMe) "you're in it",
  ].join(', ');
}
