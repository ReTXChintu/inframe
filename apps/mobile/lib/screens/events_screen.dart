import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../state/changes.dart';
import '../state/loaded.dart';
import '../state/session.dart';
import '../theme.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';
import '../widgets/storage.dart';
import '../widgets/viewer.dart';
import 'event_screen.dart';
import 'join_screen.dart';
import 'new_event_screen.dart';
import 'recap.dart';
import 'rolls_sheet.dart';
import 'selfie_flow.dart';

/// The home tab: what's on now, what's coming, and what to look back at.
class EventsScreen extends StatefulWidget {
  const EventsScreen({super.key});

  @override
  State<EventsScreen> createState() => _EventsScreenState();
}

class _EventsScreenState extends State<EventsScreen> {
  late final _events = Loaded<List<EventSummary>>(
    keepAs: 'events',
    fetch: () => api.get<Map<String, dynamic>>('/api/events', query: {'today': isoDay(today())}),
    parse: (j) => [for (final e in j['events'] as List) EventSummary(Map<String, dynamic>.from(e as Map))],
  );
  late final _invites = Loaded<List<MyInvite>>(
    keepAs: 'invites',
    fetch: () => api.get<Map<String, dynamic>>('/api/invites'),
    parse: (j) => [for (final e in j['invites'] as List) MyInvite(Map<String, dynamic>.from(e as Map))],
  );
  late final AppLifecycleListener _life;
  DateTime _loaded = DateTime.now();

  @override
  void initState() {
    super.initState();
    changes.addListener(_load);
    coverChanged.addListener(_load);
    // Back after a while: what's new is worth another look.
    _life = AppLifecycleListener(onResume: () => DateTime.now().difference(_loaded) > const Duration(seconds: 30) ? _load() : null);
    _load();
  }

  @override
  void dispose() {
    changes.removeListener(_load);
    coverChanged.removeListener(_load);
    _life.dispose();
    _events.dispose();
    _invites.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    _loaded = DateTime.now();
    await Future.wait([_events.load(), _invites.load()]);
  }

  Future<void> _open(String id, {String? view}) async {
    await go(context, EventScreen(eventId: id, view: view));
    if (mounted) _load();
  }

  Future<void> _new() async {
    final id = await go<String>(context, const NewEventScreen());
    if (id == null || !mounted) return;
    changes.bump();
    await _open(id);
  }

  Future<void> _join() async {
    final id = await go<String>(context, const JoinScreen());
    if (id == null || !mounted) return;
    changes.bump();
    await _open(id);
  }

  Future<void> _answer(MyInvite i, bool yes) async {
    final session = context.read<Session>();
    try {
      if (yes) {
        final res = await api.post<Map<String, dynamic>>('/api/invites/${i.id}/accept');
        final matched = (res['matched'] as num?)?.toInt() ?? 0;
        if (!mounted) return;
        say(context, matched > 0 ? "You're already in ${plural(matched, 'photo')}" : "You're in ${i.eventName}");
        session.reloadMe();
        changes.bump();
        await _open(res['eventId'] as String);
      } else {
        await api.post<dynamic>('/api/invites/${i.id}/decline');
        if (!mounted) return;
        say(context, 'No problem. ${firstName(i.invitedBy ?? 'They')} can always invite you again');
        session.reloadMe();
        _invites.load();
      }
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    }
  }

