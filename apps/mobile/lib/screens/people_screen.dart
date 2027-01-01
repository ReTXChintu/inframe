import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../state/changes.dart';
import '../state/loaded.dart';
import '../state/nav.dart';
import '../state/session.dart';
import '../theme.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';
import 'event_screen.dart';
import 'family_sheets.dart';
import 'selfie_flow.dart';

/// The faces InFrame looks for: yours, and your family's.
class PeopleScreen extends StatefulWidget {
  const PeopleScreen({super.key});

  @override
  State<PeopleScreen> createState() => _PeopleScreenState();
}

class _PeopleScreenState extends State<PeopleScreen> {
  late final _people = Loaded<List<Person>>(
    keepAs: 'people',
    fetch: () => api.get<Map<String, dynamic>>('/api/people'),
    parse: (j) => [for (final x in j['people'] as List) Person(Map<String, dynamic>.from(x as Map))],
  );

  /// Where you turn up, for the bar.
  late final _found = Loaded<Found>(
    keepAs: 'found-bar',
    fetch: () => api.get<Map<String, dynamic>>('/api/me/found', query: {'each': '0'}),
    parse: Found.new,
  );

  @override
  void initState() {
    super.initState();
    changes.addListener(_load);
    _load();
  }

  @override
  void dispose() {
    changes.removeListener(_load);
    _people.dispose();
    _found.dispose();
    super.dispose();
  }

  Future<void> _load() => Future.wait([_people.load(), _found.load()]);

  Future<void> _selfie(Person p) async {
    if (await openSelfie(context, person: p) != null) unawaited(_load());
  }

  Future<void> _add() async {
    final p = await addFamily(context);
    if (p == null || !mounted) return;
    await _people.load();
    if (mounted) await _selfie(p);
  }

  void _see(Person p) {
    youPerson.value = p.isSelf ? null : p.id;
    homeTab.value = HomeTab.you;
  }

  void _options(Person p) => choose(
    context,
    title: p.name,
    choices: [
      Choice('Change name', Ic.edit, () async {
        if (await editFamily(context, p)) unawaited(_people.load());
      }),
      Choice(p.hasSelfie ? 'Use another photo' : 'Add a photo', Ic.cam, () => _selfie(p)),
      Choice('Remove', Ic.trash, () async {
        if (!await removeFamily(context, p)) return;
        if (youPerson.value == p.id) youPerson.value = null;
        unawaited(_people.load());
      }, danger: true),
    ],
  );

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([_people, _found]),
    builder: (context, _) {
      final c = context.ds, people = _people.data;
      if (people == null && _people.error != null) return Trouble(offline: _people.offline, message: errorText(_people.error!), onRetry: _load, busy: _people.loading);
      final self = people?.where((p) => p.isSelf).firstOrNull ?? context.watch<Session?>()?.me?.self;
      final family = [for (final p in people ?? const <Person>[]) if (!p.isSelf) p];
      final wide = MediaQuery.sizeOf(context).width >= 760;
      final you = [
        if (self == null) const Ghost(height: 280, radius: 28) else _You(person: self, found: _found.data, onSelfie: () => _selfie(self), onEvent: (id) => go(context, EventScreen(eventId: id, view: 'me'))),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              DsIcon(Ic.lock, size: 20, color: c.pk),
              const SizedBox(width: 12),
              Expanded(child: Text('Selfies are only used to find photos. Other guests never see them.', style: c.subText)),
            ],
          ),
        ),
      ];
      final fam = Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Heading('Family'),
              TextLink('Add', icon: Ic.plus, onTap: _add, semantics: 'Add someone in your family'),
            ],
          ),
          if (people == null) const Padding(padding: EdgeInsets.only(bottom: 10), child: Ghost(height: 126, radius: 22)),
          for (final p in family) Padding(padding: const EdgeInsets.only(bottom: 10), child: _Relative(p, onOptions: () => _options(p), onGo: () => p.hasSelfie ? _see(p) : _selfie(p))),
          DashedBox(
            child: Press(
              to: .98,
              onTap: _add,
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  children: [
                    Disc(Ic.plus, fill: c.soft, ink: c.pk, iconSize: 22),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [Text('Add someone in your family', style: c.t(14.5, w: FontWeight.w700)), Text("Kids, parents, partner. They don't need the app.", style: c.subText)],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      );
      return PageScroll(
        gap: 18,
        onRefresh: _load,
        children: [
          const Padding(padding: EdgeInsets.only(top: 6), child: Heading('Faces we look for', size: 32)),
          if (_people.old) OldNews(onRetry: _load),
          if (wide)
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(child: SheetBody(you, gap: 18)),
                const SizedBox(width: 26),
                Expanded(child: fam),
              ],
            )
          else ...[...you, fam],
        ],
      );
    },
  );
}

