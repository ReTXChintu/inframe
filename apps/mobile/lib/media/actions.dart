import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:gal/gal.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';

/*
 * What can be done with photos, wherever they are: heart, save, share, delete.
 */

Future<void> setFavorite(List<String> ids, bool value) => api.post<dynamic>('/api/photos/favorite', {'photoIds': ids, 'favorite': value});

/// "3 photos", "2 videos", "5 files".
String countOf(Iterable<Photo> photos) => '${num0(photos.length)} ${mediaWord(photos.map((p) => p.isVideo))}';

/// Asks, then deletes for everyone. Returns the ids that went.
Future<Set<String>> deletePhotos(BuildContext context, List<Photo> photos, {String? eventName, String? storage}) async {
  final n = photos.length;
  final one = n == 1 && photos.first.isVideo ? 'video' : 'photo';
  final ok = await ask(
    context,
    title: n == 1 ? 'Delete this $one?' : 'Delete ${countOf(photos)}?',
    text: n == 1
        ? 'It goes for everyone in ${eventName ?? 'the event'}, and the full-size file moves to the bin in ${storage ?? "the event's storage"}.'
        : 'They go for everyone in ${eventName ?? 'the event'}, and the full-size files move to the bin in ${storage ?? "the event's storage"}.',
    no: 'Keep',
    yes: 'Delete',
  );
  if (!ok) return {};
  try {
    final res = await api.post<Map<String, dynamic>>('/api/photos/delete', {'photoIds': [for (final p in photos) p.id]});
    final gone = (res['deleted'] as List).map((e) => '$e').toSet();
    final failed = (res['failed'] as List).length;
    if (context.mounted) {
      say(
        context,
        failed > 0
            ? "${plural(failed, 'file')} couldn't be deleted. Try again in a moment"
            : n == 1
            ? '${one == 'video' ? 'Video' : 'Photo'} deleted for everyone'
            : '${countOf(photos)} deleted for everyone',
      );
    }
    return gone;
  } on ApiException catch (e) {
    if (context.mounted) say(context, e.message);
    return {};
  }
}

String _safeName(Photo p) => '${p.id}-${p.originalName.replaceAll(RegExp(r'[^\w.\-]'), '_')}';

/// Puts the full-size files in the phone's gallery (album "InFrame"). True when all of them made it.
Future<bool> saveToPhone(BuildContext context, List<Photo> photos) async {
  final list = photos.where((p) => p.originalUrl != null).toList();
  if (list.isEmpty) return false;
  try {
    if (!await Gal.hasAccess(toAlbum: true) && !await Gal.requestAccess(toAlbum: true)) {
      if (context.mounted) say(context, 'Let InFrame use your gallery to save photos');
      return false;
    }
  } catch (_) {
    if (context.mounted) say(context, "Couldn't open your gallery");
    return false;
  }
  if (context.mounted) say(context, list.length == 1 ? 'Saving…' : 'Saving ${countOf(list)}…');
  var saved = 0;
  Object? why;
  for (final p in list) {
    try {
      await _save(p);
      saved++;
    } catch (e) {
      why = e;
      if (isOffline(e)) break;
    }
  }
  if (context.mounted) {
    say(
      context,
      saved == list.length
          ? (saved == 1 ? 'Saved to your phone' : 'Saved ${countOf(list)} to your phone')
          : saved == 0
          ? (why is ApiException ? why.message : "Couldn't save to your phone")
          : "Saved $saved of ${list.length}. The rest didn't come through",
    );
  }
  return saved == list.length;
}

Future<void> _save(Photo p) async {
  if (p.isVideo) {
    // Videos can be big: straight to a file instead of holding them in memory.
    final file = File('${(await getTemporaryDirectory()).path}/${_safeName(p)}');
    try {
      await api.downloadTo(p.originalUrl!, file.path);
      await Gal.putVideo(file.path, album: 'InFrame');
    } finally {
      if (await file.exists()) await file.delete();
    }
  } else {
    final bytes = await api.bytes(p.originalUrl!);
    await Gal.putImageBytes(Uint8List.fromList(bytes), album: 'InFrame', name: p.originalName.replaceAll(RegExp(r'\.[^.]+$'), ''));
  }
}

/// Every page of a listing, for "Save all": the ones on screen aren't all of them.
Future<List<Photo>> everyPhoto(String path) async {
  final out = <Photo>[];
  String? cursor;
  do {
    final page = PhotoPage(await api.get<Map<String, dynamic>>('$path${path.contains('?') ? '&' : '?'}limit=200${cursor == null ? '' : '&cursor=${Uri.encodeQueryComponent(cursor)}'}'));
    out.addAll(page.items);
    cursor = page.nextCursor;
  } while (cursor != null);
  return out;
}

/// Hands the full-size file to another app.
Future<void> sharePhoto(BuildContext context, Photo p) async {
  if (p.originalUrl == null) return;
  say(context, 'Getting the full-size ${p.isVideo ? 'video' : 'photo'}…');
  try {
    final file = File('${(await getTemporaryDirectory()).path}/${_safeName(p)}');
    await api.downloadTo(p.originalUrl!, file.path);
    hideToast();
    await SharePlus.instance.share(ShareParams(files: [XFile(file.path, name: p.originalName)]));
  } catch (e) {
    if (context.mounted) say(context, e is ApiException ? e.message : "Couldn't share it. Check your connection");
  }
}