  Future<void> _store(EventSummary e) async {
    if (await openStore(context, eventId: e.id, eventName: e.name)) changes.bump();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([_events, _invites]),
    builder: (context, _) {
      final all = _events.data;
      if (all == null && _events.error != null) {
        return Column(
          children: [
            Padding(padding: const EdgeInsets.fromLTRB(16, 10, 16, 0), child: _head(context)),
            Expanded(child: Trouble(offline: _events.offline, message: errorText(_events.error!), onRetry: _load, busy: _events.loading)),
          ],
        );
      }
      return PageScroll(
        gap: 26,
        pad: const EdgeInsets.fromLTRB(16, 10, 16, 36),
        onRefresh: _load,
        children: [
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _head(context),
              if (_events.old) ...[const SizedBox(height: 12), OldNews(onRetry: _load)],
              const SizedBox(height: 12),
              if (all == null) const _Ghosts() else ..._lead(context, all),
            ],
          ),
          if (all != null) ..._rest(context, all),
        ],
      );
    },
  );

  Widget _head(BuildContext context) => Row(
    children: [
      const LogoMark(),
      const SizedBox(width: 9),
      Expanded(
        child: Semantics(
          header: true,
          child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text('InFrame', style: context.ds.h(24))),
        ),
      ),
      Pill('Join', icon: Ic.qr, onTap: _join, semantics: 'Join an event'),
      const SizedBox(width: 8),
      Pill('New', icon: Ic.plus, onTap: _new, semantics: 'New event'),
    ],
  );

  /// What sits right under the heading: the event that's on now, or the first steps.
  List<Widget> _lead(BuildContext context, List<EventSummary> all) {
    final live = _live(all);
    if (all.isEmpty) return [if (_invites.data?.isEmpty ?? true) _First(onNew: _new, onJoin: _join)];
    return [
      if (live.isNotEmpty)
        _Hero(
          key: ValueKey('hero-${live.first.id}'),
          event: live.first,
          onOpen: ({view}) => _open(live.first.id, view: view),
          onPhoto: (p, from) => _openPhoto(live.first, p, from),
          onStore: () => _store(live.first),
        ),
    ];
  }

  void _openPhoto(EventSummary e, Photo p, Rect? from) =>
      openViewer(context, photo: p, from: from, shown: Shown(list: () => e.photos, titleOf: (_) => e.name, you: context.read<Session?>()?.me?.user.id));

  static List<EventSummary> _live(List<EventSummary> all) => all.where((e) => When(e.startsOn, e.endsOn).phase == Phase.live).toList()..sort((a, b) => b.newCount.compareTo(a.newCount));

  List<Widget> _rest(BuildContext context, List<EventSummary> all) {
    final invites = _invites.data ?? const <MyInvite>[];
    final alsoLive = _live(all).skip(1).toList();
    Phase phase(EventSummary e) => When(e.startsOn, e.endsOn).phase;
    final ahead = all.where((e) => phase(e) == Phase.ahead).toList()..sort((a, b) => (a.startsOn ?? '').compareTo(b.startsOn ?? ''));
    final undated = all.where((e) => phase(e) == Phase.undated);
    final coming = [...ahead, ...undated.where((e) => e.photoCount == 0)];
    final over = all.where((e) => phase(e) == Phase.over).toList()..sort((a, b) => (b.endsOn ?? b.startsOn ?? '').compareTo(a.endsOn ?? a.startsOn ?? ''));
    final back = [...over, ...undated.where((e) => e.photoCount > 0)];
    // The one with the best cover to show leads; the rest are rows.
    final wide = MediaQuery.sizeOf(context).width >= 760;

    final comingUp = coming.isEmpty
        ? null
        : _Part('Coming up', [
            for (final (i, e) in coming.indexed)
              if (i == 0 && phase(e) == Phase.ahead)
                _NextUp(event: e, onOpen: () => _open(e.id), onStore: () => _store(e))
              else
                _PlainRow(event: e, onOpen: () => _open(e.id)),
          ]);
    final lookBack = back.isEmpty
        ? null
        : _Part('Look back', [
            if (back.first.photoCount > 0) _LastOne(event: back.first, onOpen: () => _open(back.first.id)) else _PlainRow(event: back.first, onOpen: () => _open(back.first.id)),
            for (final e in back.skip(1)) _MiniRow(event: e, onOpen: () => _open(e.id)),
          ]);
    return [
      for (final i in invites) _Invited(invite: i, onAnswer: (yes) => _answer(i, yes)),
      if (alsoLive.isNotEmpty) _Part('Also happening now', [for (final e in alsoLive) _MiniRow(event: e, onOpen: () => _open(e.id))]),
      if (wide && comingUp != null && lookBack != null)
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [Expanded(child: comingUp), const SizedBox(width: 26), Expanded(child: lookBack)],
        )
      else ...[?comingUp, ?lookBack],
      if (all.isNotEmpty || invites.isNotEmpty) _Start(onTap: _new),
    ];
  }
}

class _Part extends StatelessWidget {
  const _Part(this.title, this.children);
  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Heading(title),
      for (final w in children) ...[const SizedBox(height: 12), w],
    ],
  );
}

