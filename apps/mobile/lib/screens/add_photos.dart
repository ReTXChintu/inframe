import 'dart:async';
import 'dart:math' as math;

import 'package:background_downloader/background_downloader.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../state/changes.dart';
import '../state/loaded.dart';
import '../theme.dart';
import '../uploads/phone_gallery.dart';
import '../uploads/upload_queue.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';
import '../widgets/gallery.dart' show Tick, tileGap;
import '../widgets/phone_thumb.dart';
import '../widgets/storage.dart';
import 'event_screen.dart';
import 'new_event_screen.dart';
import 'upload_progress.dart';

/// Choosing photos and videos from the phone, then watching them land. Leaving, or locking the phone,
/// doesn't stop anything.
class AddPhotosScreen extends StatefulWidget {
  const AddPhotosScreen({super.key, this.eventId, this.folderId, this.fromEvent = false});

  /// Null: the event that's on now, or the latest one.
  final String? eventId;
  final String? folderId;

  /// Opened from [eventId]'s own page, which is right underneath.
  final bool fromEvent;

  /// One of these is on top right now, so nobody needs telling that photos landed.
  static bool showing = false;

  @override
  State<AddPhotosScreen> createState() => _AddPhotosScreenState();
}

class _AddPhotosScreenState extends State<AddPhotosScreen> with WidgetsBindingObserver {
  final _gallery = PhoneGallery.instance;

  // Where they go
  EventDetail? _event;
  Object? _eventError;
  List<EventSummary>? _events;
  late String? _folderId = widget.folderId;

  // What there is to choose from
  Access? _access;
  GalleryKind _kind = GalleryKind.everything;
  List<PhoneAlbum> _albums = [];
  PhoneAlbum? _album;
  final _items = <PhoneItem>[];
  bool _loading = false, _done = false;
  int _turn = 0;
  _Sheet _sheet = _Sheet.empty;
  final _scroll = ScrollController();

  /// In the order they were picked.
  final _picked = <String, PhoneItem>{};

  // Sliding across photos
  int? _from;
  bool _adding = true;
  Map<String, PhoneItem> _before = {};
  Offset _finger = Offset.zero;
  Timer? _creep;

  // Getting them ready
  bool _busy = false;
  int _read = 0, _reading = 0;
  late bool _watching = uploads.latest.any((e) => !e.finished || e.stage == UploadStage.failed);

  @override
  void initState() {
    super.initState();
    AddPhotosScreen.showing = true;
    WidgetsBinding.instance.addObserver(this);
    _loadEvent(_watching ? uploads.latest.first.eventId : widget.eventId);
    if (!_watching) _open();
  }

  @override
  void dispose() {
    AddPhotosScreen.showing = false;
    WidgetsBinding.instance.removeObserver(this);
    _creep?.cancel();
    _scroll.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Back from the phone's settings, or from sharing more photos.
    if (state == AppLifecycleState.resumed && !_watching && _access != null) _open(keep: true);
  }

  // ─── The event ───────────────────────────────────────────────────────────

