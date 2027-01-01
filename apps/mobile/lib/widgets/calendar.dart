import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../theme.dart';
import '../util/format.dart';
import 'ds/ds.dart';

/// A month to pick the first and last day from. One tap is one day; a second, later one makes it a
/// stretch; a third starts over. Days are plain calendar days (UTC midnights, like [today]).
class RangeCalendar extends StatefulWidget {
  const RangeCalendar({super.key, this.from, this.to, required this.onChanged, this.now});
  final DateTime? from, to;
  final void Function(DateTime? from, DateTime? to) onChanged;
  final DateTime? now;

  /// What to tap next, in words.
  static String hint(DateTime? from, DateTime? to) => from == null
      ? 'Tap the first day. Leave it empty if you are not sure.'
      : to == null
      ? 'Now tap the last day, or go on for a one-day event.'
      : 'Tap any day to start over.';

  @override
  State<RangeCalendar> createState() => _RangeCalendarState();
}

class _RangeCalendarState extends State<RangeCalendar> {
  late final DateTime _today = today(widget.now);
  late DateTime _month = _first(widget.from ?? _today);

  static DateTime _first(DateTime d) => DateTime.utc(d.year, d.month);
  void _move(int by) => setState(() => _month = DateTime.utc(_month.year, _month.month + by));

  void _tap(DateTime d) {
    final a = widget.from;
    a == null || widget.to != null || d.isBefore(a) ? widget.onChanged(d, null) : widget.onChanged(a, d);
  }

  /// Further away than a few taps on the arrows: any month of any year.
  Future<void> _jump() => openSheet<void>(
    context,
    title: 'Go to a month',
    builder: (_) => _MonthPicker(
      month: _month,
      onPick: (m) {
        Navigator.pop(context);
        setState(() => _month = m);
      },
    ),
  );

  @override
  Widget build(BuildContext context) {
    final c = context.ds, a = widget.from, b = widget.to ?? a;
    final lead = _month.weekday - 1, days = DateTime.utc(_month.year, _month.month + 1, 0).day;
    Widget cell(int d) {
      final x = DateTime.utc(_month.year, _month.month, d);
      final on = a != null && !x.isBefore(a) && !x.isAfter(b!), edge = on && (x == a || x == b);
      const r = Radius.circular(14);
      final corners = !edge
          ? BorderRadius.zero
          : a == b
          ? const BorderRadius.all(r)
          : x == a
          ? const BorderRadius.horizontal(left: r)
          : const BorderRadius.horizontal(right: r);
      return Expanded(
        child: Semantics(
          button: true,
          selected: on,
          label: '${DateFormat('d MMMM yyyy').format(x)}${x == _today ? ', today' : ''}',
          excludeSemantics: true,
          onTap: () => _tap(x),
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: () => _tap(x),
            child: AnimatedContainer(
              duration: stillness(context) ? Duration.zero : const Duration(milliseconds: 160),
              constraints: const BoxConstraints(minHeight: 44),
              alignment: Alignment.center,
              decoration: BoxDecoration(color: edge ? c.p : on ? c.soft : null, borderRadius: corners),
              child: Text(
                '$d',
                maxLines: 1,
                style: c.t(14.5, w: FontWeight.w700, color: edge ? c.pt : x == _today ? c.pk : c.ink, height: 1.2).copyWith(fontFeatures: Ds.tabular),
              ),
            ),
          ),
        ),
      );
    }

    return Card1(
      pad: const EdgeInsets.all(8),
      child: MediaQuery.withClampedTextScaling(
        maxScaleFactor: 1.4,
        child: Column(
          children: [
            Row(
              children: [
                IconBtn(Ic.back, label: 'Month before', size: 20, onTap: () => _move(-1)),
                Expanded(
                  child: Press(
                    onTap: _jump,
                    label: '${DateFormat('MMMM yyyy').format(_month)}. Go to another month',
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minHeight: 44),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [Text(DateFormat('MMMM yyyy').format(_month), style: c.t(14.5, w: FontWeight.w700)), const SizedBox(width: 5), DsIcon(Ic.down, size: 14, color: c.sub)],
                      ),
                    ),
                  ),
                ),
                IconBtn(Ic.next, label: 'Next month', size: 20, onTap: () => _move(1)),
              ],
            ),
            ExcludeSemantics(
              child: Row(
                children: [
                  for (final w in const ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'])
                    Expanded(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 4),
                        child: Text(w, textAlign: TextAlign.center, maxLines: 1, style: c.t(13, w: FontWeight.w700, color: c.sub)),
                      ),
                    ),
                ],
              ),
            ),
            for (var row = 0; row * 7 < lead + days; row++)
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Row(
                  children: [
                    for (var i = row * 7; i < row * 7 + 7; i++)
                      if (i < lead || i >= lead + days) const Expanded(child: SizedBox(height: 44)) else cell(i - lead + 1),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _MonthPicker extends StatefulWidget {
  const _MonthPicker({required this.month, required this.onPick});
  final DateTime month;
  final ValueChanged<DateTime> onPick;

  @override
  State<_MonthPicker> createState() => _MonthPickerState();
}

class _MonthPickerState extends State<_MonthPicker> {
  late int _year = widget.month.year;

  @override
  Widget build(BuildContext context) => SheetBody([
    Row(
      children: [
        IconBtn(Ic.back, label: 'Year before', onTap: () => setState(() => _year--)),
        Expanded(child: Text('$_year', textAlign: TextAlign.center, style: context.ds.h(24))),
        IconBtn(Ic.next, label: 'Next year', onTap: () => setState(() => _year++)),
      ],
    ),
    Wrap(
      spacing: 8,
      runSpacing: 8,
      alignment: WrapAlignment.center,
      children: [
        for (var m = 1; m <= 12; m++)
          Pill(DateFormat('MMMM').format(DateTime(2000, m)), on: _year == widget.month.year && m == widget.month.month, onTap: () => widget.onPick(DateTime.utc(_year, m))),
      ],
    ),
  ]);
}
