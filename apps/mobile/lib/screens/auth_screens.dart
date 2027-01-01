import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../api/api.dart';
import '../auth/identity.dart';
import '../config.dart';
import '../state/session.dart';
import '../theme.dart';
import '../widgets/ds/ds.dart';
import '../widgets/storage.dart';

/// The way in. One button: sign in at the identity server shared by InFrame, SpendLog and Trippin.
/// A first sign-in creates the InFrame account.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  bool _busy = false;
  String? _error;

  Future<void> _signIn() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await context.read<Session>().signIn();
    } on IdentityException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _server() async {
    final to = await askText(
      context,
      title: 'Use another server',
      label: 'Server address',
      value: api.baseUrl,
      hint: 'photos.yourhome.example',
      help: 'For people who run InFrame themselves.',
      empty: 'Type an address first',
      max: 200,
      type: TextInputType.url,
      caps: TextCapitalization.none,
    );
    if (to == null) return;
    await api.setServer(to);
    if (!mounted) return;
    setState(() => _error = null);
    say(context, 'Using ${Uri.tryParse(api.baseUrl)?.host ?? api.baseUrl}');
  }

  static const _prints = [Spot(-22, 12, 156, 180, -9), Spot(116, -14, 160, 184, 4), Spot(254, 26, 156, 180, 10), Spot(14, 176, 160, 184, 6), Spot(214, 186, 160, 184, -6)];

  Widget _table(BuildContext context) => OverflowBox(
    alignment: Alignment.topCenter,
    maxHeight: double.infinity,
    child: PrintTable(
      width: 390,
      height: 380,
      grow: 2,
      children: [
        for (final (i, s) in _prints.indexed)
          Positioned(
            left: s.x,
            top: s.y,
            child: DropIn(
              delay: Duration(milliseconds: i * 110),
              child: Print(
                width: s.w,
                height: s.h,
                turn: s.turn,
                child: SizedBox.expand(child: Develop(delay: Duration(milliseconds: 300 + 260 * i), child: ArtPicture(null, seed: i))),
              ),
            ),
          ),
      ],
    ),
  );

  Widget _words(BuildContext context) {
    final c = context.ds, host = Uri.tryParse(api.baseUrl)?.host ?? api.baseUrl;
    Widget line(String icon, String text) => Row(
      children: [
        DsIcon(icon, size: 20, color: c.pk),
        const SizedBox(width: 10),
        Expanded(child: Text(text, style: c.t(14.5))),
      ],
    );
    return SheetBody([
      Row(
        children: [
          const LogoMark(size: 40),
          const SizedBox(width: 10),
          Expanded(child: Text('InFrame', style: c.h(23))),
        ],
      ),
      const Heading("Everyone's photos. Yours, found for you.", size: 32),
      SheetBody(gap: 7, [
        line(Ic.prints, 'One album for the whole group'),
        line(Ic.lock, 'Your selfie is never shown to others'),
        line(Ic.cloud, 'Full-size photos stay in your own Drive or MEGA'),
      ]),
      if (_error != null) Problem(_error!),
      Btn('Sign in', tall: true, busy: _busy, onTap: _signIn),
      Text('New here? Signing in makes your account. One account for InFrame, SpendLog and Trippin.', textAlign: TextAlign.center, style: c.subText),
      Center(
        child: Transform.translate(
          offset: const Offset(0, -6),
          child: TextLink(api.baseUrl == defaultServerUrl ? 'Use another server' : 'Server: $host', size: 13, onTap: _server, semantics: 'Use another server'),
        ),
      ),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.ds, q = MediaQuery.of(context);
    final wide = q.size.width >= 700 && q.size.width > q.size.height;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: Ds.bars(c),
      child: ToastArea(
        lift: 24,
        child: Scaffold(
          backgroundColor: c.hero,
          body: wide
              ? Row(
                  children: [
                    Expanded(child: ClipRect(child: Padding(padding: EdgeInsets.only(top: q.viewPadding.top + 20), child: _table(context)))),
                    Expanded(
                      child: ColoredBox(
                        color: c.bg,
                        child: SafeArea(
                          left: false,
                          child: Center(child: SingleChildScrollView(padding: const EdgeInsets.all(32), child: _words(context))),
                        ),
                      ),
                    ),
                  ],
                )
              : Stack(
                  children: [
                    Positioned(top: q.viewPadding.top, left: 0, right: 0, height: q.size.height * .6, child: _table(context)),
                    // Words first: with big text the sheet grows over the prints, then scrolls.
                    Positioned(
                      left: 0,
                      right: 0,
                      bottom: 0,
                      child: ConstrainedBox(
                        constraints: BoxConstraints(maxHeight: q.size.height - q.viewPadding.top - 40),
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            color: c.bg,
                            borderRadius: const BorderRadius.vertical(top: Radius.circular(30)),
                          ),
                          child: SingleChildScrollView(padding: EdgeInsets.fromLTRB(20, 22, 20, 14 + q.viewPadding.bottom), child: _words(context)),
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
