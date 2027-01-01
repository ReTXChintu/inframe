import 'package:photo_manager/photo_manager.dart';

import '../util/format.dart';
import 'upload_queue.dart';

/// How much of the phone's gallery InFrame may see.
enum Access { none, some, all }

/// Photos and videos, or only one of them.
enum GalleryKind { everything, photos, videos }

/// Something in the phone's gallery.
class PhoneItem {
  const PhoneItem({required this.id, required this.isVideo, required this.taken, this.duration = Duration.zero, this.asset});
  final String id;
  final bool isVideo;

  /// On this phone's clock.
  final DateTime taken;
  final Duration duration;
  final AssetEntity? asset;
}

class PhoneAlbum {
  const PhoneAlbum({required this.id, required this.name, this.count, this.path});
  final String id, name;
  final int? count;
  final AssetPathEntity? path;
}

/// The phone's own gallery. In a class of its own so screens can be shown without a phone (tests).
class PhoneGallery {
  static PhoneGallery instance = PhoneGallery();

  static const pageSize = 240;

  Future<Access> ask() async {
    final s = await PhotoManager.requestPermissionExtend();
    return !s.hasAccess
        ? Access.none
        : s == PermissionState.limited
        ? Access.some
        : Access.all;
  }

  /// The phone's own "choose which photos to share" sheet.
  Future<void> shareMore() => PhotoManager.presentLimited();
  Future<void> openSettings() => PhotoManager.openSetting();

  Future<List<PhoneAlbum>> albums(GalleryKind kind) async {
    final list = await PhotoManager.getAssetPathList(
      type: switch (kind) {
        GalleryKind.everything => RequestType.common,
        GalleryKind.photos => RequestType.image,
        GalleryKind.videos => RequestType.video,
      },
      filterOption: FilterOptionGroup(orders: const [OrderOption(type: OrderOptionType.createDate, asc: false)]),
    );
    return Future.wait([for (final a in list) a.assetCountAsync.then((n) => PhoneAlbum(id: a.id, name: a.isAll ? 'Recents' : a.name, count: n, path: a))]);
  }

  Future<List<PhoneItem>> page(PhoneAlbum album, int page) async => [for (final a in await album.path!.getAssetListPaged(page: page, size: pageSize)) _item(a)];

  Future<List<PhoneItem>> everything(PhoneAlbum album) async => [for (final a in await album.path!.getAssetListRange(start: 0, end: album.count ?? 0)) _item(a)];

  PhoneItem _item(AssetEntity a) => PhoneItem(id: a.id, isVideo: a.type == AssetType.video, taken: a.createDateTime, duration: a.videoDuration, asset: a);

  /// Name, size, date, type and address of each one. The ones that can't be read are left out.
  Future<List<PickedMedia>> describe(List<PhoneItem> items, {void Function(int done)? onStep}) async {
    final out = <PickedMedia?>[];
    const batch = 24;
    for (var i = 0; i < items.length; i += batch) {
      final slice = items.sublist(i, (i + batch).clamp(0, items.length));
      out.addAll(await Future.wait(slice.map(_describe)));
      onStep?.call(out.length);
    }
    return out.whereType<PickedMedia>().toList();
  }

  Future<PickedMedia?> _describe(PhoneItem item) async {
    final a = item.asset!;
    try {
      final uri = await a.getMediaUrl();
      if (uri == null) return null;
      final name = (a.title?.isNotEmpty ?? false) ? a.title! : await a.titleAsync;
      final t = a.createDateTime;
      return PickedMedia(
        assetId: a.id,
        uri: uri,
        name: name.isEmpty ? '${a.id}.${item.isVideo ? 'mp4' : 'jpg'}' : name,
        size: await a.fileSize,
        isVideo: item.isVideo,
        mimeType: a.mimeType ?? await a.mimeTypeAsync ?? (item.isVideo ? 'video/mp4' : 'image/jpeg'),
        modifiedAt: (a.modifiedDateSecond ?? a.createDateSecond ?? 0) * 1000,
        takenAt: item.isVideo && (a.createDateSecond ?? 0) > 0 ? '${isoDay(t)}T${_two(t.hour)}:${_two(t.minute)}:${_two(t.second)}' : null,
      );
    } catch (_) {
      return null;
    }
  }

  static String _two(int n) => n.toString().padLeft(2, '0');
}
