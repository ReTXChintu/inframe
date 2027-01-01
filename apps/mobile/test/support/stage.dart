// Every main screen, set up with sample data and brought to the moment worth looking at. The screen
// tests check that they fit in each look; tool/shots_test.dart draws them.
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:inframe/api/models.dart';
import 'package:inframe/screens/add_photos.dart';
import 'package:inframe/screens/auth_screens.dart';
import 'package:inframe/screens/event_screen.dart';
import 'package:inframe/screens/event_settings_screen.dart';
import 'package:inframe/screens/home.dart';
import 'package:inframe/screens/join_screen.dart';
import 'package:inframe/screens/new_event_screen.dart';
import 'package:inframe/screens/recap.dart';
import 'package:inframe/screens/rolls_sheet.dart';
import 'package:inframe/screens/selfie_flow.dart';
import 'package:inframe/screens/share_sheet.dart';
import 'package:inframe/state/nav.dart';
import 'package:inframe/state/prefs.dart';
import 'package:inframe/state/session.dart';
import 'package:inframe/theme.dart';
import 'package:inframe/uploads/phone_gallery.dart';
import 'package:inframe/uploads/upload_queue.dart';
import 'package:inframe/widgets/ds/ds.dart';
import 'package:inframe/widgets/gallery.dart';
import 'package:inframe/widgets/phone_thumb.dart';
import 'package:inframe/widgets/storage.dart';
import 'package:provider/provider.dart';

import 'sample.dart';

/// A picture of one flat colour, there at once.
class FlatImage extends ImageProvider<FlatImage> {
  const FlatImage(this.color);
  final Color color;

  @override
  Future<FlatImage> obtainKey(ImageConfiguration configuration) => SynchronousFuture(this);

  @override
  ImageStreamCompleter loadImage(FlatImage key, ImageDecoderCallback decode) {
    final rec = ui.PictureRecorder();
    Canvas(rec).drawRect(const Rect.fromLTWH(0, 0, 40, 30), Paint()..color = color);
    return OneFrameImageStreamCompleter(SynchronousFuture(ImageInfo(image: rec.endRecording().toImageSync(40, 30))));
  }

  @override
  bool operator ==(Object other) => other is FlatImage && other.color == color;
  @override
  int get hashCode => color.hashCode;
}

const phonePictures = ['jump', 'gang', 'shack', 'me-cafe', 'scooter', 'pomfret', 'me-fort', 'gate', 'band', 'me-laugh', 'lunch', 'thali', 'breakfast', 'sleepy', 'me-agonda', 'me-boat', 'sweets', 'dinner'];

/// A phone with a few albums in it.
class SampleGallery extends PhoneGallery {
  SampleGallery({this.access = Access.all});
  Access access;

  @override
  Future<Access> ask() async => access;
  @override
  Future<void> shareMore() async {}
  @override
  Future<void> openSettings() async {}
  @override
  Future<List<PhoneAlbum>> albums(GalleryKind kind) async => const [PhoneAlbum(id: 'all', name: 'Recents', count: 18), PhoneAlbum(id: 'cam', name: 'Camera', count: 12)];

  List<PhoneItem> get items {
    final now = DateTime.now();
    return [
      for (final (i, p) in phonePictures.indexed)
        PhoneItem(id: p, isVideo: i == 8, duration: i == 8 ? const Duration(seconds: 14) : Duration.zero, taken: DateTime(now.year, now.month, now.day - i ~/ 7, 18, 24 - i)),
    ];
  }

  @override
  Future<List<PhoneItem>> page(PhoneAlbum album, int page) async => page == 0 ? items : [];
  @override
  Future<List<PhoneItem>> everything(PhoneAlbum album) async => items;
  @override
  Future<List<PickedMedia>> describe(List<PhoneItem> items, {void Function(int done)? onStep}) async => [
    for (final i in items) PickedMedia(assetId: i.id, uri: 'content://${i.id}', name: '${i.id}.jpg', size: 3000000, isVideo: i.isVideo, mimeType: 'image/jpeg', modifiedAt: 0),
  ];
}

