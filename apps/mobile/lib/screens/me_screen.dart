import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../config.dart';
import '../state/loaded.dart';
import '../state/prefs.dart';
import '../state/session.dart';
import '../theme.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';
import '../widgets/storage.dart';
import '../widgets/update_banner.dart';
import 'notifications_screen.dart';

/// You: your name, how the app looks, where your photos go, and the way out.
class MeScreen extends StatefulWidget {
  const MeScreen({super.key});

  @override
  State<MeScreen> createState() => _MeScreenState();
}

class _MeScreenState extends State<MeScreen> {
  final _accounts = Accounts();
  late final _notices = Loaded<NoticePrefs>(keepAs: 'notices', fetch: () => api.get<Map<String, dynamic>>('/api/me/notifications'), parse: NoticePrefs.new)..load();

  @override
  void dispose() {
    _accounts.dispose();
    _notices.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    await Future.wait([context.read<Session>().reloadMe(), _accounts.load(), _notices.load()]);
  }

  Future<void> _rename(User u) async {
    final name = await askText(context, title: 'Your name', label: 'Your name', value: u.name, caps: TextCapitalization.words, help: 'This is what others see next to your photos.');
    if (name == null || name == u.name || !mounted) return;
    try {
      await api.patch<dynamic>('/api/me', {'name': name});
      if (!mounted) return;
      await context.read<Session>().reloadMe();
      if (mounted) say(context, 'Name changed');
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    }
  }

  Future<void> _disconnect(Connection a) async {
    final sure = await ask(
      context,
      title: 'Disconnect ${a.providerLabel}?',
      text: a.eventCount > 0
          ? '${plural(a.eventCount, 'event')} will stop taking new photos until you connect it again. Photos already there stay.'
          : 'InFrame forgets this account. Photos already there stay.',
      no: 'Keep it',
      yes: 'Disconnect',
    );
    if (!sure) return;
    try {
      await api.delete<dynamic>('/api/storage/connections/${a.id}');
      if (mounted) say(context, '${a.providerLabel} disconnected');
      await _accounts.load();
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    }
  }

  Future<void> _mega() async {
    if (await connectMega(context) == null) return;
    await _accounts.load();
    if (mounted) say(context, 'MEGA connected');
  }

  Future<void> _update() async {
    if (appUpdate.newer != null) {
      if (!await appUpdate.download() && mounted) say(context, "Couldn't open the download");
      return;
    }
    final answered = await appUpdate.check();
    if (!mounted) return;
    say(
      context,
      !answered
          ? "Couldn't look for a new version. Check your connection"
          : appUpdate.newer != null
          ? 'Version ${appUpdate.newer} is ready. Tap again to install'
          : "You're on the latest version",
    );
  }

  Future<void> _account() async {
    var opened = false;
    if (oidcIssuer.isNotEmpty) {
      try {
        opened = await launchUrl(Uri.parse('${oidcIssuer.replaceAll(RegExp(r'/+$'), '')}/account'), mode: LaunchMode.externalApplication);
      } catch (_) {
        // no browser
      }
    }
    if (!opened && mounted) say(context, "Couldn't open your sign-in page");
  }

  void _server() => openSheet<void>(
    context,
    title: 'Server',
    builder: (context) => SheetBody([
      Text('You are signed in to', style: context.ds.t(14, color: context.ds.sub)),
      SelectableText(api.baseUrl, style: context.ds.t(16, w: FontWeight.w700)),
      const Note(text: 'To use another server, sign out first. You can choose one on the sign-in page.'),
    ]),
  );

  Future<void> _signOut() async {
    final session = context.read<Session>();
    if (await ask(context, title: 'Sign out?', text: 'This phone stops getting notifications. Your events and photos stay as they are.', no: 'Stay', yes: 'Sign out', danger: false)) await session.signOut();
  }

