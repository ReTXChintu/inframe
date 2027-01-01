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
import '../widgets/calendar.dart';
import '../widgets/ds/ds.dart';
import '../widgets/guest_limits.dart';
import '../widgets/storage.dart';
import '../widgets/trippin.dart';
import 'event_screen.dart';
import 'new_event_screen.dart';
import 'share_sheet.dart';

/// What the event is, what guests can do (for hosts), who's here, its albums and storage, and the
/// way out. Pops with `true` when the user left or deleted the event.
class EventSettingsScreen extends StatefulWidget {
  const EventSettingsScreen({super.key, required this.eventId});
  final String eventId;

  @override
  State<EventSettingsScreen> createState() => _EventSettingsScreenState();
}

class _EventSettingsScreenState extends State<EventSettingsScreen> {
  late final _event = Loaded<EventDetail>(
    keepAs: 'event-${widget.eventId}',
    fetch: () async => Map<String, dynamic>.from((await api.get<Map<String, dynamic>>('/api/events/${widget.eventId}', query: {'today': isoDay(today())}))['event'] as Map),
    parse: EventDetail.new,
  );
  late final _members = Loaded<List<Member>>(
    keepAs: 'members-${widget.eventId}',
    fetch: () => api.get<Map<String, dynamic>>('/api/events/${widget.eventId}/members'),
    parse: (j) => [for (final m in j['members'] as List) Member(Map<String, dynamic>.from(m as Map))],
  );

