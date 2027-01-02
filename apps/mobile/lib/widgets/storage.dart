import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../theme.dart';
import 'ds/ds.dart';

/// Told when Google's page has come back to the app.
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

/// Why nothing new can be added to any event right now.
String pausedLine(String? why) => switch (why) {
  'setup' => 'Whoever runs this InFrame still has to connect a place to keep photos.',
  'broken' => "InFrame can't reach the place it keeps them. Whoever runs it has been told.",
  _ => "There's no room left. Whoever runs this InFrame has been told.",
};

/// Opens Google's own page to connect a Drive. It comes back to the app through a link.
Future<void> connectDrive(BuildContext context) async {
  var opened = false;
  String? why;
  try {
    final res = await api.post<Map<String, dynamic>>('/api/admin/storage/google/start', {'app': true});
    opened = await launchUrl(Uri.parse(res['url'] as String), mode: LaunchMode.externalApplication);
  } on ApiException catch (e) {
    why = e.message;
  } catch (_) {
    // no browser to open it in
  }
  if (!opened && context.mounted) say(context, why ?? "Couldn't open Google's page");
}

/// Signs in to a MEGA account, or renews the sign-in of one on the list ([email]). Returns the list as it is now.
Future<StorageOverview?> connectMega(BuildContext context, {String? email}) => openSheet<StorageOverview>(
  context,
  title: email == null ? 'Connect MEGA' : 'Sign in to MEGA again',
  sub: "InFrame signs in to MEGA to save everyone's photos there, and keeps the password encrypted. Accounts with two-step sign-in don't work.",
  builder: (_) => _Mega(email: email),
);

class _Mega extends StatefulWidget {
  const _Mega({this.email});
  final String? email;

  @override
  State<_Mega> createState() => _MegaState();
}

class _MegaState extends State<_Mega> {
  late final _email = TextEditingController(text: widget.email);
  final _password = TextEditingController();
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
    if (!_ready) return say(context, 'Type the email and password first');
    setState(() {
      _busy = true;
      _error = null;
      _fields = {};
    });
    try {
      final res = await api.post<Map<String, dynamic>>('/api/admin/storage/mega', {'email': _email.text.trim(), 'password': _password.text});
      if (mounted) Navigator.pop(context, StorageOverview(res));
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
    Btn(widget.email == null ? 'Connect MEGA' : 'Sign in', off: !_ready, busy: _busy, onTap: _connect),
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

/// How full something is, from 0 to 1.
class FillBar extends StatelessWidget {
  const FillBar(this.part, {super.key, this.color, this.track, this.height = 6});
  final double part, height;
  final Color? color, track;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, p = part.clamp(0.0, 1.0).toDouble();
    return Semantics(
      label: '${(p * 100).round()}% full',
      child: ClipRRect(
        borderRadius: BorderRadius.circular(9),
        child: Container(
          height: height,
          color: track ?? c.soft,
          alignment: Alignment.centerLeft,
          child: FractionallySizedBox(
            widthFactor: p,
            child: Container(decoration: BoxDecoration(color: p >= .9 && color == null ? c.bad : color ?? c.p, borderRadius: BorderRadius.circular(9))),
          ),
        ),
      ),
    );
  }
}
