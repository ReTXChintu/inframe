// Made-up people, events and photos, and a stand-in server that answers with them. Only for tests
// and for drawing the screens (tool/shots_test.dart): none of it is in the app.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:inframe/api/api.dart';
import 'package:inframe/api/models.dart';
import 'package:inframe/auth/identity.dart';
import 'package:inframe/state/session.dart';
import 'package:inframe/util/format.dart';

typedef Json = Map<String, dynamic>;

class NoIdentity implements IdentityClient {
  @override
  Future<IdentitySignIn?> signIn() async => null;
  @override
  Future<void> signOut({String? idTokenHint}) async {}
}

/// Answers by path. A route is a pattern or a plain path; the first that fits wins. No route: 404.
class SampleServer implements HttpClientAdapter {
  SampleServer([Map<String, Object? Function(RequestOptions r)>? extra]) : routes = {...?extra, for (final e in sampleRoutes().entries) if (extra?.containsKey(e.key) != true) e.key: e.value};
  final Map<String, Object? Function(RequestOptions r)> routes;
  final requests = <RequestOptions>[];

  /// No internet.
  bool down = false;

  /// Never answers.
  bool hangs = false;

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? requestStream, Future<void>? cancelFuture) async {
    requests.add(options);
    if (hangs) return Future.any<ResponseBody>([]);
    if (down) throw DioException.connectionError(requestOptions: options, reason: 'down');
    final key = '${options.method} ${options.uri.path}';
    for (final MapEntry(:key, :value) in routes.entries) {
      if (RegExp('^$key\$').hasMatch('${options.method} ${options.uri.path}')) return _json(value(options), 200);
    }
    return _json({'code': 'not_found', 'message': 'Not found: $key'}, 404);
  }

  ResponseBody _json(Object? body, int status) {
    if (body is (int, Json)) return _json(body.$2, body.$1);
    return ResponseBody.fromString(jsonEncode(body), status, headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    });
  }

  @override
  void close({bool force = false}) {}
}

/// Which picture each made-up photo is.
final pictures = <String, String>{'p-riya': 'self', 'p-maa': 'maa'};

final _now = DateTime.now();
DateTime _day(int ago) => DateTime.utc(_now.year, _now.month, _now.day - ago);
String iso(int ago) => isoDay(_day(ago));

const users = {'u-riya': 'Riya Sharma', 'u-aarav': 'Aarav Mehta', 'u-zoya': 'Zoya Khan', 'u-meera': 'Meera Iyer', 'u-kabir': 'Kabir Rao'};

Json photo(String id, String file, double aspect, String by, int daysAgo, String at, {bool me = false, int? video, bool fav = false, String event = 'goa', bool fresh = false}) {
  pictures[id] = file;
  final taken = '${iso(daysAgo)}T$at:00.000Z';
  String link(String size) => '/media/p/$id/$size?e=1&s=x';
  return {
    'id': id,
    'eventId': event,
    'eventName': events[event],
    'uploaderId': 'u-$by',
    'uploaderName': users['u-$by'],
    'mediaType': video == null ? 'photo' : 'video',
    'durationMs': video == null ? null : video * 1000,
    'originalName': '$file.jpg',
    'sizeBytes': 3400000,
    'width': (aspect * 3000).round(),
    'height': 3000,
    'takenAt': taken,
    'addedAt': _now.subtract(Duration(hours: fresh ? 1 : 24 * daysAgo + 3)).toUtc().toIso8601String(),
    'createdAt': _now.subtract(Duration(hours: 24 * daysAgo + 3)).toUtc().toIso8601String(),
    'status': 'ready',
    'faceStatus': 'done',
    'faceCount': me ? 3 : 0,
    'favorite': fav,
    'people': [if (me) {'id': 'p-riya', 'name': 'Riya', 'kind': 'self'}],
    'thumbUrl': link('thumb'),
    'tileUrl': link('tile'),
    'previewUrl': link('preview'),
    'originalUrl': link('original'),
  };
}

