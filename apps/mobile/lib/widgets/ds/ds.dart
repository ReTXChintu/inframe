import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../theme.dart';
import 'art.dart';
import 'icon_paths.dart';
import 'motion.dart';

export 'art.dart';
export 'icon_paths.dart';
export 'motion.dart';
export 'pic.dart';
export 'scene.dart';
export 'sheets.dart';
export 'toast.dart';

/*
 * The app's own controls, as drawn in docs/redesign-2026-12/prototype.
 */

enum BtnKind {
  /// The one thing to do here: pink.
  main,

  /// A second choice: the quiet fill.
  soft,

  /// Sky blue.
  sky,

  /// On a poster card: the card's text colour as a fill.
  hero,

  /// Quiet, on a poster card.
  heroSoft,
  danger,
}

class Btn extends StatelessWidget {
  const Btn(this.label, {super.key, this.icon, this.onTap, this.kind = BtnKind.main, this.small = false, this.tall = false, this.off = false, this.busy = false, this.filledIcon = false, this.color});
  final String label;
  final String? icon;

  /// Null switches the button off altogether.
  final VoidCallback? onTap;
  final BtnKind kind;
  final bool small, tall;

  /// Looks off but still answers a tap, by saying what's missing.
  final bool off;
  final bool busy;
  final bool filledIcon;

  /// Text colour, when it isn't the kind's own.
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    final (fill, text) = off || onTap == null && !busy
        ? (c.soft, c.sub)
        : switch (kind) {
            BtnKind.main => (c.p, c.pt),
            BtnKind.soft => (c.soft, c.ink),
            BtnKind.sky => (c.a, c.at),
            BtnKind.hero => (c.ht, c.hero),
            BtnKind.heroSoft => (c.hk, c.ht),
            BtnKind.danger => (c.bad, c.bg),
          };
    final ink = color ?? text;
    final size = small ? 13.5 : (tall ? 16.0 : 14.5);
    return Press(
      enabled: onTap != null && !busy,
      child: FilledButton(
        onPressed: busy ? () {} : onTap,
        style: ButtonStyle(
          backgroundColor: WidgetStatePropertyAll(fill),
          foregroundColor: WidgetStatePropertyAll(ink),
          overlayColor: WidgetStatePropertyAll(ink.withValues(alpha: .08)),
          padding: WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: small ? 14 : 18, vertical: 8)),
          minimumSize: WidgetStatePropertyAll(Size(44, small ? 44 : (tall ? 54 : 48))),
          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
          shape: WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
          textStyle: WidgetStatePropertyAll(c.t(size, w: FontWeight.w700, height: 1.2)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            if (busy) ...[Spinner(size: 18, color: ink), const SizedBox(width: 10)] else if (icon != null) ...[DsIcon(icon!, size: small ? 18 : 20, color: ink, filled: filledIcon), const SizedBox(width: 8)],
            Flexible(child: Text(label, textAlign: TextAlign.center)),
          ],
        ),
      ),
    );
  }
}

/// A pill: a filter, or a small action beside a heading.
class Pill extends StatelessWidget {
  const Pill(this.label, {super.key, this.icon, this.trailingIcon, this.count, this.on, this.onTap, this.dashed = false, this.semantics});
  final String label;
  final String? icon, trailingIcon;
  final String? count;