  Future<void> _deleteAccount() async {
    final session = context.read<Session>();
    final sure = await ask(
      context,
      title: 'Delete your account?',
      text:
          'Your selfie, your family and your connected storage go, and so do the events you own, for everyone in them. '
          'Photo files in your Drive or MEGA stay where they are. Your sign-in stays too, for SpendLog and Trippin.',
      no: 'Keep it',
      yes: 'Delete',
      typeToConfirm: true,
    );
    if (!sure) return;
    try {
      await api.delete<dynamic>('/api/me', {'confirm': 'DELETE'});
      await session.signOut();
    } on ApiException catch (e) {
      if (mounted) say(context, e.fields['confirm'] ?? e.message);
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([_accounts, _notices, prefs, appUpdate]),
    builder: (context, _) {
      final me = context.watch<Session>().me, wide = MediaQuery.sizeOf(context).width >= 760;
      final looks = _part('How it looks', const LookPicker());
      final storage = _part('Where your photos are kept', _storage(context));
      final rest = [
        if (me?.user.isAdmin ?? false)
          const Note(lead: DsIcon(Ic.gear), bold: "You're the super admin.", text: 'Server settings (face model, Google Drive, email) are on the website.'),
        _rows(context),
        Row(
          children: [
            Expanded(child: Btn('Sign out', icon: Ic.out, kind: BtnKind.soft, onTap: _signOut)),
            const SizedBox(width: 10),
            Expanded(child: Btn('Delete account', kind: BtnKind.soft, color: context.ds.bad, onTap: _deleteAccount)),
          ],
        ),
      ];
      return PageScroll(
        gap: 24,
        onRefresh: _load,
        children: [
          _who(context, me),
          if (wide)
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(child: SheetBody([looks, storage], gap: 24)),
                const SizedBox(width: 26),
                Expanded(child: SheetBody(rest, gap: 24)),
              ],
            )
          else ...[looks, storage, ...rest],
        ],
      );
    },
  );

  Widget _part(String title, Widget child) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [Heading(title, size: 20), const SizedBox(height: 10), child],
  );

  Widget _who(BuildContext context, Me? me) {
    final c = context.ds;
    if (me == null) return const Padding(padding: EdgeInsets.only(top: 6), child: Row(children: [Ghost(width: 72, height: 72, radius: 99), SizedBox(width: 14), Ghost(width: 160, height: 28)]));
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Row(
        children: [
          Avatar(name: me.user.name, url: me.self?.selfieUrl, cacheKey: me.self?.selfieCacheKey, size: 72),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Semantics(header: true, child: Text(me.user.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: c.h(27))),
                Text(me.user.email, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.subText),
              ],
            ),
          ),
          const SizedBox(width: 8),
          IconBtn(Ic.edit, label: 'Change your name', fill: c.soft, size: 20, onTap: () => _rename(me.user)),
        ],
      ),
    );
  }

  Widget _storage(BuildContext context) {
    final c = context.ds, list = _accounts.list;
    Widget disc(bool on) => Disc(Ic.cloud, fill: on ? c.a : c.soft, ink: on ? c.at : c.sub);
    return LineCard([
      if (list == null && _accounts.error == null)
        const Padding(padding: EdgeInsets.symmetric(vertical: 14), child: Row(children: [Ghost(width: 44, height: 44, radius: 99), SizedBox(width: 12), Ghost(width: 150)]))
      else if (list == null)
        Line(
          lead: DsIcon(isOffline(_accounts.error) ? Ic.wifi : Ic.alert),
          title: isOffline(_accounts.error) ? 'No internet' : "Your accounts didn't load",
          sub: 'Tap to try again',
          onTap: _accounts.load,
        )
      else ...[
        for (final a in list)
          Line(
            lead: disc(!a.broken),
            title: a.providerLabel,
            sub: a.accountLabel,
            sub2: a.broken
                ? (a.lastError ?? 'Needs connecting again')
                : a.eventCount > 0
                ? 'Keeps ${plural(a.eventCount, 'event')}'
                : 'Nothing kept here yet',
            trail: a.broken
                ? Btn('Connect', small: true, onTap: () => a.provider == 'mega' ? _mega() : connectDrive(context))
                : TextLink('Disconnect', onTap: () => _disconnect(a), semantics: 'Disconnect ${a.providerLabel}'),
          ),
        if (!_accounts.has('gdrive'))
          Line(lead: disc(false), title: 'Google Drive', sub: 'Not connected', trail: Btn('Connect', small: true, onTap: () => connectDrive(context))),
        if (!_accounts.has('mega')) Line(lead: disc(false), title: 'MEGA', sub: 'Not connected', trail: Btn('Connect', small: true, onTap: _mega)),
        if (_accounts.has('gdrive') && _accounts.has('mega')) Align(alignment: Alignment.centerLeft, child: AnotherAccount(onMega: _mega)),
      ],
      Line(
        lead: Disc(Ic.wifi, fill: c.soft, ink: c.sub),
        title: 'Add on Wi-Fi only',
        sub: prefs.wifiOnly ? 'Photos wait until you are on Wi-Fi' : 'Uses mobile data too',
        on: prefs.wifiOnly,
        onTap: () => prefs.setWifiOnly(!prefs.wifiOnly),
      ),
    ]);
  }

  Widget _rows(BuildContext context) {
    final c = context.ds, n = _notices.data, v = appUpdate.version, newer = appUpdate.newer;
    final on = n?.kinds.values.where((x) => x).length ?? 0;
    final next = DsIcon(Ic.next, size: 18, color: c.sub);
    return LineCard([
      Line(
        lead: const DsIcon(Ic.bell),
        title: 'Notifications',
        sub: n == null
            ? 'What to tell you about, and when'
            : on == 0
            ? 'All off'
            : '$on of ${n.kinds.length} are on',
        trail: next,
        onTap: () => go(context, NotificationsScreen(prefs: _notices)),
      ),
      Line(
        lead: const DsIcon(Ic.phone),
        title: 'App update',
        sub: appUpdate.looking
            ? 'Looking for a new version'
            : newer != null
            ? 'Version $newer is ready to install'
            : v.isEmpty
            ? 'Look for a new version'
            : 'You have version $v',
        trail: Row(mainAxisSize: MainAxisSize.min, children: [if (newer != null) ...[const Tag('New'), const SizedBox(width: 8)], next]),
        onTap: appUpdate.looking ? null : _update,
      ),
      Line(lead: const DsIcon(Ic.user), title: 'Your account', sub: 'The same sign-in as SpendLog and Trippin', trail: next, onTap: _account),
      Line(lead: const DsIcon(Ic.server), title: 'Server', sub: Uri.tryParse(api.baseUrl)?.host ?? api.baseUrl, trail: next, onTap: _server),
    ]);
  }
}

