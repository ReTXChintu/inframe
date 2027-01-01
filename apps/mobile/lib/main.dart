import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import 'screens/auth_screens.dart';
import 'screens/home.dart';
import 'state/deep_links.dart';
import 'state/prefs.dart';
import 'state/push.dart';
import 'state/session.dart';
import 'theme.dart';
import 'uploads/upload_queue.dart';
import 'widgets/ds/ds.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  // The fonts ship in the app under the SIL Open Font License; list them on the licences page.
  LicenseRegistry.addLicense(() async* {
    for (final (name, file) in const [('Baloo 2', 'Baloo2'), ('Sora', 'Sora'), ('Plus Jakarta Sans', 'PlusJakartaSans')]) {
      yield LicenseEntryWithLineBreaks([name], await rootBundle.loadString('assets/fonts/OFL-$file.txt'));
    }
  });
  // The look first, so the app never flashes in another one.
  await prefs.load();
  // Background uploads: reattach to anything still running from before the app was closed.
  uploads.init().catchError((Object e) => debugPrint('uploads: init failed: $e'));
  // Event links (from Trippin, the website, notifications): opened once signed in.
  DeepLinks.instance.start();
  // Push notifications: Firebase set up early so a tap that launched the app is seen.
  Push.instance.start();
  runApp(ChangeNotifierProvider(create: (_) => Session()..start(), child: const InFrameApp()));
}

class InFrameApp extends StatelessWidget {
  const InFrameApp({super.key});

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: prefs,
    builder: (_, _) => MaterialApp(
      navigatorKey: appNavigatorKey,
      title: 'InFrame',
      debugShowCheckedModeBanner: false,
      theme: themeFor(prefs.look),
      themeAnimationDuration: const Duration(milliseconds: 260),
      home: const _Gate(),
    ),
  );
}

/// Splash → sign-in → app, driven by the session.
class _Gate extends StatelessWidget {
  const _Gate();

  @override
  Widget build(BuildContext context) {
    final status = context.watch<Session>().status;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: Ds.bars(context.ds),
      child: AnimatedSwitcher(
        duration: stillness(context) ? Duration.zero : const Duration(milliseconds: 250),
        child: switch (status) {
          SessionStatus.loading => const Scaffold(key: ValueKey('splash'), body: Center(child: LogoMark(size: 84))),
          SessionStatus.signedOut => const LoginScreen(key: ValueKey('login')),
          SessionStatus.signedIn => const HomeScreen(key: ValueKey('home')),
        },
      ),
    );
  }
}