const events = {'goa': 'Goa with the gang', 'wedding': "Meera & Dev's wedding", 'dadi': "Dadi's 80th", 'zoya': 'Zoya turns 25', 'diwali': "Diwali at Kabir's"};

final goaDays = <List<Json>>[
  [
    photo('g1', 'jump', 1.34, 'zoya', 0, '18:21', me: true, fresh: true),
    photo('g2', 'gang', 1.02, 'aarav', 0, '17:05', me: true, fresh: true, fav: true),
    photo('g3', 'shack', .8, 'zoya', 0, '18:02', fresh: true),
    photo('g4', 'me-cafe', .9, 'aarav', 0, '15:40', me: true, fresh: true),
    photo('g5', 'scooter', 1.05, 'kabir', 0, '18:24', fresh: true),
    photo('g6', 'pomfret', .82, 'zoya', 0, '15:42', fresh: true),
  ],
  [
    photo('m1', 'scooter', .9, 'kabir', 1, '10:05'),
    photo('m2', 'me-fort', 1.1, 'zoya', 1, '17:12', me: true),
    photo('m3', 'gate', 1.36, 'aarav', 1, '17:20'),
    photo('m4', 'band', 1.1, 'zoya', 1, '10:06', video: 14),
    photo('m5', 'me-laugh', .8, 'aarav', 1, '17:14', me: true),
  ],
  [
    photo('n1', 'lunch', 1.05, 'kabir', 2, '13:40'),
    photo('n2', 'thali', .84, 'riya', 2, '13:22'),
    photo('n3', 'breakfast', 1.36, 'meera', 2, '17:48'),
    photo('n4', 'sleepy', 1, 'meera', 2, '13:25'),
  ],
  [
    photo('s1', 'me-agonda', 1.32, 'zoya', 3, '18:31', me: true),
    photo('s2', 'me-boat', 1.02, 'aarav', 3, '15:12', me: true),
    photo('s3', 'breakfast', .8, 'riya', 3, '09:20'),
  ],
];

final weddingPhotos = <Json>[
  photo('sg1', 'me-laugh', 1.3, 'aarav', 18, '21:14', me: true, event: 'wedding'),
  photo('sg2', 'sangeet', 1.1, 'kabir', 18, '20:36', event: 'wedding'),
  photo('h1', 'haldi', 1.2, 'zoya', 19, '10:42', event: 'wedding'),
  photo('h2', 'me-petals', .9, 'aarav', 19, '11:05', me: true, event: 'wedding'),
  photo('mh1', 'mehndi', .92, 'zoya', 19, '17:15', event: 'wedding'),
  photo('b2', 'baraat', 1.05, 'aarav', 17, '18:20', event: 'wedding'),
  photo('v1', 'varmala', 1.2, 'aarav', 17, '19:02', event: 'wedding'),
  photo('v4', 'me-group', 1.25, 'kabir', 17, '20:55', me: true, event: 'wedding'),
  photo('sg5', 'me-jalebi', .95, 'zoya', 18, '22:48', me: true, event: 'wedding'),
  photo('mh2', 'me-garland', 1.05, 'aarav', 19, '18:02', me: true, event: 'wedding'),
  photo('b1', 'me-dance', .9, 'kabir', 17, '18:12', me: true, event: 'wedding'),
  photo('v3', 'me-bride', .92, 'zoya', 17, '21:40', me: true, event: 'wedding'),
  photo('v5', 'sparklers', .9, 'zoya', 17, '23:52', event: 'wedding'),
];

final dadiPhotos = <Json>[
  photo('d1', 'dadi', 1.25, 'kabir', 365, '16:15', event: 'dadi'),
  photo('d2', 'me-dadi', .95, 'riya', 365, '16:40', me: true, event: 'dadi'),
  photo('d3', 'sleepy', 1.3, 'riya', 365, '17:30', event: 'dadi'),
];