  /// Null: not something that's on or off.
  final bool? on;
  final VoidCallback? onTap;
  final bool dashed;
  final String? semantics;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    final lit = on == true;
    final ink = lit ? c.pt : c.ink;
    final box = AnimatedContainer(
      duration: stillness(context) ? Duration.zero : const Duration(milliseconds: 160),
      constraints: const BoxConstraints(minHeight: 44, minWidth: 44),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
      decoration: BoxDecoration(color: dashed ? Colors.transparent : (lit ? c.p : c.soft), borderRadius: BorderRadius.circular(99)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          if (icon != null) ...[DsIcon(icon!, size: 18, color: ink), const SizedBox(width: 6)],
          Flexible(
            child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(13.5, w: FontWeight.w600, color: ink, height: 1.2)),
          ),
          if (count != null) ...[
            const SizedBox(width: 6),
            Text(count!, style: c.t(13.5, w: FontWeight.w700, color: ink.withValues(alpha: .8), height: 1.2).copyWith(fontFeatures: Ds.tabular)),
          ],
          if (trailingIcon != null) ...[const SizedBox(width: 6), DsIcon(trailingIcon!, size: 16, color: ink)],
        ],
      ),
    );
    return Semantics(
      selected: on,
      child: Press(
        onTap: onTap == null
            ? null
            : () {
                if (on != null) HapticFeedback.selectionClick();
                onTap!();
              },
        label: semantics,
        child: dashed ? DashedBox(radius: 99, child: box) : box,
      ),
    );
  }
}

/// A row of pills that slides sideways, and brings the lit one into view.
class PillRow extends StatefulWidget {
  const PillRow({super.key, required this.children, this.lit, this.label, this.pad = Ds.pad});
  final List<Widget> children;

  /// Index of the one that's on.
  final int? lit;
  final String? label;
  final double pad;

  @override
  State<PillRow> createState() => _PillRowState();
}

class _PillRowState extends State<PillRow> {
  final _keys = <int, GlobalKey>{};

  void _show() {
    final i = widget.lit;
    if (i == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final at = _keys[i]?.currentContext;
      if (at == null || !mounted) return;
      Scrollable.maybeOf(at)?.position.ensureVisible(
        at.findRenderObject()!,
        alignment: .5,
        duration: stillness(context) ? Duration.zero : const Duration(milliseconds: 260),
        curve: Curves.easeOut,
      );
    });
  }

  @override
  void initState() {
    super.initState();
    if ((widget.lit ?? 0) > 1) _show();
  }

  @override
  void didUpdateWidget(PillRow old) {
    super.didUpdateWidget(old);
    if (old.lit != widget.lit) _show();
  }

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    label: widget.label,
    child: Align(
      alignment: Alignment.centerLeft,
      heightFactor: 1,
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.symmetric(horizontal: widget.pad),
        child: Row(
          children: [
            for (final (i, w) in widget.children.indexed) ...[
              if (i > 0) const SizedBox(width: 8),
              ConstrainedBox(
                key: _keys.putIfAbsent(i, GlobalKey.new),
                constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .72),
                child: w,
              ),
            ],
          ],
        ),
      ),
    ),
  );
}

/// A round icon button, 44 across.
class IconBtn extends StatelessWidget {
  const IconBtn(this.icon, {super.key, required this.label, this.onTap, this.color, this.fill, this.glass = false, this.size = 22, this.box = 44, this.stroke = 2, this.shadow});
  final String icon;

  /// What it does, for a screen reader.
  final String label;
  final VoidCallback? onTap;
  final Color? color, fill;

  /// On a photo: white on a smoky disc.
  final bool glass;
  final double size, box, stroke;
  final List<BoxShadow>? shadow;

  @override
  Widget build(BuildContext context) => Tooltip(
    message: label,
    excludeFromSemantics: true,
    child: Press(
      to: .88,
      onTap: onTap,
      label: label,
      child: Container(
        width: box,
        height: box,
        alignment: Alignment.center,
        decoration: BoxDecoration(shape: BoxShape.circle, color: glass ? const Color(0x8010080B) : fill, boxShadow: shadow),
        child: DsIcon(icon, size: size, stroke: stroke, color: glass ? Colors.white : color ?? context.ds.ink),
      ),
    ),
  );
}

