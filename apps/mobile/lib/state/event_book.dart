import 'dart:async';

import 'package:flutter/foundation.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../util/format.dart';
import 'loaded.dart';

/// A chapter of the event page, with as many of its photos as have been fetched.
class Shelf {
  Shelf(this.chapter) : items = [...chapter.items], cursor = chapter.nextCursor;
  final Chapter chapter;
  List<Photo> items;
  String? cursor;

  /// All of it is shown, not just the first few.
  bool open = false;
  bool loading = false;

  /// How many to show before "Show all".
  static const few = 8;

  List<Photo> get shown => open ? items : items.take(few).toList();
  bool get more => !open && chapter.total > shown.length && shown.isNotEmpty;
}

/// What the event page shows: Everyone, You, someone in your family, favourites, yours, or one album.
@immutable
class EventView {
  const EventView(this.kind, {this.personId, this.folderId});
  static const all = EventView('all'), me = EventView('me'), favorites = EventView('favorites'), uploads = EventView('uploads');

  /// `all`, `me`, `person`, `favorites`, `uploads`, `folder`.
  final String kind;
  final String? personId, folderId;

  @override
  bool operator ==(Object other) => other is EventView && other.kind == kind && other.personId == personId && other.folderId == folderId;

  @override
  int get hashCode => Object.hash(kind, personId, folderId);
}

/// Everything behind one event's page.
class EventBook extends ChangeNotifier {
  EventBook(this.id, {EventView? start}) : _asked = start;
  final String id;

  /// The view a link asked for, until the event says whether it's allowed.
  EventView? _asked;

  EventDetail? event;
  Object? error;
  bool loading = false, old = false;

  /// What was new when the page was opened. Looking at it makes it no longer new on the server.
  NewSince? fresh;

  EventView view = EventView.all;
  bool newest = true;
  bool _settled = false;

  List<Shelf>? shelves;
  bool byAlbum = false;
  Object? storyError;
  bool storyLoading = false;

  /// A few of you, for the "You're in 31" card.
  List<Photo> mine = const [];

  bool _gone = false;
  int _turn = 0, _page = 0;

  int count(String key) => event?.count(key) ?? 0;
  When get when => When(event?.startsOn, event?.endsOn);

  /// Every photo on the page, in order: what the viewer swipes through.
  List<Photo> get photos => [for (final s in shelves ?? const <Shelf>[]) ...s.shown];

  Future<void> load() async {
    final turn = ++_turn;
    loading = true;
    _tell();
    if (event == null) {
      final kept = await Keep.read('event-$id');
      if (kept != null && event == null && turn == _turn) {
        event = EventDetail(kept);
        _settleView();
        _tell();
        final story = await Keep.read('story-$id');
        if (story != null && shelves == null && turn == _turn && view.kind == 'all') {
          _take(Story(story));
          _tell();
        }
      }
    }
    try {
      final res = await api.get<Map<String, dynamic>>('/api/events/$id', query: {'today': isoDay(today())});
      if (turn != _turn || _gone) return;
      final json = Map<String, dynamic>.from(res['event'] as Map);
      final now = EventDetail(json);
      if (event == null || fresh == null) fresh = now.newSince;
      event = now;
      error = null;
      old = false;
      _settleView();
      unawaited(Keep.write('event-$id', json));
      unawaited(_seen());
      unawaited(_peek());
      loading = false;
      _tell();
      await loadStory();
    } on ApiException catch (e) {
      if (turn != _turn || _gone) return;
      error = e;
      old = event != null && isOffline(e);
    } finally {
      if (turn == _turn) {
        loading = false;
        _tell();
      }
    }
  }

  /// The first time the event is known: which way round it reads, and what may be shown.
  void _settleView() {
    if (!_settled) {
      _settled = true;
      // While it's on, today comes first. Afterwards it reads as a story, from the start.
      newest = when.phase != Phase.over;
      if (_asked != null) view = _asked!;
      _asked = null;
    }
    if (!allowed(view)) view = allowed(EventView.all) ? EventView.all : allowed(EventView.me) ? EventView.me : EventView.favorites;
  }

  bool allowed(EventView v) {
    final e = event;
    if (e == null) return true;
    return switch (v.kind) {
      'all' => e.canViewAll,
      'folder' => e.canViewAll && e.folders.any((f) => f.id == v.folderId),
      'me' => e.canFaceSearch && (e.self?.hasSelfie ?? false),
      'person' => e.canFaceSearch && e.people.any((p) => p.id == v.personId && p.hasSelfie),
      _ => true,
    };
  }

  Future<void> _seen() async {
    try {
      await api.post<dynamic>('/api/events/$id/seen');
    } on ApiException {
      // They stay "new" until the next visit.
    }
  }

