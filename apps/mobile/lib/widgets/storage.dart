import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../theme.dart';
import '../util/format.dart';
import 'ds/ds.dart';

const providerNames = {'gdrive': 'Google Drive', 'mega': 'MEGA', 'memory': 'Dev memory storage'};

/// Told when Google's page has come back to the app, with how it went (`connected`, `cancelled`…).
class StorageReturn extends ChangeNotifier {
  StorageReturn._();
  static final instance = StorageReturn._();

  void back() => notifyListeners();
}

/// What to tell someone whose Google page just came back.
String driveReturnText(String how) => switch (how) {
  'connected' => 'Google Drive connected',
  'cancelled' => 'Google Drive was not connected',
  'no-refresh-token' => "Google didn't give lasting access. Remove InFrame in your Google account, then try again",
  _ => "Google Drive couldn't be connected. Try again",
};

Future<List<Connection>> loadConnections() async {
  final res = await api.get<Map<String, dynamic>>('/api/storage/connections');
  return (res['connections'] as List).map((c) => Connection(Map<String, dynamic>.from(c as Map))).toList();
}

/// The accounts someone keeps photos in. Looks again when the app comes back to the front, because
/// connecting Drive happens on Google's own page.
class Accounts extends ChangeNotifier {
  Accounts() {
    _life = AppLifecycleListener(onResume: load);
    StorageReturn.instance.addListener(load);
    load();
  }

  late final AppLifecycleListener _life;
  List<Connection>? list;
  Object? error;

  /// An account that wasn't there, or wasn't working, the last time we looked.
  Connection? fresh;
  bool _gone = false;

  bool has(String provider) => list?.any((c) => c.provider == provider) ?? false;

  Future<void> load() async {
    try {
      final now = await loadConnections();
      final before = list;
      fresh = before == null ? null : now.where((c) => !c.broken && !before.any((b) => b.id == c.id && !b.broken)).firstOrNull;
      list = now;
      error = null;
    } on ApiException catch (e) {
      error = e;
    }
    if (!_gone) notifyListeners();
  }

  @override
  void dispose() {
    _gone = true;
    _life.dispose();
    StorageReturn.instance.removeListener(load);
    super.dispose();
  }
}

/// Opens Google's own page to connect Drive. It comes back to the app through a link.
Future<void> connectDrive(BuildContext context) async {
  var opened = false;
  String? why;
  try {
    final res = await api.post<Map<String, dynamic>>('/api/storage/google/start', {'app': true});
    opened = await launchUrl(Uri.parse(res['url'] as String), mode: LaunchMode.externalApplication);
  } on ApiException catch (e) {
    why = e.message;
  } catch (_) {
    // no browser to open it in
  }
  if (!opened && context.mounted) say(context, why ?? "Couldn't open Google's page");
}

/// Where an event's photos go: one of the user's storage accounts, and a new
/// folder or an existing one. The body of `{connectionId, folder}` that
/// `POST /api/events` (as `storage`) and `PUT /api/events/:id/storage` take.
class StorageChoice {
  const StorageChoice({this.connectionId, this.existingFolder = false, this.folder = ''});
  final String? connectionId;
  final bool existingFolder;
  final String folder;

  bool get ready => connectionId != null && (!existingFolder || folder.trim().isNotEmpty);
  Map<String, dynamic> toJson() => {'connectionId': connectionId, 'folder': existingFolder ? folder.trim() : null};
}

/// Pick a storage account (or connect one) and a new or existing folder.
/// Used when creating an event and when giving one a place later.
class StoragePicker extends StatefulWidget {
  const StoragePicker({super.key, required this.newFolderName, required this.onChanged, this.start = const StorageChoice()});

  /// Shown as the folder InFrame creates: “InFrame · `newFolderName`”.
  final String newFolderName;
  final ValueChanged<StorageChoice> onChanged;
  final StorageChoice start;

  @override
  State<StoragePicker> createState() => _StoragePickerState();
}

class _StoragePickerState extends State<StoragePicker> {
  late final _accounts = Accounts()..addListener(_loaded);
  late final _folder = TextEditingController(text: widget.start.folder);
  late String? _id = widget.start.connectionId;
  late bool _existing = widget.start.existingFolder;

  @override
  void dispose() {
    _accounts.dispose();
    _folder.dispose();
    super.dispose();
  }

  void _loaded() {
    final list = _accounts.list;
    setState(() {
      if (list == null) return;
      if (_accounts.fresh != null) _id = _accounts.fresh!.id;
      if (!list.any((c) => c.id == _id && !c.broken)) _id = null;
      // One account that works is the one: it can still be tapped off.
      final fine = list.where((c) => !c.broken).toList();
      if (_id == null && fine.length == 1) _id = fine.first.id;
    });
    if (list != null) _tell();
  }

  void _tell() => widget.onChanged(StorageChoice(connectionId: _id, existingFolder: _existing, folder: _folder.text));

