// Plain data classes for the API's JSON. Field names mirror the web app's types.

String? _s(dynamic v) => v is String ? v : null;
int _i(dynamic v) => v is num ? v.toInt() : 0;
int? _in(dynamic v) => v is num ? v.toInt() : null;
bool _b(dynamic v) => v == true;

/// A moment in time, on this phone's clock.
DateTime? _d(dynamic v) => v is String ? DateTime.tryParse(v)?.toLocal() : null;

/// When a camera says it took something. Cameras write the clock on the wall with no time zone, and
/// the server stores that as if it were UTC, so its fields are read back exactly as they are:
/// converting to the phone's zone would move a 9 pm photo to 2:30 am.
DateTime? _wall(dynamic v) => v is String ? DateTime.tryParse(v)?.toUtc() : null;

/// "2027-01-26" as a calendar day (UTC, like camera times, so the two can be compared).
DateTime? dayOf(String? v) {
  final d = v == null ? null : DateTime.tryParse(v);
  return d == null ? null : DateTime.utc(d.year, d.month, d.day);
}
Map<String, dynamic> _m(dynamic v) => v is Map ? Map<String, dynamic>.from(v) : <String, dynamic>{};
List<Map<String, dynamic>> _l(dynamic v) => v is List ? v.map(_m).toList() : <Map<String, dynamic>>[];

class User {
  User(this.j);
  final Map<String, dynamic> j;
  String get id => j['id'] as String;
  String get email => _s(j['email']) ?? '';
  String get name => _s(j['name']) ?? '';
  bool get isAdmin => _b(j['isAdmin']);
}

class Person {
  Person(this.j);
  final Map<String, dynamic> j;
  String get id => j['id'] as String;
  bool get isSelf => j['kind'] == 'self';
  String get name => _s(j['name']) ?? '';
  String? get relation => _s(j['relation']);
  bool get hasSelfie => _b(j['hasSelfie']);
  String? get selfieUrl => _s(j['selfieUrl']);
  int get matchCount => _i(j['matchCount']);
  int get eventCount => _i(j['eventCount']);
  /// Stable image-cache key: changes only when a new selfie is enrolled.
  String get selfieCacheKey => 'selfie:$id:${j['enrolledAt']}';
}

class Me {
  Me(this.j);
  final Map<String, dynamic> j;
  User get user => User(_m(j['user']));
  Person? get self => j['self'] is Map ? Person(_m(j['self'])) : null;
  int get pendingInvites => _i(j['pendingInvites']);
}

/// Someone at an event, for the row of circles: a name, and whether it's you.
class Face {
  Face(this.j);
  final Map<String, dynamic> j;
  String get userId => _s(j['userId']) ?? '';
  String get name => _s(j['name']) ?? '';
  bool get isYou => _b(j['isYou']);
}

/// Who added how many.
class Adder extends Face {
  Adder(super.j);
  int get count => _i(j['count']);
  int get photos => _i(j['photos']);
  int get videos => _i(j['videos']);
}

/// Photos others added since you last looked at the event, and how many you're in.
class NewSince {
  NewSince(this.j);
  final Map<String, dynamic> j;
  DateTime? get since => _d(j['since']);
  String? get sinceIso => _s(j['since']);
  int get count => _i(j['count']);
  int get mine => _i(j['mine']);
}

/// Where an event is planned, when another app of the suite created it
/// (today: a Trippin trip). `linked` turns false once the trip stops sharing
/// photos here; the event and its photos stay.
class ExternalLink {
  ExternalLink(this.j);
  final Map<String, dynamic> j;
  String get source => _s(j['source']) ?? '';
  String? get url => _s(j['url']);
  bool get linked => _b(j['linked']);
  bool get isTrippin => source == 'trippin';

  static ExternalLink? from(dynamic v) => v is Map ? ExternalLink(_m(v)) : null;
}

const kindLabels = {'trip': 'Trip', 'wedding': 'Wedding', 'party': 'Party', 'other': 'Event'};
const roleLabels = {'owner': 'Owner', 'cohost': 'Co-host', 'member': 'Guest'};