  /// A long guest list opens in full on request.
  bool _everyone = false;
  static const _few = 12;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _event.dispose();
    _members.dispose();
    super.dispose();
  }

  Future<void> _load() => Future.wait([_event.load(), _members.load()]);

  /// Runs [what]; on trouble says why. True when it went through.
  Future<bool> _do(Future<void> Function() what) async {
    try {
      await what();
      return true;
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
      return false;
    }
  }

  Future<bool> _patch(Map<String, dynamic> body) => _do(() async {
    final res = await api.patch<Map<String, dynamic>>('/api/events/${widget.eventId}', body);
    if (!mounted) return;
    _event.set(EventDetail(Map<String, dynamic>.from(res['event'] as Map)));
    changes.bump();
  });

  /// A switch moves under the finger; the server follows, or it moves back.
  Future<void> _set(String key, bool on) async {
    final before = _event.data!;
    _event.set(EventDetail({...before.j, 'settings': {...before.settings, key: on}}));
    if (!await _patch({key: on}) && mounted) _event.set(before);
  }

  Future<void> _rename() async {
    final e = _event.data!;
    final name = await askText(context, title: 'Change the name', label: 'Event name', value: e.name, max: 100);
    if (name != null && name != e.name && await _patch({'name': name}) && mounted) say(context, 'Saved');
  }

  Future<void> _dates() async {
    final e = _event.data!;
    final body = await openSheet<Map<String, dynamic>>(context, title: 'Kind and dates', builder: (_) => _WhenSheet(event: e));
    if (body != null && await _patch(body) && mounted) say(context, 'Saved');
  }

  Future<void> _limits() async {
    final e = _event.data!;
    final body = await showGuestLimitSheet(context, maxItems: e.guestMaxItems, maxBytes: e.guestMaxBytes);
    if (body != null) await _patch(body);
  }

  void _member(EventDetail e, Member m) {
    final name = firstName(m.name), path = '/api/events/${e.id}/members/${m.userId}';
    Future<void> role(String to, String word) async {
      if (m.role == to || !await _do(() => api.patch<dynamic>(path, {'role': to}))) return;
      unawaited(_members.load());
      if (mounted) say(context, '$name is a $word now');
    }

    choose(
      context,
      title: m.name,
      choices: [
        if (e.isOwner) ...[
          Choice('Guest', Ic.user, () => role('member', 'guest'), sub: 'Can see and add photos', on: m.role == 'member'),
          Choice('Co-host', Ic.star, () => role('cohost', 'co-host'), sub: 'Can also invite, delete and change settings', on: m.role == 'cohost'),
        ],
        Choice('Remove from this event', Ic.out, () async {
          if (!await ask(context, title: 'Remove ${m.name}?', text: 'They stop seeing ${e.name}. The photos they added stay.', no: 'Keep them', yes: 'Remove')) return;
          if (!await _do(() => api.delete<dynamic>(path))) return;
          unawaited(_members.load());
          changes.bump();
          if (mounted) say(context, '$name removed. Their photos stay');
        }, danger: true),
      ],
    );
  }

  Future<void> _newAlbum() async {
    final name = await askText(context, title: 'New album', label: 'Album name', hint: 'Beach day', save: 'Make the album');
    if (name == null || !await _do(() => api.post<dynamic>('/api/events/${widget.eventId}/folders', {'name': name}))) return;
    unawaited(_event.load());
    changes.bump();
    if (mounted) say(context, 'Album ready');
  }

  Future<void> _dropAlbum(Folder f) async {
    if (!await ask(context, title: 'Remove the album ${f.name}?', text: f.count > 0 ? 'Its ${plural(f.count, 'photo')} stay in the event, just not in an album.' : 'There is nothing in it.', no: 'Keep it', yes: 'Remove')) return;
    if (!await _do(() => api.delete<dynamic>('/api/folders/${f.id}'))) return;
    unawaited(_event.load());
    changes.bump();
    if (mounted) say(context, 'Album removed. Its photos stay');
  }

  Future<void> _store() async {
    final e = _event.data!;
    if (await openStore(context, eventId: e.id, eventName: e.name, event: e)) {
      unawaited(_event.load());
      changes.bump();
    }
  }

  Future<void> _end() async {
    final e = _event.data!, me = context.read<Session>().me?.user.id;
    final place = e.storageProvider == null ? 'own storage' : providerNames[e.storageProvider] ?? 'own storage';
    final sure = await ask(
      context,
      title: e.isOwner ? 'Delete ${e.name}?' : 'Leave ${e.name}?',
      text: e.isOwner ? 'It goes for everyone, along with its albums and the faces found in it. The photos in your $place stay.' : 'You stop seeing its photos. The ones you added stay.',
      no: e.isOwner ? 'Keep it' : 'Stay',
      yes: e.isOwner ? 'Delete' : 'Leave',
    );
    if (!sure) return;
    if (!await _do(() => api.delete<dynamic>(e.isOwner ? '/api/events/${e.id}' : '/api/events/${e.id}/members/$me'))) return;
    changes.bump();
    if (!mounted) return;
    say(context, e.isOwner ? 'Event deleted' : 'You left ${e.name}');
    Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([_event, _members]),
    builder: (context, _) {
      final e = _event.data;
      return SubPage(
        title: e == null || e.isHost ? 'Event settings' : 'Event details',
        child: e == null
            ? (_event.error == null
                  ? const PageScroll(gap: 22, children: [Ghost(height: 118, radius: 22), Ghost(height: 300, radius: 22), Ghost(height: 240, radius: 22)])
                  : Trouble(offline: _event.offline, message: errorText(_event.error!), onRetry: _load, busy: _event.loading))
            : _page(context, e),
      );
    },
  );

  Widget _page(BuildContext context, EventDetail e) {
    final wide = MediaQuery.sizeOf(context).width >= 760;
    final link = e.external;
    final left = [
      if (e.isHost) _guests(context, e) else if (e.guestAllowance != null && allowanceText(e.guestAllowance!) != null) GuestAllowanceCard(e.guestAllowance!),
      if (e.isHost) _albums(context, e),
      if (e.isHost) _storage(context, e),
    ];
    final people = _people(context, e);
    final end = Btn(e.isOwner ? 'Delete this event' : 'Leave this event', kind: BtnKind.soft, color: context.ds.bad, onTap: _end);
    return PageScroll(
      gap: 22,
      onRefresh: _load,
      children: [
        if (_event.old) OldNews(onRetry: _load),
        _what(context, e),
        if (link != null && link.isTrippin) Align(alignment: Alignment.centerLeft, child: TrippinChip(link)),
        if (wide)
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(child: SheetBody([...left, end], gap: 22)),
              const SizedBox(width: 26),
              Expanded(child: people),
            ],
          )
        else ...[left.firstOrNull ?? const SizedBox(), people, ...left.skip(1), end],
      ],
    );
  }

  Widget _what(BuildContext context, EventDetail e) {
    final c = context.ds;
    final kind = eventKinds.where((k) => k.$1 == e.kind && k.$1 != 'other').firstOrNull?.$2, dates = shortDates(e.startsOn, e.endsOn);
    return Row(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(6, 6, 0, 6),
          child: Print(
            width: 96,
            height: 112,
            turn: -5,
            child: SizedBox.expand(
              child: e.coverUrl == null ? const BlankPicture('') : NetPic(e.coverUrl, cacheKey: 'cover:${e.id}:${e.coverPhotoId ?? e.coverUrl!.split('?').first}', decodeWidth: 110),
            ),
          ),
        ),
        const SizedBox(width: 16),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Heading(e.name, size: 23),
              const SizedBox(height: 3),
              Text([?kind, dates ?? 'No dates yet'].join(', '), style: c.subText),
              Text(
                e.isOwner
                    ? 'You own this event'
                    : e.isHost
                    ? 'Hosted by ${e.ownerFirst}. You are a co-host'
                    : "Hosted by ${e.ownerFirst}. You're a guest",
                style: c.subText,
              ),
              if (e.isHost)
                Wrap(
                  spacing: 16,
                  children: [TextLink('Change name', icon: Ic.edit, onTap: _rename), TextLink('Kind and dates', icon: Ic.cal, onTap: _dates)],
                ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _part(String title, Widget child, {String? sub, Widget? link}) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      if (link == null)
        Heading(title, size: 20, sub: sub)
      else
        Row(
          children: [
            Expanded(child: Heading(title, size: 20, sub: sub)),
            link,
          ],
        ),
      const SizedBox(height: 10),
      child,
    ],
  );

  Widget _guests(BuildContext context, EventDetail e) {
    bool on(String key) => e.settings[key] == true;
    final all = on('guestsSeeAll'), face = on('faceSearch');
    Widget line(String key, String title, String yes, String no, {String? stop}) => Line(
      title: title,
      sub: on(key) ? yes : no,
      minHeight: 68,
      on: on(key),
      // Both off would leave guests with nothing to look at.
      onTap: () => on(key) && stop != null ? say(context, stop) : _set(key, !on(key)),
    );
    return _part(
      'What guests can do',
      sub: 'You and co-hosts can always do all of it.',
      LineCard([
        line('joinEnabled', 'Join with the code', 'Anyone who has the code can come in', 'Only people you invite by email'),
        line('guestUploads', 'Add photos', 'Everyone can put photos in', 'Only you and co-hosts can'),
        line(
          'guestsSeeAll',
          "See everyone's photos",
          'The whole album is open to guests',
          "Only photos they're in, added or love",
          stop: face ? null : 'Turn on face search first, or guests would see nothing',
        ),
        line(
          'faceSearch',
          'Find themselves with a selfie',
          'For them and their family',
          'Face search is off for guests',
          stop: all ? null : 'Let guests see all photos first, or they would see nothing',
        ),
        Line(
          key: const ValueKey('guest-limit'),
          title: 'Each guest can add',
          sub: '${guestLimitLine(e.guestMaxItems, e.guestMaxBytes).replaceAll(' GB', '\u00a0GB')}${e.isOwner ? '' : '. Only ${e.ownerFirst} can change this'}',
          minHeight: 60,
          trail: e.isOwner ? Text('Change', style: context.ds.t(13.5, w: FontWeight.w700, color: context.ds.pk)) : null,
          onTap: e.isOwner ? _limits : null,
        ),
      ]),
    );
  }

  Widget _people(BuildContext context, EventDetail e) {
    final c = context.ds, list = _members.data, self = context.select<Session?, Person?>((s) => s?.me?.self);
    final canInvite = e.isHost || e.joinCode != null;
    final shown = _everyone || (list?.length ?? 0) <= _few + 2 ? list : list!.take(_few).toList();
    return _part(
      plural(list?.length ?? e.count('members') ?? 1, 'person', 'people'),
      link: canInvite ? TextLink('Invite', icon: Ic.plus, onTap: () => showShareSheet(context, e), semantics: 'Invite people') : null,
      LineCard([
        if (shown == null && _members.error != null)
          Line(lead: const DsIcon(Ic.alert), title: "The list didn't load", sub: 'Tap to try again', onTap: _members.load)
        else if (shown == null)
          for (var i = 0; i < 3; i++)
            const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Row(children: [Ghost(width: 42, height: 42, radius: 99), SizedBox(width: 12), Ghost(width: 140)]))
        else ...[
          for (final m in shown)
            _MemberLine(
              m,
              self: self,
              onTap: !m.isYou && m.role != 'owner' && e.isHost && (m.role == 'member' || e.isOwner) ? () => _member(e, m) : null,
            ),
          if (shown.length < list!.length)
            Center(child: TextLink('And ${num0(list.length - shown.length)} more people', color: c.sub, onTap: () => setState(() => _everyone = true))),
        ],
      ]),
    );
  }

  Widget _albums(BuildContext context, EventDetail e) => _part(
    'Albums',
    sub: 'Handy for a wedding. Trips are already split by day.',
    Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        for (final f in e.folders) Pill(f.name, count: f.count > 0 ? num0(f.count) : null, trailingIcon: Ic.x, onTap: () => _dropAlbum(f), semantics: 'Remove the album ${f.name}'),
        Pill('New album', icon: Ic.plus, dashed: true, onTap: _newAlbum),
      ],
    ),
  );

  Widget _storage(BuildContext context, EventDetail e) {
    final c = context.ds, name = providerNames[e.storageProvider], none = e.storagePending || name == null;
    return _part(
      'Where photos are kept',
      LineCard([
        Line(
          lead: Disc(Ic.cloud, fill: none || !e.storageConnected ? c.soft : null, ink: none || !e.storageConnected ? c.sub : null),
          title: none
              ? 'Not picked yet'
              : e.storageConnected
              ? name
              : '$name is disconnected',
          sub: none || !e.storageConnected
              ? (e.isOwner ? 'Nobody can add photos until you ${none ? 'pick a place' : 'connect it again'}' : 'Only ${e.ownerFirst} can pick a place')
              : 'Folder: ${e.storageFolderName ?? 'InFrame'}',
          minHeight: 66,
          trail: e.isOwner ? DsIcon(Ic.next, size: 18, color: c.sub) : null,
          onTap: e.isOwner ? _store : null,
        ),
      ]),
    );
  }
}