  void _set(VoidCallback change) {
    setState(change);
    _tell();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    final list = _accounts.list;
    if (list == null) {
      return _accounts.error == null
          ? const SheetBody([Ghost(height: 74, radius: 20), Ghost(height: 74, radius: 20)], gap: 10)
          : Note(
              lead: const DsIcon(Ic.alert),
              bold: isOffline(_accounts.error) ? 'No internet.' : "Your accounts didn't load.",
              text: 'Tap to try again.',
              onTap: _accounts.load,
            );
    }
    final picked = list.where((x) => x.id == _id).firstOrNull;
    final name = widget.newFolderName.trim();
    return SheetBody(gap: 10, [
      for (final a in list)
        AccountRow(
          name: a.providerLabel,
          sub: a.broken ? 'Needs connecting again' : a.accountLabel,
          on: a.id == _id,
          connect: a.broken ? 'Connect' : null,
          onTap: a.broken ? () => a.provider == 'mega' ? _mega() : connectDrive(context) : () => _set(() => _id = _id == a.id ? null : a.id),
        ),
      if (!_accounts.has('gdrive')) AccountRow(name: 'Google Drive', sub: 'Sign in to use it', connect: 'Connect', onTap: () => connectDrive(context)),
      if (!_accounts.has('mega')) AccountRow(name: 'MEGA', sub: 'Sign in to use it', connect: 'Connect', onTap: _mega),
      if (_accounts.has('gdrive') && _accounts.has('mega')) Align(alignment: Alignment.centerLeft, child: AnotherAccount(onMega: _mega)),
      if (picked != null) ...[
        const SizedBox(height: 2),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            Pill('Make a new folder', on: !_existing, onTap: () => _set(() => _existing = false)),
            Pill('Use one I have', on: _existing, onTap: () => _set(() => _existing = true)),
          ],
        ),
        if (_existing)
          Field(
            controller: _folder,
            type: TextInputType.url,
            onChanged: (_) => _tell(),
            label: picked.provider == 'mega' ? 'MEGA folder link or path' : 'Google Drive folder link',
            hint: 'Paste it here',
            help: 'Photos already in it are added too. Folders inside become albums.',
          )
        else
          Row(
            children: [
              DsIcon(Ic.folder, size: 20, color: c.pk),
              const SizedBox(width: 10),
              Expanded(child: Text('InFrame · ${name.isEmpty ? 'your event' : name}', style: c.t(14.5, w: FontWeight.w700))),
            ],
          ),
      ],
    ]);
  }

  Future<void> _mega() async {
    final a = await connectMega(context);
    if (a == null) return;
    _id = a.id;
    await _accounts.load();
  }
}

/// Both kinds are connected already, and someone wants a second one.
class AnotherAccount extends StatelessWidget {
  const AnotherAccount({super.key, required this.onMega});
  final VoidCallback onMega;

  @override
  Widget build(BuildContext context) => TextLink(
    'Connect another account',
    icon: Ic.plus,
    onTap: () => choose(context, title: 'Connect another account', choices: [Choice('Google Drive', Ic.cloud, () => connectDrive(context)), Choice('MEGA', Ic.cloud, onMega)]),
  );
}

/// One place photos can go. [connect] set: it needs connecting first.
class AccountRow extends StatelessWidget {
  const AccountRow({super.key, required this.name, required this.sub, this.on = false, this.connect, this.onTap});
  final String name, sub;
  final bool on;
  final String? connect;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Semantics(
      selected: on,
      child: Press(
        to: .98,
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 74),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(color: c.card, borderRadius: BorderRadius.circular(c.rad), border: Border.all(color: on ? c.p : c.line, width: 2)),
          child: Row(
            children: [
              const Disc(Ic.cloud),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(name, style: c.t(14.5, w: FontWeight.w700)),
                    Text(sub, maxLines: 2, overflow: TextOverflow.ellipsis, style: c.subText),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              if (connect != null) Text(connect!, style: c.t(13.5, w: FontWeight.w700, color: c.pk)) else if (on) Pop(child: DsIcon(Ic.check, size: 24, stroke: 3, color: c.pk)),
            ],
          ),
        ),
      ),
    );
  }
}

/// Signs in to MEGA. Returns the new connection.
Future<Connection?> connectMega(BuildContext context) => openSheet<Connection>(
  context,
  title: 'Connect MEGA',
  sub: "InFrame signs in to MEGA to save your event photos, and keeps your password encrypted. Accounts with two-step sign-in don't work yet.",
  builder: (_) => const _Mega(),
);

class _Mega extends StatefulWidget {
  const _Mega();

  @override
  State<_Mega> createState() => _MegaState();
}

class _MegaState extends State<_Mega> {
  final _email = TextEditingController(), _password = TextEditingController();
  bool _busy = false;
  String? _error;
  Map<String, String> _fields = {};

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  bool get _ready => _email.text.trim().isNotEmpty && _password.text.isNotEmpty;