class EventSummary {
  EventSummary(this.j);
  final Map<String, dynamic> j;
  String get id => j['id'] as String;
  String get name => _s(j['name']) ?? '';
  String get kind => _s(j['kind']) ?? 'other';
  String? get startsOn => _s(j['startsOn']);
  String? get endsOn => _s(j['endsOn']);
  String get role => _s(j['role']) ?? 'member';
  int get photoCount => _i(j['photoCount']);
  int get memberCount => _i(j['memberCount']);
  int get myCount => _i(j['myCount']);
  /// The biggest there is: older servers only have the square one.
  String? get coverUrl => _s(j['coverLargeUrl']) ?? _s(j['coverUrl']);
  ExternalLink? get external => ExternalLink.from(j['external']);
  /// Of [photoCount], which counts everything.
  int get videoCount => _i(j['videoCount']);
  /// Added by others since you last opened it, and how many of those you're in.
  int get newCount => _i(j['newCount']);
  int get newMine => _i(j['newMine']);
  bool get recapReady => _b(j['recapReady']);
  List<Photo> get photos => _l(j['photos']).map(Photo.new).toList();
  List<Face> get faces => _l(j['faces']).map(Face.new).toList();
  bool get isOwner => role == 'owner';
}

class Folder {
  Folder(this.j);
  final Map<String, dynamic> j;
  String get id => j['id'] as String;
  String get name => _s(j['name']) ?? '';
  int get count => _i(j['count']);
}

class EventDetail {
  EventDetail(this.j);
  final Map<String, dynamic> j;
  String get id => j['id'] as String;
  String get name => _s(j['name']) ?? '';
  String get kind => _s(j['kind']) ?? 'other';
  String? get startsOn => _s(j['startsOn']);
  String? get endsOn => _s(j['endsOn']);
  String get role => _s(j['role']) ?? 'member';
  bool get isHost => _b(j['isHost']);
  bool get isOwner => _b(j['isOwner']);
  String get ownerName => _s(_m(j['owner'])['name']) ?? '';
  String get ownerFirst => ownerName.split(' ').first;
  String? get coverPhotoId => _s(j['coverPhotoId']);
  NewSince? get newSince => j['newSince'] is Map ? NewSince(_m(j['newSince'])) : null;
  bool get recapReady => _b(j['recapReady']);
  List<Face> get faces => _l(j['faces']).map(Face.new).toList();
  bool get canViewAll => _b(_m(j['can'])['viewAll']);
  bool get canUpload => _b(_m(j['can'])['upload']);
  bool get canFaceSearch => _b(_m(j['can'])['faceSearch']);
  Map<String, dynamic> get settings => _m(j['settings']);
  /// What each guest may add in all; null = no limit (and on older servers, which had none).
  int? get guestMaxItems => _in(settings['guestMaxItems']);
  int? get guestMaxBytes => _in(settings['guestMaxBytes']);
  /// This viewer's share of the per-guest allowance; null for hosts, who have no cap.
  GuestAllowance? get guestAllowance => j['guestAllowance'] is Map ? GuestAllowance(_m(j['guestAllowance'])) : null;
  String? get joinCode => _s(j['joinCode']);
  /// The biggest there is: older servers only have the square one.
  String? get coverUrl => _s(j['coverLargeUrl']) ?? _s(j['coverUrl']);
  Map<String, dynamic> get storage => _m(j['storage']);
  /// New photos can be added. The same for every event: they share InFrame's own storage.
  bool get storageConnected => _b(storage['connected']);
  /// Why not: `setup`, `full` or `broken`.
  String? get storagePaused => _s(storage['paused']);
  /// For hosts: how much of what the event may hold is used.
  int? get storageUsed => _in(storage['usedBytes']);
  int? get storageMax => _in(storage['maxBytes']);
  ExternalLink? get external => ExternalLink.from(j['external']);
  Map<String, dynamic> get counts => _m(j['counts']);
  int? count(String key) => _in(counts[key]);
  List<Folder> get folders => _l(j['folders']).map(Folder.new).toList();
  List<Person> get people => _l(j['people']).map(Person.new).toList();
  Person? get self => people.where((p) => p.isSelf).firstOrNull;
}

