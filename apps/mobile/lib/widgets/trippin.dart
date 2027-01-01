import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/models.dart';
import '../theme.dart';
import 'ds/ds.dart';

Future<void> openTrippin(BuildContext context, String url) async {
  var opened = false;
  try {
    opened = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
  } catch (_) {
    // not a launchable link
  }
  if (!opened && context.mounted) say(context, "Couldn't open Trippin");
}

/// "Planned in Trippin" (opens the trip) while the event is linked to a Trippin trip; "Was linked
/// to Trippin" after the trip stopped sharing. [short]: "Trip plan", where there's little room.
class TrippinChip extends StatelessWidget {
  const TrippinChip(this.link, {super.key, this.short = false});
  final ExternalLink link;
  final bool short;

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    Widget chip(String text, String icon, {bool quiet = false}) => Container(
      constraints: const BoxConstraints(minHeight: 44),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          DsIcon(icon, size: 18, color: quiet ? c.sub : c.ink),
          const SizedBox(width: 6),
          Flexible(child: Text(text, style: c.t(13.5, w: FontWeight.w600, color: quiet ? c.sub : c.ink, height: 1.2))),
        ],
      ),
    );
    if (!link.linked) return chip('Was linked to Trippin', Ic.trip, quiet: true);
    final url = link.url;
    return Semantics(
      button: url != null,
      link: url != null,
      child: Material(
        color: c.soft,
        borderRadius: BorderRadius.circular(99),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: url == null ? null : () => openTrippin(context, url),
          child: chip(short ? 'Trip plan' : 'Planned in Trippin', Ic.trip),
        ),
      ),
    );
  }
}

/// The event has no place for its photos yet. The owner gets the way to pick one; everyone else
/// learns why there are no photos.
class StoragePendingBanner extends StatelessWidget {
  const StoragePendingBanner({super.key, required this.isOwner, this.onConnect});
  final bool isOwner;
  final VoidCallback? onConnect;

  @override
  Widget build(BuildContext context) => Note(
    lead: const DsIcon(Ic.folder),
    bold: isOwner ? 'Pick where photos are kept' : 'No photos yet',
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          isOwner ? 'Your own Google Drive or MEGA. Nobody can add photos until you do.' : 'Photos will appear once the owner picks where to keep them.',
          style: context.ds.t(13),
        ),
        if (isOwner && onConnect != null) ...[const SizedBox(height: 10), Btn('Pick a place', small: true, onTap: onConnect), const SizedBox(height: 4)],
      ],
    ),
  );
}
