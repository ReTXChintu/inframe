import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:provider/provider.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../state/session.dart';
import '../theme.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';

/// The code inside anything a QR or a paste might give us: a bare code, a
/// formatted XXXX-XXXX code, or a full `…/join/CODE` link.
String? extractJoinCode(String raw) {
  final fromLink = RegExp(r'/join/([A-Za-z0-9-]+)').firstMatch(raw)?.group(1);
  final cleaned = (fromLink ?? raw).toUpperCase().replaceAll(RegExp(r'[^A-Z0-9]'), '');
  return cleaned.length == 8 ? cleaned : null;
}

/// Writes a code the way hosts read it out: capitals, with the dash put in for them. A pasted link
/// becomes the code inside it.
class JoinCodeFormatter extends TextInputFormatter {
  const JoinCodeFormatter();

  @override
  TextEditingValue formatEditUpdate(TextEditingValue old, TextEditingValue now) {
    final link = now.text.contains('/join/') ? extractJoinCode(now.text) : null;
    final all = (link ?? now.text).toUpperCase().replaceAll(RegExp(r'[^A-Z0-9]'), '');
    final code = all.length > 8 ? all.substring(0, 8) : all;
    final text = code.length > 4 ? '${code.substring(0, 4)}-${code.substring(4)}' : code;
    // Where the cursor was, counted in letters of the code.
    final typed = link != null || now.selection.end < 0 ? code.length : now.text.substring(0, now.selection.end).replaceAll(RegExp(r'[^A-Za-z0-9]'), '').length.clamp(0, code.length);
    return TextEditingValue(text: text, selection: TextSelection.collapsed(offset: typed + (typed > 4 ? 1 : 0)));
  }
}

/// Scan the host's QR or type the code, see what it is, join. Pops with the event id.
class JoinScreen extends StatefulWidget {
  const JoinScreen({super.key});

  @override
  State<JoinScreen> createState() => _JoinScreenState();
}