/// The event that's on right now: its newest photos, dropped on the table.
class _Hero extends StatelessWidget {
  const _Hero({super.key, required this.event, required this.onOpen, required this.onPhoto, required this.onStore});
  final EventSummary event;
  final void Function({String? view}) onOpen;
  final void Function(Photo photo, Rect? from) onPhoto;
  final VoidCallback onStore;

  static const _spots = [Spot(12, 34, 142, 170, -9), Spot(204, 26, 142, 170, 8), Spot(88, 44, 184, 212, -2)];

  @override
  Widget build(BuildContext context) {
    final c = context.ds, e = event, w = When(e.startsOn, e.endsOn), nth = w.nth() ?? 1;
    final self = context.select<Session, Person?>((s) => s.me?.self), known = self?.hasSelfie ?? false;
    // Newest last, so it lands on top.
    final photos = e.photos.take(3).toList().reversed.toList();
    final empty = photos.isEmpty;

    final (String cta, VoidCallback run) = empty
        ? (e.storagePending && e.isOwner ? ('Pick where photos are kept', onStore) : ('Open it', () => onOpen()))
        : !known
        ? ('Find my photos', () => _find(context, self))
        : e.newMine > 0
        ? ('See the ${num0(e.newMine)} of you', () => onOpen(view: 'me'))
        : e.myCount > 0
        ? ('See the ${num0(e.myCount)} of you', () => onOpen(view: 'me'))
        : ('Open the photos', () => onOpen());
    final line = empty
        ? (e.storagePending ? (e.isOwner ? 'Pick where photos are kept, and everyone can start adding.' : 'Photos will appear once the owner picks where to keep them.') : 'No photos yet. Whoever adds the first one starts the story.')
        : e.newCount > 0
        ? '${num0(e.newCount)} new since you last looked${!known
              ? '.'
              : e.newMine == 0
              ? '.'
              : ", and you're in ${num0(e.newMine)}."}'
        : '${photosAndVideos(e.photoCount - e.videoCount, e.videoCount)} so far${known && e.myCount > 0 ? ", and you're in ${num0(e.myCount)}" : ''}.';

    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: c.hero, borderRadius: BorderRadius.circular(28)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
            child: Row(
              children: [
                LiveDot(color: c.ht),
                const SizedBox(width: 9),
                Expanded(child: Text('Happening now', style: c.t(13.5, w: FontWeight.w700, color: c.ht))),
                if (w.days > 1) Text('Day $nth of ${w.days}', style: c.t(13.5, w: FontWeight.w700, color: c.ht).copyWith(fontFeatures: Ds.tabular)),
              ],
            ),
          ),
          PrintTable(
            width: 358,
            height: 262,
            children: [
              for (var i = 0; i < 3; i++)
                if (empty || i >= 3 - photos.length)
                  Positioned(
                    left: _spots[i].x,
                    top: _spots[i].y,
                    child: DropIn(
                      delay: Duration(milliseconds: i * 140),
                      child: empty
                          ? Print(width: _spots[i].w, height: _spots[i].h, turn: _spots[i].turn, child: BlankPicture(i == 2 ? 'The first photo goes here' : ''))
                          : _HeroPrint(photos[i - (3 - photos.length)], _spots[i], wait: Duration(milliseconds: 350 + i * 420), onOpen: onPhoto),
                    ),
                  ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 4, 18, 18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Press(
                  to: .98,
                  onTap: () => onOpen(),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(e.name, maxLines: 3, overflow: TextOverflow.ellipsis, style: c.h(35, color: c.ht)),
                      const SizedBox(height: 5),
                      Text(line, style: c.t(15, color: c.hs)),
                    ],
                  ),
                ),
                if (w.days > 1) ...[const SizedBox(height: 14), _Days(when: w, nth: nth)],
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(child: Align(alignment: Alignment.centerLeft, child: Btn(cta, kind: BtnKind.hero, onTap: run))),
                    const SizedBox(width: 10),
                    Press(
                      label: 'See who added photos',
                      onTap: () => showRolls(context, eventId: e.id, you: self),
                      child: SizedBox(height: 44, child: Center(child: Avatars(e.faces, rim: c.hero, you: self, max: MediaQuery.sizeOf(context).width < 380 ? 3 : 5))),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _find(BuildContext context, Person? self) async {
    if (await openSelfie(context, person: self, eventId: event.id) == SelfieEnd.see) onOpen(view: 'me');
  }
}

class _HeroPrint extends StatelessWidget {
  const _HeroPrint(this.photo, this.spot, {required this.wait, required this.onOpen});
  final Photo photo;
  final Spot spot;
  final Duration wait;
  final void Function(Photo photo, Rect? from) onOpen;

  @override
  Widget build(BuildContext context) => Print(
    width: spot.w,
    height: spot.h,
    turn: spot.turn,
    child: Builder(
      builder: (at) => Press(
        to: .98,
        label: photoLabel(photo),
        onTap: () {
          final box = at.findRenderObject() as RenderBox;
          // Straightened: it turns back upright as it grows.
          final mid = box.localToGlobal(box.size.center(Offset.zero));
          onOpen(photo, Rect.fromCenter(center: mid, width: box.size.width, height: box.size.height));
        },
        child: SizedBox.expand(child: Develop(delay: wait, child: PhotoPic(photo, decodeWidth: 200))),
      ),
    ),
  );
}

/// How far along it is: a bar a day, or one long one.
class _Days extends StatelessWidget {
  const _Days({required this.when, required this.nth});
  final When when;
  final int nth;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, n = when.days;
    Widget bar(Color fill) => Container(
      height: 7,
      decoration: BoxDecoration(color: fill, borderRadius: BorderRadius.circular(9)),
    );
    return Semantics(
      label: '$nth of $n days done',
      excludeSemantics: true,
      child: n <= 12
          ? Row(
              children: [
                for (var i = 0; i < n; i++) ...[
                  if (i > 0) const SizedBox(width: 5),
                  Expanded(
                    child: Column(
                      children: [
                        bar(i < nth ? c.ht : c.hk),
                        const SizedBox(height: 5),
                        Text('${when.start!.add(Duration(days: i)).day}', maxLines: 1, style: c.t(12, w: FontWeight.w700, color: c.hs, height: 1.3).copyWith(fontFeatures: Ds.tabular)),
                      ],
                    ),
                  ),
                ],
              ],
            )
          : Stack(
              children: [
                bar(c.hk),
                FractionallySizedBox(widthFactor: (nth / n).clamp(.03, 1), child: bar(c.ht)),
              ],
            ),
    );
  }
}