/// How much of an event's per-guest allowance a guest has left. A null
/// maximum means that side isn't limited.
class GuestAllowance {
  GuestAllowance(this.j);
  final Map<String, dynamic> j;
  int? get maxItems => _in(j['maxItems']);
  int? get maxBytes => _in(j['maxBytes']);
  int get usedItems => _i(j['usedItems']);
  int get usedBytes => _i(j['usedBytes']);
  bool get limited => maxItems != null || maxBytes != null;
  /// Files still allowed; null when the count isn't limited.
  int? get itemsLeft => maxItems == null ? null : (maxItems! - usedItems).clamp(0, maxItems!);
  /// Bytes still allowed; null when the size isn't limited.
  int? get bytesLeft => maxBytes == null ? null : (maxBytes! - usedBytes).clamp(0, maxBytes!);
  bool get exhausted => itemsLeft == 0 || bytesLeft == 0;
}

class Photo {
  Photo(this.j);
  final Map<String, dynamic> j;
  String get id => j['id'] as String;
  String get eventId => _s(j['eventId']) ?? '';
  String? get eventName => _s(j['eventName']);
  String? get uploaderId => _s(j['uploaderId']);
  String get originalName => _s(j['originalName']) ?? 'photo.jpg';
  bool get isVideo => j['mediaType'] == 'video';
  int? get durationMs => _in(j['durationMs']);
  int? get width => _in(j['width']);
  int? get height => _in(j['height']);
  int? get sizeBytes => _in(j['sizeBytes']);
  /// The camera's clock, or null when the file doesn't say. See [_wall].
  DateTime? get takenAt => _wall(j['takenAt']);
  DateTime? get addedAt => _d(j['addedAt'] ?? j['createdAt']);
  String get faceStatus => _s(j['faceStatus']) ?? 'pending';
  int get faceCount => _i(j['faceCount']);
  bool get favorite => _b(j['favorite']);
  List<Map<String, dynamic>> get people => _l(j['people']);
  bool get hasMe => people.any((p) => p['kind'] == 'self');
  /// Width over height; a square when the file didn't say.
  double get aspect => width != null && height != null && width! > 0 && height! > 0 ? (width! / height!).clamp(.45, 2.6) : 1;
  /// 480 px square crop.
  String? get thumbUrl => _s(j['thumbUrl']);
  /// The whole picture, up to 900 px. Older servers don't send it.
  String? get tileUrl => _s(j['tileUrl']);
  String? get previewUrl => _s(j['previewUrl']);
  String? get originalUrl => _s(j['originalUrl']);
  // Detail-only fields
  String? get uploaderName => _s(j['uploaderName']);
  String? get folderName => _s(j['folderName']);
  bool get canDelete => _b(j['canDelete']);

  Photo copyWith(Map<String, dynamic> patch) => Photo({...j, ...patch});
}

class PhotoPage {
  PhotoPage(Map<String, dynamic> j)
      : items = _l(j['items']).map(Photo.new).toList(),
        nextCursor = _s(j['nextCursor']);
  final List<Photo> items;
  final String? nextCursor;
}

/// A stretch of an event with its own heading: a day, an album, or what's left over.
class Chapter {
  Chapter(this.j);
  final Map<String, dynamic> j;
  String get key => _s(j['key']) ?? '';
  /// `day`, `later` (no date on the file), `album`, `unfiled` (in no album).
  String get kind => _s(j['kind']) ?? 'day';
  String? get folderId => _s(j['folderId']);
  String? get title => _s(j['title']);
  DateTime? get from => dayOf(_s(j['from']));
  DateTime? get to => dayOf(_s(j['to']));
  int get photos => _i(j['photos']);
  int get videos => _i(j['videos']);
  int get total => photos + videos;
  int get fresh => _i(j['fresh']);
  List<Adder> get addedBy => _l(j['addedBy']).map(Adder.new).toList();
  late final List<Photo> items = _l(j['items']).map(Photo.new).toList();
  String? get nextCursor => _s(j['nextCursor']);
}

