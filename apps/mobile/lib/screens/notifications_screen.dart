import 'dart:async';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../state/loaded.dart';
import '../state/push.dart';
import '../theme.dart';
import '../uploads/phone_gallery.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';

/// Every kind of notification: what it's called, when it comes, its icon.
const noticeKinds = [
  ('me', "You're in new photos", 'Once an hour at most, all in one', Ic.me),
  ('family', 'Your family is in new photos', 'For the people you look for', Ic.users),
  ('add', 'New photos in an event', 'One message for the whole batch', Ic.prints),
  ('inv', 'Invitations', 'Someone wants you in their event', Ic.mail),
  ('join', 'Someone joined', 'For events you own', Ic.invite),
  ('trip', 'Added from Trippin', 'A trip plan made you an album', Ic.trip),
  ('start', 'An event starts today', 'In the morning, on the day', Ic.cal),
  ('recap', 'Your recap is ready', 'The day after an event ends', Ic.play),
  ('year', 'One year ago', 'On the day, once a year', Ic.clock),
  ('fav', 'Your favourite of the day', 'At 9 pm, one you gave a heart', Ic.heart),
  ('full', 'Photo storage needs you', 'It is nearly full, or wants you to sign in again', Ic.cloud),
  ('up', 'Your photos finished adding', 'When the app is closed', Ic.check),
];

const _voices = [
  ('mix', 'A mix', 'Whichever suits the news'),
  ('cheeky', 'Cheeky', 'A friend who teases'),
  ('hinglish', 'Hinglish', 'Thoda Hindi, thoda English'),
  ('coach', 'Plain', 'Just the facts, kindly'),
];

