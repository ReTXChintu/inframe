import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../state/deep_links.dart';
import '../state/nav.dart';
import '../state/push.dart';
import '../state/session.dart';
import '../theme.dart';
import '../uploads/upload_queue.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';
import '../widgets/update_banner.dart';
import '../widgets/upload_pill.dart';
import 'add_photos.dart';
import 'event_screen.dart';
import 'events_screen.dart';
import 'me_screen.dart';
import 'people_screen.dart';
import 'selfie_flow.dart';
import 'you_screen.dart';

/// The four tabs, with adding photos in the middle of them.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  /// Tabs opened so far: the others wait until someone goes there.
  final _open = {homeTab.value};

  @override
  void initState() {
    super.initState();
    homeTab.addListener(_moved);
    uploads.onSettled = _uploaded;
    WidgetsBinding.instance.addPostFrameCallback((_) => _arrived());
  }

  @override
  void dispose() {
    homeTab.removeListener(_moved);
    if (uploads.onSettled == _uploaded) uploads.onSettled = null;
    DeepLinks.instance.detach();
    super.dispose();
  }

  Future<void> _arrived() async {
    final session = context.read<Session?>();
    final faceless = session != null && session.takeGreeting() && !DeepLinks.instance.waiting && session.me?.self?.hasSelfie == false;
    // Signed in: an event link that arrived before now opens.
    DeepLinks.instance.attach();
    // New here, and not on the way to an event: one selfie is all it takes to find them.
    if (faceless) await openSelfie(context, first: true);
    // And this phone gets the account's notifications.
    unawaited(Push.instance.register());
    if (mounted) await _lookForUpdate();
  }

  void _moved() => setState(() => _open.add(homeTab.value));

  Future<void> _lookForUpdate() async {
    await appUpdate.check();
    final newer = appUpdate.newer;
    if (newer != null && mounted) say(context, 'InFrame $newer is ready', undo: appUpdate.download, undoLabel: 'Install');
  }

  /// Everything added together has landed, while they were doing something else in the app.
  void _uploaded(List<UploadEntry> batch) {
    final overlay = appNavigatorKey.currentState?.overlay;
    if (overlay == null || AddPhotosScreen.showing || batch.isEmpty) return;
    final done = batch.where((e) => e.stage == UploadStage.done).length;
    final failed = batch.where((e) => e.stage == UploadStage.failed && e.trouble != UploadTrouble.tooBig).toList();
    ring(
      overlay,
      icon: failed.isEmpty ? Ic.check : Ic.alert,
      title: failed.isEmpty ? (done == 1 ? 'It is in' : 'All ${num0(done)} are in') : "${num0(done)} ${done == 1 ? 'is' : 'are'} in, ${num0(failed.length)} didn't go",
      text: failed.isEmpty ? rollLine(done) : 'Tap to try ${failed.length == 1 ? 'it' : 'them'} again',
      onTap: () => failed.isEmpty
          ? appNavigatorKey.currentState?.push(MaterialPageRoute(builder: (_) => EventScreen(eventId: batch.first.eventId, view: 'uploads')))
          : appNavigatorKey.currentState?.push(upRoute(AddPhotosScreen(eventId: batch.first.eventId))),
    );
  }

  static const _pages = {HomeTab.events: EventsScreen(), HomeTab.you: YouScreen(), HomeTab.people: PeopleScreen(), HomeTab.me: MeScreen()};

  @override
  Widget build(BuildContext context) {
    final c = context.ds, tab = homeTab.value;
    return PopScope(
      canPop: tab == HomeTab.events,
      onPopInvokedWithResult: (done, _) => done ? null : homeTab.value = HomeTab.events,
      child: AnnotatedRegion<SystemUiOverlayStyle>(
        value: Ds.bars(c),
        child: Scaffold(
          body: ToastArea(
            lift: 92,
            child: Stack(
              children: [
                SafeArea(
                  bottom: false,
                  child: IndexedStack(
                    index: tab.index,
                    sizing: StackFit.expand,
                    children: [for (final t in HomeTab.values) TickerMode(enabled: t == tab, child: _open.contains(t) ? _pages[t]! : const SizedBox())],
                  ),
                ),
                const Positioned(left: 12, right: 12, bottom: 8, child: UploadPill()),
              ],
            ),
          ),
          bottomNavigationBar: _Tabs(tab: tab),
        ),
      ),
    );
  }
}

class _Tabs extends StatelessWidget {
  const _Tabs({required this.tab});
  final HomeTab tab;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.2,
      child: Container(
        decoration: BoxDecoration(
          color: c.card,
          border: Border(top: BorderSide(color: c.line)),
        ),
        padding: EdgeInsets.fromLTRB(6, 5, 6, 8 + MediaQuery.viewPaddingOf(context).bottom),
        child: Semantics(
          container: true,
          explicitChildNodes: true,
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              _tab(context, HomeTab.events, 'Events', Ic.prints),
              _tab(context, HomeTab.you, 'You', Ic.me),
              Expanded(child: _AddTab(onTap: () => goUp(context, const AddPhotosScreen()))),
              _tab(context, HomeTab.people, 'People', Ic.users),
              _tab(context, HomeTab.me, 'Me', Ic.user),
            ],
          ),
        ),
      ),
    );
  }

  Widget _tab(BuildContext context, HomeTab t, String label, String icon) {
    final c = context.ds, on = t == tab, ink = on ? c.pk : c.sub;
    return Expanded(
      child: Semantics(
        selected: on,
        child: Press(
          to: .92,
          onTap: () {
            if (!on) HapticFeedback.selectionClick();
            homeTab.value = t;
          },
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 54),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                DsIcon(icon, size: 24, color: ink),
                const SizedBox(height: 3),
                FittedBox(fit: BoxFit.scaleDown, child: Text(label, maxLines: 1, style: c.t(11.5, w: FontWeight.w700, color: ink))),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// The pink button that stands up out of the bar.
class _AddTab extends StatelessWidget {
  const _AddTab({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Press(
      to: .92,
      onTap: onTap,
      child: SizedBox(
        height: 54,
        child: Stack(
          clipBehavior: Clip.none,
          alignment: Alignment.bottomCenter,
          children: [
            Positioned(
              bottom: 24,
              child: Container(
                width: 62,
                height: 62,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: c.p,
                  border: Border.all(color: c.card, width: 5),
                  boxShadow: const [BoxShadow(color: Color(0x2E26090F), offset: Offset(0, 6), blurRadius: 16)],
                ),
                child: DsIcon(Ic.plus, size: 28, stroke: 2.6, color: c.pt),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(3, 0, 3, 4),
              child: FittedBox(fit: BoxFit.scaleDown, child: Text('Add photos', maxLines: 1, style: c.t(11.5, w: FontWeight.w700, color: c.sub))),
            ),
          ],
        ),
      ),
    );
  }
}