Json self({bool face = true}) => {
  'id': 'p-riya',
  'kind': 'self',
  'name': 'Riya Sharma',
  'hasSelfie': face,
  'selfieUrl': face ? '/media/s/p-riya?v=1&e=1&s=x' : null,
  'enrolledAt': face ? '2026-01-01T00:00:00Z' : null,
  'matchCount': face ? 92 : 0,
  'eventCount': face ? 3 : 0,
};
const maa = {'id': 'p-maa', 'kind': 'family', 'name': 'Maa', 'relation': 'Mother', 'hasSelfie': true, 'selfieUrl': '/media/s/p-maa?v=1&e=1&s=x', 'enrolledAt': '2026-01-01T00:00:00Z', 'matchCount': 19, 'eventCount': 1};

List<Json> faces(List<String> who) => [for (final u in who) {'userId': 'u-$u', 'name': users['u-$u'], 'isYou': u == 'riya'}];

Json summary(String id, String kind, String? from, String? to, {String role = 'member', int photos = 0, int videos = 0, int people = 5, int mine = 0, String? cover, List<Json> peek = const [], int fresh = 0, int freshMine = 0, bool recap = false, Json? external, List<String> who = const ['riya', 'aarav', 'meera', 'kabir', 'zoya']}) => {
  'id': id,
  'name': events[id],
  'kind': kind,
  'startsOn': from,
  'endsOn': to,
  'role': role,
  'photoCount': photos,
  'videoCount': videos,
  'memberCount': people,
  'myCount': mine,
  'coverUrl': cover == null ? null : '/media/p/$cover/thumb?e=1',
  'coverLargeUrl': cover == null ? null : '/media/p/$cover/tile?e=1',
  'external': external,
  'newCount': fresh,
  'newMine': freshMine,
  'recapReady': recap,
  'photos': peek,
  'faces': faces(who),
};

const trippin = {'source': 'trippin', 'url': 'https://trippin.test/trips/t-1', 'linked': true};

List<Json> sampleEvents() => [
  summary('goa', 'trip', iso(3), iso(-2), role: 'owner', photos: 154, videos: 6, mine: 31, cover: 'g2', peek: goaDays.first.take(4).toList(), fresh: 12, freshMine: 6, external: trippin),
  summary('zoya', 'party', iso(-11), iso(-11), role: 'owner', people: 2, who: ['riya', 'zoya']),
  summary('wedding', 'wedding', iso(19), iso(17), photos: 1320, videos: 36, people: 48, mine: 47, cover: 'v1', peek: weddingPhotos.take(4).toList(), recap: true),
  summary('dadi', 'party', iso(365), iso(365), role: 'owner', photos: 96, people: 21, mine: 14, cover: 'd1', peek: dadiPhotos),
];

Json detail(String id) {
  final e = sampleEvents().firstWhere((e) => e['id'] == id);
  final own = e['role'] == 'owner';
  final has = (e['photoCount'] as int) > 0;
  return {
    ...e,
    'isHost': own,
    'isOwner': own,
    'owner': own ? {'id': 'u-riya', 'name': 'Riya Sharma'} : {'id': 'u-meera', 'name': 'Meera Iyer'},
    'can': {'viewAll': true, 'upload': true, 'faceSearch': true},
    'settings': {'joinEnabled': true, 'guestUploads': true, 'guestsSeeAll': true, 'faceSearch': true, 'guestMaxItems': 300, 'guestMaxBytes': 2147483648},
    'guestAllowance': own ? null : {'maxItems': 300, 'maxBytes': 2147483648, 'usedItems': 52, 'usedBytes': 322122547},
    'joinCode': 'GOAG2327',
    'storage': {'connected': true, 'paused': null, 'usedBytes': own ? (e['photoCount'] as int) * 7340032 : null, 'maxBytes': own ? 26843545600 : null},
    'counts': {'all': e['photoCount'], 'videos': e['videoCount'], 'me': e['myCount'], 'favorites': has ? 3 : 0, 'uploads': has ? 38 : 0, 'members': e['memberCount'], 'failed': 0, 'processing': 0},
    'folders': id == 'wedding' ? [for (final (i, n) in ['Haldi', 'Mehndi', 'Sangeet', 'Baraat', 'Varmala'].indexed) {'id': 'f-$i', 'name': n, 'count': 200 + i}] : <Json>[],
    'people': [{...self(), 'eventCount': e['myCount']}, if (id == 'wedding') {...maa, 'eventCount': 19}],
    'newSince': id == 'goa' ? {'since': _now.subtract(const Duration(hours: 5)).toUtc().toIso8601String(), 'count': 12, 'mine': 6} : null,
  };
}

