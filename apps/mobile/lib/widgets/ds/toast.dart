import 'dart:async';

import 'package:flutter/material.dart';

import '../../api/models.dart';
import '../../theme.dart';
import 'ds.dart';

/*
 * Small messages that come by themselves: a toast at the bottom (with Undo when there's something to
 * undo), and an alert that slides in from the top with prints still developing.
 */

/// How far up a toast sits so it doesn't cover what's at the bottom of the screen around it, and
/// whether it's over a photo.
class ToastArea extends InheritedWidget {
  const ToastArea({super.key, required this.lift, this.onPhoto = false, required super.child});
  final double lift;
  final bool onPhoto;

  @override
  bool updateShouldNotify(ToastArea old) => old.lift != lift || old.onPhoto != onPhoto;
}

OverlayEntry? _toast;

/// Says [message] at the bottom of the screen for a moment. Safe to call from anywhere in the app.
void say(BuildContext context, String message, {VoidCallback? undo, String undoLabel = 'Undo'}) {
  final overlay = Overlay.maybeOf(context, rootOverlay: true);
  if (overlay == null) return;
  final area = context.getInheritedWidgetOfExactType<ToastArea>();
  _show(overlay, context.ds, message, undo: undo, undoLabel: undoLabel, lift: area?.lift ?? 24, onPhoto: area?.onPhoto ?? false);
}

void _show(OverlayState overlay, DsColors c, String message, {VoidCallback? undo, required String undoLabel, required double lift, required bool onPhoto}) {
  hideToast();
  late final OverlayEntry entry;
  void gone() {
    if (_toast == entry) _toast = null;
    if (entry.mounted) entry.remove();
  }

  entry = OverlayEntry(
    builder: (_) => _Toast(
      message: message,
      colors: c,
      lift: lift,
      onPhoto: onPhoto,
      undoLabel: undoLabel,
      undo: undo == null
          ? null
          : () {
              gone();
              undo();
            },
      onGone: gone,
    ),
  );
  _toast = entry;
  overlay.insert(entry);
}

void hideToast() {
  final t = _toast;
  _toast = null;
  if (t != null && t.mounted) t.remove();
}

class _Toast extends StatefulWidget {
  const _Toast({required this.message, required this.colors, required this.lift, required this.onPhoto, this.undo, required this.undoLabel, required this.onGone});
  final String message, undoLabel;
  final DsColors colors;
  final double lift;
  final bool onPhoto;
  final VoidCallback? undo;
  final VoidCallback onGone;

  @override
  State<_Toast> createState() => _ToastState();
}