/// What to hear about, in which voice, and when to keep quiet.
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key, required this.prefs});
  final Loaded<NoticePrefs> prefs;

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> with WidgetsBindingObserver {
  String _kind = 'me';
  int _flip = 0;
  bool _blocked = false;

  /// A few of your own photos, so the example is about you.
  List<Photo> _photos = const [];
  Timer? _tick;

  Loaded<NoticePrefs> get _load => widget.prefs;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // Not during the build: the Me tab under this page listens to it too.
    scheduleMicrotask(_load.load);
    _peek();
    _look();
    _tick = Timer.periodic(const Duration(seconds: 20), (_) => mounted ? setState(() {}) : null);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _tick?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _look();
  }

  Future<void> _look() async {
    final b = await Push.instance.blocked;
    if (mounted) setState(() => _blocked = b == true);
  }

  Future<void> _peek() async {
    try {
      final f = Found(await api.get<Map<String, dynamic>>('/api/me/found', query: {'each': '4'}));
      if (mounted) setState(() => _photos = [for (final e in f.events) ...e.photos.where((p) => !p.isVideo)].take(4).toList());
    } on ApiException {
      // The example does without.
    }
  }

  void _see(String kind) => setState(() {
    _kind = kind;
    _flip++;
  });

  /// Shows the change at once, then tells the server. Puts it back if that fails.
  Future<void> _save(Map<String, dynamic> body, Map<String, dynamic> shown) async {
    final before = _load.data!;
    _load.set(before.copyWith(shown));
    try {
      final res = await api.patch<Map<String, dynamic>>('/api/me/notifications', {...body, 'utcOffsetMinutes': DateTime.now().timeZoneOffset.inMinutes});
      if (mounted) _load.set(NoticePrefs({...before.j, ...res}));
    } on ApiException catch (e) {
      if (!mounted) return;
      _load.set(before);
      say(context, e.message);
    }
  }

  void _flipKind(String kind, NoticePrefs p) {
    final on = !(p.kinds[kind] ?? false);
    _kind = kind;
    _save({'kinds': {kind: on}}, {'kinds': {...p.kinds, kind: on}});
  }

  void _quiet(NoticePrefs p, {bool? on, int? from, int? to}) => _save(
    {'quiet': {'on': ?on, 'from': ?from, 'to': ?to}},
    {'quiet': {'on': on ?? p.quietOn, 'from': from ?? p.quietFrom, 'to': to ?? p.quietTo}},
  );

  static String _hour(int h) => DateFormat('h a').format(DateTime(2000, 1, 1, h)).toLowerCase();

  Future<void> _pickHour(NoticePrefs p, {required bool start}) => openSheet<void>(
    context,
    title: start ? 'Quiet from' : 'Quiet until',
    builder: (context) => Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        for (var h = 0; h < 24; h++)
          Pill(
            _hour(h),
            on: h == (start ? p.quietFrom : p.quietTo),
            onTap: () {
              Navigator.pop(context);
              // Starting and ending at the same hour would mean all day, or never.
              if (h == (start ? p.quietTo : p.quietFrom)) return say(this.context, 'Pick two different times');
              start ? _quiet(p, from: h) : _quiet(p, to: h);
            },
          ),
      ],
    ),
  );

  ({String title, String body}) _words(NoticePrefs p) => p.sample(_kind, p.voice) ?? (title: noticeKinds.firstWhere((k) => k.$1 == _kind).$2, body: noticeKinds.firstWhere((k) => k.$1 == _kind).$3);

  void _try(NoticePrefs p) {
    if (p.kinds[_kind] != true) return say(context, 'This one is off. Switch it on to get it');
    final w = _words(p);
    ring(Overlay.of(context, rootOverlay: true), title: w.title, text: w.body, photos: _photos.take(3).toList(), icon: noticeKinds.firstWhere((k) => k.$1 == _kind).$4);
  }

  @override
  Widget build(BuildContext context) => SubPage(
    title: 'Notifications',
    child: ListenableBuilder(
      listenable: _load,
      builder: (context, _) {
        final p = _load.data;
        if (p == null) {
          return _load.error == null
              ? const PageScroll(gap: 16, children: [Ghost(height: 252, radius: 28), Ghost(height: 44, radius: 14), Ghost(height: 420, radius: 22)])
              : Trouble(offline: _load.offline, message: errorText(_load.error!), onRetry: _load.load, busy: _load.loading);
        }
        final wide = MediaQuery.sizeOf(context).width >= 760;
        final top = [
          if (!p.available)
            const Note(lead: DsIcon(Ic.info), bold: "This server doesn't send notifications yet.", text: 'Your choices are kept for when it does.')
          else if (_blocked)
            Note(lead: const DsIcon(Ic.bell), bold: 'Your phone is keeping these quiet.', text: 'Let InFrame notify you in your phone settings.', onTap: PhoneGallery.instance.openSettings),
          _Preview(words: _words(p), photos: _photos, flip: '$_flip$_kind${p.voice}'),
          Row(
            children: [
              Expanded(child: Text('Tap a row to see how it looks.', style: context.ds.subText)),
              const SizedBox(width: 10),
              Btn('Show me in the app', kind: BtnKind.soft, small: true, onTap: () => _try(p)),
            ],
          ),
        ];
        final how = [_voicePart(context, p), _quietPart(context, p)];
        return PageScroll(
          gap: 16,
          children: wide
              ? [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(child: SheetBody([...top, ...how], gap: 16)),
                      const SizedBox(width: 26),
                      Expanded(child: _kindsCard(context, p)),
                    ],
                  ),
                ]
              : [...top, _kindsCard(context, p), const SizedBox(height: 2), ...how],
        );
      },
    ),
  );

  Widget _kindsCard(BuildContext context, NoticePrefs p) {
    final c = context.ds;
    return LineCard([
      for (final (kind, label, sub, icon) in noticeKinds)
        if (p.kinds.containsKey(kind))
          Row(
            children: [
              Expanded(
                child: Semantics(
                  button: true,
                  selected: _kind == kind,
                  hint: 'Shows how it looks',
                  child: InkWell(
                    onTap: () => _see(kind),
                    child: Container(
                      constraints: const BoxConstraints(minHeight: 66),
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      child: Row(
                        children: [
                          DsIcon(icon, color: _kind == kind ? c.pk : c.sub),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [Text(label, style: c.t(14.5, w: FontWeight.w700)), Text(sub, style: c.subText)],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Semantics(
                toggled: p.kinds[kind],
                label: label,
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => _flipKind(kind, p),
                  child: SizedBox(height: 48, child: Center(child: Toggle(p.kinds[kind] ?? false))),
                ),
              ),
            ],
          ),
    ]);
  }

  Widget _voicePart(BuildContext context, NoticePrefs p) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Heading('How they talk', size: 20, sub: _voices.firstWhere((v) => v.$1 == p.voice, orElse: () => _voices.first).$3),
      const SizedBox(height: 10),
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final (id, label, _) in _voices)
            Pill(
              label,
              on: p.voice == id,
              onTap: () {
                _flip++;
                _save({'voice': id}, {'voice': id});
              },
            ),
        ],
      ),
    ],
  );

  Widget _quietPart(BuildContext context, NoticePrefs p) {
    final c = context.ds;
    Widget time(int h) => Text(_hour(h), style: c.t(14.5, w: FontWeight.w700, color: c.pk));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Heading('Quiet hours', size: 20),
        const SizedBox(height: 10),
        LineCard([
          Line(
            title: 'Keep quiet at night',
            sub: p.quietOn ? 'News waits until ${_hour(p.quietTo)}' : 'They come at any hour',
            minHeight: 66,
            on: p.quietOn,
            onTap: () => _quiet(p, on: !p.quietOn),
          ),
          if (p.quietOn) ...[
            Line(title: 'From', trail: time(p.quietFrom), onTap: () => _pickHour(p, start: true)),
            Line(title: 'Until', trail: time(p.quietTo), onTap: () => _pickHour(p, start: false)),
          ],
        ]),
      ],
    );
  }
}

