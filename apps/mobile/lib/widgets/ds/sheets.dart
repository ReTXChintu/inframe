import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../theme.dart';
import 'ds.dart';

/// A sheet from the bottom: a handle, a title, a way out, and whatever it's for.
Future<T?> openSheet<T>(BuildContext context, {required String title, required WidgetBuilder builder, String? sub}) {
  final still = stillness(context);
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    useRootNavigator: false,
    backgroundColor: Colors.transparent,
    barrierColor: const Color(0x8F0E0609),
    elevation: 0,
    constraints: const BoxConstraints(maxWidth: 680),
    sheetAnimationStyle: still ? AnimationStyle.noAnimation : const AnimationStyle(duration: Duration(milliseconds: 320), reverseDuration: Duration(milliseconds: 180), curve: Ds.settle, reverseCurve: Curves.easeIn),
    builder: (context) => ToastArea(lift: 24, child: _Sheet(title: title, sub: sub, child: Builder(builder: builder))),
  );
}

class _Sheet extends StatelessWidget {
  const _Sheet({required this.title, this.sub, required this.child});
  final String title;
  final String? sub;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    final q = MediaQuery.of(context);
    final room = q.size.height - q.viewInsets.bottom - q.viewPadding.top - 24;
    return Padding(
      padding: EdgeInsets.only(bottom: q.viewInsets.bottom),
      child: Material(
        color: c.bg,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(26)),
        clipBehavior: Clip.antiAlias,
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: math.max(220, math.min(780, room))),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const SizedBox(height: 9),
              Container(width: 40, height: 5, decoration: BoxDecoration(color: c.line, borderRadius: BorderRadius.circular(9))),
              Padding(
                padding: const EdgeInsets.fromLTRB(18, 6, 10, 6),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Padding(
                        padding: const EdgeInsets.only(top: 9),
                        child: Semantics(header: true, namesRoute: true, child: Text(title, style: c.h(24))),
                      ),
                    ),
                    IconBtn(Ic.x, label: 'Close', onTap: () => Navigator.pop(context)),
                  ],
                ),
              ),
              Flexible(
                child: SingleChildScrollView(
                  padding: EdgeInsets.fromLTRB(18, 0, 18, 22 + (q.viewInsets.bottom > 0 ? 0 : q.viewPadding.bottom)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (sub != null) ...[Text(sub!, style: c.t(14, color: c.sub)), const SizedBox(height: 14)],
                      child,
                    ],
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

/// The parts of a sheet, 14 apart.
class SheetBody extends StatelessWidget {
  const SheetBody(this.children, {super.key, this.gap = 14});
  final List<Widget> children;
  final double gap;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: [
      for (final (i, w) in children.indexed) ...[if (i > 0) SizedBox(height: gap), w],
    ],
  );
}

/// Asks before something that can't be taken back. [typeToConfirm]: they type DELETE first.
Future<bool> ask(BuildContext context, {required String title, required String text, String no = 'Cancel', required String yes, bool danger = true, bool typeToConfirm = false}) async {
  final sure = await openSheet<bool>(
    context,
    title: title,
    builder: (_) => _Ask(text: text, no: no, yes: yes, danger: danger, type: typeToConfirm),
  );
  return sure == true;
}

class _Ask extends StatefulWidget {
  const _Ask({required this.text, required this.no, required this.yes, required this.danger, required this.type});
  final String text, no, yes;
  final bool danger, type;

  @override
  State<_Ask> createState() => _AskState();
}

class _AskState extends State<_Ask> {
  final _typed = TextEditingController();

  @override
  void dispose() {
    _typed.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    final ready = !widget.type || _typed.text.trim() == 'DELETE';
    return SheetBody([
      Text(widget.text, style: c.t(15)),
      if (widget.type) Field(label: 'Type DELETE to be sure', controller: _typed, caps: TextCapitalization.characters, onChanged: (_) => setState(() {})),
      Row(
        children: [
          Expanded(child: Btn(widget.no, kind: BtnKind.soft, onTap: () => Navigator.pop(context, false))),
          const SizedBox(width: 10),
          Expanded(
            child: Btn(
              widget.yes,
              kind: widget.danger ? BtnKind.danger : BtnKind.main,
              off: !ready,
              onTap: () => ready ? Navigator.pop(context, true) : say(context, 'Type DELETE to be sure'),
            ),
          ),
        ],
      ),
    ]);
  }
}

/// One thing in a list of things to do.
class Choice {
  const Choice(this.label, this.icon, this.run, {this.sub, this.danger = false, this.on = false});
  final String label, icon;
  final String? sub;
  final bool danger, on;

  /// Runs once the sheet has gone.
  final VoidCallback run;
}

/// A list to pick one from.
Future<void> choose(BuildContext context, {required String title, String? sub, required List<Choice> choices}) async {
  final picked = await openSheet<Choice>(
    context,
    title: title,
    sub: sub,
    builder: (context) {
      final c = context.ds;
      return LineCard([
        for (final o in choices)
          Line(
            lead: DsIcon(o.icon, color: o.danger ? c.bad : c.ink),
            title: o.label,
            sub: o.sub,
            color: o.danger ? c.bad : null,
            trail: o.on ? DsIcon(Ic.check, stroke: 3, color: c.pk) : null,
            onTap: () => Navigator.pop(context, o),
          ),
      ]);
    },
  );
  picked?.run();
}

/// Asks for one line of text. Null when they closed it.
Future<String?> askText(BuildContext context, {required String title, required String label, String value = '', String? hint, String? help, String save = 'Save', String empty = 'Type a name first', int max = 60, TextInputType? type, TextCapitalization caps = TextCapitalization.sentences}) =>
    openSheet<String>(
      context,
      title: title,
      builder: (_) => _AskText(label: label, value: value, hint: hint, help: help, save: save, empty: empty, max: max, type: type, caps: caps),
    );

class _AskText extends StatefulWidget {
  const _AskText({required this.label, required this.value, this.hint, this.help, required this.save, required this.empty, required this.max, this.type, required this.caps});
  final String label, value, save, empty;
  final String? hint, help;
  final int max;
  final TextInputType? type;
  final TextCapitalization caps;

  @override
  State<_AskText> createState() => _AskTextState();
}

class _AskTextState extends State<_AskText> {
  late final _text = TextEditingController(text: widget.value);

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _done() {
    final v = _text.text.trim();
    if (v.isEmpty) return say(context, widget.empty);
    Navigator.pop(context, v);
  }

  @override
  Widget build(BuildContext context) => SheetBody([
    Field(label: widget.label, controller: _text, hint: widget.hint, help: widget.help, auto: true, maxLength: widget.max, type: widget.type, caps: widget.caps, onChanged: (_) => setState(() {}), onDone: _done),
    Btn(widget.save, off: _text.text.trim().isEmpty, onTap: _done),
  ]);
}