class _JoinScreenState extends State<JoinScreen> {
  final _code = TextEditingController();
  bool _busy = false;
  String? _error;
  EventPreview? _event;
  bool _member = false;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _find([String? raw]) async {
    final code = extractJoinCode(raw ?? _code.text);
    if (code == null) return setState(() => _error = 'The code has 8 letters and numbers, like ABCD-2345.');
    FocusScope.of(context).unfocus();
    _code.text = prettyCode(code);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await api.get<Map<String, dynamic>>('/api/join/$code');
      if (!mounted) return;
      setState(() {
        _event = EventPreview(Map<String, dynamic>.from(res['event'] as Map));
        _member = res['isMember'] == true;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.status == 404 ? "That code doesn't work. Check it, or ask the host for a new one." : e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _join() async {
    final e = _event!;
    if (_member) return Navigator.pop(context, e.id);
    setState(() => _busy = true);
    try {
      final res = await api.post<Map<String, dynamic>>('/api/join/${extractJoinCode(_code.text)}');
      if (!mounted) return;
      final matched = (res['matched'] as num?)?.toInt() ?? 0, face = context.read<Session?>()?.me?.self?.hasSelfie == true;
      say(
        context,
        matched > 0
            ? "You're in. You're already in ${plural(matched, 'photo')}"
            : e.photoCount > 0 && face
            ? "You're in. We're looking for you in ${plural(e.photoCount, 'photo')}"
            : "You're in ${e.name}",
      );
      Navigator.pop(context, res['eventId'] as String);
    } on ApiException catch (e) {
      if (mounted) say(context, e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _scan() async {
    final raw = await go<String>(context, const ScannerScreen());
    if (raw != null && mounted) _find(raw);
  }

  @override
  Widget build(BuildContext context) {
    final event = _event;
    return PopScope(
      canPop: event == null,
      onPopInvokedWithResult: (done, _) => done ? null : setState(() => _event = null),
      child: SubPage(
        title: 'Join an event',
        child: LayoutBuilder(
          builder: (context, box) {
            final wide = box.maxWidth >= 760;
            final parts = event != null ? [_Found(event), _doors(event)] : [_Finder(onTap: _scan, height: wide || box.maxHeight > 600 ? 356 : 280), _type(context)];
            return PageScroll(
              key: ValueKey(event?.id),
              gap: 18,
              children: wide
                  ? [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.center,
                        children: [Expanded(child: parts[0]), const SizedBox(width: 26), Expanded(child: parts[1])],
                      ),
                    ]
                  : [for (final p in parts) Rise(child: p)],
            );
          },
        ),
      ),
    );
  }

  Widget _type(BuildContext context) {
    final c = context.ds;
    return SheetBody(gap: 18, [
      Field(
        label: 'Or type the code',
        labelSize: 21,
        controller: _code,
        hint: 'ABCD-2345',
        help: _error == null ? 'The host has it under Invite.' : null,
        error: _error,
        caps: TextCapitalization.characters,
        formatters: const [JoinCodeFormatter()],
        align: TextAlign.center,
        style: c.t(27, w: FontWeight.w800, height: 1.2).copyWith(letterSpacing: 2.7, fontFeatures: Ds.tabular),
        pad: const EdgeInsets.symmetric(horizontal: 14, vertical: 16),
        type: TextInputType.visiblePassword,
        action: TextInputAction.search,
        onChanged: (_) => setState(() => _error = null),
        onDone: _find,
      ),
      Btn('Find the event', off: extractJoinCode(_code.text) == null, busy: _busy, onTap: _find),
    ]);
  }

  Widget _doors(EventPreview e) => SheetBody(gap: 10, [
    Btn(_member ? "You're in. Open it" : 'Join and see the photos', tall: true, busy: _busy, onTap: _join),
    Btn(
      'Use another code',
      kind: BtnKind.soft,
      onTap: () => setState(() {
        _event = null;
        _code.clear();
      }),
    ),
  ]);
}

/// The dark window that opens the camera.
class _Finder extends StatelessWidget {
  const _Finder({required this.onTap, required this.height});
  final VoidCallback onTap;
  final double height;

  @override
  Widget build(BuildContext context) => Press(
    to: .98,
    onTap: onTap,
    label: "Scan the host's QR code",
    child: Container(
      height: height,
      decoration: BoxDecoration(color: const Color(0xFF150B0E), borderRadius: BorderRadius.circular(28)),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: [
          Viewfinder(size: height * .584, color: Colors.white, child: Breathe(child: DsIcon(Ic.qr, size: height * .32, stroke: 1.3, color: Colors.white.withValues(alpha: .42)))),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Text("Tap to scan the host's QR code", textAlign: TextAlign.center, style: context.ds.t(16.5, w: FontWeight.w700, color: Colors.white)),
          ),
        ],
      ),
    ),
  );
}

/// What the code opens. Its photos stay hidden until you're in, so this one is painted.
class _Found extends StatelessWidget {
  const _Found(this.e);
  final EventPreview e;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, a = dayOf(e.startsOn), b = dayOf(e.endsOn);
    final dates = a != null && (b == null || a == b) ? longDay(a) : shortDates(e.startsOn, e.endsOn);
    final counts = [plural(e.memberCount, 'person', 'people'), if (e.photoCount > 0) plural(e.photoCount, 'photo')].join(', ');
    return Container(
      constraints: const BoxConstraints(minHeight: 470),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: c.hero, borderRadius: BorderRadius.circular(28)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            height: 262,
            child: Center(
              child: PrintTable(
                width: 354,
                height: 262,
                grow: 1,
                children: [
                  for (final (i, s) in const [Spot(18, 52, 138, 160, -9), Spot(200, 42, 138, 160, 8), Spot(100, 32, 156, 186, -2)].indexed)
                    Positioned(
                      left: s.x,
                      top: s.y,
                      child: DropIn(
                        delay: Duration(milliseconds: i * 110),
                        child: Print(
                          width: s.w,
                          height: s.h,
                          turn: s.turn,
                          child: SizedBox.expand(child: Develop(delay: Duration(milliseconds: 300 + 200 * i), child: ArtPicture(i == 2 ? e.kind : null, seed: i))),
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 0, 18, 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Avatar(name: e.ownerName, size: 32),
                    const SizedBox(width: 8),
                    Expanded(child: Text('${firstName(e.ownerName)} is hosting', style: c.t(14.5, w: FontWeight.w600, color: c.ht))),
                  ],
                ),
                const SizedBox(height: 8),
                Heading(e.name, size: 38, color: c.ht),
                const SizedBox(height: 8),
                Text([if (dates != null) '$dates.', '$counts.'].join('\n'), style: c.t(14.5, color: c.ht)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// The camera, looking for a code.
class ScannerScreen extends StatefulWidget {
  const ScannerScreen({super.key});

  @override
  State<ScannerScreen> createState() => _ScannerScreenState();
}

class _ScannerScreenState extends State<ScannerScreen> {
  bool _done = false;

  void _seen(BarcodeCapture capture) {
    if (_done) return;
    for (final b in capture.barcodes) {
      final raw = b.rawValue;
      if (raw != null && extractJoinCode(raw) != null) {
        _done = true;
        HapticFeedback.mediumImpact();
        Navigator.pop(context, raw);
        return;
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.ds, side = (MediaQuery.sizeOf(context).shortestSide * .62).clamp(180.0, 340.0);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(statusBarColor: Colors.transparent, systemNavigationBarColor: Ds.booth),
      child: Scaffold(
        backgroundColor: Ds.booth,
        body: Stack(
          fit: StackFit.expand,
          children: [
            MobileScanner(
              onDetect: _seen,
              errorBuilder: (context, error) => Center(
                child: Padding(
                  padding: const EdgeInsets.all(32),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        error.errorCode == MobileScannerErrorCode.permissionDenied ? "InFrame can't use your camera" : "The camera didn't start",
                        textAlign: TextAlign.center,
                        style: c.h(26, color: Colors.white),
                      ),
                      const SizedBox(height: 10),
                      Text(
                        error.errorCode == MobileScannerErrorCode.permissionDenied ? 'Allow it in your phone settings, or go back and type the code.' : 'Go back and type the code instead.',
                        textAlign: TextAlign.center,
                        style: c.t(15, color: Ds.onDark),
                      ),
                      const SizedBox(height: 18),
                      Btn('Type the code', onTap: () => Navigator.pop(context)),
                    ],
                  ),
                ),
              ),
            ),
            IgnorePointer(
              child: Center(
                child: Viewfinder(size: side, color: Colors.white, stroke: 3, child: _Sweep(size: side)),
              ),
            ),
            SafeArea(
              child: Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.all(8),
                    child: Align(alignment: Alignment.centerLeft, child: IconBtn(Ic.x, label: 'Close the camera', glass: true, onTap: () => Navigator.pop(context))),
                  ),
                  const Spacer(),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(24, 0, 24, 40),
                    child: Text(
                      "Point it at the host's QR code",
                      textAlign: TextAlign.center,
                      style: c.t(16.5, w: FontWeight.w700, color: Colors.white).copyWith(shadows: const [Shadow(color: Color(0xCC000000), blurRadius: 10)]),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The pink line going up and down the window.
class _Sweep extends StatelessWidget {
  const _Sweep({required this.size});
  final double size;

  @override
  Widget build(BuildContext context) => Loop(
    duration: const Duration(milliseconds: 1500),
    reverse: true,
    rest: .5,
    builder: (_, t, _) => Transform.translate(
      offset: Offset(0, (Curves.easeInOut.transform(t) - .5) * size * .8),
      child: Container(
        height: 3,
        margin: const EdgeInsets.symmetric(horizontal: 14),
        decoration: BoxDecoration(color: Ds.rose, borderRadius: BorderRadius.circular(9), boxShadow: const [BoxShadow(color: Ds.rose, blurRadius: 16)]),
      ),
    ),
  );
}
