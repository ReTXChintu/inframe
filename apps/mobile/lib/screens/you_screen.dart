import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../media/actions.dart';
import '../state/changes.dart';
import '../state/loaded.dart';
import '../state/nav.dart';
import '../state/session.dart';
import '../theme.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';
import '../widgets/gallery.dart';
import '../widgets/viewer.dart';
import 'event_screen.dart';
import 'family_sheets.dart';
import 'selfie_flow.dart';

/// Every photo you're in, from every event. Or anyone in your family.
class YouScreen extends StatefulWidget {
  const YouScreen({super.key});

  @override
  State<YouScreen> createState() => _YouScreenState();
}

class _YouScreenState extends State<YouScreen> {
  late final _people = Loaded<List<Person>>(
    keepAs: 'people',
    fetch: () => api.get<Map<String, dynamic>>('/api/people'),
    parse: (j) => [for (final x in j['people'] as List) Person(Map<String, dynamic>.from(x as Map))],
  );
  late final _memories = Loaded<List<Memory>>(
    keepAs: 'memories-${isoDay(today())}',
    fetch: () => api.get<Map<String, dynamic>>('/api/me/memories', query: {'today': isoDay(today())}),
    parse: (j) => [for (final x in j['memories'] as List) Memory(Map<String, dynamic>.from(x as Map))],
  );
  Loaded<Found>? _found;
  String? _foundOf;

  final _choosing = Choosing();
  bool _byEvent = true;

  /// "All together": every photo in one stream, page by page.
  List<Photo>? _all;
  String? _cursor;
  bool _fetching = false;
  Object? _allError;

  /// Hearts given and photos deleted since the lists came.
  final _patched = <String, Photo>{};
  final _gone = <String>{};

  @override
  void initState() {
    super.initState();
    _people.addListener(_whoChanged);
    youPerson.addListener(_whoChanged);
    changes.addListener(_load);
    _people.load();
    _memories.load();
  }

  @override
  void dispose() {
    youPerson.removeListener(_whoChanged);
    changes.removeListener(_load);
    _people.dispose();
    _memories.dispose();
    _found?.dispose();
    _choosing.dispose();
    super.dispose();
  }

  List<Person> get _everyone => _people.data ?? [?context.read<Session?>()?.me?.self];

  Person? get _who {
    final l = _everyone;
    return l.where((p) => p.id == youPerson.value).firstOrNull ?? l.where((p) => p.isSelf).firstOrNull;
  }

  void _whoChanged() {
    final who = _who;
    if (who != null && who.id != _foundOf) {
      _choosing.stop();
      _found?.dispose();
      _foundOf = who.id;
      _all = null;
      _cursor = null;
      _allError = null;
      // Yesterday's too: someone who looks in the morning gets last night's.
      final since = DateTime.now();
      _found = Loaded<Found>(
        keepAs: 'found-${who.id}',
        fetch: () => api.get<Map<String, dynamic>>('/api/me/found', query: {'personId': who.id, 'each': '5', 'since': DateTime(since.year, since.month, since.day - 1).toUtc().toIso8601String()}),
        parse: Found.new,
      )..load();
      if (!_byEvent) _more();
    }
    if (mounted) setState(() {});
  }

  Future<void> _load() async {
    _patched.clear();
    _gone.clear();
    await Future.wait([_people.load(), _memories.load(), ?_found?.load(), if (!_byEvent) _more(again: true)]);
  }

  Future<void> _more({bool again = false}) async {
    final who = _foundOf;
    if (who == null || _fetching || (!again && _all != null && _cursor == null)) return;
    _fetching = true;
    try {
      final page = PhotoPage(await api.get<Map<String, dynamic>>('/api/me/photos', query: {'personId': who, 'limit': '60', if (!again && _cursor != null) 'cursor': _cursor!}));
      if (!mounted || who != _foundOf) return;
      setState(() {
        _all = [if (!again) ...?_all, ...page.items];
        _cursor = page.nextCursor;
        _allError = null;
      });
    } on ApiException catch (e) {
      if (mounted && who == _foundOf) setState(() => _allError = e);
    } finally {
      _fetching = false;
      // The person changed while this was on its way.
      if (mounted && who != _foundOf && !_byEvent) unawaited(_more());
    }
  }

  void _show({required bool byEvent}) {
    if (byEvent == _byEvent) return;
    setState(() => _byEvent = byEvent);
    if (!byEvent && _all == null) _more();
  }

  List<Photo> _live(List<Photo> l) => [for (final p in l) if (!_gone.contains(p.id)) _patched[p.id] ?? p];