  Future<void> _peek() async {
    if (!allowed(EventView.me) || count('me') == 0) {
      mine = const [];
      return;
    }
    try {
      mine = PhotoPage(await api.get<Map<String, dynamic>>('/api/events/$id/photos', query: {'view': 'me', 'limit': 3, 'order': 'newest'})).items;
      _tell();
    } on ApiException {
      // The card does without its pictures.
    }
  }

  void show(EventView v) {
    if (v == view) return;
    view = v;
    shelves = null;
    _tell();
    loadStory();
  }

  void flip() {
    newest = !newest;
    shelves = null;
    _tell();
    loadStory();
  }

  Map<String, dynamic> get _query => {
    'view': view.kind,
    if (view.personId != null) 'personId': view.personId,
    if (view.folderId != null) 'folderId': view.folderId,
    'order': newest ? 'newest' : 'oldest',
  };

  Future<void> loadStory() async {
    final page = ++_page;
    storyLoading = true;
    _tell();
    final asked = view, open = {for (final s in shelves ?? const <Shelf>[]) if (s.open) s.chapter.key: s.items.length};
    try {
      final json = await api.get<Map<String, dynamic>>(
        '/api/events/$id/story',
        query: {
          ..._query,
          // Albums only make chapters of everyone's photos; a filter always reads by day.
          'group': view.kind == 'all' ? 'auto' : view.kind == 'folder' ? 'album' : 'day',
          'preview': view.kind == 'favorites' ? 24 : Shelf.few,
          if (view.kind == 'all' && (fresh?.count ?? 0) > 0 && fresh?.sinceIso != null) 'since': fresh!.sinceIso,
        },
      );
      if (page != _page || _gone) return;
      _take(Story(json));
      storyError = null;
      if (asked.kind == 'all') unawaited(Keep.write('story-$id', json));
      // What was opened up stays open.
      for (final s in shelves!) {
        final had = open[s.chapter.key];
        if (had != null || view.kind == 'favorites') s.open = true;
        if (had != null && had > s.items.length && s.cursor != null) unawaited(more(s, limit: (had - s.items.length).clamp(20, 200)));
      }
    } on ApiException catch (e) {
      if (page != _page || _gone) return;
      storyError = e;
      if (isOffline(e)) old = shelves != null;
    } finally {
      if (page == _page) {
        storyLoading = false;
        _tell();
      }
    }
  }

  void _take(Story story) {
    byAlbum = story.byAlbum;
    shelves = [for (final c in story.chapters) if (c.total > 0) Shelf(c)];
  }

  void toggle(Shelf s) {
    s.open = !s.open;
    _tell();
    if (s.open && s.items.length <= Shelf.few) more(s);
  }

  /// Fetches the next part of a chapter.
  Future<void> more(Shelf s, {int limit = 60}) async {
    if (s.loading || s.cursor == null || _gone) return;
    s.loading = true;
    _tell();
    final c = s.chapter;
    try {
      final res = await api.get<Map<String, dynamic>>(
        '/api/events/$id/photos',
        query: {
          ..._query,
          ...switch (c.kind) {
            'album' => {'view': 'folder', 'folderId': c.folderId},
            'unfiled' => {'unfiled': 1},
            _ => {'day': c.key},
          },
          'limit': limit,
          'cursor': s.cursor,
        },
      );
      final page = PhotoPage(res), have = {for (final p in s.items) p.id};
      s.items = [...s.items, for (final p in page.items) if (!have.contains(p.id)) p];
      s.cursor = page.nextCursor;
    } on ApiException catch (e) {
      storyError = e;
    } finally {
      s.loading = false;
      _tell();
    }
  }

  /// Someone is looking at [p] in the viewer: have the ones after it ready.
  void near(Photo p) {
    for (final s in shelves ?? const <Shelf>[]) {
      final at = s.shown.indexWhere((x) => x.id == p.id);
      if (at < 0) continue;
      if (at < s.shown.length - 3) return;
      if (!s.open && s.chapter.total > s.shown.length) {
        s.open = true;
        _tell();
      }
      if (s.cursor != null) more(s);
      return;
    }
  }

  Shelf? shelfOf(Photo p) => shelves?.where((s) => s.items.any((x) => x.id == p.id)).firstOrNull;

  void update(Photo p) {
    for (final s in shelves ?? const <Shelf>[]) {
      final i = s.items.indexWhere((x) => x.id == p.id);
      if (i >= 0) s.items = [...s.items]..[i] = p;
    }
    _tell();
  }

  void remove(Set<String> ids) {
    for (final s in shelves ?? const <Shelf>[]) {
      s.items = [for (final p in s.items) if (!ids.contains(p.id)) p];
    }
    _tell();
    load();
  }

  void _tell() {
    if (!_gone) notifyListeners();
  }

  @override
  void dispose() {
    _gone = true;
    super.dispose();
  }
}