  Future<void> _loadEvent(String? id) async {
    setState(() => _eventError = null);
    try {
      if (id == null) {
        final all = await _loadEvents();
        if (!mounted) return;
        id = _best(all)?.id;
        if (id == null) return setState(() {});
      }
      final kept = await Keep.read('event-$id');
      if (kept != null && mounted && _event == null) setState(() => _event = EventDetail(kept));
      final res = await api.get<Map<String, dynamic>>('/api/events/$id', query: {'today': isoDay(today())});
      if (!mounted) return;
      setState(() {
        _event = EventDetail(Map<String, dynamic>.from(res['event'] as Map));
        if (!_event!.folders.any((f) => f.id == _folderId)) _folderId = null;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _eventError = e);
    }
  }

  Future<List<EventSummary>> _loadEvents() async {
    if (_events != null) return _events!;
    Map<String, dynamic>? json;
    try {
      json = await api.get<Map<String, dynamic>>('/api/events', query: {'today': isoDay(today())});
    } on ApiException {
      json = await Keep.read('events');
      if (json == null) rethrow;
    }
    return _events = [for (final e in json['events'] as List) EventSummary(Map<String, dynamic>.from(e as Map))];
  }

  /// The one on now; else the one that ended last; else the next one.
  static EventSummary? _best(List<EventSummary> all) {
    int rank(EventSummary e) => switch (When(e.startsOn, e.endsOn).phase) {
      Phase.live => 0,
      Phase.over => 1,
      Phase.undated => 2,
      Phase.ahead => 3,
    };
    final list = [...all]
      ..sort((a, b) {
        final r = rank(a) - rank(b);
        if (r != 0) return r;
        final x = a.endsOn ?? a.startsOn ?? '', y = b.endsOn ?? b.startsOn ?? '';
        return rank(a) == 3 ? x.compareTo(y) : y.compareTo(x);
      });
    return list.firstOrNull;
  }

  Future<void> _changeEvent() async {
    List<EventSummary> all;
    try {
      all = await _loadEvents();
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
      return;
    }
    if (!mounted) return;
    choose(
      context,
      title: 'Add them to',
      choices: [
        for (final e in all)
          Choice(e.name, kindIcon(e.kind), () {
            setState(() {
              _event = null;
              _folderId = null;
            });
            _loadEvent(e.id);
          }, sub: shortDates(e.startsOn, e.endsOn), on: e.id == _event?.id),
        Choice('A new event', Ic.plus, _newEvent),
      ],
    );
  }

  Future<void> _newEvent() async {
    final id = await go<String>(context, const NewEventScreen());
    if (id == null || !mounted) return;
    _events = null;
    changes.bump();
    _loadEvent(id);
  }

  // ─── The phone's gallery ─────────────────────────────────────────────────

  Future<void> _open({bool keep = false}) async {
    final access = await _gallery.ask();
    if (!mounted) return;
    setState(() => _access = access);
    if (access != Access.none) await _loadAlbums(keep: keep);
  }

  Future<void> _loadAlbums({bool keep = false}) async {
    final list = await _gallery.albums(_kind);
    if (!mounted) return;
    final was = keep ? _album : null, now = list.where((a) => a.id == was?.id).firstOrNull ?? list.firstOrNull;
    final same = was != null && now?.id == was.id && now?.count == was.count && _items.isNotEmpty;
    setState(() {
      _albums = list;
      _album = now;
    });
    if (!same) await _fill();
  }

  Future<void> _fill() async {
    _turn++;
    setState(() {
      _items.clear();
      _sheet = _Sheet.empty;
      _done = _album == null;
      _loading = false;
    });
    if (_scroll.hasClients) _scroll.jumpTo(0);
    await _more();
  }

  Future<void> _more() async {
    final album = _album;
    if (_loading || _done || album == null) return;
    _loading = true;
    final turn = _turn;
    final page = await _gallery.page(album, _items.length ~/ PhoneGallery.pageSize);
    if (!mounted || turn != _turn) return;
    setState(() {
      _items.addAll(page);
      _done = page.length < PhoneGallery.pageSize;
      _loading = false;
      _sheet = _Sheet.of(_items);
    });
  }

  void _toggle(PhoneItem i) {
    HapticFeedback.selectionClick();
    setState(() => _picked.containsKey(i.id) ? _picked.remove(i.id) : _picked[i.id] = i);
  }

  bool get _allPicked => _items.isNotEmpty && _picked.length >= (_album?.count ?? 0) && _items.every((i) => _picked.containsKey(i.id));

  Future<void> _pickAll() async {
    final album = _album;
    if (album == null) return;
    if (_allPicked) return setState(_picked.clear);
    final all = await _gallery.everything(album);
    if (!mounted) return;
    setState(() {
      for (final i in all) {
        _picked[i.id] = i;
      }
    });
  }

  Future<void> _pickDay(DateTime day) async {
    // The day may go on past what's been read so far.
    while (!_done && _sheet.last == day) {
      await _more();
      if (!mounted) return;
    }
    final list = _items.where((i) => _dayOf(i.taken) == day).toList();
    final all = list.every((i) => _picked.containsKey(i.id));
    setState(() {
      for (final i in list) {
        all ? _picked.remove(i.id) : _picked[i.id] = i;
      }
    });
  }

  // ─── Sliding ─────────────────────────────────────────────────────────────

  final _grid = GlobalKey();

  int? _itemAt(Offset at, {bool near = false}) {
    final box = _grid.currentContext?.findRenderObject();
    if (box is! RenderBox) return null;
    final p = box.globalToLocal(at);
    return _sheet.itemAt(p.dx, p.dy + _scroll.offset - _headRoom, near: near);
  }

  /// Height of the note above the grid, when there is one.
  double _headRoom = 0;

  void _slideStart(Offset at) {
    final i = _itemAt(at);
    if (i == null) return;
    HapticFeedback.selectionClick();
    _from = i;
    _finger = at;
    _before = Map.of(_picked);
    _adding = !_picked.containsKey(_items[i].id);
    _slideTo(at);
  }

  void _slideTo(Offset at) {
    _finger = at;
    final from = _from;
    if (from == null) return;
    final to = _itemAt(at, near: true);
    if (to != null) {
      final lo = math.min(from, to), hi = math.max(from, to);
      final next = Map.of(_before);
      for (var i = lo; i <= hi; i++) {
        final a = _items[i];
        _adding ? next[a.id] = a : next.remove(a.id);
      }
      if (next.length != _picked.length) HapticFeedback.selectionClick();
      setState(() {
        _picked
          ..clear()
          ..addAll(next);
      });
    }
    // Near the top or bottom: keep going, so a long run is one slide.
    final box = _grid.currentContext?.findRenderObject();
    if (box is! RenderBox) return;
    final y = box.globalToLocal(at).dy, edge = y > box.size.height - 150 || y < 40;
    if (!edge) {
      _creep?.cancel();
      _creep = null;
    } else {
      _creep ??= Timer.periodic(const Duration(milliseconds: 16), (_) {
        if (!mounted || !_scroll.hasClients) return;
        final box = _grid.currentContext?.findRenderObject();
        if (box is! RenderBox) return;
        final y = box.globalToLocal(_finger).dy;
        _scroll.jumpTo((_scroll.offset + (y > box.size.height / 2 ? 9 : -9)).clamp(0, _scroll.position.maxScrollExtent));
        _slideTo(_finger);
      });
    }
  }

  void _slideEnd() {
    _creep?.cancel();
    _creep = null;
    _from = null;
  }

  // ─── Adding them ─────────────────────────────────────────────────────────

  Future<void> _add() async {
    final e = _event;
    if (_picked.isEmpty) return say(context, 'Tap the photos you want to add');
    if (e == null) return say(context, _eventError == null ? 'One second, getting the event ready' : errorText(_eventError!));
    if (!e.canUpload && !e.storagePending) return say(context, "${e.ownerFirst} isn't taking photos from guests right now");
    if (e.storagePending || !e.storageConnected) {
      if (!e.isOwner) return say(context, e.storagePending ? '${e.ownerFirst} still has to pick where photos are kept' : "New photos are paused until ${e.ownerFirst} connects the storage again");
      if (await openStore(context, eventId: e.id, eventName: e.name, event: e)) {
        changes.bump();
        await _loadEvent(e.id);
      }
      return;
    }
    final problem = _tooMany(e, _picked.length);
    if (problem != null) return say(context, problem);
    final items = _picked.values.toList();
    setState(() {
      _busy = true;
      _read = 0;
      _reading = items.length;
    });
    try {
      final files = await _gallery.describe(items, onStep: (n) => mounted ? setState(() => _read = n) : null);
      if (!mounted) return;
      if (files.length < items.length) say(context, "${plural(items.length - files.length, 'file')} couldn't be read, so ${items.length - files.length == 1 ? 'it stays' : 'they stay'} on your phone");
      if (files.isEmpty) return;
      final here = await uploads.findDuplicates(e.id, files);
      if (!mounted) return;
      var chosen = files;
      if (here.isNotEmpty) {
        final again = files.where((f) => here.contains(f.key)).toList();
        final skip = await _askAgain(e, again, files.length);
        if (skip == null || !mounted) return;
        if (skip) chosen = files.where((f) => !here.contains(f.key)).toList();
      }
      if (chosen.isEmpty) {
        setState(_picked.clear);
        return say(context, 'Nothing new to add');
      }
      final big = _tooBig(e, chosen);
      if (big != null) return say(context, big);
      await _askForNotifications();
      await uploads.add(e.id, chosen, folderId: _folderId);
      if (!mounted) return;
      HapticFeedback.mediumImpact();
      setState(() {
        _picked.clear();
        _watching = true;
      });
    } on ApiException catch (err) {
      if (mounted) say(context, err.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// A guest's share of the event: said here before anything is sent (the server checks again).
  static String? _tooMany(EventDetail e, int n) {
    final a = e.guestAllowance;
    if (a == null) return null;
    if (a.exhausted) return "You've reached what this event allows each guest to add.";
    if (a.itemsLeft != null && n > a.itemsLeft!) return 'You can add ${num0(a.itemsLeft!)} more here. Choose fewer';
    return null;
  }

  static String? _tooBig(EventDetail e, List<PickedMedia> files) {
    final many = _tooMany(e, files.length), left = e.guestAllowance?.bytesLeft;
    if (many != null || left == null) return many;
    final bytes = files.fold(0, (n, f) => n + f.size);
    return bytes > left ? 'You have ${formatBytes(left)} left in this event, and these come to ${formatBytes(bytes)}' : null;
  }

  /// True: skip the ones already there. False: add them anyway. Null: neither.
  Future<bool?> _askAgain(EventDetail e, List<PickedMedia> again, int total) {
    final n = again.length, word = mediaWord(again.map((f) => f.isVideo)), rest = total - n;
    return openSheet<bool>(
      context,
      title: n == total ? 'These are already here' : '${num0(n)} $word ${n == 1 ? 'is' : 'are'} already here',
      builder: (context) => SheetBody([
        Text('Same name, size and date as ${word == 'files' ? 'files' : word} in ${e.name}.', style: context.ds.t(15)),
        SizedBox(
          height: 84,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: n,
            separatorBuilder: (_, _) => const SizedBox(width: 8),
            itemBuilder: (_, i) => ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox.square(dimension: 84, child: PhoneThumb(again[i].assetId, isVideo: again[i].isVideo))),
          ),
        ),
        Btn(rest > 0 ? 'Skip them, add ${num0(rest)}' : 'Skip them', onTap: () => Navigator.pop(context, true)),
        Btn(rest > 0 ? 'Add all ${num0(total)} anyway' : 'Add ${n == 1 ? 'it' : 'them'} anyway', kind: BtnKind.soft, onTap: () => Navigator.pop(context, false)),
      ]),
    );
  }

  /// Android 13 and up: the progress notification, and so adding in the background, needs this.
  static Future<void> _askForNotifications() async {
    try {
      final perms = FileDownloader().permissions;
      if (await perms.status(PermissionType.notifications) != PermissionStatus.granted) await perms.request(PermissionType.notifications);
    } catch (e) {
      debugPrint('uploads: could not ask for notifications: $e');
    }
  }

  void _again() {
    for (final id in {for (final e in uploads.latest) e.eventId}) {
      uploads.clearFinished(id);
    }
    setState(() => _watching = false);
    _open();
  }

  void _see() {
    final id = uploads.latest.lastOrNull?.eventId ?? _event?.id;
    Navigator.pop(context);
    if (id != null && !(widget.fromEvent && id == widget.eventId)) go(context, EventScreen(eventId: id));
  }

  // ─── The page ────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: Ds.bars(c),
      child: Scaffold(
        body: SafeArea(
          bottom: false,
          child: ToastArea(
            lift: 116,
            child: _watching ? UploadProgress(event: _event, onAgain: _again, onSee: _see) : _picker(context),
          ),
        ),
      ),
    );
  }