  Future<void> _selfie(Person who) async {
    final end = await openSelfie(context, person: who);
    if (end != null) unawaited(_found?.load());
  }

  void _open(List<Photo> Function() list, Photo p, Rect? from) => openViewer(
    context,
    photo: p,
    from: from,
    shown: Shown(
      list: () => _live(list()),
      titleOf: (p) => p.eventName,
      you: context.read<Session?>()?.me?.user.id,
      near: (p) {
        final a = _all;
        if (!_byEvent && a != null && a.length - a.indexWhere((x) => x.id == p.id) < 12) _more();
      },
      update: (p) => mounted ? setState(() => _patched[p.id] = p) : null,
      remove: (ids) => mounted ? setState(() => _gone.addAll(ids)) : null,
    ),
  );

  Future<void> _event(String id, Person who) => go(context, EventScreen(eventId: id, view: who.isSelf ? 'me' : 'person', personId: who.isSelf ? null : who.id));

  Future<void> _saveAll(Person who, int n) async {
    if (n > 40 && !await ask(context, title: 'Save ${num0(n)} photos?', text: 'All of them at full size, into your phone. Better on Wi-Fi.', yes: 'Save them', danger: false)) return;
    if (!mounted) return;
    try {
      final all = await everyPhoto('/api/me/photos?personId=${who.id}');
      if (mounted) await saveToPhone(context, all);
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    }
  }

  Future<void> _favourite() async {
    final picked = _choosing.picked.values.map((p) => _patched[p.id] ?? p).toList(), all = picked.every((p) => p.favorite);
    _choosing.stop();
    try {
      await setFavorite([for (final p in picked) p.id], !all);
      if (!mounted) return;
      setState(() {
        for (final p in picked) {
          _patched[p.id] = p.copyWith({'favorite': !all});
        }
      });
      say(context, all ? 'Taken out of favourites' : '${plural(picked.length, 'favourite')} added');
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    }
  }

  Future<void> _save() async {
    final picked = _choosing.picked.values.toList();
    _choosing.stop();
    await saveToPhone(context, picked);
  }

  Future<void> _add() async {
    final p = await addFamily(context);
    if (p == null || !mounted) return;
    youPerson.value = p.id;
    await _people.load();
    if (mounted) await _selfie(p);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([_people, _found, _memories, _choosing]),
    builder: (context, _) {
      final who = _who;
      if (who == null) {
        return _people.error == null ? const _Ghosts() : Trouble(offline: _people.offline, message: errorText(_people.error!), onRetry: _load, busy: _people.loading);
      }
      final picking = _choosing.on;
      return PopScope(
        canPop: !picking,
        onPopInvokedWithResult: (done, _) => done ? null : _choosing.stop(),
        child: ToastArea(
          lift: picking ? 100 : 92,
          child: Builder(
            builder: (context) => Stack(
              children: [
                RefreshIndicator(
                  onRefresh: _load,
                  child: CustomScrollView(
                    key: PageStorageKey('you-${who.id}-$_byEvent'),
                    physics: const AlwaysScrollableScrollPhysics(parent: ClampingScrollPhysics()),
                    slivers: [
                      SliverToBoxAdapter(child: Padding(padding: const EdgeInsets.only(top: 12), child: _row(context, who))),
                      ..._body(context, who),
                      SliverToBoxAdapter(child: SizedBox(height: picking ? 110 : 40)),
                    ],
                  ),
                ),
                if (picking) Positioned(left: 12, right: 12, bottom: 12, child: ChoosingBar([('Favourite', Ic.heart, _favourite), ('Save to phone', Ic.save, _save)], choosing: _choosing)),
              ],
            ),
          ),
        ),
      );
    },
  );

