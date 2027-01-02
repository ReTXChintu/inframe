import 'package:flutter/material.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../state/loaded.dart';
import '../theme.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';
import '../widgets/storage.dart';

const _gb = 1024 * 1024 * 1024;

String _size(int bytes) => bytes > 0 ? formatBytes(bytes) : '0 GB';
String _inGb(int bytes) {
  final n = bytes / _gb;
  return n == n.roundToDouble() ? '${n.round()}' : n.toStringAsFixed(1);
}

/// What's typed as GB, in bytes; null when it isn't a usable number.
int? _fromGb(String text) {
  final n = double.tryParse(text.trim().replaceAll(',', '.'));
  return n == null || n < 1 || n > 1024 * 1024 ? null : (n * _gb).round();
}

const _states = {'filling': 'Filling now', 'waiting': 'Waiting its turn', 'full': 'Full', 'broken': 'Sign in again'};

/// The order after moving [id] one step among the accounts that can still move; the others don't
/// budge. Null when it can't go that way.
List<String>? moved(List<StorageAccount> accounts, String id, int step) {
  final free = [for (final (i, a) in accounts.indexed) if (!a.locked) i];
  final at = free.indexWhere((i) => accounts[i].id == id);
  if (at < 0 || at + step < 0 || at + step >= free.length) return null;
  final ids = [for (final a in accounts) a.id];
  final from = free[at], to = free[at + step];
  ids[from] = ids[to];
  ids[to] = id;
  return ids;
}

/// The super admin's page: the Google Drive and MEGA accounts everyone's photos go to, in the order
/// they fill up, and how much one event may hold.
class PhotoStorageScreen extends StatefulWidget {
  const PhotoStorageScreen({super.key});

  @override
  State<PhotoStorageScreen> createState() => _PhotoStorageScreenState();
}

class _PhotoStorageScreenState extends State<PhotoStorageScreen> {
  late final _all = Loaded<StorageOverview>(fetch: () => api.get<Map<String, dynamic>>('/api/admin/storage'), parse: StorageOverview.new)..load();

  /// What the last change answered: newer than what was loaded.
  StorageOverview? _now;
  late final AppLifecycleListener _life;
  bool _busy = false, _everyEvent = false;

  @override
  void initState() {
    super.initState();
    // Google's page is another app: look again when it's done.
    _life = AppLifecycleListener(onResume: _load);
    StorageReturn.instance.addListener(_load);
  }

  @override
  void dispose() {
    _life.dispose();
    StorageReturn.instance.removeListener(_load);
    _all.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    await _all.load();
    if (mounted) setState(() => _now = null);
  }

