import 'package:flutter/material.dart';

import '../api/api.dart';
import '../theme.dart';
import '../util/format.dart';
import '../widgets/calendar.dart';
import '../widgets/ds/ds.dart';
import '../widgets/storage.dart';

const eventKinds = [('trip', 'Trip'), ('wedding', 'Wedding'), ('party', 'Party'), ('other', 'Something else')];

/// A name and a kind, the dates, a place for the photos. Pops with the new event's id.
class NewEventScreen extends StatefulWidget {
  const NewEventScreen({super.key});

  @override
  State<NewEventScreen> createState() => _NewEventScreenState();
}

class _NewEventScreenState extends State<NewEventScreen> {
  final _name = TextEditingController();
  int _step = 1;
  String _kind = 'trip';
  DateTime? _from, _to;
  StorageChoice _store = const StorageChoice();
  bool _busy = false;
  String? _error, _nameError;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  bool get _named => _name.text.trim().isNotEmpty;

  void _next() {
    if (!_named) return say(context, 'Give it a name first');
    if (_step < 3) {
      FocusScope.of(context).unfocus();
      setState(() => _step++);
    } else {
      _create();
    }
  }

  void _back() {
    if (_busy) return;
    _step > 1 ? setState(() => _step--) : Navigator.pop(context);
  }

