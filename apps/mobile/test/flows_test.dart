import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:inframe/screens/event_screen.dart';
import 'package:inframe/screens/home.dart';
import 'package:inframe/screens/join_screen.dart';
import 'package:inframe/screens/new_event_screen.dart';
import 'package:inframe/screens/recap.dart';
import 'package:inframe/state/nav.dart';
import 'package:inframe/state/prefs.dart';
import 'package:inframe/theme.dart';
import 'package:inframe/widgets/ds/ds.dart' hide Scene;
import 'package:inframe/widgets/gallery.dart';
import 'package:inframe/widgets/storage.dart';
import 'package:inframe/widgets/viewer.dart';

import 'support/sample.dart';
import 'support/stage.dart';

/// Opens [page] on top of an empty one, so what it hands back when it closes can be read.
Scene _pushed(Widget page, void Function(Object? result) onBack, {SampleServer? server}) =>
    Scene('pushed', (_) => over((c) async => onBack(await go<Object>(c, page))), server: server == null ? null : () => server);

Object? _sent(SampleServer s, String method, String path) => s.requests.lastWhere((r) => r.method == method && r.uri.path == path).data;

void main() {
  testWidgets('no internet, then internet: trying again shows the events', (t) async {
    final server = SampleServer()..down = true;
    await stage(t, Scene('x', (_) => const HomeScreen(), server: () => server));
    expect(find.text('No internet'), findsOneWidget);
    server.down = false;
    await tapText(t, 'Try again');
    expect(find.text('Goa with the gang'), findsOneWidget);
    await strike(t);
  });

  testWidgets('a code joins an event and hands back its id', (t) async {
    Object? back;
    final server = SampleServer({'POST /api/join/GOAG2327': (_) => {'eventId': 'diwali', 'matched': 4}});
    await stage(t, _pushed(const JoinScreen(), (r) => back = r, server: server));
    await t.enterText(find.byType(TextField), 'goag2327');
    await t.pump();
    expect(find.text('GOAG-2327'), findsOneWidget);
    await tapText(t, 'Find the event');
    expect(find.text("Diwali at Kabir's"), findsOneWidget);
    await tapText(t, 'Join and see the photos');
    expect(back, 'diwali');
    await strike(t);
  });

  testWidgets('a wrong code says so', (t) async {
    final server = SampleServer({'GET /api/join/[A-Z0-9]+': (_) => (404, {'code': 'not_found', 'message': 'x'})});
    await stage(t, Scene('x', (_) => const JoinScreen(), server: () => server));
    await t.enterText(find.byType(TextField), 'AAAABBBB');
    await t.pump();
    await tapText(t, 'Find the event');
    expect(find.textContaining("That code doesn't work"), findsOneWidget);
    await strike(t);
  });

  testWidgets('a new event: name, dates skipped, kept in the only account there is', (t) async {
    Object? back;
    final server = SampleServer({'POST /api/events': (_) => {'event': detail('zoya')}});
    await stage(t, _pushed(const NewEventScreen(), (r) => back = r, server: server));
    await t.enterText(find.byType(TextField), 'Holi');
    await t.pump();
    await tapText(t, 'Party');
    await tapText(t, 'Next: dates');
    await tapText(t, 'Skip dates');
    await tapText(t, 'Create event');
    expect(_sent(server, 'POST', '/api/events'), {
      'name': 'Holi',
      'kind': 'party',
      'startsOn': null,
      'endsOn': null,
      'storage': {'connectionId': 'c-1', 'folder': null},
    });
    expect(back, 'zoya');
    await strike(t);
  });

  testWidgets('a new event can pick its place later', (t) async {
    final server = SampleServer({'POST /api/events': (_) => {'event': detail('zoya')}, 'GET /api/storage/connections': (_) => {'connections': <Json>[]}});
    await stage(t, _pushed(const NewEventScreen(), (_) {}, server: server));
    await t.enterText(find.byType(TextField), 'Holi');
    await t.pump();
    await tapText(t, 'Next: dates');
    await tapText(t, 'Skip dates');
    await tapText(t, 'Create it, pick later');
    expect((_sent(server, 'POST', '/api/events') as Map).containsKey('storage'), isFalse);
    await strike(t);
  });

  testWidgets('the MEGA password is hidden until its eye is tapped', (t) async {
    await stage(t, Scene('x', (_) => over((c) => connectMega(c))));
    bool hidden() => t.widgetList<EditableText>(find.byType(EditableText)).last.obscureText;
    expect(hidden(), isTrue);
    await t.tap(find.bySemanticsLabel('Show password'));
    await t.pump();
    expect(hidden(), isFalse);
    expect(find.bySemanticsLabel('Hide password'), findsOneWidget);
    await strike(t);
  });

  testWidgets('a photo opens, a heart is told to the server, and a refusal takes it back', (t) async {
    var refuse = false;
    final server = SampleServer({'POST /api/photos/favorite': (_) => refuse ? (500, {'code': 'x', 'message': 'Not now.'}) : {'ok': true}});
    await stage(t, Scene('x', (_) => const EventScreen(eventId: 'goa'), server: () => server));
    await drag(t, 420);
    await t.tap(find.byType(Tile).hitTestable().first);
    await settle(t);
    expect(find.byType(Viewer), findsOneWidget);
    DsIcon heart() => t.widget<DsIcon>(find.descendant(of: find.byType(HeartBurst), matching: find.byType(DsIcon)).first);
    final before = heart().filled;
    await t.tap(find.text('Favourite'));
    await settle(t, times: 2);
    expect(heart().filled, !before);
    final sent = _sent(server, 'POST', '/api/photos/favorite') as Map;
    expect(sent['favorite'], !before);
    refuse = true;
    await t.tap(find.text('Favourite'));
    await settle(t, times: 2);
    expect(heart().filled, !before);
    expect(find.text('Not now.'), findsOneWidget);
    await strike(t);
  });

  testWidgets('switching a notification off tells the server which one', (t) async {
    final server = SampleServer({'PATCH /api/me/notifications': (_) => {'kinds': {...(notices()['kinds'] as Map), 'me': false}}});
    await stage(t, Scene('x', (_) => const HomeScreen(), server: () => server, tab: HomeTab.me));
    await tapText(t, 'Notifications');
    final first = find.byType(Toggle).first;
    await t.ensureVisible(first);
    await t.pump();
    await t.tap(first);
    await settle(t);
    final sent = _sent(server, 'PATCH', '/api/me/notifications') as Map;
    expect(sent['kinds'], {'me': false});
    expect(sent['utcOffsetMinutes'], DateTime.now().timeZoneOffset.inMinutes);
    await strike(t);
  });

  testWidgets('an invitation is answered from the events page', (t) async {
    final server = SampleServer({'POST /api/invites/i-1/accept': (_) => {'eventId': 'goa'}});
    await stage(t, Scene('x', (_) => const HomeScreen(), server: () => server));
    await drag(t, 300);
    await t.tap(find.widgetWithText(FilledButton, 'Join'));
    await settle(t);
    expect(server.requests.any((r) => r.uri.path == '/api/invites/i-1/accept'), isTrue);
    await strike(t);
  });

  testWidgets('the look is kept on the phone', (t) async {
    addTearDown(() => prefs.setLook(DsLook.pop));
    await stage(t, Scene('x', (_) => const HomeScreen(), tab: HomeTab.me));
    await tapText(t, 'Night');
    expect(prefs.look, DsLook.night);
    await prefs.setWifiOnly(false);
    await prefs.load();
    expect(prefs.look, DsLook.night);
    await strike(t);
  });

  testWidgets('the recap turns its own pages, unless the phone asks for less movement', (t) async {
    const page = RecapScreen(eventId: 'wedding', eventName: "Meera & Dev's wedding");
    await stage(t, Scene('x', (_) => page));
    await t.pump(const Duration(seconds: 6));
    await t.pump(const Duration(milliseconds: 100));
    expect(find.text('Look at you'), findsOneWidget);
    await strike(t);

    await stage(t, Scene('x', (_) => Builder(builder: (c) => MediaQuery(data: MediaQuery.of(c).copyWith(disableAnimations: true), child: page))));
    await t.pump(const Duration(seconds: 20));
    expect(find.text('photos in three days'), findsOneWidget);
    await strike(t);
  });

  testWidgets('a host who keeps the album to themselves: guests see only their own', (t) async {
    final server = SampleServer({
      'GET /api/events/goa': (_) {
        final d = detail('wedding');
        return {'event': {...d, 'id': 'goa', 'can': {'viewAll': false, 'upload': true, 'faceSearch': true}, 'recapReady': false}};
      },
      'GET /api/events/[a-z]+/story': (r) => r.uri.queryParameters['view'] == 'all' ? (403, {'code': 'forbidden', 'message': 'x'}) : story(r),
    });
    await stage(t, Scene('x', (_) => const EventScreen(eventId: 'goa'), server: () => server));
    expect(find.text('Everyone'), findsNothing);
    expect(server.requests.any((r) => r.uri.path.endsWith('/story') && r.uri.queryParameters['view'] == 'all'), isFalse);
    await strike(t);
  });
}
