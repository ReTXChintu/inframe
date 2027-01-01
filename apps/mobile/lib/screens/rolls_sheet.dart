import 'package:flutter/material.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../theme.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';

/// Who added what, counted in rolls of 36.
Future<void> showRolls(BuildContext context, {required String eventId, Person? you, VoidCallback? onInvite}) => openSheet<void>(
  context,
  title: 'Who added what',
  builder: (_) => RollsSheet(eventId: eventId, you: you, onInvite: onInvite),
);

class RollsSheet extends StatefulWidget {
  const RollsSheet({super.key, required this.eventId, this.you, this.onInvite});
  final String eventId;
  final Person? you;
  final VoidCallback? onInvite;

  @override
  State<RollsSheet> createState() => _RollsSheetState();
}

class _RollsSheetState extends State<RollsSheet> {
  List<Adder>? _by;
  int _unknown = 0;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final res = await api.get<Map<String, dynamic>>('/api/events/${widget.eventId}/added-by');
      if (!mounted) return;
      setState(() {
        _by = [for (final a in res['addedBy'] as List) Adder(Map<String, dynamic>.from(a as Map))].where((a) => a.count > 0).toList();
        _unknown = (res['unknown'] as num?)?.toInt() ?? 0;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.ds, by = _by;
    if (_error != null) {
      return Note(lead: DsIcon(isOffline(_error) ? Ic.wifi : Ic.alert), bold: isOffline(_error) ? 'No internet.' : errorText(_error!), text: 'Tap to try again.', onTap: _load);
    }
    if (by == null) return const SheetBody([Ghost(height: 56, radius: 16), Ghost(height: 56, radius: 16), Ghost(height: 56, radius: 16)]);
    // One cell a roll; nobody's row gets thinner than can be seen.
    final cols = by.fold(1, (n, a) => (a.count / rollSize).ceil() > n ? (a.count / rollSize).ceil() : n).clamp(1, 14);
    return SheetBody([
      if (by.isEmpty)
        const Blank(icon: Ic.prints, title: 'No photos yet', text: 'Whoever adds the first one starts the first roll.', pad: EdgeInsets.symmetric(horizontal: 20, vertical: 16))
      else ...[
        Text('Every 36 photos fill one roll.', style: c.subText),
        for (final a in by)
          MergeSemantics(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Avatar(name: a.name, url: a.isYou ? widget.you?.selfieUrl : null, cacheKey: widget.you?.selfieCacheKey, size: 44),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Expanded(child: Text(a.isYou ? 'You' : a.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: c.t(15.5, w: FontWeight.w700))),
                          const SizedBox(width: 10),
                          Text(num0(a.count), style: c.t(14.5, w: FontWeight.w700).copyWith(fontFeatures: Ds.tabular)),
                        ],
                      ),
                      const SizedBox(height: 7),
                      _Cells(a.count, cols),
                      const SizedBox(height: 7),
                      Text(rollProgress(a.count), style: c.subText),
                    ],
                  ),
                ),
              ],
            ),
          ),
        if (_unknown > 0) Text('${plural(_unknown, 'more came', 'more came')} straight from the storage folder.', style: c.subText),
      ],
      if (widget.onInvite != null)
        Btn(
          'Invite more people',
          icon: Ic.invite,
          kind: BtnKind.soft,
          onTap: () {
            Navigator.pop(context);
            widget.onInvite!();
          },
        ),
    ]);
  }
}

class _Cells extends StatelessWidget {
  const _Cells(this.count, this.cols);
  final int count, cols;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    final per = count > rollSize * cols ? count / cols : rollSize.toDouble();
    return Play(
      duration: const Duration(milliseconds: 700),
      curve: Curves.easeOut,
      builder: (_, t, _) => Row(
        children: [
          for (var i = 0; i < cols; i++) ...[
            if (i > 0) const SizedBox(width: 4),
            Expanded(
              child: i * per >= count
                  ? const SizedBox(height: 12)
                  : ClipRRect(
                      borderRadius: BorderRadius.circular(5),
                      child: Container(
                        height: 12,
                        color: c.soft,
                        alignment: Alignment.centerLeft,
                        child: FractionallySizedBox(
                          widthFactor: (((count - i * per) / per).clamp(0.0, 1.0)) * t,
                          child: Container(decoration: BoxDecoration(color: c.p, borderRadius: BorderRadius.circular(5))),
                        ),
                      ),
                    ),
            ),
          ],
        ],
      ),
    );
  }
}