  /// Whose photos: you, your family, and a place for one more.
  Widget _row(BuildContext context, Person who) {
    final c = context.ds;
    Widget face(String label, Widget circle, {bool on = false, required VoidCallback onTap, String? semantics}) => Semantics(
      selected: on,
      child: Press(
        onTap: onTap,
        label: semantics,
        child: SizedBox(
          width: 66,
          child: Column(
            children: [
              circle,
              const SizedBox(height: 6),
              Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(13, w: FontWeight.w700, color: on ? c.pk : c.sub)),
            ],
          ),
        ),
      ),
    );
    return Semantics(
      container: true,
      label: 'Whose photos',
      explicitChildNodes: true,
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (final p in _everyone) ...[
              face(
                p.isSelf ? 'You' : firstName(p.name),
                AnimatedContainer(
                  duration: stillness(context) ? Duration.zero : const Duration(milliseconds: 200),
                  padding: const EdgeInsets.all(3),
                  decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(width: 3, color: p.id == who.id ? c.p : Colors.transparent)),
                  child: Avatar.person(p, size: 52),
                ),
                on: p.id == who.id,
                onTap: () => youPerson.value = p.isSelf ? null : p.id,
              ),
              const SizedBox(width: 14),
            ],
            face(
              'Family',
              DashedBox(
                radius: 99,
                color: c.line,
                child: SizedBox.square(dimension: 64, child: Center(child: DsIcon(Ic.plus, color: c.pk))),
              ),
              onTap: _add,
              semantics: 'Add someone in your family',
            ),
          ],
        ),
      ),
    );
  }

  Widget _box(Widget child, {double top = 20}) => SliverToBoxAdapter(child: Padding(padding: EdgeInsets.fromLTRB(16, top, 16, 0), child: child));

  List<Widget> _body(BuildContext context, Person who) {
    final c = context.ds, load = _found, name = who.isSelf ? 'you' : firstName(who.name);
    if (!who.hasSelfie) {
      return [
        _box(
          _Off(
            title: who.isSelf ? 'Show us your face, get your photos' : 'Add a photo of $name',
            text: who.isSelf ? 'Take one selfie. InFrame then finds you in every event you join, and keeps looking.' : "One clear photo is enough. Then $name's photos show up here from every event.",
            button: who.isSelf ? 'Take a selfie' : 'Add a photo',
            onTap: () => _selfie(who),
          ),
        ),
        if (who.isSelf) ..._memoryCards(context),
      ];
    }
    final found = load?.data;
    if (found == null) {
      if (load?.error == null) return [_box(const _BodyGhosts())];
      return [SliverFillRemaining(hasScrollBody: false, child: Trouble(offline: load!.offline, message: errorText(load.error!), onRetry: load.load, busy: load.loading))];
    }
    if (found.total == 0) {
      return [
        if (load!.old) _box(OldNews(onRetry: _load), top: 14),
        _box(_Off(title: 'No photos of $name yet', text: 'We look every time someone adds photos to one of your events.', button: 'Use another photo', onTap: () => _selfie(who))),
        if (who.isSelf) ..._memoryCards(context),
      ];
    }
    final picking = _choosing.on, me = context.read<Session?>()?.me?.user.id;
    final fresh = _live(found.fresh);
    final freshIds = {for (final p in fresh) p.id};
    final saveAll = Pill('Save all', icon: Ic.save, onTap: () => _saveAll(who, found.total), semantics: 'Save all of them to your phone');
    return [
      if (load!.old) _box(OldNews(onRetry: _load), top: 14),
      _box(
        top: 14,
        Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Expanded(
              child: Semantics(
                header: true,
                child: Text.rich(
                  TextSpan(
                    children: [
                      TextSpan(text: num0(found.total), style: TextStyle(color: c.pk)),
                      TextSpan(text: ' ${found.total == 1 ? 'photo' : 'photos'} of $name'),
                    ],
                  ),
                  style: c.h(34),
                ),
              ),
            ),
            if (picking)
              Padding(
                padding: const EdgeInsets.only(left: 10),
                child: ListenableBuilder(listenable: _choosing, builder: (_, _) => TextLink(_choosing.count == 0 ? 'Done' : 'Done, ${num0(_choosing.count)} chosen', onTap: _choosing.stop)),
              )
            else
              Padding(padding: const EdgeInsets.only(left: 10), child: TextLink('Choose', onTap: _choosing.start)),
          ],
        ),
      ),
      if (_byEvent && !picking && fresh.isNotEmpty) SliverToBoxAdapter(child: Padding(padding: const EdgeInsets.only(top: 20), child: _fresh(context, found, fresh, me))),
      if (_byEvent && !picking && who.isSelf) ..._memoryCards(context),
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.only(top: 20),
          child: Row(
            children: [
              Expanded(
                child: PillRow(
                  label: 'Order',
                  children: [
                    Pill('By event', on: _byEvent, onTap: () => _show(byEvent: true)),
                    Pill('All together', on: !_byEvent, onTap: () => _show(byEvent: false)),
                    if (tight(context)) saveAll,
                  ],
                ),
              ),
              if (!tight(context)) Padding(padding: const EdgeInsets.only(right: 16), child: saveAll),
            ],
          ),
        ),
      ),
      if (_byEvent)
        for (final (i, e) in found.events.indexed) ..._section(context, e, i, who, freshIds, me)
      else
        ..._together(context, me),
    ];
  }

  Widget _fresh(BuildContext context, Found found, List<Photo> fresh, String? me) {
    final c = context.ds, now = today();
    final allToday = fresh.every((p) => p.addedAt != null && daysBetween(p.addedAt!, now) <= 0);
    final events = {for (final p in fresh) p.eventName};
    final n = found.freshCount;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          child: Row(
            children: [
              LiveDot(color: c.pk),
              const SizedBox(width: 9),
              Expanded(
                child: Text(
                  '${num0(n)} new ${allToday ? 'today' : 'since yesterday'}${events.length == 1 && events.first != null ? ' in ${events.first}' : ''}',
                  style: c.t(14, w: FontWeight.w700),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        SizedBox(
          height: 268,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            itemCount: fresh.length,
            separatorBuilder: (_, _) => const SizedBox(width: 10),
            itemBuilder: (_, i) {
              final p = fresh[i], added = p.addedAt;
              final by = p.uploaderId != null && p.uploaderId == me
                  ? 'You added this'
                  : ['From ${p.uploaderName == null ? 'a guest' : firstName(p.uploaderName!)}', if (added != null) daysBetween(added, now) <= 0 ? clock(added) : 'yesterday'].join(', ');
              return SizedBox(
                width: i == 0 ? 252 : 168,
                child: Place(
                  p.id,
                  child: Builder(
                    builder: (at) => Press(
                      to: .98,
                      onTap: () => _open(() => found.fresh, p, Places.rectOf(at)),
                      label: 'Open: ${photoLabel(p, you: me)}',
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(22),
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            Develop(delay: Duration(milliseconds: 200 + i.clamp(0, 5) * 350), child: PhotoPic(p, decodeWidth: 300)),
                            Positioned(
                              left: 0,
                              right: 0,
                              bottom: 0,
                              child: Container(
                                padding: const EdgeInsets.fromLTRB(14, 34, 14, 12),
                                decoration: const BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0x000E0508), Color(0xB80E0508)])),
                                child: Text(by, maxLines: 2, overflow: TextOverflow.ellipsis, style: c.t(13, w: FontWeight.w700, color: Colors.white)),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }

  List<Widget> _memoryCards(BuildContext context) => [
    for (final m in (_memories.data ?? const <Memory>[]).where((m) => m.photo != null).take(2)) _box(_MemoryCard(m, onOpen: () => go(context, EventScreen(eventId: m.eventId)))),
  ];

  List<Widget> _section(BuildContext context, FoundEvent e, int i, Person who, Set<String> skip, String? me) {
    // Already in the strip above: show others, unless there are none.
    var photos = _live(e.photos);
    final others = photos.where((p) => !skip.contains(p.id)).toList();
    if (_byEvent && !_choosing.on && others.isNotEmpty) photos = others;
    if (photos.isEmpty) return const [];
    final c = context.ds, dates = shortDates(e.startsOn, e.endsOn);
    return [
      _box(
        Press(
          to: .98,
          onTap: () => _event(e.id, who),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 48),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(e.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.h(22)),
                      if (dates != null) Text(dates, style: c.subText),
                    ],
                  ),
                ),
                const SizedBox(width: 10),
                Text('All ${num0(e.count)}', style: c.t(13.5, w: FontWeight.w700, color: c.pk)),
                const SizedBox(width: 4),
                DsIcon(Ic.next, size: 18, color: c.pk),
              ],
            ),
          ),
        ),
      ),
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.only(top: 10),
          child: PhotoRows(photos, seed: const [1, 0, 2][i % 3], you: me, choosing: _choosing, onOpen: (p, from) => _open(() => [for (final s in _found!.data!.events) ...s.photos], p, from)),
        ),
      ),
    ];
  }

  List<Widget> _together(BuildContext context, String? me) {
    final all = _all;
    if (all == null) {
      return _allError == null
          ? [_box(const _RowGhosts())]
          : [SliverToBoxAdapter(child: Trouble(offline: isOffline(_allError), message: errorText(_allError!), onRetry: _more))];
    }
    final photos = _live(all);
    return [
      const SliverToBoxAdapter(child: SizedBox(height: 16)),
      SliverLayoutBuilder(
        builder: (_, box) => SliverPhotoRows(
          photoRows(photos, box.crossAxisExtent, seed: 3),
          you: me,
          showEvent: true,
          choosing: _choosing,
          onEnd: _more,
          onOpen: (p, from) => _open(() => _all ?? const [], p, from),
        ),
      ),
      if (_allError != null)
        _box(Note(lead: const DsIcon(Ic.alert, size: 20), bold: "The rest didn't load.", text: 'Tap to try again.', onTap: _more))
      else if (_cursor != null)
        _box(const Center(child: Spinner())),
    ];
  }
}