/// Bold pink words that do something.
class TextLink extends StatelessWidget {
  const TextLink(this.label, {super.key, this.icon, this.trailingIcon, required this.onTap, this.color, this.size = 13.5, this.pad = EdgeInsets.zero, this.semantics});
  final String label;
  final String? icon, trailingIcon, semantics;
  final VoidCallback? onTap;
  final Color? color;
  final double size;
  final EdgeInsets pad;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, ink = color ?? c.pk;
    return Press(
      onTap: onTap,
      label: semantics,
      child: Container(
        constraints: const BoxConstraints(minHeight: 44),
        padding: pad,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (icon != null) ...[DsIcon(icon!, size: 18, color: ink), const SizedBox(width: 4)],
            Flexible(child: Text(label, style: c.t(size, w: FontWeight.w700, color: ink, height: 1.2))),
            if (trailingIcon != null) ...[const SizedBox(width: 4), DsIcon(trailingIcon!, size: 17, color: ink)],
          ],
        ),
      ),
    );
  }
}

class Card1 extends StatelessWidget {
  const Card1({super.key, required this.child, this.pad = const EdgeInsets.all(14)});
  final Widget child;
  final EdgeInsets pad;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Container(
      padding: pad,
      decoration: BoxDecoration(color: c.card, borderRadius: BorderRadius.circular(c.rad), border: Border.all(color: c.line)),
      child: child,
    );
  }
}

/// Lines in one card, with a hairline between them.
class LineCard extends StatelessWidget {
  const LineCard(this.lines, {super.key});
  final List<Widget> lines;

  @override
  Widget build(BuildContext context) => Card1(
    pad: const EdgeInsets.symmetric(horizontal: 14, vertical: 3),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final (i, l) in lines.indexed) ...[if (i > 0) const Divider(height: 1), l],
      ],
    ),
  );
}

class Line extends StatelessWidget {
  const Line({super.key, this.lead, required this.title, this.sub, this.sub2, this.trail, this.onTap, this.color, this.minHeight = 58, this.on, this.semantics});
  final Widget? lead, trail;
  final String title;
  final String? sub, sub2, semantics;
  final VoidCallback? onTap;
  final Color? color;
  final double minHeight;

  /// A switch: whether it's on.
  final bool? on;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    final row = Container(
      constraints: BoxConstraints(minHeight: minHeight),
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        children: [
          if (lead != null) ...[IconTheme(data: IconThemeData(color: color ?? c.pk), child: lead!), const SizedBox(width: 12)],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(title, style: c.t(14.5, w: FontWeight.w700, color: color)),
                if (sub != null) Text(sub!, style: c.subText),
                if (sub2 != null) Text(sub2!, style: c.subText),
              ],
            ),
          ),
          if (on != null) ...[const SizedBox(width: 12), Toggle(on!)] else if (trail != null) ...[const SizedBox(width: 10), trail!],
        ],
      ),
    );
    if (onTap == null) return row;
    return Semantics(
      toggled: on,
      button: on == null,
      label: semantics,
      excludeSemantics: semantics != null,
      child: InkWell(
        onTap: () {
          if (on != null) HapticFeedback.selectionClick();
          onTap!();
        },
        child: row,
      ),
    );
  }
}

/// The switch itself. The line it sits on takes the tap.
class Toggle extends StatelessWidget {
  const Toggle(this.on, {super.key});
  final bool on;

  @override
  Widget build(BuildContext context) {
    final c = context.ds, quick = stillness(context) ? Duration.zero : const Duration(milliseconds: 200);
    return AnimatedContainer(
      duration: quick,
      width: 50,
      height: 30,
      decoration: BoxDecoration(color: on ? c.p : c.line, borderRadius: BorderRadius.circular(99)),
      child: AnimatedAlign(
        duration: quick,
        curve: Curves.easeOutBack,
        alignment: on ? Alignment.centerRight : Alignment.centerLeft,
        child: Container(
          width: 24,
          height: 24,
          margin: const EdgeInsets.symmetric(horizontal: 3),
          decoration: const BoxDecoration(
            shape: BoxShape.circle,
            color: Colors.white,
            boxShadow: [BoxShadow(color: Color(0x59000000), offset: Offset(0, 1), blurRadius: 3)],
          ),
        ),
      ),
    );
  }
}

