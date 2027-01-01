import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../api/models.dart';
import '../theme.dart';
import '../util/format.dart';
import 'ds/ds.dart';

const _gb = 1024 * 1024 * 1024;

/// "300 files · 2 GB" (what each guest may add in all), or "No limit".
String guestLimitLabel(int? maxItems, int? maxBytes) {
  final parts = [if (maxItems != null) plural(maxItems, 'file'), if (maxBytes != null) formatBytes(maxBytes)];
  return parts.isEmpty ? 'No limit' : parts.join(' · ');
}

/// The same thing as a sentence, for the settings line.
String guestLimitLine(int? maxItems, int? maxBytes) => maxItems == null && maxBytes == null
    ? 'As many as they like'
    : 'Up to ${[if (maxItems != null) '${num0(maxItems)} photos and videos', if (maxBytes != null) formatBytes(maxBytes)].join(', up to ')}';

/// What a guest may still add to the event; null when nothing is limited.
String? allowanceText(GuestAllowance a) {
  if (!a.limited) return null;
  if (a.exhausted) return "You've reached what this event allows each guest to add.";
  final parts = [if (a.itemsLeft != null) plural(a.itemsLeft!, 'more file'), if (a.bytesLeft != null) '${formatBytes(a.bytesLeft)} left'];
  return 'You can add ${parts.join(' · ')}.';
}

/// The guest's remaining allowance: quiet while there's room, and once it's
/// used up it says who can change it.
class GuestAllowanceCard extends StatelessWidget {
  const GuestAllowanceCard(this.allowance, {super.key});
  final GuestAllowance allowance;

  @override
  Widget build(BuildContext context) {
    final text = allowanceText(allowance);
    if (text == null) return const SizedBox.shrink();
    final full = allowance.exhausted;
    return Note(
      lead: DsIcon(full ? Ic.alert : Ic.pic, size: 20),
      bold: text,
      child: full ? Text('The host sets how much each guest can add. Ask them if you have more to share.', style: context.ds.t(13)) : null,
    );
  }
}

/// Owner only: change how much each guest may add. Pops with the fields to
/// PATCH (`guestMaxItems` / `guestMaxBytes`, null = no limit), or null if dismissed.
Future<Map<String, dynamic>?> showGuestLimitSheet(BuildContext context, {required int? maxItems, required int? maxBytes}) => openSheet<Map<String, dynamic>>(
  context,
  title: 'What each guest can add',
  sub: 'Counted for each guest across the whole event. Hosts have no limit.',
  builder: (_) => _LimitSheet(maxItems: maxItems, maxBytes: maxBytes),
);

class _LimitSheet extends StatefulWidget {
  const _LimitSheet({required this.maxItems, required this.maxBytes});
  final int? maxItems, maxBytes;

  @override
  State<_LimitSheet> createState() => _LimitSheetState();
}

class _LimitSheetState extends State<_LimitSheet> {
  late bool _itemsOn = widget.maxItems != null, _bytesOn = widget.maxBytes != null;
  late final _items = TextEditingController(text: '${widget.maxItems ?? 300}');
  late final _gbText = TextEditingController(text: _gbLabel((widget.maxBytes ?? 2 * _gb) / _gb));

  static String _gbLabel(double gb) => gb == gb.roundToDouble() ? '${gb.round()}' : gb.toStringAsFixed(2);

  int? get _itemsValue => int.tryParse(_items.text.trim());
  double? get _gbValue => double.tryParse(_gbText.text.trim().replaceAll(',', '.'));
  bool get _valid => (!_itemsOn || (_itemsValue ?? 0) >= 1) && (!_bytesOn || (_gbValue ?? 0) > 0);

  @override
  void dispose() {
    _items.dispose();
    _gbText.dispose();
    super.dispose();
  }

  void _stepItems(int by) => setState(() => _items.text = '${((_itemsValue ?? 0) + by).clamp(1, 1000000)}');
  void _stepGb(int by) => setState(() {
    final v = (_gbValue ?? 0) + by;
    _gbText.text = _gbLabel(v < 1 ? 1 : v);
  });

  @override
  Widget build(BuildContext context) => SheetBody([
    LineCard([
      Line(key: const ValueKey('limit-items-on'), title: 'Limit how many', on: _itemsOn, onTap: () => setState(() => _itemsOn = !_itemsOn)),
      if (_itemsOn)
        _Stepper(
          fieldKey: const ValueKey('limit-items'),
          controller: _items,
          unit: 'photos and videos',
          less: 'Fewer photos',
          more: 'More photos',
          onLess: () => _stepItems(-50),
          onMore: () => _stepItems(50),
          formatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(7)],
          onChanged: () => setState(() {}),
          error: (_itemsValue ?? 0) < 1 ? 'At least 1.' : null,
        ),
    ]),
    LineCard([
      Line(key: const ValueKey('limit-bytes-on'), title: 'Limit the size', on: _bytesOn, onTap: () => setState(() => _bytesOn = !_bytesOn)),
      if (_bytesOn)
        _Stepper(
          fieldKey: const ValueKey('limit-gb'),
          controller: _gbText,
          unit: 'GB',
          less: 'Less space',
          more: 'More space',
          onLess: () => _stepGb(-1),
          onMore: () => _stepGb(1),
          formatters: [LengthLimitingTextInputFormatter(6)],
          onChanged: () => setState(() {}),
          error: (_gbValue ?? 0) <= 0 ? 'More than 0.' : null,
        ),
    ]),
    Btn(
      'Save limit',
      onTap: _valid
          ? () => Navigator.pop(context, <String, dynamic>{
              'guestMaxItems': _itemsOn ? _itemsValue : null,
              'guestMaxBytes': _bytesOn ? (_gbValue! * _gb).round() : null,
            })
          : null,
    ),
  ]);
}

/// A number with a step either side; tap the number to type one.
class _Stepper extends StatelessWidget {
  const _Stepper({required this.fieldKey, required this.controller, required this.unit, required this.less, required this.more, required this.onLess, required this.onMore, required this.formatters, required this.onChanged, this.error});
  final Key fieldKey;
  final TextEditingController controller;
  final String unit, less, more;
  final VoidCallback onLess, onMore, onChanged;
  final List<TextInputFormatter> formatters;
  final String? error;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              IconBtn(Ic.minus, label: less, fill: c.soft, onTap: onLess),
              SizedBox(
                width: 96,
                child: Semantics(
                  label: unit,
                  child: TextField(
                    key: fieldKey,
                    controller: controller,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    inputFormatters: formatters,
                    onChanged: (_) => onChanged(),
                    textAlign: TextAlign.center,
                    style: c.h(24),
                    decoration: const InputDecoration(isDense: true, filled: false, border: InputBorder.none, enabledBorder: InputBorder.none, focusedBorder: InputBorder.none, contentPadding: EdgeInsets.symmetric(horizontal: 4, vertical: 8)),
                  ),
                ),
              ),
              IconBtn(Ic.plus, label: more, fill: c.soft, onTap: onMore),
              const SizedBox(width: 10),
              Expanded(child: Text(unit, textAlign: TextAlign.end, style: c.subText)),
            ],
          ),
          if (error != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(error!, style: c.t(13.5, w: FontWeight.w600, color: c.bad)),
            ),
        ],
      ),
    );
  }
}