/// Three little phones, one in each look. The whole app changes with a tap.
class LookPicker extends StatelessWidget {
  const LookPicker({super.key});

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: prefs,
    builder: (context, _) => Row(
      children: [
        for (final (i, l) in DsLook.values.indexed) ...[if (i > 0) const SizedBox(width: 10), Expanded(child: _LookCard(l, on: prefs.look == l))],
      ],
    ),
  );
}

class _LookCard extends StatelessWidget {
  const _LookCard(this.look, {required this.on});
  final DsLook look;
  final bool on;

  @override
  Widget build(BuildContext context) {
    final l = DsColors.ofLook(look), c = context.ds;
    Widget bar(Color color, double part) => Expanded(flex: (part * 100).round(), child: Container(height: 18, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(7))));
    Widget print(double turn, Widget child, Color fill) => Transform.rotate(
      angle: turn * .01745,
      child: Container(width: 30, height: 36, decoration: BoxDecoration(color: fill, borderRadius: BorderRadius.circular(3), border: Border.all(color: Colors.white, width: 3)), child: child),
    );
    return Semantics(
      selected: on,
      child: Press(
        label: '${look.label} look',
        onTap: () => prefs.setLook(look),
        child: Column(
          children: [
            AnimatedContainer(
              duration: stillness(context) ? Duration.zero : const Duration(milliseconds: 200),
              height: 108,
              decoration: BoxDecoration(
                color: l.bg,
                borderRadius: BorderRadius.circular(18),
                boxShadow: [BoxShadow(color: on ? c.pk : c.line, spreadRadius: on ? 3 : 1)],
              ),
              padding: const EdgeInsets.fromLTRB(9, 9, 9, 11),
              child: Column(
                children: [
                  Container(
                    height: 58,
                    decoration: BoxDecoration(color: l.hero, borderRadius: BorderRadius.circular(12)),
                    child: Stack(
                      children: [
                        Positioned(left: 15, top: 9, child: print(-8, const SizedBox(), Colors.white)),
                        Positioned(left: 41, top: 7, child: print(6, const SizedBox(), l.a)),
                      ],
                    ),
                  ),
                  const Spacer(),
                  Row(children: [bar(l.p, .46), const Spacer(flex: 18), bar(l.a, .36)]),
                ],
              ),
            ),
            const SizedBox(height: 7),
            Text(look.label, style: c.t(13.5, w: FontWeight.w700)),
          ],
        ),
      ),
    );
  }
}
