import 'package:flutter/material.dart';
import 'package:photo_manager/photo_manager.dart';
import 'package:photo_manager_image_provider/photo_manager_image_provider.dart';

import '../theme.dart';
import 'ds/ds.dart';

/// A small picture of something in the phone's own gallery.
class PhoneThumb extends StatelessWidget {
  const PhoneThumb(this.assetId, {super.key, this.isVideo = false, this.onDark = false, this.px = 300});
  final String assetId;
  final bool isVideo, onDark;
  final int px;

  /// Tests hand over pictures of their own.
  @visibleForTesting
  static ImageProvider? Function(String assetId)? stand;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    final blank = ColoredBox(
      color: onDark ? Ds.unexposed : c.soft,
      child: Center(child: DsIcon(isVideo ? Ic.video : Ic.pic, size: 20, color: onDark ? Ds.onDark : c.sub)),
    );
    return Image(
      image: stand?.call(assetId) ??
          AssetEntityImageProvider(
            AssetEntity(id: assetId, typeInt: isVideo ? 2 : 1, width: 0, height: 0),
            isOriginal: false,
            thumbnailSize: ThumbnailSize.square(px),
          ),
      fit: BoxFit.cover,
      width: double.infinity,
      height: double.infinity,
      gaplessPlayback: true,
      errorBuilder: (_, _, _) => blank,
      frameBuilder: (_, child, frame, sync) => frame == null && !sync ? ColoredBox(color: onDark ? Ds.unexposed : c.soft, child: const SizedBox.expand()) : child,
    );
  }
}
