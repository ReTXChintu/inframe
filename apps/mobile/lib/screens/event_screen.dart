import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../media/actions.dart';
import '../state/changes.dart';
import '../state/event_book.dart';
import '../state/session.dart';
import '../theme.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';
import '../widgets/gallery.dart';
import '../widgets/storage.dart';
import '../widgets/trippin.dart';
import '../widgets/upload_pill.dart';
import '../widgets/viewer.dart';
import 'add_photos.dart';
import 'event_settings_screen.dart';
import 'recap.dart';
import 'rolls_sheet.dart';
import 'selfie_flow.dart';
import 'share_sheet.dart';

/// One event, as a story you scroll: its cover, who's here, whether you're in it, then a chapter for
/// each day or album.
class EventScreen extends StatefulWidget {
  const EventScreen({super.key, required this.eventId, this.view, this.personId, this.playRecap = false});
  final String eventId;

  /// Opens on one view: `me`, `favorites`, `uploads`, or `person` with [personId].
  final String? view, personId;

  /// Opens with the recap playing on top.
  final bool playRecap;

  @override
  State<EventScreen> createState() => _EventScreenState();
}

class _EventScreenState extends State<EventScreen> {
  late final _book = EventBook(widget.eventId, start: widget.view == null ? null : EventView(widget.view!, personId: widget.personId))..addListener(_looked);
  final _choosing = Choosing();
  final _scroll = ScrollController();
  final _compact = ValueNotifier(false), _at = ValueNotifier(0);
  final _filters = GlobalKey();
  final _heads = <String, GlobalKey>{};
  Timer? _poll;
  DateTime _jumped = DateTime(0);
  bool _recapDue = false;

  static const _bar = 60.0, _filterBar = 60.0;
  double get _top => MediaQuery.viewPaddingOf(context).top;

  @override
  void initState() {
    super.initState();
    _recapDue = widget.playRecap;
    _scroll.addListener(_moved);
    changes.addListener(_book.load);
    coverChanged.addListener(_book.load);
    _book.load();
  }

  @override
  void dispose() {
    _poll?.cancel();
    changes.removeListener(_book.load);
    coverChanged.removeListener(_book.load);
    _book.dispose();
    _choosing.dispose();
    _scroll.dispose();
    _compact.dispose();
    _at.dispose();
    super.dispose();
  }

  void _looked() {
    final e = _book.event;
    // Faces are still being read: look again in a bit, so photos you're in turn up by themselves.
    _poll?.cancel();
    if (e != null && !_book.loading && (e.count('processing') ?? 0) > 0) {
      _poll = Timer(const Duration(seconds: 8), () => mounted ? _book.load() : null);
    }
    if (_recapDue && e != null && !_book.loading) {
      _recapDue = false;
      if (e.recapReady) WidgetsBinding.instance.addPostFrameCallback((_) => mounted ? _recap() : null);
    }
    WidgetsBinding.instance.addPostFrameCallback((_) => mounted ? _moved() : null);
  }

  // ─── Where the page is ───────────────────────────────────────────────────

  double? _offsetOf(GlobalKey? key) {
    final r = key?.currentContext?.findRenderObject();
    return r is RenderSliver && r.attached && r.geometry != null ? r.constraints.precedingScrollExtent : null;
  }

  List<Shelf> get _shelves => _book.shelves ?? const [];

  void _moved() {
    if (!_scroll.hasClients) return;
    final y = _scroll.offset;
    _compact.value = y > 215;
    if (DateTime.now().difference(_jumped) < const Duration(milliseconds: 700)) return;
    var i = 0;
    for (final (j, s) in _shelves.indexed) {
      final o = _offsetOf(_heads[s.chapter.key]);
      if (o != null && o - y < 330 + _top) i = j;
    }
    if (_shelves.isNotEmpty && y > 0 && y >= _scroll.position.maxScrollExtent - 8) i = _shelves.length - 1;
    _at.value = i;
  }

  void _jump(int i, {bool smooth = true}) {
    final o = i < _shelves.length ? _offsetOf(_heads[_shelves[i].chapter.key]) : null;
    if (o == null) return;
    final to = (o - _top - _bar - _filterBar).clamp(0.0, _scroll.position.maxScrollExtent);
    _jumped = DateTime.now();
    _at.value = i;
    if (smooth && !stillness(context)) {
      _scroll.animateTo(to, duration: const Duration(milliseconds: 420), curve: Ds.settle);
    } else {
      _scroll.jumpTo(to);
    }
  }

  void _show(EventView v) {
    if (v == _book.view) return;
    _choosing.stop();
    _at.value = 0;
    final pinned = _offsetOf(_filters);
    if (pinned != null && _scroll.offset > pinned - _top - _bar) _scroll.jumpTo(pinned - _top - _bar);
    _book.show(v);
  }

  // ─── What can be done ────────────────────────────────────────────────────

  Future<void> _selfie() async {
    final e = _book.event!;
    if (await openSelfie(context, eventId: e.id, person: e.self) == SelfieEnd.see && mounted) {
      await _book.load();
      if (_book.allowed(EventView.me)) _show(EventView.me);
    }
  }

  void _add() {
    final e = _book.event!;
    if (e.storagePending || !e.storageConnected) {
      _store();
      return;
    }
    goUp(context, AddPhotosScreen(eventId: e.id, folderId: _book.view.folderId, fromEvent: true));
  }

