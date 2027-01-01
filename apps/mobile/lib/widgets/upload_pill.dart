import 'package:flutter/material.dart';

import '../screens/add_photos.dart';
import '../theme.dart';
import '../uploads/upload_queue.dart';
import '../util/format.dart';
import 'ds/ds.dart';
import 'phone_thumb.dart';

/// "Adding 12 of 42", floating above whatever you're doing. Tap to watch.
class UploadPill extends StatelessWidget {
  const UploadPill({super.key, this.eventId, this.gap = 10});

  /// Only this event's.
  final String? eventId;

  /// Room under it.
  final double gap;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: uploads,
    builder: (context, _) {
      final list = uploads.latest;
      if (list.isEmpty || eventId != null && list.first.eventId != eventId) return const SizedBox.shrink();
      final done = list.where((e) => e.stage == UploadStage.done).length;
      final failed = list.where((e) => e.stage == UploadStage.failed && e.trouble != UploadTrouble.tooBig).toList();
      final settled = list.every((e) => e.finished);
      if (settled && failed.isEmpty) return const SizedBox.shrink();
      final c = context.ds, waiting = uploads.waitingForWifi;
      final now = settled ? failed.first : list.firstWhere((e) => !e.finished, orElse: () => list.first);
      final words = settled
          ? "${countFiles(failed)} didn't go"
          : waiting
          ? 'Waiting for Wi-Fi to add ${num0(list.length)}'
          : 'Adding ${num0(done)} of ${num0(list.length)}';
      return Padding(
        padding: EdgeInsets.only(bottom: gap),
        child: Rise(
          child: Press(
            to: .98,
            onTap: () => goUp(context, AddPhotosScreen(eventId: list.first.eventId, fromEvent: eventId != null)),
            child: Container(
              padding: const EdgeInsets.fromLTRB(8, 8, 14, 8),
              decoration: BoxDecoration(
                color: c.ink,
                borderRadius: BorderRadius.circular(18),
                boxShadow: const [BoxShadow(color: Color(0x4D14050A), offset: Offset(0, 10), blurRadius: 26)],
              ),
              child: Row(
                children: [
                  ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox.square(dimension: 44, child: PhoneThumb(now.assetId, isVideo: now.isVideo, px: 160))),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(words, maxLines: 2, overflow: TextOverflow.ellipsis, style: c.t(13.5, w: FontWeight.w700, color: c.bg, height: 1.3).copyWith(fontFeatures: Ds.tabular)),
                        if (!settled && !waiting) ...[
                          const SizedBox(height: 6),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(9),
                            child: LinearProgressIndicator(minHeight: 6, value: overallProgress(list), backgroundColor: c.bg.withValues(alpha: .28), color: c.a),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(width: 12),
                  Text('Open', style: c.t(13, w: FontWeight.w700, color: c.bg)),
                ],
              ),
            ),
          ),
        ),
      );
    },
  );
}

/// "3 photos", for files still on the phone.
String countFiles(Iterable<UploadEntry> list) => '${num0(list.length)} ${mediaWord(list.map((e) => e.isVideo))}';

/// 0 to 1 over all of them: sending is most of the way, the server's part is the rest.
double overallProgress(List<UploadEntry> list) => list.isEmpty
    ? 0
    : list.fold(
            0.0,
            (sum, e) =>
                sum +
                switch (e.stage) {
                  UploadStage.queued => 0,
                  UploadStage.uploading => .7 * e.progress,
                  UploadStage.received => .74,
                  UploadStage.storing => .8,
                  UploadStage.processing => .88,
                  UploadStage.findingFaces => .94,
                  UploadStage.done || UploadStage.failed => 1,
                },
          ) /
          list.length;