/// The sky card that asks for a face, or says there's nothing yet.
class _Off extends StatelessWidget {
  const _Off({required this.title, required this.text, required this.button, required this.onTap});
  final String title, text, button;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 26, 20, 20),
      decoration: BoxDecoration(color: c.a, borderRadius: BorderRadius.circular(28)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Center(child: Breathe(child: DsIcon(Ic.me, size: 120, stroke: 1.2, color: c.at))),
          const SizedBox(height: 18),
          Heading(title, size: 30, color: c.at),
          const SizedBox(height: 10),
          Text(text, style: c.t(14.5, color: c.at)),
          const SizedBox(height: 20),
          _SkyBtn(button, icon: Ic.cam, onTap: onTap),
        ],
      ),
    );
  }
}

/// A button on sky: the card's colours turned round.
class _SkyBtn extends StatelessWidget {
  const _SkyBtn(this.label, {required this.icon, required this.onTap});
  final String label, icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Press(
      child: FilledButton(
        onPressed: onTap,
        style: ButtonStyle(
          backgroundColor: WidgetStatePropertyAll(c.at),
          foregroundColor: WidgetStatePropertyAll(c.a),
          minimumSize: const WidgetStatePropertyAll(Size(44, 48)),
          shape: WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
          textStyle: WidgetStatePropertyAll(c.t(14.5, w: FontWeight.w700, height: 1.2)),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [DsIcon(icon, size: 20, color: c.a), const SizedBox(width: 8), Flexible(child: Text(label))],
        ),
      ),
    );
  }
}