  Future<void> _store() async {
    final e = _book.event!;
    if (!e.isOwner) {
      say(context, e.storagePending ? '${e.ownerFirst} still has to pick where photos are kept' : "New photos are paused until ${e.ownerFirst} connects the storage again");
      return;
    }
    if (await openStore(context, eventId: e.id, eventName: e.name, event: e)) changes.bump();
  }

  void _recap() {
    final e = _book.event!;
    openRecap(context, eventId: e.id, eventName: e.name);
  }

  Future<void> _settings() async {
    final left = await go<bool>(context, EventSettingsScreen(eventId: widget.eventId));
    if (!mounted) return;
    if (left == true) {
      Navigator.pop(context);
    } else {
      _book.load();
    }
  }

  void _people() {
    final e = _book.event!;
    e.canViewAll ? showRolls(context, eventId: e.id, you: e.self, onInvite: e.joinCode != null || e.isHost ? () => showShareSheet(context, e) : null) : _settings();
  }

  void _open(Photo p, Rect? from) => openViewer(
    context,
    photo: p,
    from: from,
    shown: Shown(
      list: () => _book.photos,
      changes: _book,
      near: _book.near,
      update: _book.update,
      remove: _book.remove,
      event: _book.event,
      you: _me,
      titleOf: (p) => switch (_book.shelfOf(p)) {
        null => _book.event?.name,
        final s => ChapterWords.of(s.chapter, _book.when).title,
      },
    ),
  );

  String? get _me => context.read<Session?>()?.me?.user.id;

  Future<void> _favourite() async {
    final picked = _choosing.picked.values.toList(), all = picked.every((p) => p.favorite);
    _choosing.stop();
    try {
      await setFavorite([for (final p in picked) p.id], !all);
      for (final p in picked) {
        _book.update(p.copyWith({'favorite': !all}));
      }
      if (mounted) say(context, all ? 'Taken out of favourites' : '${plural(picked.length, 'favourite')} added');
      _book.load();
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    }
  }

  Future<void> _save() async {
    final picked = _choosing.picked.values.toList();
    _choosing.stop();
    await saveToPhone(context, picked);
  }

  Future<void> _delete() async {
    final e = _book.event!, picked = _choosing.picked.values.toList();
    if (!e.isHost && picked.any((p) => p.uploaderId != _me)) {
      return say(context, 'You can delete photos you added. ${e.ownerFirst} can delete any of them');
    }
    final gone = await deletePhotos(context, picked, eventName: e.name, storage: e.isOwner ? 'your ${providerName(e.storageProvider)}' : "${e.ownerFirst}'s storage");
    if (gone.isEmpty) return;
    _choosing.stop();
    _book.remove(gone);
    changes.bump();
  }