/// A disc with an icon, leading a line.
class Disc extends StatelessWidget {
  const Disc(this.icon, {super.key, this.fill, this.ink, this.size = 44, this.iconSize = 20});
  final String icon;
  final Color? fill, ink;
  final double size, iconSize;

  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    alignment: Alignment.center,
    decoration: BoxDecoration(shape: BoxShape.circle, color: fill ?? context.ds.a),
    child: DsIcon(icon, size: iconSize, color: ink ?? context.ds.at),
  );
}

/// A quiet box saying something worth knowing. [lead] is an icon or a dot.
class Note extends StatelessWidget {
  const Note({super.key, this.bold, this.text, this.lead, this.child, this.onTap});
  final String? bold, text;
  final Widget? lead, child;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    final body = Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(color: c.soft, borderRadius: BorderRadius.circular(16)),
      child: Row(
        children: [
          if (lead != null) ...[IconTheme(data: IconThemeData(color: c.pk), child: lead!), const SizedBox(width: 12)],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (bold != null || text != null)
                  Text.rich(
                    TextSpan(
                      children: [
                        if (bold != null) TextSpan(text: bold, style: const TextStyle(fontWeight: FontWeight.w700)),
                        if (bold != null && text != null) const TextSpan(text: ' '),
                        if (text != null) TextSpan(text: text),
                      ],
                    ),
                    style: c.t(13),
                  ),
                ?child,
              ],
            ),
          ),
          if (onTap != null) ...[const SizedBox(width: 8), DsIcon(Ic.next, size: 18, color: c.sub)],
        ],
      ),
    );
    return onTap == null ? body : Press(to: .98, onTap: onTap, child: body);
  }
}

/// A small sky-blue label.
class Tag extends StatelessWidget {
  const Tag(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: c.a, borderRadius: BorderRadius.circular(99)),
      child: Text(text, style: c.t(12, w: FontWeight.w700, color: c.at, height: 1.3).copyWith(fontFeatures: Ds.tabular)),
    );
  }
}

class Spinner extends StatelessWidget {
  const Spinner({super.key, this.size = 24, this.color});
  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) => SizedBox.square(
    dimension: size,
    child: CircularProgressIndicator(
      strokeWidth: size < 20 ? 2.4 : 3,
      color: color ?? context.ds.p,
      backgroundColor: (color ?? context.ds.p).withValues(alpha: .2),
      // Someone who wants less movement sees a part-filled ring instead.
      value: stillness(context) ? .7 : null,
    ),
  );
}

/// A labelled text field, with its complaint underneath.
class Field extends StatelessWidget {
  const Field({
    super.key,
    this.label,
    this.labelSize,
    required this.controller,
    this.hint,
    this.error,
    this.help,
    this.focus,
    this.type,
    this.caps = TextCapitalization.none,
    this.formatters,
    this.maxLength,
    this.onChanged,
    this.onDone,
    this.auto = false,
    this.style,
    this.align = TextAlign.start,
    this.suffix,
    this.hidden = false,
    this.fillHints,
    this.enabled = true,
    this.action = TextInputAction.done,
    this.pad,
  });
  final String? label, hint, error, help;

  /// Set: the label is a heading of this size.
  final double? labelSize;
  final TextEditingController controller;
  final FocusNode? focus;
  final TextInputType? type;
  final TextCapitalization caps;
  final List<TextInputFormatter>? formatters;
  final int? maxLength;
  final ValueChanged<String>? onChanged;
  final VoidCallback? onDone;
  final bool auto, hidden, enabled;
  final TextStyle? style;
  final TextAlign align;
  final Widget? suffix;
  final Iterable<String>? fillHints;
  final TextInputAction action;
  final EdgeInsets? pad;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (label != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: ExcludeSemantics(child: Text(label!, style: labelSize == null ? c.t(14.5, w: FontWeight.w700) : c.h(labelSize!))),
          ),
        Semantics(
          label: label,
          child: TextField(
            controller: controller,
            focusNode: focus,
            keyboardType: type,
            textCapitalization: caps,
            inputFormatters: [...?formatters, if (maxLength != null) LengthLimitingTextInputFormatter(maxLength)],
            onChanged: onChanged,
            onSubmitted: onDone == null ? null : (_) => onDone!(),
            autofocus: auto,
            obscureText: hidden,
            enableSuggestions: !hidden,
            autocorrect: !hidden && caps == TextCapitalization.sentences,
            enabled: enabled,
            textInputAction: action,
            autofillHints: fillHints,
            textAlign: align,
            style: style ?? c.t(15.5, height: 1.35),
            decoration: InputDecoration(
              hintText: hint,
              contentPadding: pad,
              hintStyle: style?.copyWith(color: c.sub.withValues(alpha: .55)),
              suffixIcon: suffix,
              errorText: error,
              errorMaxLines: 4,
              helperText: help,
              helperMaxLines: 4,
            ),
          ),
        ),
      ],
    );
  }
}