/// "One year ago today".
class _MemoryCard extends StatelessWidget {
  const _MemoryCard(this.m, {required this.onOpen});
  final Memory m;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Press(
      to: .98,
      onTap: onOpen,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(28),
        child: ColoredBox(
          color: c.a,
          child: LayoutBuilder(
            builder: (context, box) {
              final words = (box.maxWidth - 188 - 18 - 12).clamp(118.0, 420.0);
              return ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 252),
                child: Stack(
                  children: [
                    Positioned(
                      left: 18 + words + 8,
                      top: 26,
                      child: DropIn(child: Print(width: 188, height: 220, turn: 7, child: SizedBox.expand(child: PhotoPic(m.photo!, decodeWidth: 200)))),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(18, 20, 0, 18),
                      child: SizedBox(
                        width: words,
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(minHeight: 214),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(m.yearsAgo == 1 ? 'One year ago today' : '${inWords(m.yearsAgo)} years ago today', style: c.t(13.5, w: FontWeight.w700, color: c.at)),
                                  const SizedBox(height: 6),
                                  Text(m.eventName, maxLines: 4, overflow: TextOverflow.ellipsis, style: c.h(27, color: c.at)),
                                  const SizedBox(height: 4),
                                  Text(m.mine > 0 ? "You're in ${m.mine} of ${num0(m.count)}" : plural(m.count, 'photo'), style: c.t(13, color: c.at)),
                                ],
                              ),
                              Padding(
                                padding: const EdgeInsets.only(top: 12),
                                child: Container(
                                  constraints: const BoxConstraints(minHeight: 44),
                                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                                  decoration: BoxDecoration(color: c.at, borderRadius: BorderRadius.circular(14)),
                                  child: Row(mainAxisSize: MainAxisSize.min, children: [Flexible(child: Text('Open the day', maxLines: 2, style: c.t(13.5, w: FontWeight.w700, color: c.a, height: 1.2)))]),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}

class _Ghosts extends StatelessWidget {
  const _Ghosts();

  @override
  Widget build(BuildContext context) => const PageScroll(
    gap: 20,
    children: [
      Row(children: [Ghost(width: 64, height: 64, radius: 99), SizedBox(width: 16), Ghost(width: 64, height: 64, radius: 99)]),
      _BodyGhosts(),
    ],
  );
}

class _BodyGhosts extends StatelessWidget {
  const _BodyGhosts();

  @override
  Widget build(BuildContext context) => const Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [Ghost(width: 230, height: 34, radius: 10), SizedBox(height: 20), Ghost(height: 268, radius: 22), SizedBox(height: 20), _RowGhosts()],
  );
}

class _RowGhosts extends StatelessWidget {
  const _RowGhosts();

  @override
  Widget build(BuildContext context) => const Column(
    children: [
      Ghost(height: 180, radius: 4),
      SizedBox(height: 3),
      Row(children: [Expanded(child: Ghost(height: 150, radius: 4)), SizedBox(width: 3), Expanded(flex: 2, child: Ghost(height: 150, radius: 4))]),
    ],
  );
}