class _Invited extends StatelessWidget {
  const _Invited({required this.invite, required this.onAnswer});
  final MyInvite invite;
  final void Function(bool yes) onAnswer;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, by = invite.invitedBy, dates = shortDates(invite.startsOn, invite.endsOn);
    final facts = [?dates, if (invite.memberCount > 0) plural(invite.memberCount, 'person', 'people'), if (invite.photoCount > 0) plural(invite.photoCount, 'photo')];
    return Card1(
      pad: EdgeInsets.zero,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(c.rad - 1),
        child: IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Its photos are for the people in it, so the side shows what kind of event it is.
              Container(
                width: 96,
                color: c.a,
                alignment: Alignment.center,
                child: Print(width: 66, height: 78, turn: -7, pad: const EdgeInsets.fromLTRB(5, 5, 5, 14), radius: 5, child: ColoredBox(color: c.soft, child: Center(child: DsIcon(kindIcon(invite.eventKind), size: 30, color: c.pk)))),
              ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Avatar(name: by ?? '?', size: 26),
                          const SizedBox(width: 7),
                          Expanded(child: Text('${by == null ? 'You have been' : '${firstName(by)} invited you'} ${by == null ? 'invited ' : ''}to${invite.role == 'cohost' ? ' help host' : ''}', style: c.subText)),
                        ],
                      ),
                      const SizedBox(height: 2),
                      Text(invite.eventName, style: c.h(21)),
                      if (facts.isNotEmpty) ...[const SizedBox(height: 2), Text(facts.join(' · '), style: c.subText)],
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          Btn('Join', small: true, onTap: () => onAnswer(true)),
                          Btn('No thanks', small: true, kind: BtnKind.soft, onTap: () => onAnswer(false)),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The next event, with the days counting down.
class _NextUp extends StatelessWidget {
  const _NextUp({required this.event, required this.onOpen, required this.onStore});
  final EventSummary event;
  final VoidCallback onOpen, onStore;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, e = event, w = When(e.startsOn, e.endsOn), days = w.daysToGo;
    final owner = e.faces.firstOrNull;
    final kept = providerNames[e.provider];
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: c.a, borderRadius: BorderRadius.circular(c.rad)),
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Press(
                to: .98,
                onTap: onOpen,
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    MediaQuery.withClampedTextScaling(
                      maxScaleFactor: 1.1,
                      child: Text('$days', style: c.h(days > 99 ? 60 : 84, color: c.at, height: .8, em: -.05)),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Padding(
                            padding: EdgeInsets.only(right: owner == null ? 0 : 46),
                            child: Text(days == 1 ? 'day to go' : 'days to go', style: c.t(13.5, w: FontWeight.w700, color: c.at)),
                          ),
                          const SizedBox(height: 2),
                          Padding(
                            padding: EdgeInsets.only(right: owner == null || e.name.length < 14 ? 0 : 30),
                            child: Text(e.name, style: c.h(22, color: c.at)),
                          ),
                          const SizedBox(height: 2),
                          Text(longDay(w.start!, from: w.day), style: c.t(13, color: c.at)),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              if (e.storagePending && e.isOwner) ...[
                const SizedBox(height: 16),
                Press(
                  to: .98,
                  onTap: onStore,
                  child: Container(
                    constraints: const BoxConstraints(minHeight: 50),
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                    decoration: BoxDecoration(color: c.at, borderRadius: BorderRadius.circular(14)),
                    child: Row(
                      children: [
                        DsIcon(Ic.folder, size: 20, color: c.a),
                        const SizedBox(width: 9),
                        Expanded(child: Text('Pick where photos are kept', style: c.t(14.5, w: FontWeight.w700, color: c.a, height: 1.25))),
                        const SizedBox(width: 8),
                        DsIcon(Ic.next, size: 18, color: c.a),
                      ],
                    ),
                  ),
                ),
              ] else if (e.isOwner && kept != null) ...[
                const SizedBox(height: 16),
                Row(
                  children: [
                    DsIcon(Ic.check, size: 18, color: c.at),
                    const SizedBox(width: 7),
                    Expanded(child: Text('Photos go to $kept', style: c.t(13.5, w: FontWeight.w700, color: c.at))),
                  ],
                ),
              ],
            ],
          ),
          if (owner != null)
            Positioned(
              right: -3,
              top: -5,
              child: Avatar(name: owner.name, url: owner.isYou ? context.select<Session, String?>((s) => s.me?.self?.selfieUrl) : null, cacheKey: context.select<Session, String?>((s) => s.me?.self?.selfieCacheKey), size: 40, rim: Colors.white),
            ),
        ],
      ),
    );
  }
}