  // ─── The page ────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([_book, _choosing]),
    builder: (context, _) {
      final e = _book.event;
      if (e == null) return _book.error == null ? const _Waiting() : _Failed(error: _book.error!, busy: _book.loading, onRetry: _book.load);
      final empty = e.canViewAll && (e.count('all') ?? 0) == 0;
      return PopScope(
        canPop: !_choosing.on,
        onPopInvokedWithResult: (done, _) => done ? null : _choosing.stop(),
        child: ToastArea(
          lift: _choosing.on ? 100 : 88,
          child: Builder(builder: (context) => empty ? _emptyPage(context, e) : _page(context, e)),
        ),
      );
    },
  );

  Widget _page(BuildContext context, EventDetail e) {
    final c = context.ds, q = MediaQuery.of(context), picking = _choosing.on;
    final shelves = _shelves;
    final width = q.size.width;
    return ValueListenableBuilder(
      valueListenable: _compact,
      builder: (context, compact, page) => AnnotatedRegion<SystemUiOverlayStyle>(
        value: Ds.bars(c, onPhoto: false).copyWith(statusBarIconBrightness: compact && !c.isDark ? Brightness.dark : Brightness.light, statusBarBrightness: compact && !c.isDark ? Brightness.light : Brightness.dark),
        child: page!,
      ),
      child: Scaffold(
        body: Stack(
          children: [
            RefreshIndicator(
              edgeOffset: _top + _bar,
              onRefresh: _book.load,
              child: CustomScrollView(
                controller: _scroll,
                physics: const AlwaysScrollableScrollPhysics(parent: ClampingScrollPhysics()),
                slivers: [
                  SliverPersistentHeader(pinned: true, delegate: _CoverDelegate(event: e, when: _book.when, top: _top, colors: c)),
                  SliverToBoxAdapter(child: _intro(context, e)),
                  SliverPersistentHeader(
                    key: _filters,
                    pinned: true,
                    delegate: _Pinned(height: _filterBar, child: _filterRow(context, e), color: c.bg),
                  ),
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 2),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Flexible(child: TextLink(_book.newest ? 'Newest first' : 'Oldest first', icon: Ic.sort, color: c.sub, onTap: _book.flip)),
                          if (shelves.isNotEmpty && !picking) TextLink('Choose photos', onTap: _choosing.start),
                        ],
                      ),
                    ),
                  ),
                  if (_book.shelves == null)
                    SliverToBoxAdapter(
                      child: _book.storyError != null && !_book.storyLoading
                          ? Trouble(offline: isOffline(_book.storyError), message: errorText(_book.storyError!), onRetry: _book.loadStory)
                          : const _ChapterGhost(),
                    )
                  else if (shelves.isEmpty)
                    SliverToBoxAdapter(child: _none(e))
                  else ...[
                    for (final (i, s) in shelves.indexed) ..._chapter(context, e, s, i, width),
                    SliverToBoxAdapter(child: _tail(context, e)),
                  ],
                  SliverToBoxAdapter(child: SizedBox(height: 100 + q.viewPadding.bottom)),
                ],
              ),
            ),
            ValueListenableBuilder(valueListenable: _compact, builder: (context, compact, _) => _topBar(context, e, solid: compact || picking)),
            Positioned(
              left: 12,
              right: 12,
              bottom: 14 + q.viewPadding.bottom,
              child: Align(
                alignment: Alignment.bottomCenter,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 640),
                  child: picking
                      ? ChoosingBar([('Favourite', Ic.heart, _favourite), ('Save to phone', Ic.save, _save), ('Delete', Ic.trash, _delete)], choosing: _choosing)
                      : Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            UploadPill(eventId: e.id),
                            Row(
                              children: [
                                Expanded(
                                  child: shelves.length > 1
                                      ? ValueListenableBuilder(
                                          valueListenable: _at,
                                          builder: (_, at, _) => PartsDock(parts: [for (final s in shelves) _part(s)], rich: _book.byAlbum, at: at.clamp(0, shelves.length - 1), onGo: (i, smooth) => _jump(i, smooth: smooth)),
                                        )
                                      : const SizedBox(),
                                ),
                                if (e.canUpload) ...[const SizedBox(width: 10), _AddButton(onTap: _add)],
                              ],
                            ),
                          ],
                        ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  DockPart _part(Shelf s) {
    final w = ChapterWords.of(s.chapter, _book.when);
    return DockPart(big: w.dockBig, small: w.dockSmall, says: w.title, photo: s.items.firstOrNull);
  }

  Widget _topBar(BuildContext context, EventDetail e, {required bool solid}) {
    final c = context.ds, picking = _choosing.on;
    return AnimatedContainer(
      duration: stillness(context) ? Duration.zero : const Duration(milliseconds: 200),
      color: solid ? c.bg : c.bg.withValues(alpha: 0),
      padding: EdgeInsets.fromLTRB(10, _top, 10, 0),
      child: SizedBox(
        height: _bar,
        child: picking
            ? Row(
                children: [
                  IconBtn(Ic.x, label: 'Stop choosing', onTap: _choosing.stop),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Semantics(
                      liveRegion: true,
                      child: Text(_choosing.count == 0 ? 'Tap photos' : '${num0(_choosing.count)} chosen', maxLines: 1, overflow: TextOverflow.ellipsis, style: c.h(19)),
                    ),
                  ),
                  TextLink('Choose all', pad: const EdgeInsets.symmetric(horizontal: 8), onTap: () => _choosing.all(_book.photos)),
                ],
              )
            : Row(
                children: [
                  IconBtn(Ic.back, label: 'Back', glass: !solid, onTap: () => Navigator.maybePop(context)),
                  const SizedBox(width: 6),
                  Expanded(
                    child: AnimatedOpacity(
                      opacity: solid ? 1 : 0,
                      duration: const Duration(milliseconds: 200),
                      child: ExcludeSemantics(excluding: !solid, child: Text(e.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.h(18))),
                    ),
                  ),
                  const SizedBox(width: 6),
                  if (e.isHost || e.joinCode != null) ...[IconBtn(Ic.invite, label: 'Invite people', glass: !solid, onTap: () => showShareSheet(context, e)), const SizedBox(width: 6)],
                  IconBtn(Ic.gear, label: e.isHost ? 'Event settings' : 'Event details', glass: !solid, onTap: _settings),
                ],
              ),
      ),
    );
  }

  /// Who's here, whether you're in it, and anything worth knowing.
  Widget _intro(BuildContext context, EventDetail e) {
    final c = context.ds, self = e.self, mine = e.count('me') ?? 0;
    final members = e.count('members') ?? e.faces.length, reading = e.count('processing') ?? 0;
    final fresh = _book.fresh?.mine ?? 0;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Press(
                  to: .98,
                  onTap: _people,
                  label: '${plural(members, 'person', 'people')}. ${e.canViewAll ? 'See who added what' : 'See who is here'}',
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 44),
                    child: Row(
                      children: [
                        Avatars(e.faces, you: self, max: tight(context) ? 3 : 5),
                        const SizedBox(width: 10),
                        Flexible(child: Text(plural(members, 'person', 'people'), maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(13.5, w: FontWeight.w600))),
                      ],
                    ),
                  ),
                ),
              ),
              if (e.external case final link? when link.isTrippin && link.linked) ...[const SizedBox(width: 8), TrippinChip(link, short: true)],
            ],
          ),
          if (_book.old) ...[const SizedBox(height: 14), OldNews(onRetry: _book.load)],
          if (e.canFaceSearch && self != null && !self.hasSelfie) ...[
            const SizedBox(height: 14),
            _SkyCard(
              lead: SizedBox.square(dimension: 56, child: Center(child: DsIcon(Ic.me, size: 52, stroke: 1.6, color: c.at))),
              title: "Find the photos you're in",
              text: switch (e.count('all')) {
                final int n when n > 1 => 'One selfie, and we check all ${num0(n)} photos.',
                _ => 'One selfie, and we check every photo here.',
              },
              size: 20,
              onTap: _selfie,
            ),
          ] else if (e.canFaceSearch && self != null && mine > 0 && _book.view != EventView.me) ...[
            const SizedBox(height: 14),
            _SkyCard(
              lead: _book.mine.isEmpty ? SizedBox.square(dimension: 56, child: Center(child: DsIcon(Ic.me, size: 44, stroke: 1.6, color: c.at))) : MiniPrints(_book.mine, width: 104, height: 68, spots: MiniPrints.wide),
              title: "You're in ${num0(mine)}",
              text: fresh > 0 ? '${num0(fresh)} of them ${fresh == 1 ? 'is' : 'are'} new' : 'Tap to see just those',
              size: 23,
              onTap: () => _show(EventView.me),
            ),
          ] else if (e.canFaceSearch && self != null && mine == 0 && e.canViewAll) ...[
            const SizedBox(height: 14),
            Note(lead: LiveDot(color: c.pk), bold: "We haven't found you here yet.", text: 'We check every photo again when new ones arrive.'),
          ],
          if (e.recapReady) ...[
            const SizedBox(height: 14),
            Press(
              to: .98,
              onTap: _recap,
              child: Container(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
                decoration: BoxDecoration(color: c.hero, borderRadius: BorderRadius.circular(c.rad)),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('The recap is ready', style: c.h(20, color: c.ht)),
                          const SizedBox(height: 1),
                          Text(_book.when.days > 1 ? '${inWords(_book.when.days)} days in a few cards' : 'The whole day in a few cards', style: c.t(13, color: c.hs)),
                        ],
                      ),
                    ),
                    const SizedBox(width: 10),
                    Container(
                      width: 44,
                      height: 44,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(shape: BoxShape.circle, color: c.ht),
                      child: DsIcon(Ic.play, size: 20, filled: true, color: c.hero),
                    ),
                  ],
                ),
              ),
            ),
          ],
          if (!e.storagePending && !e.storageConnected && (e.isHost || e.canUpload)) ...[
            const SizedBox(height: 14),
            Note(
              lead: const DsIcon(Ic.cloud),
              bold: 'New photos are paused.',
              text: e.isOwner ? '${providerNames[e.storageProvider] ?? 'Your storage'} is disconnected. Tap to connect it again.' : "${e.ownerFirst}'s storage is disconnected.",
              onTap: e.isOwner ? _store : null,
            ),
          ],
          if (reading > 0) ...[const SizedBox(height: 14), Note(lead: LiveDot(color: c.pk), text: 'Looking for faces in ${plural(reading, 'new photo')}.')],
        ],
      ),
    );
  }

  Widget _filterRow(BuildContext context, EventDetail e) {
    final family = e.people.where((p) => !p.isSelf && p.hasSelfie);
    final views = <(EventView, String, int?, String?)>[
      if (e.canViewAll) (EventView.all, 'Everyone', e.count('all'), null),
      if (_book.allowed(EventView.me)) (EventView.me, 'You', e.count('me'), Ic.me),
      if (e.canFaceSearch)
        for (final p in family) (EventView('person', personId: p.id), p.name, p.eventCount, null),
      (EventView.favorites, 'Favourites', e.count('favorites'), Ic.heart),
      if (e.canUpload || (e.count('uploads') ?? 0) > 0) (EventView.uploads, 'Added by you', e.count('uploads'), null),
      if (e.canViewAll)
        for (final f in e.folders) (EventView('folder', folderId: f.id), f.name, f.count, null),
    ];
    final lit = views.indexWhere((v) => v.$1 == _book.view);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: PillRow(
        label: 'Show',
        lit: lit < 0 ? null : lit,
        children: [for (final (v, label, n, icon) in views) Pill(label, icon: icon, count: n == null ? null : num0(n), on: v == _book.view, onTap: () => _show(v))],
      ),
    );
  }

  List<Widget> _chapter(BuildContext context, EventDetail e, Shelf s, int i, double width) {
    final c = context.ds, ch = s.chapter, w = ChapterWords.of(ch, _book.when), v = _book.view.kind;
    final count = switch (v) {
      'me' => '${num0(ch.total)} of you',
      'person' => '${num0(ch.total)} of ${e.people.where((p) => p.id == _book.view.personId).firstOrNull?.name ?? 'them'}',
      'uploads' => '${num0(ch.total)} from you',
      'favorites' => '${num0(ch.total)} you love',
      _ => photosAndVideos(ch.photos, ch.videos),
    };
    final since = _book.fresh?.since, everyone = v == 'all';
    final by = everyone ? ch.addedBy : const <Adder>[];
    final rows = photoRows(s.shown, width, seed: i);
    final showEnds = s.shown.length >= Shelf.few && ch.total > Shelf.few && v != 'favorites';
    return [
      SliverToBoxAdapter(
        key: _heads.putIfAbsent(ch.key, GlobalKey.new),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 6, 16, 12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (everyone && ch.fresh > 0) ...[Tag('${num0(ch.fresh)} new${since == null ? '' : ' ${sinceWords(since)}'}'), const SizedBox(height: 6)],
                    Semantics(header: true, child: Text(w.title, style: c.h(29))),
                    const SizedBox(height: 3),
                    Text([if (w.date.isNotEmpty) w.date, count].join(' · '), style: c.subText.copyWith(fontFeatures: Ds.tabular)),
                  ],
                ),
              ),
              if (by.isNotEmpty) ...[
                const SizedBox(width: 12),
                ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: width * .4),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Avatars(by, size: 28, max: 3, you: e.self),
                      const SizedBox(height: 4),
                      Text('${by.first.isYou ? 'You' : firstName(by.first.name)} added ${num0(by.first.count)}', textAlign: TextAlign.end, style: c.t(12, w: FontWeight.w600, color: c.sub)),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
      SliverPhotoRows(
        rows,
        onOpen: _open,
        choosing: _choosing,
        you: _me,
        onEnd: s.open && s.cursor != null ? () => _book.more(s) : null,
        bloom: !everyone || since == null
            ? null
            : (p, n) => p.uploaderId != _me && (p.addedAt?.isAfter(since) ?? false) ? Duration(milliseconds: 150 + math.min(n, 12) * 170) : null,
      ),
      SliverToBoxAdapter(
        child: Padding(
          padding: EdgeInsets.fromLTRB(16, showEnds ? 6 : 0, 16, 26),
          child: s.loading
              ? const SizedBox(height: 44, child: Center(child: Spinner()))
              : showEnds
              ? SizedBox(width: double.infinity, child: Btn(s.open ? 'Show fewer' : 'Show all ${num0(ch.total)}', kind: BtnKind.soft, small: true, onTap: () => _toggle(s, i)))
              : null,
        ),
      ),
    ];
  }

  void _toggle(Shelf s, int i) {
    final closing = s.open;
    _book.toggle(s);
    // Closing a long chapter from its end: go back to where it starts.
    if (closing) WidgetsBinding.instance.addPostFrameCallback((_) => mounted ? _jump(i, smooth: false) : null);
  }

  Widget _none(EventDetail e) {
    final name = e.people.where((p) => p.id == _book.view.personId).firstOrNull?.name ?? 'them';
    return switch (_book.view.kind) {
      'me' => const Blank(icon: Ic.me, title: 'No photos of you here', text: 'When someone adds one, it shows up on its own.', pad: EdgeInsets.symmetric(horizontal: 40, vertical: 34)),
      'person' => Blank(icon: Ic.me, title: 'No photos of $name here', text: 'When someone adds one, it shows up on its own.', pad: const EdgeInsets.symmetric(horizontal: 40, vertical: 34)),
      'favorites' => const Blank(icon: Ic.heart, title: 'No favourites yet', text: 'Tap the heart on a photo to keep it here. Only you can see them.', pad: EdgeInsets.symmetric(horizontal: 40, vertical: 34)),
      'uploads' => Blank(icon: Ic.pic, title: "You haven't added any", text: 'Your photos from this event would show here.', action: e.canUpload ? 'Add photos' : null, onTap: _add, pad: const EdgeInsets.symmetric(horizontal: 40, vertical: 34)),
      'folder' => const Blank(icon: Ic.pic, title: 'Nothing in this album yet', text: 'Pick it when you add photos and they land here.', pad: EdgeInsets.symmetric(horizontal: 40, vertical: 34)),
      _ => const Blank(icon: Ic.pic, title: 'No photos here', text: 'When someone adds one, it shows up on its own.', pad: EdgeInsets.symmetric(horizontal: 40, vertical: 34)),
    };
  }

  Widget _tail(BuildContext context, EventDetail e) {
    if (_book.view.kind != 'all') return const SizedBox();
    final w = _book.when;
    final what = switch (e.kind) {
      'trip' => 'trip',
      'wedding' => 'wedding',
      'party' => 'party',
      _ => 'event',
    };
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 40),
      child: Text(w.phase == Phase.live ? 'Your recap arrives when the $what ends on ${dayMonth(w.end!)}.' : "That's all of it.", textAlign: TextAlign.center, style: context.ds.subText),
    );
  }

  // ─── Nothing in it yet ───────────────────────────────────────────────────

  Widget _emptyPage(BuildContext context, EventDetail e) {
    final c = context.ds, w = _book.when, dates = shortDates(e.startsOn, e.endsOn), storeOk = !e.storagePending && e.storageConnected;
    final where = providerNames[e.storageProvider] ?? 'your storage';
    final steps = <(String, String, bool, VoidCallback)>[
      if (e.isOwner)
        (
          storeOk ? 'Photos go to $where' : 'Pick where photos are kept',
          storeOk ? 'In the folder ${e.storageFolderName ?? 'InFrame · ${e.name}'}' : 'Your own Google Drive or MEGA. Nobody can add photos until you do.',
          storeOk,
          _store,
        ),
      if (e.isHost) ('Invite people', (e.count('members') ?? 1) > 1 ? '${num0(e.count('members')!)} are here. Share a code, a link or a QR.' : 'Share a code, a link or a QR they can scan.', (e.count('members') ?? 1) > 1, () => showShareSheet(context, e)),
      if (e.canUpload || e.isHost) ('Add the first photo', storeOk ? 'It lands here for everyone.' : (e.isOwner ? 'Ready once you pick a place.' : 'Ready once ${e.ownerFirst} picks a place.'), false, _add),
    ];
    final next = steps.indexWhere((s) => !s.$3);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: Ds.bars(c).copyWith(statusBarIconBrightness: c.look == DsLook.pop ? Brightness.dark : Brightness.light, statusBarBrightness: c.look == DsLook.pop ? Brightness.light : Brightness.dark),
      child: Scaffold(
        body: Stack(
          children: [
            RefreshIndicator(
              edgeOffset: _top + _bar,
              onRefresh: _book.load,
              child: ListView(
                padding: EdgeInsets.only(bottom: 110 + MediaQuery.viewPaddingOf(context).bottom),
                children: [
                  Container(
                    color: c.hero,
                    padding: EdgeInsets.fromLTRB(20, _top + 72, 20, 32),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        PrintTable(
                          width: 350,
                          height: 200,
                          children: [
                            for (final (i, (s, label)) in const [(Spot(6, 20, 140, 166, -9), ''), (Spot(206, 14, 140, 166, 8), ''), (Spot(104, 30, 140, 166, -2), 'The first photo goes here')].indexed)
                              Positioned(
                                left: s.x,
                                top: s.y,
                                child: DropIn(
                                  delay: Duration(milliseconds: i * 140),
                                  child: Print(width: s.w, height: s.h, turn: s.turn, child: BlankPicture(label)),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 22),
                        Semantics(header: true, child: Text(e.name, style: c.h(38, color: c.ht))),
                        const SizedBox(height: 6),
                        Text([dates ?? kindLabels[e.kind] ?? 'Event', ?w.countdown].join('. '), style: c.t(15, color: c.hs)),
                      ],
                    ),
                  ),
                  _SheetEdge(colors: c, behind: c.hero),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (_book.old) ...[OldNews(onRetry: _book.load), const SizedBox(height: 14)],
                        if (steps.length > 1) ...[
                          Heading(steps.length == 3 ? 'Three things and it is ready' : 'Two things and it is ready', size: 23),
                          const SizedBox(height: 6),
                          for (final (i, (title, sub, ok, run)) in steps.indexed)
                            Line(
                              minHeight: 76,
                              lead: Container(
                                width: 42,
                                height: 42,
                                alignment: Alignment.center,
                                decoration: BoxDecoration(shape: BoxShape.circle, color: ok ? c.p : i == next ? c.a : c.soft),
                                child: ok ? DsIcon(Ic.check, size: 20, stroke: 3, color: c.pt) : Text('${i + 1}', style: c.h(18, color: i == next ? c.at : c.sub, height: 1)),
                              ),
                              title: title,
                              sub: sub,
                              trail: DsIcon(Ic.next, size: 18, color: c.sub),
                              onTap: run,
                            ),
                        ] else ...[
                          Heading('No photos yet', size: 23, sub: storeOk ? 'Whoever adds the first one starts the story.' : 'Photos will appear once ${e.ownerFirst} picks where to keep them.'),
                          if (e.canUpload && storeOk) ...[const SizedBox(height: 16), Btn('Add the first photo', icon: Ic.plus, onTap: _add)],
                        ],
                        if (e.external case final link? when link.isTrippin && link.linked) ...[const SizedBox(height: 10), Align(alignment: Alignment.centerLeft, child: TrippinChip(link))],
                        if ((e.count('processing') ?? 0) > 0) ...[const SizedBox(height: 14), Note(lead: LiveDot(color: c.pk), text: '${plural(e.count('processing')!, 'photo')} on the way.')],
                      ],
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(10, _top, 10, 0),
              child: SizedBox(
                height: _bar,
                child: Row(
                  children: [
                    IconBtn(Ic.back, label: 'Back', color: c.ht, onTap: () => Navigator.maybePop(context)),
                    const Spacer(),
                    if (e.isHost || e.joinCode != null) IconBtn(Ic.invite, label: 'Invite people', color: c.ht, onTap: () => showShareSheet(context, e)),
                    IconBtn(Ic.gear, label: e.isHost ? 'Event settings' : 'Event details', color: c.ht, onTap: _settings),
                  ],
                ),
              ),
            ),
            Positioned(left: 12, right: 12, bottom: 14 + MediaQuery.viewPaddingOf(context).bottom, child: UploadPill(eventId: e.id)),
          ],
        ),
      ),
    );
  }
}