class _MemberLine extends StatelessWidget {
  const _MemberLine(this.m, {this.self, this.onTap});
  final Member m;
  final Person? self;

  /// Null: their role can't be changed by you.
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, n = m.addedCount, role = roleLabels[m.role] ?? m.role;
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 58),
      child: Row(
        children: [
          Avatar(name: m.name, url: m.isYou ? self?.selfieUrl : null, cacheKey: self?.selfieCacheKey, size: 42),
          const SizedBox(width: 12),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(m.isYou ? '${firstName(m.name)}, you' : m.name, style: c.t(14.5, w: FontWeight.w700)),
                  if (n != null) Text(n > 0 ? 'Added ${num0(n)}' : 'No photos added yet', style: c.subText),
                  if (m.email != null) Text(m.email!, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.subText),
                ],
              ),
            ),
          ),
          const SizedBox(width: 10),
          if (onTap != null) Pill(role, trailingIcon: Ic.down, onTap: onTap, semantics: 'Change what ${m.name} can do') else Text(role, style: c.t(13, w: FontWeight.w700, color: c.sub)),
        ],
      ),
    );
  }
}

/// Changing what kind of event it is and when. Pops with the fields to PATCH.
class _WhenSheet extends StatefulWidget {
  const _WhenSheet({required this.event});
  final EventDetail event;