Json chapter(int i, List<Json> items) => {
  'key': iso(i),
  'kind': 'day',
  'from': iso(i),
  'to': iso(i),
  'title': null,
  'folderId': null,
  'photos': 30 + i * 5,
  'videos': i,
  'fresh': i == 0 ? 12 : 0,
  'addedBy': [for (final (n, u) in ['zoya', 'aarav', 'kabir', 'riya'].indexed) {'userId': 'u-$u', 'name': users['u-$u'], 'isYou': u == 'riya', 'count': 14 - n * 3}],
  'items': items,
  'nextCursor': null,
};

Json story(RequestOptions r) {
  final view = r.uri.queryParameters['view'] ?? 'all';
  bool keep(Json p) => switch (view) {
    'me' => (p['people'] as List).isNotEmpty,
    'favorites' => p['favorite'] == true,
    'uploads' => p['uploaderId'] == 'u-riya',
    _ => true,
  };
  if (r.uri.path.contains('wedding')) {
    return {
      'group': 'album',
      'chapters': [
        for (final (i, n) in ['Haldi', 'Sangeet', 'Varmala'].indexed)
          {...chapter(19 - i, [for (final p in weddingPhotos.skip(i * 4).take(4)) if (keep(p)) p]), 'key': 'album:f-$i', 'kind': 'album', 'folderId': 'f-$i', 'title': n, 'fresh': 0},
      ],
    };
  }
  final chapters = [
    for (final (i, d) in goaDays.indexed)
      if (d.where(keep).toList() case final items when items.isNotEmpty) chapter(i, items),
  ];
  return {'group': 'day', 'chapters': r.uri.queryParameters['order'] == 'oldest' ? chapters.reversed.toList() : chapters};
}

Json recap() => {
  'ready': true,
  'recap': {
    'totals': {'photos': 1284, 'videos': 36, 'people': 48, 'days': 3},
    'wall': weddingPhotos.take(8).toList(),
    'you': {'count': 47, 'best': weddingPhotos.first, 'photos': [for (final p in weddingPhotos) if ((p['people'] as List).isNotEmpty) p]},
    'addedBy': [for (final (u, n) in [('aarav', 214), ('zoya', 187), ('kabir', 141), ('riya', 52)]) {'userId': 'u-$u', 'name': users['u-$u'], 'isYou': u == 'riya', 'count': n}],
    'busiest': {
      'day': iso(18),
      'hour': 20,
      'count': 164,
      'hours': [for (final (h, n) in [(15, 12), (16, 20), (17, 34), (18, 61), (19, 98), (20, 164), (21, 121), (22, 74), (23, 30)]) {'hour': h, 'count': n}],
      'photo': weddingPhotos[1],
    },
    'last': weddingPhotos.last,
  },
};

const _g = 1073741824;
Json _account(String id, String provider, String label, String state, {int photos = 0, int kept = 0, required int size, required int room, bool locked = false}) =>
    {'id': id, 'provider': provider, 'label': label, 'state': state, 'error': null, 'locked': locked, 'photos': photos, 'keptBytes': kept, 'maxBytes': null, 'usedBytes': size - room, 'totalBytes': size, 'roomBytes': room, 'sizeBytes': size, 'checkedAt': '2026-01-01T00:00:00Z'};