UploadEntry entry(String asset, UploadStage stage, {double progress = 0, int? faces, int matches = 0, bool me = false, String? error, UploadTrouble trouble = UploadTrouble.other}) => UploadEntry(
  taskId: 't-$asset',
  eventId: 'goa',
  name: '$asset.jpg',
  size: 3400000,
  isVideo: false,
  assetId: asset,
  uri: 'content://$asset',
  mimeType: 'image/jpeg',
  modifiedAt: 0,
  stage: stage,
  progress: progress,
  photoId: stage.index >= 2 && stage != UploadStage.failed ? 'p-$asset' : null,
  faces: faces,
  matches: matches,
  hasMe: me,
  error: error,
  trouble: trouble,
  batch: 1,
);

List<UploadEntry> sending() => [
  entry('jump', UploadStage.done, faces: 4, matches: 1, me: true),
  entry('gang', UploadStage.done, faces: 5, matches: 1, me: true),
  entry('shack', UploadStage.findingFaces),
  entry('me-cafe', UploadStage.uploading, progress: .64),
  entry('scooter', UploadStage.uploading, progress: .2),
  entry('pomfret', UploadStage.queued),
  entry('me-fort', UploadStage.queued),
  entry('gate', UploadStage.failed, error: 'The photo store is full.', trouble: UploadTrouble.storage),
];

/// One thing to look at.
class Scene {
  const Scene(this.name, this.build, {this.act, this.server, this.gallery, this.uploads, this.session, this.tab = HomeTab.events, this.dark = false});
  final String name;
  final Widget Function(BuildContext context) build;
  final Future<void> Function(WidgetTester t)? act;
  final SampleServer Function()? server;
  final PhoneGallery Function()? gallery;
  final List<UploadEntry> Function()? uploads;
  final Session Function()? session;
  final HomeTab tab;

  /// Dark in every look, so once is enough.
  final bool dark;
}

/// Lets real time pass (the API client and pictures finish on real futures), then moves the clock.
Future<void> settle(WidgetTester t, {int times = 5, Duration step = const Duration(milliseconds: 700)}) async {
  for (var i = 0; i < times; i++) {
    await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 25)));
    await t.pump(step);
  }
}

/// Puts [scene] on a phone of [size] and plays it.
Future<void> stage(WidgetTester t, Scene scene, {DsLook look = DsLook.pop, Size size = const Size(390, 844), double text = 1, double dpr = 2, EdgeInsets bars = const EdgeInsets.only(top: 44, bottom: 24), Key? boundary}) async {
  t.view.devicePixelRatio = dpr;
  t.view.physicalSize = size * dpr;
  t.view.padding = FakeViewPadding(top: bars.top * dpr, bottom: bars.bottom * dpr);
  t.view.viewPadding = t.view.padding;
  addTearDown(t.view.reset);
  useSample(scene.server?.call());
  PhoneGallery.instance = scene.gallery?.call() ?? SampleGallery();
  NetPic.stand ??= (key) => FlatImage(colorOf(pictureId(key)));
  PhoneThumb.stand ??= (id) => FlatImage(colorOf(id));
  homeTab.value = scene.tab;
  youPerson.value = null;
  await t.runAsync(() => prefs.setLook(look));
  uploads.seed(scene.uploads?.call() ?? []);
  addTearDown(() => uploads.seed([]));
  await t.pumpWidget(
    RepaintBoundary(
      key: boundary,
      child: ChangeNotifierProvider<Session>.value(
        value: scene.session?.call() ?? signedIn(),
        child: MaterialApp(
          navigatorKey: appNavigatorKey,
          debugShowCheckedModeBanner: false,
          theme: themeFor(look),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(text)),
            child: child!,
          ),
          home: Builder(builder: scene.build),
        ),
      ),
    ),
  );
  await settle(t);
  if (scene.act != null) {
    await scene.act!(t);
    await settle(t, times: 3);
  }
}

/// Takes the screen down, so nothing it started keeps going.
Future<void> strike(WidgetTester t) async {
  await t.pumpWidget(const SizedBox());
  await settle(t, times: 2, step: const Duration(seconds: 7));
}

/// A sheet over an empty page.
Widget over(void Function(BuildContext context) open) => Scaffold(body: _Opens(open));

class _Opens extends StatefulWidget {
  const _Opens(this.open);
  final void Function(BuildContext context) open;
  @override
  State<_Opens> createState() => _OpensState();
}

class _OpensState extends State<_Opens> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => widget.open(context));
  }

  @override
  Widget build(BuildContext context) => const SizedBox.expand();
}