class _PlainRow extends StatelessWidget {
  const _PlainRow({required this.event, required this.onOpen});
  final EventSummary event;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, w = When(event.startsOn, event.endsOn);
    return Press(
      to: .98,
      onTap: onOpen,
      child: Card1(
        child: Row(
          children: [
            Container(
              width: 52,
              height: 52,
              alignment: Alignment.center,
              decoration: BoxDecoration(color: c.soft, borderRadius: BorderRadius.circular(14)),
              child: DsIcon(kindIcon(event.kind), color: c.pk),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(event.name, style: c.t(16, w: FontWeight.w700, height: 1.3)),
                  const SizedBox(height: 1),
                  Text([shortDates(event.startsOn, event.endsOn) ?? 'No dates yet', ?w.countdown].join(' · '), style: c.subText),
                ],
              ),
            ),
            const SizedBox(width: 10),
            const DsIcon(Ic.next, size: 18),
          ],
        ),
      ),
    );
  }
}

/// "13 December 2026 · 1,284 photos · you're in 47"
String _lookLine(EventSummary e) => [
  ?shortDates(e.startsOn, e.endsOn),
  photosAndVideos(e.photoCount - e.videoCount, e.videoCount),
  if (e.myCount > 0) "you're in ${num0(e.myCount)}",
].join(' · ');