Json storagePool() => {
  'accounts': [
    _account('s-1', 'mega', 'mega.one@example.com', 'filling', photos: 626, kept: 4 * _g, size: 20 * _g, room: 16 * _g, locked: true),
    _account('s-2', 'gdrive', 'photos.drive@example.com', 'waiting', size: 5120 * _g, room: 4900 * _g),
    _account('s-3', 'mega', 'mega.two@example.com', 'waiting', size: 20 * _g, room: 20 * _g),
  ],
  'paused': null,
  'waitingPhotos': 0,
  'googleEnabled': true,
  'devMemoryStorage': false,
  'eventMaxBytes': 25 * _g,
  'events': [
    {'id': 'wedding', 'name': events['wedding'], 'owner': 'Meera Iyer', 'photos': 1320, 'bytes': 23 * _g, 'maxBytes': null},
    {'id': 'goa', 'name': events['goa'], 'owner': 'Riya Sharma', 'photos': 154, 'bytes': 2 * _g, 'maxBytes': 100 * _g},
  ],
};

const noticeKindIds = ['me', 'family', 'add', 'inv', 'join', 'trip', 'start', 'recap', 'year', 'fav', 'full', 'up'];

Json notices() => {
  'available': true,
  'kinds': {for (final k in noticeKindIds) k: k != 'up'},
  'voice': 'mix',
  'quiet': {'on': true, 'from': 22, 'to': 8},
  'samples': {
    for (final k in noticeKindIds)
      k: {for (final v in ['mix', 'cheeky', 'hinglish', 'coach']) v: k == 'me' ? {'title': "You're in 6 new photos", 'body': "From Goa with the gang. We'll let you pick the best one."} : {'title': '$k in $v', 'body': 'The words of $k.'}},
  },
};