  Widget _picker(BuildContext context) {
    final c = context.ds, count = _album?.count ?? 0;
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(8, 8, 8, 0),
          child: Row(
            children: [
              IconBtn(Ic.x, label: 'Close', onTap: () => Navigator.maybePop(context)),
              const SizedBox(width: 2),
              Expanded(
                child: Semantics(header: true, child: Text('Add photos', maxLines: 1, overflow: TextOverflow.ellipsis, style: c.h(22))),
              ),
              if (_items.isNotEmpty) TextLink(_allPicked ? 'Clear' : 'Choose all ${num0(count)}', pad: const EdgeInsets.symmetric(horizontal: 10), onTap: _pickAll),
            ],
          ),
        ),
        const SizedBox(height: 6),
        Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: _where(context)),
        if (_event != null && _event!.canViewAll && _event!.folders.isNotEmpty) ...[
          const SizedBox(height: 10),
          PillRow(
            label: 'Put them in an album',
            children: [
              Text('Album', style: c.subText),
              Pill('No album', on: _folderId == null, onTap: () => setState(() => _folderId = null)),
              for (final f in _event!.folders) Pill(f.name, on: _folderId == f.id, onTap: () => setState(() => _folderId = f.id)),
            ],
          ),
        ],
        if (_access != null && _access != Access.none) ...[
          const SizedBox(height: 10),
          PillRow(
            label: 'From your phone',
            children: [
              Pill(
                switch (_kind) {
                  GalleryKind.everything => 'All kinds',
                  GalleryKind.photos => 'Photos only',
                  GalleryKind.videos => 'Videos only',
                },
                trailingIcon: Ic.down,
                onTap: _changeKind,
              ),
              for (final a in _albums)
                Pill(
                  a.name,
                  count: a.count == null ? null : num0(a.count!),
                  on: a.id == _album?.id,
                  onTap: () {
                    if (a.id == _album?.id) return;
                    setState(() => _album = a);
                    _fill();
                  },
                ),
            ],
          ),
        ],
        const SizedBox(height: 10),
        Expanded(
          child: Stack(
            children: [
              Positioned.fill(child: _photos(context)),
              if (_access != null && _access != Access.none) Positioned(left: 0, right: 0, bottom: 0, child: _bottom(context)),
            ],
          ),
        ),
      ],
    );
  }

  void _changeKind() => choose(
    context,
    title: 'Show',
    choices: [
      for (final (k, label, icon) in const [(GalleryKind.everything, 'Photos and videos', Ic.prints), (GalleryKind.photos, 'Photos only', Ic.pic), (GalleryKind.videos, 'Videos only', Ic.video)])
        Choice(label, icon, () {
          setState(() => _kind = k);
          _loadAlbums(keep: true).then((_) => mounted ? _fill() : null);
        }, on: k == _kind),
    ],
  );

  /// The event they're going to.
  Widget _where(BuildContext context) {
    final c = context.ds, e = _event;
    if (e == null) {
      final none = _eventError == null && _events != null && _events!.isEmpty;
      return Press(
        to: .98,
        onTap: none
            ? _newEvent
            : _eventError != null
            ? () => _loadEvent(widget.eventId)
            : null,
        child: Container(
          constraints: const BoxConstraints(minHeight: 60),
          padding: const EdgeInsets.fromLTRB(8, 8, 14, 8),
          decoration: BoxDecoration(color: c.a, borderRadius: BorderRadius.circular(18)),
          child: Row(
            children: [
              SizedBox.square(dimension: 44, child: Center(child: DsIcon(none ? Ic.plus : _eventError == null ? Ic.prints : Ic.wifi, color: c.at))),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  none
                      ? 'Start an event for them first'
                      : _eventError == null
                      ? 'Finding your event…'
                      : isOffline(_eventError)
                      ? 'No internet. Tap to try again'
                      : '${errorText(_eventError!)} Tap to try again',
                  style: c.t(14.5, w: FontWeight.w700, color: c.at),
                ),
              ),
            ],
          ),
        ),
      );
    }
    final a = e.guestAllowance;
    final sub = e.storagePending
        ? (e.isOwner ? 'Pick where photos are kept first' : '${e.ownerFirst} still has to pick a place')
        : !e.canUpload
        ? 'Guests can only look here'
        : a != null && a.limited
        ? a.exhausted
              ? "You've added all you can here"
              : 'You can add ${[if (a.itemsLeft != null) '${num0(a.itemsLeft!)} more', if (a.bytesLeft != null) 'up to ${formatBytes(a.bytesLeft)}'].join(', ')}'
        : 'Everyone in it will see them';
    return Press(
      to: .98,
      onTap: _changeEvent,
      child: Container(
        padding: const EdgeInsets.fromLTRB(8, 8, 14, 8),
        decoration: BoxDecoration(color: c.a, borderRadius: BorderRadius.circular(18)),
        child: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: SizedBox.square(
                dimension: 44,
                child: e.coverUrl == null
                    ? ColoredBox(color: c.soft, child: Center(child: DsIcon(Ic.cam, color: c.pk)))
                    : NetPic(e.coverUrl, cacheKey: e.coverUrl!.split('?').first, decodeWidth: 60),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(e.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(14.5, w: FontWeight.w700, color: c.at)),
                  Text(sub, maxLines: 2, overflow: TextOverflow.ellipsis, style: c.t(12.5, color: c.at)),
                ],
              ),
            ),
            const SizedBox(width: 10),
            Text('Change', style: c.t(13.5, w: FontWeight.w700, color: c.at)),
          ],
        ),
      ),
    );
  }

  Widget _photos(BuildContext context) {
    final access = _access;
    if (access == Access.none) {
      return Center(
        child: SingleChildScrollView(
          child: Blank(icon: Ic.pic, title: 'Let InFrame see your photos', text: 'It needs to see them so you can choose which ones to add. Nothing leaves your phone until you do.', action: 'Open settings', onTap: _gallery.openSettings),
        ),
      );
    }
    if (access == null || _items.isEmpty && !_done) return const Center(child: Spinner(size: 30));
    if (_items.isEmpty) return const Center(child: Blank(title: 'Nothing here', text: 'This album has no photos or videos.'));
    return LayoutBuilder(
      builder: (context, box) {
        _sheet.layout(box.maxWidth, MediaQuery.textScalerOf(context));
        final some = access == Access.some;
        final head = some ? _Shared(count: _album?.count ?? _items.length, onMore: _gallery.shareMore, onAll: _gallery.openSettings) : null;
        _headRoom = some ? _Shared.height(context) : 0;
        return GestureDetector(
          key: _grid,
          onHorizontalDragStart: (d) => _slideStart(d.globalPosition),
          onHorizontalDragUpdate: (d) => _slideTo(d.globalPosition),
          onHorizontalDragEnd: (_) => _slideEnd(),
          onHorizontalDragCancel: _slideEnd,
          onLongPressStart: (d) => _slideStart(d.globalPosition),
          onLongPressMoveUpdate: (d) => _slideTo(d.globalPosition),
          onLongPressEnd: (_) => _slideEnd(),
          child: CustomScrollView(
            controller: _scroll,
            slivers: [
              if (head != null) SliverToBoxAdapter(child: SizedBox(height: _headRoom, child: head)),
              SliverVariedExtentList.builder(
                itemCount: _sheet.rows.length,
                itemExtentBuilder: (i, _) => i < _sheet.rows.length ? _sheet.extent(i) : null,
                itemBuilder: (context, i) {
                  if (i > _sheet.rows.length - 16) WidgetsBinding.instance.addPostFrameCallback((_) => mounted ? _more() : null);
                  return _row(context, _sheet.rows[i]);
                },
              ),
              SliverToBoxAdapter(child: SizedBox(height: 130 + MediaQuery.viewPaddingOf(context).bottom)),
            ],
          ),
        );
      },
    );
  }

  Widget _row(BuildContext context, _Row r) {
    final c = context.ds;
    if (r.day != null) {
      final list = _items.where((i) => _dayOf(i.taken) == r.day);
      final all = list.every((i) => _picked.containsKey(i.id));
      final ago = daysBetween(r.day!, today());
      final label = ago == 0
          ? 'Today'
          : ago == 1
          ? 'Yesterday'
          : longDay(r.day!, from: today());
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: Row(
          children: [
            Expanded(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(14.5, w: FontWeight.w700))),
            TextLink(all ? 'Clear' : 'Choose all', semantics: '${all ? 'Clear' : 'Choose all from'} $label', onTap: () => _pickDay(r.day!)),
          ],
        ),
      );
    }
    return Padding(
      padding: const EdgeInsets.only(bottom: tileGap),
      child: Row(
        children: [
          for (var i = 0; i < _sheet.cols; i++) ...[
            if (i > 0) const SizedBox(width: tileGap),
            Expanded(
              child: r.first + i < r.end ? _PhoneTile(item: _items[r.first + i], at: r.first + i, on: _picked.containsKey(_items[r.first + i].id), onTap: () => _toggle(_items[r.first + i])) : const SizedBox(),
            ),
          ],
        ],
      ),
    );
  }

  Widget _bottom(BuildContext context) {
    final c = context.ds, e = _event, n = _picked.length;
    final place = e == null
        ? 'the event'
        : e.isOwner
        ? 'your ${providerNames[e.storageProvider] ?? 'storage'}'
        : "${e.ownerFirst}'s storage";
    final word = mediaWord(_picked.values.map((i) => i.isVideo));
    return Container(
      padding: EdgeInsets.fromLTRB(16, 14, 16, 16 + MediaQuery.viewPaddingOf(context).bottom),
      decoration: BoxDecoration(
        color: c.card,
        border: Border(top: BorderSide(color: c.line)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(n > 0 ? 'They go to $place at full size.' : 'Slide sideways across photos to choose many at once.', textAlign: TextAlign.center, style: c.subText),
          const SizedBox(height: 8),
          Btn(
            _busy
                ? (_read < _reading ? 'Reading ${num0(_read)} of ${num0(_reading)}' : 'Checking what is already there')
                : n > 0
                ? 'Add ${num0(n)} $word'
                : 'Choose photos to add',
            off: n == 0,
            busy: _busy,
            onTap: _add,
          ),
        ],
      ),
    );
  }
}