  Future<void> _connect() async {
    if (!_ready) return say(context, 'Type your email and password first');
    setState(() {
      _busy = true;
      _error = null;
      _fields = {};
    });
    try {
      final res = await api.post<Map<String, dynamic>>('/api/storage/mega', {'email': _email.text.trim(), 'password': _password.text});
      if (mounted) Navigator.pop(context, Connection(Map<String, dynamic>.from(res['connection'] as Map)));
    } on ApiException catch (e) {
      if (mounted) setState(() => e.fields.isNotEmpty ? _fields = e.fields : _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => SheetBody([
    if (_error != null) Problem(_error!),
    Field(
      label: 'MEGA email',
      controller: _email,
      type: TextInputType.emailAddress,
      error: _fields['email'],
      action: TextInputAction.next,
      fillHints: const [AutofillHints.email],
      onChanged: (_) => setState(() {}),
    ),
    SecretField(label: 'MEGA password', controller: _password, error: _fields['password'], onChanged: (_) => setState(() {}), onDone: _connect),
    Btn('Connect MEGA', off: !_ready, busy: _busy, onTap: _connect),
  ]);
}

/// Something went wrong here, in the server's words.
class Problem extends StatelessWidget {
  const Problem(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Semantics(
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: c.bad, width: 1.5)),
        child: Row(
          children: [
            DsIcon(Ic.alert, size: 20, color: c.bad),
            const SizedBox(width: 10),
            Expanded(child: Text(text, style: c.t(13.5, w: FontWeight.w600, color: c.bad))),
          ],
        ),
      ),
    );
  }
}

/// Where one event's photos are kept: pick a place, or see it and move it. True when it changed.
Future<bool> openStore(BuildContext context, {required String eventId, required String eventName, EventDetail? event}) async {
  final done = await openSheet<bool>(
    context,
    title: 'Where photos are kept',
    sub: "Full-size photos go into your own account. Guests don't need one.",
    builder: (_) => StoreSheet(eventId: eventId, eventName: eventName, event: event),
  );
  return done == true;
}

class StoreSheet extends StatefulWidget {
  const StoreSheet({super.key, required this.eventId, required this.eventName, this.event});
  final String eventId, eventName;
  final EventDetail? event;

  @override
  State<StoreSheet> createState() => _StoreSheetState();
}

class _StoreSheetState extends State<StoreSheet> {
  StorageChoice _choice = const StorageChoice();
  bool _busy = false, _moving = false;
  String? _error;

  EventDetail? get _e => widget.event;

  /// It already has a folder (working or not).
  bool get _placed => _e != null && !_e!.storagePending && _e!.storageProvider != null;
  int get _photos => _e?.count('all') ?? 0;

  Future<void> _keep() async {
    if (_choice.connectionId == null) return say(context, 'Pick a place first');
    if (!_choice.ready) return say(context, 'Paste the folder link first');
    if (_placed && _photos > 0) {
      final sure = await ask(
        context,
        title: 'Move ${widget.eventName}?',
        text: 'It starts again in the new folder. ${plural(_photos, 'photo')} already here leave the album for everyone, but the files stay in ${_e!.storageFolderName ?? 'the old folder'}.',
        no: 'Keep it as it is',
        yes: 'Move it',
      );
      if (!sure || !mounted) return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await api.put<dynamic>('/api/events/${widget.eventId}/storage', _choice.toJson());
      if (!mounted) return;
      say(context, '${widget.eventName} can take photos now');
      Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _sync() async {
    setState(() => _busy = true);
    try {
      await api.post<dynamic>('/api/events/${widget.eventId}/sync');
      if (mounted) say(context, "Looking in the folder. New photos appear as they're read");
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final e = _e;
    if (_placed && !_moving) {
      final ok = e!.storageConnected, url = e.storage['folderUrl'], account = e.storage['accountLabel'];
      return SheetBody([
        AccountRow(
          name: providerNames[e.storageProvider] ?? 'Your storage',
          sub: ok ? (account is String && account.isNotEmpty ? account : 'Connected') : 'Disconnected. New photos are paused',
          on: ok,
          connect: ok ? null : 'Connect',
          onTap: ok
              ? null
              : () async {
                  if (e.storageProvider == 'mega') {
                    final a = await connectMega(context);
                    if (a != null && context.mounted) Navigator.pop(context, true);
                  } else {
                    await connectDrive(context);
                  }
                },
        ),
        LineCard([
          Line(
            lead: const DsIcon(Ic.folder),
            title: e.storageFolderName ?? 'Folder',
            sub: url is String ? 'Open it' : 'The folder photos go to',
            onTap: url is String ? () => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication) : null,
          ),
          if (ok) Line(lead: const DsIcon(Ic.again), title: 'Look for new photos in it', sub: 'For photos someone put straight into the folder', onTap: _busy ? null : _sync),
        ]),
        Btn('Move to another place', kind: BtnKind.soft, onTap: () => setState(() => _moving = true)),
      ]);
    }
    return SheetBody([
      if (_error != null) Problem(_error!),
      StoragePicker(newFolderName: widget.eventName, onChanged: (c) => setState(() => _choice = c)),
      Btn('Keep photos here', off: !_choice.ready, busy: _busy, onTap: _keep),
    ]);
  }
}