class _ToastState extends State<_Toast> {
  Timer? _timer;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Someone using a screen reader gets the time to find Undo.
    final slow = widget.undo != null && MediaQuery.accessibleNavigationOf(context);
    final read = (widget.message.length * 45).clamp(0, 3200);
    _timer?.cancel();
    _timer = Timer(Duration(milliseconds: slow ? 15000 : (widget.undo != null ? 5200 : 2800) + (read > 2000 ? read - 1500 : 0)), widget.onGone);
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.colors;
    final fill = widget.onPhoto ? Colors.white : c.ink, text = widget.onPhoto ? const Color(0xFF1B0F12) : c.bg;
    final keyboard = MediaQuery.viewInsetsOf(context).bottom;
    return Positioned(
      left: 14,
      right: 14,
      bottom: (keyboard > 0 ? keyboard + 12 : widget.lift + MediaQuery.viewPaddingOf(context).bottom),
      child: Center(
        heightFactor: 1,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: Rise(
            duration: const Duration(milliseconds: 250),
            child: Semantics(
              liveRegion: true,
              child: Material(
                color: Colors.transparent,
                child: Container(
                  constraints: const BoxConstraints(minHeight: 52),
                  padding: const EdgeInsets.fromLTRB(18, 4, 6, 4),
                  decoration: BoxDecoration(
                    color: fill,
                    borderRadius: BorderRadius.circular(16),
                    boxShadow: const [BoxShadow(color: Color(0x4D14050A), offset: Offset(0, 10), blurRadius: 26)],
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Padding(
                          padding: const EdgeInsets.only(top: 8, bottom: 8, right: 8),
                          child: Text(widget.message, style: c.t(14.5, w: FontWeight.w700, color: text, height: 1.3)),
                        ),
                      ),
                      if (widget.undo != null)
                        Press(
                          onTap: widget.undo,
                          child: Container(
                            constraints: const BoxConstraints(minHeight: 44),
                            alignment: Alignment.center,
                            padding: const EdgeInsets.symmetric(horizontal: 14),
                            decoration: BoxDecoration(color: text.withValues(alpha: .16), borderRadius: BorderRadius.circular(12)),
                            child: Text(widget.undoLabel, style: c.t(14.5, w: FontWeight.w800, color: text, height: 1.2)),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ─── The alert from the top ────────────────────────────────────────────────

OverlayEntry? _alert;

/// Something happened while the app is open: prints that are still developing, what it is, and a tap
/// that goes there. Leaves after six seconds.
void ring(OverlayState overlay, {required String title, String? text, List<Photo> photos = const [], String icon = Ic.bell, VoidCallback? onTap}) {
  final old = _alert;
  _alert = null;
  if (old != null && old.mounted) old.remove();
  late final OverlayEntry entry;
  void gone() {
    if (_alert == entry) _alert = null;
    if (entry.mounted) entry.remove();
  }

  entry = OverlayEntry(
    builder: (_) => _Alert(
      title: title,
      text: text,
      photos: photos,
      icon: icon,
      onGone: gone,
      onTap: () {
        gone();
        onTap?.call();
      },
    ),
  );
  _alert = entry;
  overlay.insert(entry);
}

class _Alert extends StatefulWidget {
  const _Alert({required this.title, this.text, required this.photos, required this.icon, required this.onGone, required this.onTap});
  final String title;
  final String? text;
  final List<Photo> photos;
  final String icon;
  final VoidCallback onGone, onTap;

  @override
  State<_Alert> createState() => _AlertState();
}

class _AlertState extends State<_Alert> {
  Timer? _timer;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _timer?.cancel();
    _timer = Timer(Duration(seconds: MediaQuery.accessibleNavigationOf(context) ? 20 : 6), widget.onGone);
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.ds;
    return Positioned(
      left: 10,
      right: 10,
      top: 10 + MediaQuery.viewPaddingOf(context).top,
      child: Play(
        duration: const Duration(milliseconds: 500),
        curve: const Cubic(.2, 1.25, .4, 1),
        builder: (_, t, child) => FractionalTranslation(
          translation: Offset(0, -1.3 * (1 - t)),
          child: Transform.rotate(angle: -.052 * (1 - t), child: child),
        ),
        child: Dismissible(
          key: const ValueKey('alert'),
          direction: DismissDirection.up,
          onDismissed: (_) => widget.onGone(),
          child: Semantics(
            liveRegion: true,
            child: Material(
              color: Colors.transparent,
              child: Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: c.ink,
                  borderRadius: BorderRadius.circular(24),
                  boxShadow: const [BoxShadow(color: Color(0x6614050A), offset: Offset(0, 16), blurRadius: 40)],
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Press(
                        to: .98,
                        onTap: widget.onTap,
                        child: Row(
                          children: [
                            if (widget.photos.isNotEmpty)
                              MiniPrints(widget.photos, width: 98, height: 70, develop: true, spots: const [Spot(0, 7, 48, 58, -9), Spot(22, 1, 48, 58, 2), Spot(46, 8, 48, 58, 10)])
                            else
                              Disc(widget.icon, size: 52, iconSize: 24),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(widget.title, maxLines: 3, overflow: TextOverflow.ellipsis, style: c.t(15.5, w: FontWeight.w700, color: c.bg, height: 1.25)),
                                  if (widget.text != null) Text(widget.text!, maxLines: 3, overflow: TextOverflow.ellipsis, style: c.t(13, color: c.bg, height: 1.35)),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    IconBtn(Ic.x, label: 'Dismiss', size: 18, color: c.bg, onTap: widget.onGone),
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