class Story {
  Story(Map<String, dynamic> j) : group = _s(j['group']) ?? 'day', chapters = _l(j['chapters']).map(Chapter.new).toList();
  final String group;
  final List<Chapter> chapters;
  bool get byAlbum => group == 'album';
}

/// One event's share of the photos a person is in.
class FoundEvent {
  FoundEvent(this.j);
  final Map<String, dynamic> j;
  String get id => j['id'] as String;
  String get name => _s(j['name']) ?? '';
  String get kind => _s(j['kind']) ?? 'other';
  String? get startsOn => _s(j['startsOn']);
  String? get endsOn => _s(j['endsOn']);
  int get count => _i(j['count']);
  late final List<Photo> photos = _l(j['photos']).map(Photo.new).toList();
}

class Found {
  Found(this.j);
  final Map<String, dynamic> j;
  int get total => _i(j['total']);
  late final List<FoundEvent> events = _l(j['events']).map(FoundEvent.new).toList();
  int get freshCount => _i(_m(j['fresh'])['count']);
  late final List<Photo> fresh = _l(_m(j['fresh'])['photos']).map(Photo.new).toList();
}

/// "One year ago today".
class Memory {
  Memory(this.j);
  final Map<String, dynamic> j;
  String get eventId => j['eventId'] as String;
  String get eventName => _s(j['eventName']) ?? '';
  int get yearsAgo => _i(j['yearsAgo']);
  int get count => _i(j['count']);
  int get mine => _i(j['mine']);
  String? get day => _s(j['day']);
  Photo? get photo => j['photo'] is Map ? Photo(_m(j['photo'])) : null;
}

/// Everything the recap's cards are made of. A card whose part is missing is left out.
class Recap {
  Recap(this.j);
  final Map<String, dynamic> j;
  Map<String, dynamic> get _t => _m(j['totals']);
  int get photos => _i(_t['photos']);
  int get videos => _i(_t['videos']);
  int get people => _i(_t['people']);
  int get days => _i(_t['days']);
  late final List<Photo> wall = _l(j['wall']).map(Photo.new).toList();
  Map<String, dynamic> get _y => _m(j['you']);
  int get mine => _i(_y['count']);
  late final Photo? best = _y['best'] is Map ? Photo(_m(_y['best'])) : null;
  late final List<Photo> minePhotos = _l(_y['photos']).map(Photo.new).toList();
  late final List<Adder> addedBy = _l(j['addedBy']).map(Adder.new).toList();
  late final Busiest? busiest = j['busiest'] is Map ? Busiest(_m(j['busiest'])) : null;
  late final Photo? last = j['last'] is Map ? Photo(_m(j['last'])) : null;
}

class Busiest {
  Busiest(this.j);
  final Map<String, dynamic> j;
  DateTime? get day => dayOf(_s(j['day']));
  int get hour => _i(j['hour']);
  int get count => _i(j['count']);
  List<(int, int)> get hours => [for (final h in _l(j['hours'])) (_i(h['hour']), _i(h['count']))];
  Photo? get photo => j['photo'] is Map ? Photo(_m(j['photo'])) : null;
}

/// Which notifications are on, how they talk, and when the phone stays quiet.
class NoticePrefs {
  NoticePrefs(this.j);
  final Map<String, dynamic> j;
  /// False when this server has no notifications set up at all.
  bool get available => _b(j['available']);
  Map<String, bool> get kinds => _m(j['kinds']).map((k, v) => MapEntry(k, v == true));
  String get voice => _s(j['voice']) ?? 'mix';
  bool get quietOn => _b(_m(j['quiet'])['on']);
  int get quietFrom => _i(_m(j['quiet'])['from']);
  int get quietTo => _i(_m(j['quiet'])['to']);

  /// How [kind] reads in [voice], in this person's own words. Null on an older server.
  ({String title, String body})? sample(String kind, String voice) {
    final s = _m(_m(_m(j['samples'])[kind])[voice]);
    final title = _s(s['title']);
    return title == null ? null : (title: title, body: _s(s['body']) ?? '');
  }