/// Paper with nothing on it yet.
class BlankPicture extends StatelessWidget {
  const BlankPicture(this.label, {super.key});
  final String label;

  @override
  Widget build(BuildContext context) => Container(
    alignment: Alignment.center,
    padding: const EdgeInsets.all(8),
    decoration: const BoxDecoration(
      gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFFF1ECED), Color(0xFFDCE9EF), Color(0xFFF4DDE3)], stops: [0, .6, 1]),
    ),
    child: Text(label, textAlign: TextAlign.center, style: context.ds.t(12.5, w: FontWeight.w700, color: Ds.printSub)),
  );
}

/// The page's rounded top edge, over what's behind it.
class _SheetEdge extends StatelessWidget {
  const _SheetEdge({required this.colors, required this.behind});
  final DsColors colors;
  final Color behind;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: behind,
      boxShadow: [BoxShadow(color: behind, offset: const Offset(0, -1))],
    ),
    child: Container(
      height: 26,
      // One pixel over its neighbours, so no hairline shows between them.
      decoration: BoxDecoration(
        color: colors.bg,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(26)),
        boxShadow: [BoxShadow(color: colors.bg, offset: const Offset(0, 1))],
      ),
    ),
  );
}

class _SkyCard extends StatelessWidget {
  const _SkyCard({required this.lead, required this.title, required this.text, required this.size, required this.onTap});
  final Widget lead;
  final String title, text;
  final double size;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Press(
      to: .98,
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.fromLTRB(12, 12, 14, 12),
        decoration: BoxDecoration(color: c.a, borderRadius: BorderRadius.circular(c.rad)),
        child: Row(
          children: [
            lead,
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [Text(title, style: c.h(size, color: c.at)), const SizedBox(height: 2), Text(text, style: c.t(13, color: c.at))],
              ),
            ),
            const SizedBox(width: 8),
            DsIcon(Ic.next, color: c.at),
          ],
        ),
      ),
    );
  }
}

