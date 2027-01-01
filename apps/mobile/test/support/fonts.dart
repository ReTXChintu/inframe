import 'dart:io';

import 'package:flutter/services.dart';

bool _loaded = false;

Future<void> loadFonts() async {
  if (_loaded) return;
  _loaded = true;
  Future<void> family(String name, List<String> files) async {
    final loader = FontLoader(name);
    for (final f in files) {
      loader.addFont(Future.value(ByteData.view(Uint8List.fromList(File('assets/fonts/$f.ttf').readAsBytesSync()).buffer)));
    }
    await loader.load();
  }

  await family('Plus Jakarta Sans', [for (final w in ['Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold']) 'PlusJakartaSans-$w']);
  await family('Baloo 2', ['Baloo2-Bold', 'Baloo2-ExtraBold']);
  await family('Sora', ['Sora-Bold', 'Sora-ExtraBold']);
}