Future<void> tapText(WidgetTester t, String text, {int times = 3}) async {
  final f = find.text(text).hitTestable();
  if (f.evaluate().isEmpty) await t.ensureVisible(find.text(text).first);
  await t.pump(const Duration(milliseconds: 100));
  await t.tap(find.text(text).first);
  await settle(t, times: times);
}

Future<void> drag(WidgetTester t, double by) async {
  await t.dragFrom(t.view.physicalSize.center(Offset.zero) / t.view.devicePixelRatio, Offset(0, -by));
  await settle(t, times: 2);
}

SampleServer _empty() => SampleServer({
  'GET /api/events': (_) => {'events': <Json>[]},
  'GET /api/invites': (_) => {'invites': <Json>[]},
  'GET /api/me/found': (_) => {'total': 0, 'events': <Json>[], 'fresh': {'count': 0, 'photos': <Json>[]}},
  'GET /api/me/memories': (_) => {'memories': <Json>[]},
  'GET /api/people': (_) => {'people': [self(face: false)]},
});

SampleServer _down() => SampleServer()..down = true;
SampleServer _slow() => SampleServer()..hangs = true;

Widget _home(BuildContext _) => const HomeScreen();
Widget _event(String id) => EventScreen(eventId: id);

final scenes = <Scene>[
  Scene('login', (_) => const LoginScreen(), session: () => Session(identity: NoIdentity())..status = SessionStatus.signedOut),
  const Scene('events', _home),
  Scene('events-lower', _home, act: (t) => drag(t, 520)),
  const Scene('events-empty', _home, server: _empty),
  const Scene('events-offline', _home, server: _down),
  const Scene('events-loading', _home, server: _slow),
  Scene('events-sending', _home, uploads: sending),
  Scene('event', (_) => _event('goa')),
  Scene('event-lower', (_) => _event('goa'), act: (t) => drag(t, 620)),
  Scene('event-wedding', (_) => _event('wedding')),
  Scene('event-pending', (_) => _event('zoya')),
  Scene('event-loading', (_) => _event('goa'), server: _slow),
  Scene('event-offline', (_) => _event('goa'), server: _down),
  Scene('event-settings', (_) => const EventSettingsScreen(eventId: 'goa')),
  Scene('event-settings-lower', (_) => const EventSettingsScreen(eventId: 'goa'), act: (t) => drag(t, 700)),
  Scene('viewer', (_) => _event('goa'), dark: true, act: (t) async {
    await drag(t, 420);
    await t.tap(find.byType(Tile).hitTestable().first);
    await settle(t);
  }),
  Scene('rolls', (_) => over((c) => showRolls(c, eventId: 'goa', you: Person(self())))),
  Scene('invite', (_) => over((c) => showShareSheet(c, EventDetail(detail('goa'))))),
  Scene('store', (_) => over((c) => openStore(c, eventId: 'zoya', eventName: 'Zoya turns 25', event: EventDetail(detail('zoya'))))),
  const Scene('you', _home, tab: HomeTab.you),
  Scene('you-lower', _home, tab: HomeTab.you, act: (t) => drag(t, 560)),
  const Scene('you-empty', _home, tab: HomeTab.you, server: _empty),
  const Scene('you-offline', _home, tab: HomeTab.you, server: _down),
  const Scene('people', _home, tab: HomeTab.people),
  const Scene('people-empty', _home, tab: HomeTab.people, server: _empty),
  const Scene('me', _home, tab: HomeTab.me),
  Scene('me-lower', _home, tab: HomeTab.me, act: (t) => drag(t, 700)),
  Scene('notifications', _home, tab: HomeTab.me, act: (t) async {
    await tapText(t, 'Notifications');
  }),
  Scene('new-event', (_) => const NewEventScreen()),
  Scene('join', (_) => const JoinScreen()),
  Scene('add', (_) => const AddPhotosScreen(eventId: 'goa', fromEvent: true)),
  Scene('add-no-access', (_) => const AddPhotosScreen(eventId: 'goa', fromEvent: true), gallery: () => SampleGallery(access: Access.none)),
  Scene('sending', (_) => const AddPhotosScreen(eventId: 'goa', fromEvent: true), uploads: sending),
  Scene('selfie', (_) => SelfieFlow(person: Person(self(face: false)), first: true)),
  for (var i = 0; i < 6; i++) Scene('recap-${i + 1}', (_) => RecapScreen(eventId: 'wedding', eventName: "Meera & Dev's wedding", startAt: i), dark: true),
];