class _AddButton extends StatelessWidget {
  const _AddButton({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => IconBtn(
    Ic.plus,
    label: 'Add photos',
    box: 58,
    size: 26,
    stroke: 2.6,
    fill: context.ds.a,
    color: context.ds.at,
    shadow: const [BoxShadow(color: Color(0x3D14050A), offset: Offset(0, 10), blurRadius: 28)],
    onTap: onTap,
  );
}

class _Pinned extends SliverPersistentHeaderDelegate {
  const _Pinned({required this.height, required this.child, required this.color});
  final double height;
  final Widget child;
  final Color color;

  @override
  double get minExtent => height;
  @override
  double get maxExtent => height;
  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) => ColoredBox(color: color, child: SizedBox(height: height, child: child));
  @override
  bool shouldRebuild(_Pinned old) => true;
}

/// The cover: the event's photo with its name on it, sliding away under the bar.
class _CoverDelegate extends SliverPersistentHeaderDelegate {
  const _CoverDelegate({required this.event, required this.when, required this.top, required this.colors});
  final EventDetail event;
  final When when;
  final double top;
  final DsColors colors;

  @override
  double get minExtent => 60 + top;
  @override
  double get maxExtent => 396 + top;

  @override
  Widget build(BuildContext context, double shrink, bool overlaps) {
    final c = colors, dates = shortDates(event.startsOn, event.endsOn);
    final nth = when.nth();
    return ClipRect(
      child: Stack(
        children: [
          Positioned(
            left: 0,
            right: 0,
            top: -shrink * .55,
            height: maxExtent,
            child: Stack(
              fit: StackFit.expand,
              children: [
                if (event.coverUrl case final url?)
                  NetPic(url, cacheKey: url.split('?').first, align: const Alignment(0, -.2), onDark: true, decodeWidth: MediaQuery.sizeOf(context).width * 1.4)
                else
                  // Only what you're in is shared with you, or there is no picture yet.
                  ColoredBox(
                    color: Ds.booth,
                    child: Align(alignment: const Alignment(0, -.25), child: DsIcon(kindIcon(event.kind), size: 120, stroke: 1.1, color: Ds.rosePale)),
                  ),
                const DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [Color(0x6B0E0508), Color(0x000E0508), Color(0x1F0E0508), Color(0xD10E0508)],
                      stops: [0, .28, .48, .9],
                    ),
                  ),
                ),
              ],
            ),
          ),
          Positioned(
            left: 16,
            right: 16,
            bottom: 44,
            child: Opacity(
              opacity: (1 - (shrink - 150) / 130).clamp(0, 1),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (when.phase == Phase.live) ...[
                    Row(
                      children: [
                        const LiveDot(color: Ds.rose),
                        const SizedBox(width: 9),
                        Flexible(
                          child: Text(
                            when.days > 1 && nth != null ? 'Happening now, day $nth of ${when.days}' : 'Happening today',
                            style: c.t(13.5, w: FontWeight.w700, color: Colors.white),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 7),
                  ],
                  Semantics(
                    header: true,
                    child: Text(event.name, maxLines: 3, overflow: TextOverflow.ellipsis, style: c.h(event.name.length > 30 ? 32 : 40, color: Colors.white, height: 1)),
                  ),
                  const SizedBox(height: 7),
                  Text([dates ?? kindLabels[event.kind] ?? 'Event', ?when.countdown].join('. '), style: c.t(14.5, color: Colors.white)),
                ],
              ),
            ),
          ),
          Positioned(
            left: 0,
            right: 0,
            bottom: -1,
            height: 27,
            child: DecoratedBox(decoration: BoxDecoration(color: c.bg, borderRadius: const BorderRadius.vertical(top: Radius.circular(26)))),
          ),
        ],
      ),
    );
  }

  @override
  bool shouldRebuild(_CoverDelegate old) => true;
}