DateTime _dayOf(DateTime t) => DateTime.utc(t.year, t.month, t.day);

/// A line of the phone's gallery: a day's heading, or a few photos in a row.
class _Row {
  const _Row.head(this.day) : first = 0, end = 0;
  const _Row.photos(this.first, this.end) : day = null;
  final DateTime? day;

  /// The photos in it: from [first] up to [end], which may be fewer than the columns.
  final int first, end;
}

/// The phone's gallery cut into rows, and which photo is under a finger.
class _Sheet {
  _Sheet._(this._items);
  factory _Sheet.of(List<PhoneItem> items) => _Sheet._(items);
  static final empty = _Sheet._(const []);

  final List<PhoneItem> _items;
  List<_Row> rows = const [];
  int cols = 4;
  double _tile = 95, _head = 48;
  double _width = 0;

  DateTime? get last => _items.isEmpty ? null : _dayOf(_items.last.taken);

  void layout(double width, TextScaler scaler) {
    final cols = width > 1000 ? 9 : width > 700 ? 7 : width > 520 ? 5 : 4;
    _head = math.max(48, scaler.scale(14.5) * 1.4 + 20);
    if (width == _width && rows.isNotEmpty) return;
    _width = width;
    this.cols = cols;
    _tile = (width - tileGap * (cols - 1)) / cols;
    final out = <_Row>[];
    var i = 0;
    while (i < _items.length) {
      final day = _dayOf(_items[i].taken);
      var end = i;
      while (end < _items.length && _dayOf(_items[end].taken) == day) {
        end++;
      }
      out.add(_Row.head(day));
      for (var j = i; j < end; j += cols) {
        out.add(_Row.photos(j, math.min(j + cols, end)));
      }
      i = end;
    }
    rows = out;
  }

