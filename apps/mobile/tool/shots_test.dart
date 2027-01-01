// ignore_for_file: invalid_use_of_visible_for_testing_member
// Not part of the test suite: draws every main screen to PNG files, so a change can be looked at
// without a phone.
//
//   flutter test tool/shots_test.dart --dart-define=OUT=C:/some/folder [--dart-define=ONLY=events,you] [--dart-define=LOOKS=pop,night]
//
// The pictures in the photos come from docs/redesign-2026-12/prototype/img.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:inframe/theme.dart';
import 'package:inframe/widgets/ds/ds.dart';
import 'package:inframe/widgets/phone_thumb.dart';

import '../test/support/fonts.dart';
import '../test/support/sample.dart';
import '../test/support/stage.dart';

const out = String.fromEnvironment('OUT');
const only = String.fromEnvironment('ONLY');
const looks = String.fromEnvironment('LOOKS');
const narrow = bool.fromEnvironment('NARROW');

final _held = <String, ui.Image>{};

/// A picture from the prototype, unpacked before the screens are drawn.
class HeldImage extends ImageProvider<HeldImage> {
  const HeldImage(this.file);
  final String file;
  @override
  Future<HeldImage> obtainKey(ImageConfiguration configuration) => SynchronousFuture(this);
  @override
  ImageStreamCompleter loadImage(HeldImage key, ImageDecoderCallback decode) => OneFrameImageStreamCompleter(SynchronousFuture(ImageInfo(image: _held[file]!.clone())));
  @override
  bool operator ==(Object other) => other is HeldImage && other.file == file;
  @override
  int get hashCode => file.hashCode;
}

void main() {
  setUpAll(() async {
    await loadFonts();
    for (final f in Directory('../../docs/redesign-2026-12/prototype/img').listSync().whereType<File>().where((f) => f.path.endsWith('.jpg'))) {
      final codec = await ui.instantiateImageCodec(f.readAsBytesSync(), targetWidth: 700);
      _held[f.uri.pathSegments.last.replaceAll('.jpg', '')] = (await codec.getNextFrame()).image;
    }
    NetPic.stand = (key) {
      final id = pictureId(key), file = pictures[id];
      return file == null ? FlatImage(colorOf(id)) : HeldImage(file);
    };
    PhoneThumb.stand = HeldImage.new;
  });

  final wanted = only.isEmpty ? null : only.split(',');
  for (final scene in scenes.where((s) => wanted == null || wanted.any((w) => s.name == w || (w.endsWith('*') && s.name.startsWith(w.substring(0, w.length - 1)))))) {
    for (final look in DsLook.values.where((l) => (looks.isEmpty || looks.split(',').contains(l.name)) && (!scene.dark || l == DsLook.pop))) {
      testWidgets('${scene.name} ${look.name}', (t) async {
        const key = ValueKey('shot');
        debugDisableShadows = false;
        await stage(t, scene, look: look, boundary: key, size: narrow ? const Size(360, 740) : const Size(390, 844), text: narrow ? 1.3 : 1);
        final box = t.renderObject<RenderRepaintBoundary>(find.byKey(key));
        await t.runAsync(() async {
          final img = await box.toImage(pixelRatio: 1.5);
          final png = await img.toByteData(format: ui.ImageByteFormat.png);
          final file = File('$out/${scene.name}-${look.name}${narrow ? '-narrow' : ''}.png');
          file.parent.createSync(recursive: true);
          file.writeAsBytesSync(png!.buffer.asUint8List());
        });
        debugDisableShadows = true;
        await strike(t);
      });
    }
  }
}
