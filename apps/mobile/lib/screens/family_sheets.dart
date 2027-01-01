import 'package:flutter/material.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../state/changes.dart';
import '../widgets/ds/ds.dart';

/*
 * Adding someone in the family, and changing or removing them.
 */

/// Asks for a name, then makes the person. Their photo comes next, from whoever called this.
Future<Person?> addFamily(BuildContext context) => openSheet<Person>(context, title: 'Add someone in your family', builder: (_) => const _FamilySheet());

/// Change a name or relation. True when it changed.
Future<bool> editFamily(BuildContext context, Person person) async =>
    await openSheet<Person>(context, title: 'Change name', builder: (_) => _FamilySheet(person: person)) != null;

/// Asks, then removes them and what was found of them.
Future<bool> removeFamily(BuildContext context, Person person) async {
  if (!await ask(context, title: 'Remove ${person.name}?', text: 'Their photo here goes, and we stop looking for them. The photos stay in the events.', no: 'Keep', yes: 'Remove')) return false;
  try {
    await api.delete<dynamic>('/api/people/${person.id}');
    if (context.mounted) say(context, '${person.name} removed');
    changes.bump();
    return true;
  } on ApiException catch (e) {
    if (context.mounted) say(context, e.message);
    return false;
  }
}

class _FamilySheet extends StatefulWidget {
  const _FamilySheet({this.person});
  final Person? person;

  @override
  State<_FamilySheet> createState() => _FamilySheetState();
}

class _FamilySheetState extends State<_FamilySheet> {
  late final _name = TextEditingController(text: widget.person?.name ?? '');
  late final _relation = TextEditingController(text: widget.person?.relation ?? '');
  static const _known = ['Mother', 'Father', 'Partner', 'Daughter', 'Son', 'Grandparent'];
  late bool _other = _relation.text.isNotEmpty && !_known.contains(_relation.text);
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _relation.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final name = _name.text.trim(), p = widget.person;
    if (name.isEmpty) return say(context, 'Type a name first');
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final body = {'name': name, 'relation': _relation.text.trim()};
      final res = p == null ? await api.post<Map<String, dynamic>>('/api/people', body) : await api.patch<Map<String, dynamic>>('/api/people/${p.id}', body);
      final now = res['person'] is Map ? Person(Map<String, dynamic>.from(res['person'] as Map)) : p;
      if (mounted) Navigator.pop(context, now);
      changes.bump();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.fields['name'] ?? e.fields['relation'] ?? e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => SheetBody([
    Field(label: 'Their name', controller: _name, hint: 'Maa', auto: true, maxLength: 60, caps: TextCapitalization.words, error: _error, onChanged: (_) => setState(() => _error = null), onDone: _save),
    Semantics(
      container: true,
      label: 'Who they are to you',
      explicitChildNodes: true,
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final r in _known)
            Pill(
              r,
              on: !_other && _relation.text == r,
              onTap: () => setState(() {
                _relation.text = _relation.text == r ? '' : r;
                _other = false;
              }),
            ),
          Pill(
            'Someone else',
            on: _other,
            onTap: () => setState(() {
              _other = !_other;
              _relation.text = '';
            }),
          ),
        ],
      ),
    ),
    if (_other) Field(label: 'Who are they to you?', controller: _relation, hint: 'Cousin', maxLength: 40, caps: TextCapitalization.sentences, onDone: _save),
    Btn(widget.person == null ? 'Next: add their photo' : 'Save', off: _name.text.trim().isEmpty, busy: _busy, onTap: _save),
  ]);
}