/// The event that ended last: its cover, and its recap.
class _LastOne extends StatelessWidget {
  const _LastOne({required this.event, required this.onOpen});
  final EventSummary event;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, e = event;
    final side = e.photos.where((p) => e.coverUrl == null || !e.coverUrl!.contains(p.id)).take(2).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Press(
          to: .98,
          onTap: onOpen,
          label: 'Open ${e.name}',
          child: ClipRRect(
            borderRadius: BorderRadius.circular(24),
            child: SizedBox(
              height: 246,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(
                    flex: 172,
                    child: e.coverUrl == null
                        ? (e.photos.isEmpty ? ColoredBox(color: c.a, child: Center(child: DsIcon(kindIcon(e.kind), size: 84, stroke: 1.3, color: c.at))) : PhotoPic(e.photos.first))
                        : NetPic(e.coverUrl, cacheKey: e.coverUrl!.split('?').first, align: const Alignment(0, -.3)),
                  ),
                  if (side.isNotEmpty) ...[
                    const SizedBox(width: 3),
                    Expanded(
                      flex: 100,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          for (final (i, p) in side.indexed) ...[if (i > 0) const SizedBox(height: 3), Expanded(child: PhotoPic(p, decodeWidth: 180))],
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
        const SizedBox(height: 12),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Press(
                to: .98,
                onTap: onOpen,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [Text(e.name, style: c.h(21)), const SizedBox(height: 3), Text(_lookLine(e), style: c.subText)],
                ),
              ),
            ),
            if (e.recapReady) ...[
              const SizedBox(width: 12),
              Btn('Recap', icon: Ic.play, filledIcon: true, small: true, kind: BtnKind.sky, onTap: () => openRecap(context, eventId: e.id, eventName: e.name)),
            ],
          ],
        ),
      ],
    );
  }
}

class _MiniRow extends StatelessWidget {
  const _MiniRow({required this.event, required this.onOpen});
  final EventSummary event;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, e = event;
    return Press(
      to: .98,
      onTap: onOpen,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 76),
        child: Row(
          children: [
            if (e.photos.isEmpty)
              SizedBox(
                width: 92,
                height: 72,
                child: Center(child: Print.mini(turn: -6, child: ColoredBox(color: c.a, child: Center(child: DsIcon(kindIcon(e.kind), size: 26, color: c.at))))),
              )
            else
              MiniPrints(e.photos),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(e.name, style: c.t(16, w: FontWeight.w700, height: 1.3)),
                  const SizedBox(height: 2),
                  Text(_lookLine(e), style: c.subText),
                  if (e.newCount > 0) ...[const SizedBox(height: 5), Tag('${num0(e.newCount)} new')],
                ],
              ),
            ),
            const SizedBox(width: 10),
            DsIcon(Ic.next, size: 18, color: c.sub),
          ],
        ),
      ),
    );
  }
}

class _Start extends StatelessWidget {
  const _Start({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Press(
      to: .98,
      onTap: onTap,
      child: DashedBox(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Disc(Ic.plus, fill: c.p, ink: c.pt, iconSize: 22),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Start a new event', style: c.t(16, w: FontWeight.w700, height: 1.3)),
                    const SizedBox(height: 1),
                    Text("A trip, a wedding, a Sunday lunch. Everyone's photos land in one place.", style: c.subText),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Someone's very first look: nothing here, and two ways to change that.
class _First extends StatelessWidget {
  const _First({required this.onNew, required this.onJoin});
  final VoidCallback onNew, onJoin;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: c.hero, borderRadius: BorderRadius.circular(28)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          PrintTable(
            width: 358,
            height: 262,
            children: [
              for (final (i, (s, label)) in const [(Spot(12, 34, 142, 170, -9), ''), (Spot(204, 26, 142, 170, 8), ''), (Spot(88, 44, 184, 212, -2), "Everyone's photos land here")].indexed)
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
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 4, 18, 18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('Nothing here yet', style: c.h(35, color: c.ht)),
                const SizedBox(height: 5),
                Text("Start an event for your next trip or party, or join a friend's with their code.", style: c.t(15, color: c.hs)),
                const SizedBox(height: 16),
                Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  children: [
                    Btn('Start an event', icon: Ic.plus, kind: BtnKind.hero, onTap: onNew),
                    Btn('I have a code', icon: Ic.qr, kind: BtnKind.heroSoft, onTap: onJoin),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Ghosts extends StatelessWidget {
  const _Ghosts();

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'Loading',
    child: const Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Ghost(height: 420, radius: 28),
        SizedBox(height: 26),
        Align(alignment: Alignment.centerLeft, child: Ghost(width: 130, height: 22)),
        SizedBox(height: 12),
        Ghost(height: 120, radius: 22),
      ],
    ),
  );
}