/// A field for a password or any other secret, with the eye that shows it.
class SecretField extends StatefulWidget {
  const SecretField({super.key, required this.label, required this.controller, this.hint, this.error, this.onChanged, this.onDone, this.fillHints});
  final String label;
  final TextEditingController controller;
  final String? hint, error;
  final ValueChanged<String>? onChanged;
  final VoidCallback? onDone;
  final Iterable<String>? fillHints;

  @override
  State<SecretField> createState() => _SecretFieldState();
}

class _SecretFieldState extends State<SecretField> {
  bool _shown = false;

  @override
  Widget build(BuildContext context) => Field(
    label: widget.label,
    controller: widget.controller,
    hint: widget.hint,
    error: widget.error,
    hidden: !_shown,
    onChanged: widget.onChanged,
    onDone: widget.onDone,
    fillHints: widget.fillHints,
    type: TextInputType.visiblePassword,
    suffix: IconBtn(_shown ? Ic.eyeoff : Ic.eye, label: _shown ? 'Hide password' : 'Show password', onTap: () => setState(() => _shown = !_shown)),
  );
}

/// Back, and the page's name.
class SubPage extends StatelessWidget {
  const SubPage({super.key, required this.title, required this.child, this.actions = const [], this.onBack, this.under, this.bottom});
  final String title;
  final Widget child;
  final List<Widget> actions;
  final VoidCallback? onBack;

  /// Between the heading and the page, staying put (the step bar).
  final Widget? under;
  final Widget? bottom;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: Ds.bars(c),
      child: Scaffold(
        backgroundColor: c.bg,
        // Without a bar at the bottom, the page runs on behind the phone's own.
        body: SafeArea(
          bottom: bottom != null,
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(8, 8, 8, 0),
                child: Row(
                  children: [
                    IconBtn(Ic.back, label: 'Back', onTap: onBack ?? () => Navigator.maybePop(context)),
                    const SizedBox(width: 2),
                    Expanded(
                      child: Semantics(header: true, child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.h(22))),
                    ),
                    ...actions,
                  ],
                ),
              ),
              ?under,
              Expanded(child: child),
              ?bottom,
            ],
          ),
        ),
      ),
    );
  }
}

/// A page's scrolling column: 16 px at the sides and one gap between its parts.
class PageScroll extends StatelessWidget {
  const PageScroll({super.key, required this.children, this.gap = 14, this.pad = const EdgeInsets.fromLTRB(Ds.pad, 12, Ds.pad, 28), this.onRefresh, this.controller});
  final List<Widget> children;
  final double gap;
  final EdgeInsets pad;
  final Future<void> Function()? onRefresh;
  final ScrollController? controller;

  @override
  Widget build(BuildContext context) {
    final list = SingleChildScrollView(
      controller: controller,
      physics: const AlwaysScrollableScrollPhysics(parent: ClampingScrollPhysics()),
      padding: pad.copyWith(bottom: pad.bottom + MediaQuery.paddingOf(context).bottom),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (i, w) in children.indexed) ...[if (i > 0) SizedBox(height: gap), w],
        ],
      ),
    );
    return onRefresh == null ? list : RefreshIndicator(onRefresh: onRefresh!, child: list);
  }
}