Map<String, Object? Function(RequestOptions r)> sampleRoutes() => {
  'GET /api/me': (_) => {'user': {'id': 'u-riya', 'name': 'Riya Sharma', 'email': 'riya.s@example.com', 'isAdmin': false}, 'self': self(), 'pendingInvites': 1},
  'GET /api/events': (_) => {'events': sampleEvents()},
  'GET /api/invites': (_) => {
    'invites': [
      {'id': 'i-1', 'role': 'member', 'invitedBy': 'Kabir Rao', 'eventId': 'diwali', 'eventName': "Diwali at Kabir's", 'eventKind': 'party', 'startsOn': iso(50), 'endsOn': iso(50), 'memberCount': 14, 'photoCount': 212},
    ],
  },
  r'GET /api/events/(goa|zoya|wedding|dadi)': (r) => {'event': detail(r.uri.pathSegments[2])},
  'POST /api/events/[a-z]+/seen': (_) => {'newSince': null},
  'GET /api/events/[a-z]+/story': story,
  'GET /api/events/[a-z]+/photos': (r) => {'items': [...goaDays.expand((d) => d)], 'nextCursor': null},
  'GET /api/events/[a-z]+/recap': (_) => recap(),
  'GET /api/events/[a-z]+/added-by': (_) => {
    'addedBy': [for (final (u, n) in [('aarav', 47), ('riya', 38), ('zoya', 32), ('meera', 21), ('kabir', 16)]) {'userId': 'u-$u', 'name': users['u-$u'], 'isYou': u == 'riya', 'photos': n, 'videos': 0, 'count': n}],
    'unknown': 0,
  },
  'GET /api/events/[a-z]+/members': (_) => {
    'members': [
      {'userId': 'u-riya', 'name': 'Riya Sharma', 'role': 'owner', 'isYou': true, 'addedCount': 38},
      {'userId': 'u-aarav', 'name': 'Aarav Mehta', 'role': 'cohost', 'isYou': false, 'addedCount': 47},
      {'userId': 'u-zoya', 'name': 'Zoya Khan', 'role': 'member', 'isYou': false, 'addedCount': 32},
      {'userId': 'u-meera', 'name': 'Meera Iyer', 'role': 'member', 'isYou': false, 'addedCount': 0},
    ],
  },
  'GET /api/people': (_) => {'people': [self(), maa, {'id': 'p-papa', 'kind': 'family', 'name': 'Papa', 'relation': 'Father', 'hasSelfie': false, 'matchCount': 0}]},
  'GET /api/me/found': (_) => {
    'total': 92,
    'events': [
      {'id': 'goa', 'name': events['goa'], 'kind': 'trip', 'startsOn': iso(3), 'endsOn': iso(-2), 'count': 31, 'photos': [for (final d in goaDays) ...d.where((p) => (p['people'] as List).isNotEmpty)].skip(2).take(5).toList()},
      {'id': 'wedding', 'name': events['wedding'], 'kind': 'wedding', 'startsOn': iso(19), 'endsOn': iso(17), 'count': 47, 'photos': weddingPhotos.where((p) => (p['people'] as List).isNotEmpty).take(5).toList()},
      {'id': 'dadi', 'name': events['dadi'], 'kind': 'party', 'startsOn': iso(365), 'endsOn': iso(365), 'count': 14, 'photos': [dadiPhotos[1]]},
    ],
    'fresh': {'count': 3, 'photos': goaDays.first.where((p) => (p['people'] as List).isNotEmpty).toList()},
  },
  'GET /api/me/photos': (_) => {'items': [for (final d in goaDays) ...d, ...weddingPhotos], 'nextCursor': null},
  'GET /api/me/memories': (_) => {
    'memories': [{'eventId': 'dadi', 'eventName': "Dadi's 80th", 'kind': 'party', 'day': iso(365), 'yearsAgo': 1, 'count': 96, 'mine': 14, 'photo': dadiPhotos.first}],
  },
  'GET /api/me/notifications': (_) => notices(),
  'GET /api/admin/storage': (_) => storagePool(),
  'PUT /api/admin/storage/order': (_) => storagePool(),
  'GET /api/join/[A-Z0-9]+': (_) => {
    'event': {'id': 'diwali', 'name': "Diwali at Kabir's", 'kind': 'party', 'startsOn': iso(50), 'endsOn': iso(50), 'ownerName': 'Kabir Rao', 'memberCount': 14, 'photoCount': 212},
    'isMember': false,
  },
  'GET /api/photos/[a-z0-9]+': (r) => {'photo': {...[...goaDays.expand((d) => d), ...weddingPhotos, ...dadiPhotos].firstWhere((p) => p['id'] == r.uri.pathSegments.last), 'canDelete': true}},
};

/// Someone signed in, as every screen but the first expects.
Session signedIn({bool face = true, bool admin = false}) => Session(identity: NoIdentity())
  ..status = SessionStatus.signedIn
  ..me = Me({'user': {'id': 'u-riya', 'name': 'Riya Sharma', 'email': 'riya.s@example.com', 'isAdmin': admin}, 'self': self(face: face), 'pendingInvites': 0});

/// Points the app at [server].
SampleServer useSample([SampleServer? server]) {
  final s = server ?? SampleServer();
  api.httpClientAdapter = s;
  return s;
}

/// The id inside whatever a picture is kept under.
String pictureId(String cacheKey) => RegExp(r'/media/[ps]/([\w-]+)').firstMatch(cacheKey)?.group(1) ?? cacheKey.replaceFirst('selfie:', '').replaceFirst('cover:', '').split(':').first;

/// A flat colour for each photo, decided by its id.
Color colorOf(String id) => HSLColor.fromAHSL(1, (id.hashCode % 360).toDouble(), .4, .55).toColor();