/// One part of the event, on the dock.
class DockPart {
  const DockPart({required this.big, this.small, required this.says, this.photo});
  final String big, says;
  final String? small;
  final Photo? photo;
}

/// Every part of the event under one thumb: tap one to go there, or slide along to skim.
/// [rich]: albums, shown by a photo each, with the current one's name written out.
class PartsDock extends StatefulWidget {
  const PartsDock({super.key, required this.parts, required this.at, required this.onGo, this.rich = false});
  final List<DockPart> parts;
  final int at;
  final bool rich;
  final void Function(int i, bool smooth) onGo;

  @override
  State<PartsDock> createState() => _PartsDockState();
}

class _PartsDockState extends State<PartsDock> {
  final _slide = ScrollController();
  int? _last;

  @override
  void dispose() {
    _slide.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.ds, n = widget.parts.length, at = widget.at;
    final quick = stillness(context) ? Duration.zero : const Duration(milliseconds: 280);
    return Container(
      height: 58,
      decoration: BoxDecoration(
        color: c.card,
        borderRadius: BorderRadius.circular(99),
        border: Border.all(color: c.line),
        boxShadow: const [BoxShadow(color: Color(0x3D14050A), offset: Offset(0, 10), blurRadius: 28)],
      ),
      padding: const EdgeInsets.all(4),
      child: LayoutBuilder(
        builder: (context, box) {
          final room = box.maxWidth;
          // The current one is as wide as what's left; the others are round.
          final wide = widget.rich ? math.max(124.0, room - 44.0 * (n - 1)) : math.max(46.0, room / n);
          final rest = widget.rich ? 44.0 : wide;
          final total = wide + rest * (n - 1), slides = total > room + .5;
          double left(int i) => i * rest + (i > at ? wide - rest : 0);
          if (slides) {
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (!_slide.hasClients) return;
              final to = (left(at) + wide / 2 - room / 2).clamp(0.0, _slide.position.maxScrollExtent);
              if ((_slide.offset - to).abs() < 1 || _last == at) return;
              _last = at;
              quick == Duration.zero ? _slide.jumpTo(to) : _slide.animateTo(to, duration: quick, curve: Curves.easeOut);
            });
          }
          final row = SizedBox(
            width: total,
            height: 48,
            child: Stack(
              children: [
                AnimatedPositioned(
                  duration: quick,
                  curve: const Cubic(.3, 1.3, .5, 1),
                  left: left(at),
                  top: 0,
                  bottom: 0,
                  width: wide,
                  child: DecoratedBox(decoration: BoxDecoration(color: c.p, borderRadius: BorderRadius.circular(99))),
                ),
                for (final (i, p) in widget.parts.indexed)
                  AnimatedPositioned(
                    duration: widget.rich ? quick : Duration.zero,
                    curve: Curves.easeOut,
                    left: left(i),
                    top: 0,
                    bottom: 0,
                    width: i == at ? wide : rest,
                    child: Semantics(
                      button: true,
                      selected: i == at,
                      label: 'Go to ${p.says}',
                      excludeSemantics: true,
                      child: GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onTap: () {
                          HapticFeedback.selectionClick();
                          widget.onGo(i, true);
                        },
                        child: Center(child: _cell(c, p, i == at)),
                      ),
                    ),
                  ),
              ],
            ),
          );
          if (slides) return ClipRRect(borderRadius: BorderRadius.circular(99), child: SingleChildScrollView(controller: _slide, scrollDirection: Axis.horizontal, child: row));
          return GestureDetector(
            onHorizontalDragUpdate: (d) {
              final i = (d.localPosition.dx / room * n).floor().clamp(0, n - 1);
              if (i == at) return;
              HapticFeedback.selectionClick();
              widget.onGo(i, false);
            },
            child: row,
          );
        },
      ),
    );
  }

  Widget _cell(DsColors c, DockPart p, bool on) {
    final ink = on ? c.pt : c.ink;
    if (widget.rich && !on) {
      return SizedBox.square(
        dimension: 38,
        child: ClipOval(child: p.photo == null ? ColoredBox(color: c.soft, child: Center(child: DsIcon(Ic.pic, size: 18, color: c.sub))) : PhotoPic(p.photo!, size: PicSize.thumb, decodeWidth: 38)),
      );
    }
    return MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.15,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 4),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(p.big, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(p.small == null ? 14 : 16, w: FontWeight.w700, color: ink, height: 1.15).copyWith(fontFeatures: Ds.tabular)),
            if (p.small != null) Text(p.small!, maxLines: 1, overflow: TextOverflow.fade, softWrap: false, style: c.t(11.5, w: FontWeight.w600, color: ink, height: 1.15)),
          ],
        ),
      ),
    );
  }
}