class Heading extends StatelessWidget {
  const Heading(this.text, {super.key, this.size = 22, this.sub, this.color});
  final String text;
  final double size;
  final String? sub;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    final h = Semantics(header: true, child: Text(text, style: c.h(size, color: color)));
    return sub == null ? h : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [h, const SizedBox(height: 3), Text(sub!, style: c.subText)]);
  }
}

/// Nothing here, said kindly, with a way on if there is one.
class Blank extends StatelessWidget {
  const Blank({super.key, this.icon, required this.title, this.text, this.action, this.onTap, this.pad = const EdgeInsets.symmetric(horizontal: 40, vertical: 40), this.busy = false});
  final String? icon;
  final String title;
  final String? text, action;
  final VoidCallback? onTap;
  final EdgeInsets pad;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Padding(
      padding: pad,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[DsIcon(icon!, size: 44, stroke: 1.6, color: c.pk), const SizedBox(height: 12)],
          Text(title, textAlign: TextAlign.center, style: c.h(21)),
          if (text != null) ...[const SizedBox(height: 8), Text(text!, textAlign: TextAlign.center, style: c.subText)],
          if (action != null) ...[const SizedBox(height: 16), Btn(action!, onTap: onTap, busy: busy)],
        ],
      ),
    );
  }
}

/// A page that couldn't load: no internet, or the server said no. One tap tries again.
class Trouble extends StatelessWidget {
  const Trouble({super.key, required this.offline, this.message, required this.onRetry, this.busy = false});
  final bool offline;
  final String? message;
  final VoidCallback onRetry;
  final bool busy;

  @override
  Widget build(BuildContext context) => Center(
    child: SingleChildScrollView(
      child: Blank(
        icon: offline ? Ic.wifi : Ic.alert,
        title: offline ? 'No internet' : "That didn't load",
        text: offline ? "InFrame can't reach its server. Check your connection." : message,
        action: 'Try again',
        onTap: onRetry,
        busy: busy,
      ),
    ),
  );
}

/// A line at the top while the phone shows what it kept from last time.
class OldNews extends StatelessWidget {
  const OldNews({super.key, required this.onRetry});
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Note(
    lead: const DsIcon(Ic.wifi, size: 20),
    bold: 'No internet.',
    text: 'This is from last time. Tap to try again.',
    onTap: onRetry,
  );
}

/// A pale block where something is about to be, breathing slowly.
class Ghost extends StatelessWidget {
  const Ghost({super.key, this.width, this.height = 16, this.radius = 8, this.color});
  final double? width;
  final double height, radius;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = color ?? context.ds.soft;
    return Loop(
      duration: const Duration(milliseconds: 900),
      reverse: true,
      rest: 1,
      builder: (_, t, _) => Container(
        width: width,
        height: height,
        decoration: BoxDecoration(color: c.withValues(alpha: c.a * (.55 + .45 * t)), borderRadius: BorderRadius.circular(radius)),
      ),
    );
  }
}

/// A narrow phone, or one with large text: rows carry less.
bool tight(BuildContext context) => MediaQuery.sizeOf(context).width / MediaQuery.textScalerOf(context).scale(1) < 340;

/// Opens a page the way the rest of the phone does.
Future<T?> go<T>(BuildContext context, Widget page) => Navigator.of(context).push<T>(MaterialPageRoute(builder: (_) => page));

/// A page that comes up from below, over everything (adding photos).
Future<T?> goUp<T>(BuildContext context, Widget page) => Navigator.of(context).push<T>(upRoute(page));

Route<T> upRoute<T>(Widget page) => PageRouteBuilder<T>(
  fullscreenDialog: true,
  transitionDuration: const Duration(milliseconds: 320),
  reverseTransitionDuration: const Duration(milliseconds: 220),
  pageBuilder: (_, _, _) => page,
  transitionsBuilder: (context, a, _, child) =>
      stillness(context) ? child : SlideTransition(position: Tween(begin: const Offset(0, 1), end: Offset.zero).animate(CurvedAnimation(parent: a, curve: Ds.settle, reverseCurve: Curves.easeIn)), child: child),
);