  /// Every change answers with the whole list again.
  Future<bool> _change(Future<Map<String, dynamic>> Function() call, [String? done]) async {
    if (_busy) return false;
    setState(() => _busy = true);
    try {
      final next = StorageOverview(await call());
      if (!mounted) return false;
      setState(() => _now = next);
      if (done != null) say(context, done);
      return true;
    } on ApiException catch (e) {
      if (mounted) {
        say(context, e.message);
        await _load();
      }
      return false;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _mega([String? email]) async {
    final next = await connectMega(context, email: email);
    if (next == null || !mounted) return;
    setState(() => _now = next);
    say(context, 'MEGA connected');
  }

  void _signIn(StorageAccount a) => a.provider == 'mega' ? _mega(a.label) : connectDrive(context);

  Future<int?> _askGb({required String title, required int value, String? help}) async {
    final text = await askText(context, title: title, label: 'Limit in GB', value: _inGb(value), help: help, empty: 'Type a number first', max: 9, type: const TextInputType.numberWithOptions(decimal: true));
    if (text == null) return null;
    final bytes = _fromGb(text);
    if (bytes == null && mounted) say(context, 'Type a number of GB, 1 or more');
    return bytes;
  }

  Future<void> _limitAccount(StorageAccount a) => choose(
    context,
    title: 'How much may InFrame use?',
    sub: a.label,
    choices: [
      Choice('As much as fits', Ic.cloud, () => _change(() => api.patch<Map<String, dynamic>>('/api/admin/storage/accounts/${a.id}', {'maxBytes': null}), 'Saved'), on: a.maxBytes == null),
      Choice(a.maxBytes == null ? 'Up to a limit' : 'Up to ${_size(a.maxBytes!)}', Ic.edit, () async {
        final bytes = await _askGb(title: 'Limit for InFrame', value: a.maxBytes ?? a.sizeBytes ?? 1024 * _gb, help: '1,024 GB is 1 TB. Leave yourself some of a Drive you use for other things.');
        if (bytes != null) await _change(() => api.patch<Map<String, dynamic>>('/api/admin/storage/accounts/${a.id}', {'maxBytes': bytes}), 'Saved');
      }, on: a.maxBytes != null),
    ],
  );

  Future<void> _remove(StorageAccount a) async {
    final sure = await ask(context, title: 'Take ${a.label} off the list?', text: 'InFrame forgets its sign-in. There are no photos in it.', no: 'Keep it', yes: 'Take it off');
    if (sure) await _change(() => api.delete<Map<String, dynamic>>('/api/admin/storage/accounts/${a.id}'), 'Taken off the list');
  }

  void _open(StorageAccount a) => openSheet<void>(
    context,
    title: a.label,
    sub: a.broken ? (a.error ?? "It refuses InFrame's sign-in.") : null,
    builder: (sheet) {
      Widget fact(String k, String v) => Line(title: k, minHeight: 46, trail: Text(v, style: sheet.ds.t(14, w: FontWeight.w700)));
      void then(VoidCallback run) {
        Navigator.pop(sheet);
        run();
      }

      return SheetBody([
        LineCard([
          fact(a.providerLabel, _states[a.state] ?? ''),
          fact('Kept by InFrame', a.photos > 0 ? '${plural(a.photos, 'photo')}, ${_size(a.keptBytes)}' : 'Nothing yet'),
          if (a.totalBytes != null) fact('The whole account', '${_size(a.usedBytes ?? 0)} of ${_size(a.totalBytes!)}'),
          if (a.roomBytes != null) fact('Room for more', _size(a.roomBytes!)),
        ]),
        LineCard([
          Line(
            lead: const DsIcon(Ic.edit),
            title: 'How much InFrame may use',
            sub: a.maxBytes == null ? 'As much as fits' : 'Up to ${_size(a.maxBytes!)}',
            onTap: () => then(() => _limitAccount(a)),
          ),
          Line(
            lead: const DsIcon(Ic.again),
            title: 'Check it now',
            sub: 'Signs in, and looks how full it is',
            onTap: () => then(() => _change(() => api.post<Map<String, dynamic>>('/api/admin/storage/accounts/${a.id}/check'), 'It works')),
          ),
          if (a.provider != 'memory') Line(lead: const DsIcon(Ic.user), title: 'Sign in again', onTap: () => then(() => _signIn(a))),
          if (a.photos == 0) Line(lead: DsIcon(Ic.trash, color: sheet.ds.bad), title: 'Take it off the list', color: sheet.ds.bad, onTap: () => then(() => _remove(a))),
        ]),
        if (a.photos > 0) Text("It holds photos people still look at, so it can't be taken off the list.", style: sheet.ds.subText),
      ]);
    },
  );

  Future<void> _usual(StorageOverview o) async {
    final bytes = await _askGb(title: 'Room for every event', value: o.eventMaxBytes, help: 'Unless you give an event its own limit.');
    if (bytes == null) return;
    await _change(() async {
      await api.put<dynamic>('/api/admin/settings', {'storage.eventMaxBytes': bytes});
      return api.get<Map<String, dynamic>>('/api/admin/storage');
    }, 'Saved');
  }

  Future<void> _limitEvent(StorageOverview o, EventRoom e) => choose(
    context,
    title: e.name,
    sub: '${plural(e.photos, 'photo')}, ${_size(e.bytes)}. Owned by ${e.owner}.',
    choices: [
      Choice('The usual ${_size(o.eventMaxBytes)}', Ic.cloud, () => _change(() => api.patch<Map<String, dynamic>>('/api/admin/storage/events/${e.id}', {'maxBytes': null}), 'Saved'), on: e.maxBytes == null),
      Choice(e.maxBytes == null ? 'Its own limit' : 'Its own limit, ${_size(e.maxBytes!)}', Ic.edit, () async {
        final bytes = await _askGb(title: 'Room for ${e.name}', value: e.maxBytes ?? o.eventMaxBytes, help: 'Photos already in it stay, even over the limit.');
        if (bytes != null) await _change(() => api.patch<Map<String, dynamic>>('/api/admin/storage/events/${e.id}', {'maxBytes': bytes}), 'Saved');
      }, on: e.maxBytes != null),
    ],
  );

  @override
  Widget build(BuildContext context) => SubPage(
    title: 'Photo storage',
    child: ListenableBuilder(
      listenable: _all,
      builder: (context, _) {
        final o = _now ?? _all.data;
        if (o == null) {
          return _all.error == null
              ? const PageScroll(gap: 22, children: [Ghost(height: 40, radius: 12), Ghost(height: 260, radius: 22), Ghost(height: 220, radius: 22)])
              : Trouble(offline: _all.offline, message: errorText(_all.error!), onRetry: _load, busy: _all.loading);
        }
        final accounts = _accounts(context, o), events = _events(context, o);
        return PageScroll(
          gap: 24,
          onRefresh: _load,
          children: MediaQuery.sizeOf(context).width >= 760
              ? [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(child: accounts),
                      const SizedBox(width: 26),
                      Expanded(child: events),
                    ],
                  ),
                ]
              : [accounts, events],
        );
      },
    ),
  );

