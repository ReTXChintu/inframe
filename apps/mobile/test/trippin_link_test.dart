import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:inframe/api/models.dart';
import 'package:inframe/theme.dart';
import 'package:inframe/widgets/trippin.dart';

Map<String, dynamic> _event({Map<String, dynamic>? external, String? paused, bool isOwner = true}) => {
      'id': 'e-1',
      'name': 'Goa',
      'kind': 'trip',
      'isOwner': isOwner,
      'isHost': isOwner,
      'can': {'viewAll': true, 'upload': true, 'faceSearch': true},
      'storage': {'connected': paused == null, 'paused': paused, 'usedBytes': 1, 'maxBytes': 2},
      'external': external,
    };

Widget _app(Widget child) => MaterialApp(theme: themeFor(DsLook.pop), home: Scaffold(body: Center(child: child)));

void main() {
  group('models', () {
    test('a Trippin-linked event while new photos are paused', () {
      final e = EventDetail(_event(paused: 'full', external: {'source': 'trippin', 'url': 'https://trippin.test/trips/t-1', 'linked': true}));
      expect(e.storageConnected, isFalse);
      expect(e.storagePaused, 'full');
      expect(e.storageMax, 2);
      expect(e.external?.isTrippin, isTrue);
      expect(e.external?.linked, isTrue);
      expect(e.external?.url, 'https://trippin.test/trips/t-1');
    });

    test('older servers without the fields read as a plain event', () {
      final e = EventDetail({'id': 'e-1', 'storage': {'connected': true}});
      expect(e.storagePaused, isNull);
      expect(e.external, isNull);
      final s = EventSummary({'id': 'e-1'});
      expect(s.external, isNull);
    });

    test('event list items', () {
      final s = EventSummary({'id': 'e-1', 'external': {'source': 'trippin', 'url': null, 'linked': false}});
      expect(s.external?.linked, isFalse);
      expect(s.external?.url, isNull);
    });
  });

  group('Trippin chip', () {
    testWidgets('linked: "Planned in Trippin", tappable', (tester) async {
      await tester.pumpWidget(_app(TrippinChip(ExternalLink({'source': 'trippin', 'url': 'https://trippin.test/trips/t-1', 'linked': true}))));
      expect(find.text('Planned in Trippin'), findsOneWidget);
      expect(find.byType(InkWell), findsOneWidget);
    });

    testWidgets('unlinked: "Was linked to Trippin", not tappable', (tester) async {
      await tester.pumpWidget(_app(TrippinChip(ExternalLink({'source': 'trippin', 'url': 'https://trippin.test/trips/t-1', 'linked': false}))));
      expect(find.text('Was linked to Trippin'), findsOneWidget);
      expect(find.text('Planned in Trippin'), findsNothing);
      expect(find.byType(InkWell), findsNothing);
    });
  });

}