/// A corner of a lock screen, with the notification on it. Words only, as it arrives: a picture would
/// send a link to a private photo through Google.
class _Preview extends StatelessWidget {
  const _Preview({required this.words, required this.photos, required this.flip});
  final ({String title, String body}) words;

  /// One of theirs is the wallpaper.
  final List<Photo> photos;
  final Object flip;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, back = photos.lastOrNull;
    return Semantics(
      container: true,
      label: 'How it looks: ${words.title}. ${words.body}',
      excludeSemantics: true,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(28),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 252),
          child: Stack(
            children: [
              Positioned.fill(
                child: back != null
                    ? PhotoPic(back, size: PicSize.preview, behind: PhotoPic(back, size: PicSize.thumb), decodeWidth: 480)
                    : const DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF8C3B52), Color(0xFF3A5568)]))),
              ),
              const Positioned.fill(child: ColoredBox(color: Color(0x480E0508))),
              Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const SizedBox(height: 16),
                  Text(DateFormat('h:mm').format(DateTime.now()), textAlign: TextAlign.center, style: c.h(40, color: Colors.white)),
                  const SizedBox(height: 36),
                  Play(
                    replay: flip,
                    duration: const Duration(milliseconds: 420),
                    curve: Ds.bounce,
                    builder: (_, t, child) => Transform.translate(offset: Offset(0, -22 * (1 - t)), child: child),
                    child: Container(
                      margin: const EdgeInsets.all(12),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(color: c.card, borderRadius: BorderRadius.circular(22)),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Row(
                            children: [
                              const LogoMark(size: 22),
                              const SizedBox(width: 8),
                              Expanded(child: Text('InFrame', style: c.t(13, w: FontWeight.w600, color: c.sub))),
                              Text('now', style: c.subText),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Text(words.title, style: c.t(15.5, w: FontWeight.w700, height: 1.25)),
                          const SizedBox(height: 2),
                          Text(words.body, style: c.subText),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