  Widget _accounts(BuildContext context, StorageOverview o) {
    final c = context.ds, list = o.accounts;
    final kept = list.fold(0, (n, a) => n + a.keptBytes);
    final working = list.where((a) => !a.broken);
    final room = working.any((a) => a.roomBytes == null) ? null : working.fold(0, (n, a) => n + a.roomBytes!);
    return SheetBody(gap: 12, [
      const Heading('Where photos go', size: 21, sub: "Everyone's photos fill these from the top down. When one is full, the next takes over. Only you see them."),
      if (list.isNotEmpty) Text('${_size(kept)} of photos kept${room == null ? '.' : ', room for ${_size(room)} more.'}', style: c.t(15, w: FontWeight.w600)),
      if (o.waitingPhotos > 0) Note(lead: const DsIcon(Ic.clock), text: "${plural(o.waitingPhotos, 'photo')} on the server, waiting for room. They go in by themselves."),
      if (list.isEmpty)
        const Note(lead: DsIcon(Ic.cloud), bold: 'No account yet.', text: 'Nobody can add photos until you connect one.')
      else
        LineCard([for (final (i, a) in list.indexed) _account(context, list, i, a)]),
      Row(
        children: [
          Expanded(child: Btn('Google Drive', icon: Ic.plus, kind: list.isEmpty ? BtnKind.main : BtnKind.soft, onTap: () => o.googleEnabled ? connectDrive(context) : say(context, 'Set up Google Drive in Admin on the website first'))),
          const SizedBox(width: 10),
          Expanded(child: Btn('MEGA', icon: Ic.plus, kind: list.isEmpty ? BtnKind.main : BtnKind.soft, onTap: _mega)),
        ],
      ),
      if (list.length > 1) Text('Once an account holds photos its place is fixed. The others can still be moved around it.', style: c.subText),
    ]);
  }

  Widget _account(BuildContext context, List<StorageAccount> list, int i, StorageAccount a) {
    final c = context.ds, filling = a.state == 'filling';
    final up = moved(list, a.id, -1), down = moved(list, a.id, 1);
    Widget arrow(String icon, String label, List<String>? to) => Opacity(
      opacity: to == null ? .3 : 1,
      child: IconBtn(icon, label: label, size: 20, onTap: to == null || _busy ? null : () => _change(() => api.put<Map<String, dynamic>>('/api/admin/storage/order', {'ids': to}))),
    );
    return Press(
      to: .99,
      onTap: () => _open(a),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 12),
        child: Row(
          children: [
            Container(
              width: 32,
              height: 32,
              alignment: Alignment.center,
              decoration: BoxDecoration(shape: BoxShape.circle, color: filling ? c.p : c.soft),
              child: Text('${i + 1}', style: c.t(14, w: FontWeight.w700, color: filling ? c.pt : c.ink)),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(a.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(14.5, w: FontWeight.w700)),
                  Text('${a.providerLabel}, ${(_states[a.state] ?? '').toLowerCase()}', style: a.broken ? c.t(13, w: FontWeight.w600, color: c.bad) : c.subText),
                  if (a.fill != null) Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: FillBar(a.fill!)),
                  Text(
                    '${a.photos > 0 ? '${plural(a.photos, 'photo')}, ${_size(a.keptBytes)}' : 'Nothing in it yet'}${(a.roomBytes ?? 0) > 0 && !a.broken ? '. Room for ${_size(a.roomBytes!)}' : ''}',
                    style: c.subText,
                  ),
                  if (a.broken && a.provider != 'memory') ...[const SizedBox(height: 8), Btn('Sign in', small: true, onTap: () => _signIn(a))],
                ],
              ),
            ),
            const SizedBox(width: 4),
            if (a.locked)
              Semantics(
                label: 'Its place is fixed',
                child: SizedBox(width: 44, height: 44, child: Center(child: DsIcon(Ic.lock, size: 18, color: c.sub))),
              )
            else
              Column(children: [arrow(Ic.up, 'Move ${a.label} up', up), arrow(Ic.down, 'Move ${a.label} down', down)]),
          ],
        ),
      ),
    );
  }

  Widget _events(BuildContext context, StorageOverview o) {
    final c = context.ds, next = DsIcon(Ic.next, size: 18, color: c.sub);
    final shown = _everyEvent ? o.events : o.events.take(6).toList();
    return SheetBody(gap: 12, [
      const Heading('Room for each event', size: 21, sub: "So one event can't fill everything."),
      LineCard([
        Line(lead: const DsIcon(Ic.cloud), title: 'Every event', sub: 'Up to ${_size(o.eventMaxBytes)}', trail: next, onTap: () => _usual(o)),
        for (final e in shown)
          Press(
            to: .99,
            onTap: () => _limitEvent(o, e),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(e.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(14.5, w: FontWeight.w700)),
                        Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: FillBar(e.bytes / (e.maxBytes ?? o.eventMaxBytes))),
                        Text('${_size(e.bytes)} of ${_size(e.maxBytes ?? o.eventMaxBytes)}, by ${e.owner}', style: c.subText),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  next,
                ],
              ),
            ),
          ),
      ]),
      if (o.events.length > shown.length) Align(alignment: Alignment.centerLeft, child: TextLink('Show all ${num0(o.events.length)}', onTap: () => setState(() => _everyEvent = true))),
    ]);
  }
}