  double extent(int i) => rows[i].day != null ? _head : _tile + tileGap;

  /// The photo at (x, y) of the whole sheet. [near]: over a heading or a gap, the closest one before it.
  int? itemAt(double x, double y, {bool near = false}) {
    var top = 0.0;
    int? before;
    for (var i = 0; i < rows.length; i++) {
      final h = extent(i), r = rows[i];
      if (y < top + h || i == rows.length - 1) {
        if (r.day != null) return near ? before ?? 0 : null;
        final at = r.first + (x / (_tile + tileGap)).floor().clamp(0, cols - 1);
        return at < r.end ? at : (near ? r.end - 1 : null);
      }
      if (r.day == null) before = r.end - 1;
      top += h;
    }
    return null;
  }
}

class _PhoneTile extends StatelessWidget {
  const _PhoneTile({required this.item, required this.at, required this.on, required this.onTap});
  final PhoneItem item;
  final int at;
  final bool on;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, quick = stillness(context) ? Duration.zero : const Duration(milliseconds: 180);
    return Semantics(
      button: true,
      selected: on,
      label: '${item.isVideo ? 'Video' : 'Photo'} ${at + 1}',
      excludeSemantics: true,
      onTap: onTap,
      child: GestureDetector(
        onTap: onTap,
        child: ColoredBox(
          color: c.soft,
          child: Stack(
            fit: StackFit.expand,
            children: [
              AnimatedScale(
                scale: on ? .86 : 1,
                duration: quick,
                child: AnimatedContainer(
                  duration: quick,
                  clipBehavior: Clip.antiAlias,
                  decoration: BoxDecoration(borderRadius: BorderRadius.circular(on ? 14 : 0)),
                  child: PhoneThumb(item.id, isVideo: item.isVideo, px: 240),
                ),
              ),
              Positioned(left: 8, top: 8, child: Tick(on)),
              if (item.isVideo)
                Positioned(
                  right: 6,
                  bottom: 5,
                  child: Text(
                    formatDuration(item.duration),
                    style: c.t(12, w: FontWeight.w700, color: Colors.white, height: 1.2).copyWith(fontFeatures: Ds.tabular, shadows: const [Shadow(color: Color(0xCC000000), blurRadius: 3, offset: Offset(0, 1))]),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The phone only lets InFrame see some photos: how many, and how to share more.
class _Shared extends StatelessWidget {
  const _Shared({required this.count, required this.onMore, required this.onAll});
  final int count;
  final VoidCallback onMore, onAll;

  static double height(BuildContext context) => 44 + 24 + MediaQuery.textScalerOf(context).scale(14) * 1.4 * (MediaQuery.textScalerOf(context).scale(14) > 16 ? 2 : 1) + 4;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 6),
      child: Container(
        padding: const EdgeInsets.fromLTRB(14, 10, 14, 0),
        decoration: BoxDecoration(color: c.soft, borderRadius: BorderRadius.circular(16)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: Text("You're sharing ${plural(count, 'photo')} with InFrame", maxLines: 2, overflow: TextOverflow.ellipsis, style: c.t(14, w: FontWeight.w700))),
            Row(
              children: [
                Flexible(child: TextLink('Share more', onTap: onMore)),
                const SizedBox(width: 22),
                Flexible(child: TextLink('Share all', onTap: onAll)),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