  NoticePrefs copyWith(Map<String, dynamic> patch) => NoticePrefs({...j, ...patch});
}

class Member {
  Member(this.j);
  final Map<String, dynamic> j;
  String get userId => j['userId'] as String;
  String get name => _s(j['name']) ?? '';
  String? get email => _s(j['email']);
  String get role => _s(j['role']) ?? 'member';
  bool get isYou => _b(j['isYou']);
  /// Null when the event hides everyone's photos from you (or on an older server).
  int? get addedCount => _in(j['addedCount']);
}

class MyInvite {
  MyInvite(this.j);
  final Map<String, dynamic> j;
  String get id => j['id'] as String;
  String get eventName => _s(j['eventName']) ?? '';
  String get eventKind => _s(j['eventKind']) ?? 'other';
  String? get invitedBy => _s(j['invitedBy']);
  String get role => _s(j['role']) ?? 'member';
  String? get startsOn => _s(j['startsOn']);
  String? get endsOn => _s(j['endsOn']);
  int get memberCount => _i(j['memberCount']);
  int get photoCount => _i(j['photoCount']);
}

class EventPreview {
  EventPreview(this.j);
  final Map<String, dynamic> j;
  String get id => j['id'] as String;
  String get name => _s(j['name']) ?? '';
  String get kind => _s(j['kind']) ?? 'other';
  String? get startsOn => _s(j['startsOn']);
  String? get endsOn => _s(j['endsOn']);
  String get ownerName => _s(j['ownerName']) ?? '';
  int get memberCount => _i(j['memberCount']);
  int get photoCount => _i(j['photoCount']);
}

/// One of the accounts everyone's photos are kept in. Only the super admin sees them.
class StorageAccount {
  StorageAccount(this.j);
  final Map<String, dynamic> j;
  String get id => j['id'] as String;
  String get provider => _s(j['provider']) ?? '';
  String get label => _s(j['label']) ?? '';
  /// `filling` (new photos go here now), `waiting`, `full` or `broken`.
  String get state => _s(j['state']) ?? 'waiting';
  bool get broken => state == 'broken';
  String? get error => _s(j['error']);
  /// It holds photos, so its place in the order is fixed.
  bool get locked => _b(j['locked']);
  int get photos => _i(j['photos']);
  int get keptBytes => _i(j['keptBytes']);
  int? get maxBytes => _in(j['maxBytes']);
  int? get usedBytes => _in(j['usedBytes']);
  int? get totalBytes => _in(j['totalBytes']);
  /// Null: no limit known.
  int? get roomBytes => _in(j['roomBytes']);
  int? get sizeBytes => _in(j['sizeBytes']);
  double? get fill => sizeBytes == null || sizeBytes! <= 0 || roomBytes == null ? null : (1 - roomBytes! / sizeBytes!).clamp(0.0, 1.0).toDouble();
  String get providerLabel => const {'gdrive': 'Google Drive', 'mega': 'MEGA', 'memory': 'Dev memory storage'}[provider] ?? provider;
}

/// How much of its room one event uses.
class EventRoom {
  EventRoom(this.j);
  final Map<String, dynamic> j;
  String get id => j['id'] as String;
  String get name => _s(j['name']) ?? '';
  String get owner => _s(j['owner']) ?? '';
  int get photos => _i(j['photos']);
  int get bytes => _i(j['bytes']);
  /// Its own limit; null = the usual one.
  int? get maxBytes => _in(j['maxBytes']);
}

class StorageOverview {
  StorageOverview(this.j);
  final Map<String, dynamic> j;
  List<StorageAccount> get accounts => _l(j['accounts']).map(StorageAccount.new).toList();
  List<EventRoom> get events => _l(j['events']).map(EventRoom.new).toList();
  String? get paused => _s(j['paused']);
  int get waitingPhotos => _i(j['waitingPhotos']);
  bool get googleEnabled => _b(j['googleEnabled']);
  int get eventMaxBytes => _i(j['eventMaxBytes']);
}
