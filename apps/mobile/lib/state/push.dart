import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../widgets/ds/icon_paths.dart';
import '../widgets/ds/toast.dart';
import 'changes.dart';
import 'deep_links.dart';
import 'nav.dart';

/// Where a notification opens: its `link` (inframe://app/events/ID), else its event, else nothing
/// (just the app). An invite opens the app, where it's waiting: the event isn't theirs until accepted.
Uri? pushLink(Map<String, dynamic> data) {
  if (data['type'] == 'INVITE') return null;
  final link = data['link'];
  if (link is String) {
    final uri = Uri.tryParse(link);
    if (uri != null && (eventIdFromLink(uri) != null || storageReturnFromLink(uri) != null)) return uri;
  }
  final eventId = data['eventId'];
  if (eventId is String && eventId.isNotEmpty) return Uri(scheme: 'inframe', host: 'app', pathSegments: ['events', eventId]);
  return null;
}

/// Which icon a kind of notification has, when it brings no photos.
String noticeIcon(Object? type) => switch (type) {
  'FOUND' || 'FAMILY' => Ic.me,
  'JOINED' => Ic.invite,
  'INVITE' => Ic.mail,
  'ADDED' => Ic.trip,
  'STARTS' || 'YEAR' => Ic.cal,
  'RECAP' => Ic.play,
  'FAVOURITE' => Ic.heart,
  'STORAGE' => Ic.cloud,
  'UPLOADED' => Ic.check,
  _ => Ic.prints,
};

/// Push notifications (you're in new photos, someone joined, invites, a recap…), through Firebase.
///
/// Without the Firebase config in the build (google-services.json) this does nothing. After
/// sign-in it asks for permission and gives the server this phone's token; at sign-out the server
/// forgets it. A tap opens the event, through the same route as an event link.
class Push {
  Push._();
  static final Push instance = Push._();

  bool _ready = false;
  String? _registered;

  /// Sets Firebase up; false when this build has no Firebase config.
  Future<bool> start() async {
    if (_ready) return true;
    try {
      await Firebase.initializeApp();
    } catch (_) {
      return false;
    }
    try {
      FirebaseMessaging.onMessageOpenedApp.listen((m) => _open(m.data));
      FirebaseMessaging.onMessage.listen(_showWhileOpen);
      FirebaseMessaging.instance.onTokenRefresh.listen((token) {
        if (_registered != null) unawaited(_upload(token).catchError((_) {}));
      });
      final initial = await FirebaseMessaging.instance.getInitialMessage();
      if (initial != null) _open(initial.data);
      _ready = true;
    } catch (_) {
      return false;
    }
    return true;
  }

  /// Signed in: ask to show notifications, and tell the server where to send them.
  Future<void> register() async {
    if (!await start()) return;
    try {
      await FirebaseMessaging.instance.requestPermission();
      final token = await FirebaseMessaging.instance.getToken();
      if (token != null) await _upload(token);
    } catch (_) {
      // Offline or refused: the next sign-in or launch tries again.
    }
  }

  /// Whether the phone itself keeps InFrame's notifications quiet. Null when there's no telling.
  Future<bool?> get blocked async {
    if (!_ready) return null;
    try {
      return (await FirebaseMessaging.instance.getNotificationSettings()).authorizationStatus == AuthorizationStatus.denied;
    } catch (_) {
      return null;
    }
  }

  Future<void> _upload(String token) async {
    if (token == _registered) return;
    await api.post<dynamic>('/api/me/devices', {
      'token': token,
      'platform': 'android',
      // So quiet hours are this phone's night, not the server's.
      'utcOffsetMinutes': DateTime.now().timeZoneOffset.inMinutes,
    });
    _registered = token;
  }

  /// Signing out (while still signed in): this phone stops getting the account's notifications.
  Future<void> unregister() async {
    if (!_ready) return;
    try {
      final token = _registered ?? await FirebaseMessaging.instance.getToken();
      if (token != null) await api.delete<dynamic>('/api/me/devices', {'token': token});
      await FirebaseMessaging.instance.deleteToken();
    } catch (_) {
      // Offline: the server drops the token the next time Firebase says it's gone.
    }
    _registered = null;
  }

  void _open(Map<String, dynamic> data) {
    final link = pushLink(data);
    if (link != null) return DeepLinks.instance.open(link);
    // An invitation: it's waiting on the first tab.
    changes.bump();
    goHome(HomeTab.events);
  }

  /// While the app is open, it slides in from the top, with the photos it's about.
  Future<void> _showWhileOpen(RemoteMessage message) async {
    final title = message.notification?.title;
    if (title == null) return;
    changes.bump();
    // The app says this one itself, the moment the last photo lands.
    if (message.data['type'] == 'UPLOADED') return;
    final photos = await _peek(message.data);
    final overlay = appNavigatorKey.currentState?.overlay;
    if (overlay == null) return;
    ring(overlay, title: title, text: message.notification?.body, photos: photos, icon: noticeIcon(message.data['type']), onTap: () => _open(message.data));
  }

  /// A few of the photos a notification is about. None if they don't come quickly.
  Future<List<Photo>> _peek(Map<String, dynamic> data) async {
    final link = pushLink(data);
    final view = switch (data['type']) {
      'FOUND' => 'me',
      'FAVOURITE' => 'favorites',
      'UPLOADED' => 'uploads',
      'PHOTOS_ADDED' => 'all',
      _ => null,
    };
    if (link == null || view == null) return const [];
    try {
      final res = await api.get<Map<String, dynamic>>('/api/events/${eventIdFromLink(link)}/photos', query: {'view': view, 'limit': 3, 'order': 'newest'}).timeout(const Duration(seconds: 3));
      return PhotoPage(res).items;
    } catch (_) {
      return const [];
    }
  }
}
