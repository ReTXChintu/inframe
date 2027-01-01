import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../theme.dart';
import '../util/format.dart';
import '../widgets/ds/ds.dart';

/// Invite people: a QR to scan, the code to type, a link to send, or an email from the app.
Future<void> showShareSheet(BuildContext context, EventDetail event) => openSheet<void>(context, title: 'Invite people', builder: (_) => InviteSheet(event: event));

final _email = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');

class InviteSheet extends StatefulWidget {
  const InviteSheet({super.key, required this.event});
  final EventDetail event;

  @override
  State<InviteSheet> createState() => _InviteSheetState();
}

class _InviteSheetState extends State<InviteSheet> {
  final _mail = TextEditingController();
  bool _cohost = false, _busy = false, _copied = false;
  String? _error;
  Timer? _uncopy;

  @override
  void dispose() {
    _uncopy?.cancel();
    _mail.dispose();
    super.dispose();
  }

  List<String> get _mails => _mail.text.split(RegExp(r'[\s,;]+')).map((e) => e.trim().toLowerCase()).where((e) => e.isNotEmpty).toList();

  Future<void> _send() async {
    final to = _mails;
    if (to.isEmpty) return setState(() => _error = 'Type an email address first.');
    if (!to.every(_email.hasMatch)) return setState(() => _error = to.length == 1 ? "That's not an email address." : 'One of these is not an email address.');
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final res = await api.post<Map<String, dynamic>>('/api/events/${widget.event.id}/invites', {'emails': to, 'role': _cohost ? 'cohost' : 'member'});
      final sent = (res['sent'] as num).toInt();
      _mail.clear();
      if (mounted) say(context, sent > 0 ? 'Invite sent to ${plural(sent, 'person', 'people')}' : 'They are all here already');
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.ds, event = widget.event, code = event.joinCode;
    final link = code == null ? null : '${api.baseUrl}/join/$code';
    final mails = _mails;
    return SheetBody([
      if (code != null && link != null) ...[
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(color: c.hero, borderRadius: BorderRadius.circular(24)),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(11),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
                child: QrImageView(
                  data: link,
                  size: 122,
                  padding: EdgeInsets.zero,
                  backgroundColor: Colors.white,
                  semanticsLabel: 'QR code to join',
                  eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: Ds.printInk),
                  dataModuleStyle: const QrDataModuleStyle(dataModuleShape: QrDataModuleShape.square, color: Ds.printInk),
                ),
              ),
              const SizedBox(width: 18),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Scan it, or type', style: c.t(13.5, color: c.hs)),
                    const SizedBox(height: 4),
                    Semantics(
                      label: 'Code ${prettyCode(code)}',
                      excludeSemantics: true,
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: Text(prettyCode(code).replaceAll('-', '\n'), style: c.h(27, color: c.ht, height: 1.05, em: .02)),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        Row(
          children: [
            Expanded(
              child: Btn(
                'Share link',
                icon: Ic.share,
                onTap: () => SharePlus.instance.share(
                  ShareParams(
                    subject: 'Join ${event.name} on InFrame',
                    text: 'Join "${event.name}" on InFrame — add your photos and find the ones you\'re in.\n$link\nCode: ${prettyCode(code)}',
                  ),
                ),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Btn(
                _copied ? 'Copied' : 'Copy link',
                icon: _copied ? Ic.check : Ic.link,
                kind: BtnKind.soft,
                onTap: () async {
                  await Clipboard.setData(ClipboardData(text: link));
                  if (!mounted) return;
                  setState(() => _copied = true);
                  _uncopy?.cancel();
                  _uncopy = Timer(const Duration(milliseconds: 2200), () => mounted ? setState(() => _copied = false) : null);
                },
              ),
            ),
          ],
        ),
      ] else
        Note(
          bold: 'Joining with a code is off.',
          text: event.isHost ? 'Turn it on in event settings, or invite people by email.' : 'Ask ${event.ownerFirst} to invite people.',
        ),
      if (event.isHost) ...[
        const SizedBox(height: 2),
        Field(
          label: 'Invite by email',
          controller: _mail,
          hint: 'naina@example.com, dev@example.com',
          type: TextInputType.emailAddress,
          error: _error,
          onChanged: (_) => setState(() => _error = null),
          onDone: _send,
        ),
        if (event.isOwner)
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [Pill('Guest', on: !_cohost, onTap: () => setState(() => _cohost = false)), Pill('Co-host', on: _cohost, onTap: () => setState(() => _cohost = true))],
          ),
        Btn(mails.length > 1 ? 'Send ${mails.length} invites' : 'Send invite', off: mails.isEmpty, busy: _busy, onTap: _send),
        Text(_cohost ? 'Co-hosts can also invite, delete and change settings.' : 'Guests can see and add photos. If they are new, they make an account first.', style: c.subText),
      ],
    ]);
  }
}