/// You, in the viewfinder, and where you were found.
class _You extends StatelessWidget {
  const _You({required this.person, required this.found, required this.onSelfie, required this.onEvent});
  final Person person;
  final Found? found;
  final VoidCallback onSelfie;
  final ValueChanged<String> onEvent;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, has = person.hasSelfie, total = found?.total ?? person.matchCount;
    final events = (found?.events ?? const <FoundEvent>[]).where((e) => e.count > 0).toList()..sort((a, b) => b.count.compareTo(a.count));
    // Four at most have a colour of their own; the rest share the last.
    final shown = events.take(events.length > 4 ? 3 : 4).toList(), rest = events.skip(shown.length).fold(0, (n, e) => n + e.count);
    final colors = c.look == DsLook.clean
        ? [Colors.white, Colors.white.withValues(alpha: .62), Colors.white.withValues(alpha: .34), c.hk]
        : [c.ht, c.a, c.ht.withValues(alpha: .42), c.hk];
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(color: c.hero, borderRadius: BorderRadius.circular(28)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Viewfinder(
                size: 128,
                color: c.ht,
                child: has ? Avatar.person(person, size: 102) : DsIcon(Ic.user, size: 60, stroke: 1.4, color: c.ht),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('${firstName(person.name)}, you', style: c.h(26, color: c.ht)),
                    const SizedBox(height: 3),
                    Text(
                      !has
                          ? 'No selfie yet, so we can\'t find your photos'
                          : total == 0
                          ? 'Not found in any photo yet. We keep looking'
                          : 'Found in ${plural(total, 'photo')}',
                      style: c.t(14, color: c.hs),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (has && events.isNotEmpty) ...[
            const SizedBox(height: 16),
            ExcludeSemantics(
              child: SizedBox(
                height: 14,
                child: Row(
                  children: [
                    for (final (i, n) in [for (final e in shown) e.count, if (rest > 0) rest].indexed) ...[
                      if (i > 0) const SizedBox(width: 3),
                      Expanded(
                        flex: n * 100 ~/ total + 4,
                        child: Play(
                          delay: Duration(milliseconds: i * 90),
                          duration: const Duration(milliseconds: 500),
                          curve: Ds.settle,
                          child: DecoratedBox(decoration: BoxDecoration(color: colors[i], borderRadius: BorderRadius.circular(5)), child: const SizedBox.expand()),
                          builder: (_, t, child) => Transform(transform: Matrix4.diagonal3Values(t, 1, 1), child: child),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: 6),
            for (final (i, e) in shown.indexed)
              _BarLine(
                color: colors[i],
                label: e.name,
                n: e.count,
                onTap: () => onEvent(e.id),
              ),
            if (rest > 0) _BarLine(color: colors[3], label: plural(events.length - shown.length, 'more event'), n: rest),
          ],
          const SizedBox(height: 14),
          Btn(has ? 'Take a new selfie' : 'Take a selfie', icon: Ic.cam, kind: BtnKind.hero, onTap: onSelfie),
        ],
      ),
    );
  }
}

class _BarLine extends StatelessWidget {
  const _BarLine({required this.color, required this.label, required this.n, this.onTap});
  final Color color;
  final String label;
  final int n;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Press(
      to: .98,
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 44),
        child: Row(
          children: [
            Container(width: 12, height: 12, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(4))),
            const SizedBox(width: 10),
            Expanded(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(14, color: c.ht))),
            const SizedBox(width: 10),
            Text(num0(n), style: c.t(14, w: FontWeight.w700, color: c.ht).copyWith(fontFeatures: Ds.tabular)),
            const SizedBox(width: 6),
            SizedBox(width: 16, child: onTap == null ? null : DsIcon(Ic.next, size: 16, color: c.ht)),
          ],
        ),
      ),
    );
  }
}

class _Relative extends StatelessWidget {
  const _Relative(this.p, {required this.onOptions, required this.onGo});
  final Person p;
  final VoidCallback onOptions, onGo;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Card1(
      pad: const EdgeInsets.all(12),
      child: Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: Container(
              width: 84,
              height: 100,
              color: c.a,
              child: p.selfieUrl != null
                  ? NetPic(p.selfieUrl, cacheKey: p.selfieCacheKey, align: const Alignment(0, -.6), decodeWidth: 100)
                  : Center(child: MediaQuery.withNoTextScaling(child: Text(initials(p.name).characters.first, style: c.h(34, color: c.at)))),
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(child: Text(p.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.h(21))),
                    IconBtn(Ic.more, label: 'Options for ${p.name}', stroke: 3.4, onTap: onOptions),
                  ],
                ),
                Text(p.relation?.isNotEmpty == true ? p.relation! : 'Family', style: c.subText),
                TextLink(
                  !p.hasSelfie
                      ? 'Add a photo'
                      : p.matchCount > 0
                      ? plural(p.matchCount, 'photo')
                      : 'Still looking',
                  trailingIcon: Ic.next,
                  onTap: onGo,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
