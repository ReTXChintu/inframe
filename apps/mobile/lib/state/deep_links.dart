import 'dart:async';

import 'package:app_links/app_links.dart';
import 'package:flutter/material.dart';

import '../screens/event_screen.dart';
import '../screens/photo_storage_screen.dart';
import '../widgets/ds/toast.dart';
import '../widgets/storage.dart';
import 'nav.dart';

export 'nav.dart' show appNavigatorKey;

/// The event a link points at, or null for a link InFrame doesn't open.
///
/// ```text
/// inframe://app/events/ID · …/events/ID (the website's event page, an App Link) · …/events/ID/upload
/// ```
String? eventIdFromLink(Uri uri) {
  final segments = uri.pathSegments.where((s) => s.isNotEmpty).toList();
  if (uri.scheme == 'inframe') {
    if (uri.host != 'app' || segments.length < 2 || segments.first != 'events') return null;
    return segments[1];
  }
  if (uri.scheme != 'https' && uri.scheme != 'http') return null;
  if (segments.length < 2 || segments.first != 'events' || segments[1] == 'new') return null;
  return segments[1];
}

/// What part of an event a link asks for: `?view=me|favorites|uploads`, `?view=person&personId=…`,
/// `?play=recap`. Anything else opens the event as usual.
({String? view, String? personId, bool recap}) eventPartFromLink(Uri uri) {
  final q = uri.queryParameters;
  final view = q['view'], person = q['personId'];
  final known = const {'me', 'favorites', 'uploads'}.contains(view) || (view == 'person' && (person?.isNotEmpty ?? false));
  return (view: known ? view : null, personId: view == 'person' && known ? person : null, recap: q['play'] == 'recap');
}

/// `inframe://app/storage?storage=connected`: Google's page finished, and how it went. Empty for the
/// plain link a notification brings: it opens the photo storage page.
String? storageReturnFromLink(Uri uri) {
  if (uri.scheme != 'inframe' || uri.host != 'app' || uri.pathSegments.firstOrNull != 'storage') return null;
  return uri.queryParameters['storage'] ?? '';
}

/// Opens incoming event links: from Trippin (`inframe://app/events/ID`, which works whether or not
/// the App Link is verified), from the website's event pages (verified against
/// https://in-frame.duckdns.org/.well-known/assetlinks.json) and from notifications. A link that
/// arrives signed out waits until the home screen is up.
class DeepLinks {
  DeepLinks._();
  static final DeepLinks instance = DeepLinks._();

  StreamSubscription<Uri>? _sub;
  Uri? _pending;
  bool _ready = false;

  /// Listens for links: the one that launched the app, and any while it runs.
  void start() {
    if (_sub != null) return;
    try {
      _sub = AppLinks().uriLinkStream.listen(open, onError: (_) {});
    } catch (_) {
      // No platform support (tests, desktop): nothing to listen to.
    }
  }

  /// Opens what [uri] points at, now or once signed in.
  void open(Uri uri) {
    final how = storageReturnFromLink(uri);
    if (how == '') {
      _pending = uri;
      return _flush();
    }
    if (how != null) {
      // Back to whatever was open: it looks at the accounts again.
      StorageReturn.instance.back();
      final overlay = appNavigatorKey.currentState?.overlay?.context;
      if (overlay != null) say(overlay, driveReturnText(how));
      return;
    }
    if (eventIdFromLink(uri) == null) return;
    _pending = uri;
    _flush();
  }

  /// A link that opens as soon as someone is signed in.
  bool get waiting => _pending != null;

  /// The home screen is up (signed in): open anything waiting.
  void attach() {
    _ready = true;
    _flush();
  }

  /// Signed out: links wait again.
  void detach() => _ready = false;

  void _flush() {
    final uri = _pending;
    final navigator = appNavigatorKey.currentState;
    if (uri == null || !_ready || navigator == null) return;
    _pending = null;
    if (storageReturnFromLink(uri) != null) {
      navigator.push(MaterialPageRoute(builder: (_) => const PhotoStorageScreen()));
      return;
    }
    final part = eventPartFromLink(uri);
    navigator.push(MaterialPageRoute(builder: (_) => EventScreen(eventId: eventIdFromLink(uri)!, view: part.view, personId: part.personId, playRecap: part.recap)));
  }
}
