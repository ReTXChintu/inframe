import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:inframe/theme.dart';

import 'support/stage.dart';

/// Every main screen fits: no overflow, no exception, in each look on an ordinary phone, and on a
/// narrow one with larger text.
void main() {
  for (final scene in scenes) {
    for (final look in scene.dark ? [DsLook.pop] : DsLook.values) {
      testWidgets('${scene.name} fits, ${look.name}', (t) async {
        await stage(t, scene, look: look);
        expect(t.takeException(), isNull);
        await strike(t);
      });
      testWidgets('${scene.name} fits a narrow phone with large text, ${look.name}', (t) async {
        await stage(t, scene, look: look, size: const Size(360, 740), text: 1.3);
        expect(t.takeException(), isNull);
        await strike(t);
      });
    }
  }
}