class _ChapterGhost extends StatelessWidget {
  const _ChapterGhost();

  @override
  Widget build(BuildContext context) => const Padding(
    padding: EdgeInsets.fromLTRB(0, 6, 0, 40),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(padding: EdgeInsets.symmetric(horizontal: 16), child: Align(alignment: Alignment.centerLeft, child: Ghost(width: 170, height: 28))),
        SizedBox(height: 8),
        Padding(padding: EdgeInsets.symmetric(horizontal: 16), child: Align(alignment: Alignment.centerLeft, child: Ghost(width: 220, height: 13))),
        SizedBox(height: 14),
        Ghost(height: 250, radius: 0),
        SizedBox(height: tileGap),
        Row(
          children: [
            Expanded(flex: 3, child: Ghost(height: 176, radius: 0)),
            SizedBox(width: tileGap),
            Expanded(flex: 4, child: Ghost(height: 176, radius: 0)),
          ],
        ),
      ],
    ),
  );
}

/// The page before anything about the event is known.
class _Waiting extends StatelessWidget {
  const _Waiting();

  @override
  Widget build(BuildContext context) {
    final top = MediaQuery.viewPaddingOf(context).top;
    return Scaffold(
      body: Semantics(
        label: 'Loading',
        child: SingleChildScrollView(
          physics: const NeverScrollableScrollPhysics(),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Stack(
                children: [
                  Ghost(height: 370 + top, radius: 0),
                  Positioned(left: 10, top: top + 8, child: IconBtn(Ic.back, label: 'Back', glass: true, onTap: () => Navigator.maybePop(context))),
                ],
              ),
              const SizedBox(height: 16),
              const Padding(padding: EdgeInsets.symmetric(horizontal: 16), child: Ghost(height: 92, radius: 22)),
              const SizedBox(height: 22),
              const _ChapterGhost(),
            ],
          ),
        ),
      ),
    );
  }
}

class _Failed extends StatelessWidget {
  const _Failed({required this.error, required this.busy, required this.onRetry});
  final Object error;
  final bool busy;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final e = error, gone = e is ApiException && (e.status == 404 || e.status == 403);
    return SubPage(
      title: '',
      child: gone
          ? Center(child: Blank(icon: Ic.prints, title: "This event isn't here", text: 'It may have been deleted, or you may have left it.', action: 'Back to your events', onTap: () => Navigator.maybePop(context)))
          : Trouble(offline: isOffline(e), message: errorText(e), onRetry: onRetry, busy: busy),
    );
  }
}