  @override
  State<_WhenSheet> createState() => _WhenSheetState();
}

class _WhenSheetState extends State<_WhenSheet> {
  late String _kind = widget.event.kind;
  late DateTime? _from = dayOf(widget.event.startsOn) ?? dayOf(widget.event.endsOn);
  late DateTime? _to = dayOf(widget.event.endsOn) ?? _from;

  @override
  Widget build(BuildContext context) => SheetBody([
    Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [for (final (id, label) in eventKinds) Pill(label, icon: kindIcon(id), on: _kind == id, onTap: () => setState(() => _kind = id))],
    ),
    Text(RangeCalendar.hint(_from, _to), style: context.ds.subText),
    RangeCalendar(
      from: _from,
      to: _to,
      onChanged: (a, b) => setState(() {
        _from = a;
        _to = b;
      }),
    ),
    if (_from != null)
      Align(
        alignment: Alignment.centerLeft,
        child: TextLink(
          'Clear the dates',
          onTap: () => setState(() {
            _from = null;
            _to = null;
          }),
        ),
      ),
    Btn('Save', onTap: () {
      final a = _from, b = _to ?? a;
      Navigator.pop(context, {'kind': _kind, 'startsOn': a == null ? null : isoDay(a), 'endsOn': b == null ? null : isoDay(b)});
    }),
  ]);
}