  Future<void> _create() async {
    if (_store.connectionId != null && !_store.ready) return say(context, 'Paste the folder link first');
    setState(() {
      _busy = true;
      _error = null;
      _nameError = null;
    });
    final name = _name.text.trim(), to = _to ?? _from;
    try {
      final res = await api.post<Map<String, dynamic>>('/api/events', {
        'name': name,
        'kind': _kind,
        'startsOn': _from == null ? null : isoDay(_from!),
        'endsOn': to == null ? null : isoDay(to),
        if (_store.ready) 'storage': _store.toJson(),
      });
      if (!mounted) return;
      say(context, '$name is ready. Invite people next');
      Navigator.pop(context, (res['event'] as Map)['id'] as String);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _nameError = e.fields['name'];
        _error = _nameError == null ? (e.fields.values.firstOrNull ?? e.message) : null;
        if (_nameError != null) _step = 1;
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.ds, still = stillness(context);
    return PopScope(
      canPop: _step == 1 && !_busy,
      onPopInvokedWithResult: (done, _) => done ? null : _back(),
      child: ToastArea(
        lift: 92,
        child: SubPage(
          title: 'New event',
          onBack: _back,
          under: Padding(
            padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
            child: Semantics(
              label: 'Step $_step of 3',
              child: Row(
                children: [
                  for (var i = 1; i <= 3; i++) ...[
                    if (i > 1) const SizedBox(width: 5),
                    Expanded(
                      child: AnimatedContainer(
                        duration: still ? Duration.zero : const Duration(milliseconds: 300),
                        height: 5,
                        decoration: BoxDecoration(color: i <= _step ? c.p : c.line, borderRadius: BorderRadius.circular(9)),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
          bottom: Padding(
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 16),
            child: Row(
              children: [
                if (_step > 1) ...[Btn('Back', kind: BtnKind.soft, onTap: _back), const SizedBox(width: 10)],
                Expanded(
                  child: Btn(
                    switch (_step) {
                      1 => 'Next: dates',
                      2 => _from == null ? 'Skip dates' : 'Next: where photos go',
                      _ => _store.connectionId != null ? 'Create event' : 'Create it, pick later',
                    },
                    off: !_named,
                    busy: _busy,
                    onTap: _next,
                  ),
                ),
              ],
            ),
          ),
          child: LayoutBuilder(
            builder: (context, box) {
              final print = _Paper(
                name: _name.text.trim(),
                kind: _kind,
                dates: shortDates(_from == null ? null : isoDay(_from!), _to == null ? null : isoDay(_to!)),
                step: _step,
              );
              final step = Rise(key: ValueKey(_step), child: _part(context));
              // A phone on its side or a tablet: the print stays beside the questions.
              return PageScroll(
                gap: 20,
                pad: const EdgeInsets.fromLTRB(16, 14, 16, 20),
                children: box.maxWidth >= 760
                    ? [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(flex: 2, child: print),
                            const SizedBox(width: 26),
                            Expanded(flex: 3, child: step),
                          ],
                        ),
                      ]
                    : [print, step],
              );
            },
          ),
        ),
      ),
    );
  }

  Widget _part(BuildContext context) {
    final c = context.ds;
    switch (_step) {
      case 1:
        return SheetBody(gap: 18, [
          Field(
            label: 'What shall we call it?',
            labelSize: 21,
            controller: _name,
            hint: "Holi at Aarav's",
            maxLength: 100,
            caps: TextCapitalization.sentences,
            error: _nameError,
            onChanged: (_) => setState(() => _nameError = null),
            onDone: _next,
          ),
          SheetBody(gap: 8, [
            const Heading('What is it?', size: 21),
            for (var r = 0; r < 2; r++)
              IntrinsicHeight(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (final (i, k) in eventKinds.skip(r * 2).take(2).indexed) ...[
                      if (i > 0) const SizedBox(width: 8),
                      Expanded(
                        child: _KindBtn(k.$1, k.$2, on: _kind == k.$1, onTap: () => setState(() => _kind = k.$1)),
                      ),
                    ],
                  ],
                ),
              ),
          ]),
        ]);
      case 2:
        return SheetBody(gap: 10, [
          Heading('When is it?', size: 21, sub: RangeCalendar.hint(_from, _to)),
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
        ]);
      default:
        return SheetBody(gap: 10, [
          const Heading(
            'Where should photos be kept?',
            size: 21,
            sub: 'In your own account, at full size. You can also pick this later, before anyone adds photos.',
          ),
          if (_error != null) Problem(_error!),
          StoragePicker(newFolderName: _name.text, start: _store, onChanged: (s) => mounted ? setState(() => _store = s) : null),
          Text('Small previews go in a hidden folder next to them, so the album stays quick.', style: c.subText),
        ]);
    }
  }
}

class _KindBtn extends StatelessWidget {
  const _KindBtn(this.kind, this.label, {required this.on, required this.onTap});
  final String kind, label;
  final bool on;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, ink = on ? c.pt : c.ink;
    return Semantics(
      selected: on,
      child: Press(
        onTap: onTap,
        child: AnimatedContainer(
          duration: stillness(context) ? Duration.zero : const Duration(milliseconds: 160),
          constraints: const BoxConstraints(minHeight: 60),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          decoration: BoxDecoration(color: on ? c.p : c.soft, borderRadius: BorderRadius.circular(16)),
          child: Row(
            children: [
              DsIcon(kindIcon(kind), color: ink),
              const SizedBox(width: 10),
              Expanded(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(
                    label,
                    style: c.t(14.5, w: FontWeight.w700, color: ink, height: 1.2),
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

/// The event as a print that develops while you fill it in: blank, then pale, then in colour.
class _Paper extends StatelessWidget {
  const _Paper({required this.name, required this.kind, required this.dates, required this.step});
  final String name, kind;
  final String? dates;
  final int step;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, named = name.isNotEmpty, slow = stillness(context) ? Duration.zero : const Duration(milliseconds: 800);
    return ExcludeSemantics(
      child: DecoratedBox(
        decoration: BoxDecoration(color: c.hero, borderRadius: BorderRadius.circular(28)),
        child: SizedBox(
          height: 204,
          child: Center(
            child: MediaQuery.withNoTextScaling(
              child: Print(
                width: 162,
                height: 172,
                turn: -4,
                pad: const EdgeInsets.fromLTRB(9, 9, 9, 0),
                inner: 0,
                child: Column(
                  children: [
                    AnimatedContainer(
                      duration: slow,
                      height: 94,
                      width: double.infinity,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: !named
                            ? const Color(0xFFEFEAEB)
                            : step == 1
                            ? const Color(0xFFD8F2FF)
                            : const Color(0xFFA9E4FF),
                        borderRadius: BorderRadius.circular(3),
                      ),
                      child: TweenAnimationBuilder(
                        tween: ColorTween(end: named ? const Color(0xFF062A3C) : const Color(0xFFB9A4AA)),
                        duration: slow,
                        builder: (_, color, _) => DsIcon(kindIcon(kind), size: 50, stroke: 1.6, color: color),
                      ),
                    ),
                    const SizedBox(height: 9),
                    AnimatedOpacity(
                      duration: slow,
                      opacity: named ? 1 : .45,
                      child: Text(
                        named ? name : 'Your event',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: c.t(14.5, w: FontWeight.w700, color: Ds.printInk),
                      ),
                    ),
                    Text(
                      dates ?? 'No dates yet',
                      maxLines: 1,
                      style: c.t(12, color: Ds.printSub).copyWith(fontFeatures: Ds.tabular),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
