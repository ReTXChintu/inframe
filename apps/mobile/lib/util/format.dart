import 'package:intl/intl.dart';

import '../api/api.dart';
import '../api/models.dart';

/*
 * How the app says numbers, dates and sizes. Plain functions, so the wording can be tested.
 */

final _grouped = NumberFormat.decimalPattern('en_IN');

/// 1,284 (and 1,28,400, the way it's written here).
String num0(int n) => _grouped.format(n);

String plural(int n, String one, [String? many]) => '${num0(n)} ${n == 1 ? one : (many ?? '${one}s')}';

/// "42 photos, 2 videos", or just the one there is.
String photosAndVideos(int photos, int videos) =>
    [if (photos > 0 || videos == 0) plural(photos, 'photo'), if (videos > 0) plural(videos, 'video')].join(', ');

/// "photos", "videos" or "files", for a mixed handful.
String mediaWord(Iterable<bool> isVideo) {
  final n = isVideo.length, v = isVideo.where((x) => x).length;
  final word = v == 0 ? 'photo' : v == n ? 'video' : 'file';
  return n == 1 ? word : '${word}s';
}

String prettyCode(String code) => code.replaceAllMapped(RegExp(r'(.{4})(?=.)'), (m) => '${m[1]}-');

String firstName(String name) => name.trim().split(RegExp(r'\s+')).first;

String initials(String name) {
  final parts = name.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).take(2);
  final s = parts.map((w) => w[0].toUpperCase()).join();
  return s.isEmpty ? '?' : s;
}

/// 0:42, 3:07, 1:02:15
String formatDuration(Duration d) {
  final h = d.inHours, m = d.inMinutes % 60, s = (d.inSeconds % 60).toString().padLeft(2, '0');
  return h > 0 ? '$h:${m.toString().padLeft(2, '0')}:$s' : '$m:$s';
}

String formatBytes(int? n) {
  if (n == null || n == 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  var v = n.toDouble();
  var i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return '${v.toStringAsFixed(v < 10 && i > 0 ? 1 : 0)} ${units[i]}';
}

String errorText(Object e) => e is ApiException ? e.message : 'Something went wrong. Try again.';

/// Whether [e] is the phone having no way to reach the server, rather than the server saying no.
bool isOffline(Object? e) => e is ApiException && e.code == 'network';

// ─── Days ──────────────────────────────────────────────────────────────────

/// Today on this phone, as a plain calendar day.
DateTime today([DateTime? now]) {
  final n = now ?? DateTime.now();
  return DateTime.utc(n.year, n.month, n.day);
}

/// "2027-01-26"
String isoDay(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

int daysBetween(DateTime a, DateTime b) => DateTime.utc(b.year, b.month, b.day).difference(DateTime.utc(a.year, a.month, a.day)).inDays;

/// "23–28 Jan 2027", "30 Jan – 2 Feb 2027", "8 Nov 2026".
String? shortDates(String? startsOn, String? endsOn) {
  final a = dayOf(startsOn) ?? dayOf(endsOn), b = dayOf(endsOn) ?? a;
  if (a == null || b == null) return null;
  final full = DateFormat('d MMM yyyy');
  if (a == b) return full.format(a);
  if (a.year == b.year && a.month == b.month) return '${a.day}–${full.format(b)}';
  if (a.year == b.year) return '${DateFormat('d MMM').format(a)} – ${full.format(b)}';
  return '${full.format(a)} – ${full.format(b)}';
}

/// "Saturday, 6 February", with the year unless it's this one's or a few months away.
String longDay(DateTime d, {DateTime? from}) {
  final near = from != null && (d.year == from.year || daysBetween(from, d).abs() < 120);
  return DateFormat(near ? 'EEEE, d MMMM' : 'EEEE, d MMMM yyyy').format(d);
}

/// "28 January"
String dayMonth(DateTime d) => DateFormat('d MMMM').format(d);

/// Where today falls in an event.
enum Phase { undated, ahead, live, over }

class When {
  When(String? startsOn, String? endsOn, {DateTime? now}) : start = dayOf(startsOn) ?? dayOf(endsOn), end = dayOf(endsOn) ?? dayOf(startsOn), day = today(now);
  final DateTime? start, end;
  final DateTime day;

  Phase get phase => start == null
      ? Phase.undated
      : day.isBefore(start!)
      ? Phase.ahead
      : day.isAfter(end!)
      ? Phase.over
      : Phase.live;
  int get days => start == null ? 0 : daysBetween(start!, end!) + 1;

  /// Which day of the event [d] (default: today) is, from 1. Null outside it.
  int? nth([DateTime? d]) {
    final x = d ?? day;
    if (start == null || x.isBefore(start!) || x.isAfter(end!)) return null;
    return daysBetween(start!, x) + 1;
  }

  int get daysToGo => start == null ? 0 : daysBetween(day, start!);

  /// "11 days to go", "Tomorrow".
  String? get countdown => phase != Phase.ahead
      ? null
      : daysToGo == 1
      ? 'Tomorrow'
      : '${num0(daysToGo)} days to go';
}

/// "since lunch", "since this morning", "since yesterday", "since Saturday", "since 12 January": when
/// you last looked, the way people say it.
String sinceWords(DateTime since, {DateTime? now}) {
  final n = now ?? DateTime.now(), s = since.toLocal();
  final ago = daysBetween(s, n);
  if (ago <= 0) {
    if (n.difference(s).inMinutes < 60) return 'in the last hour';
    if (s.hour < 5) return 'since last night';
    if (s.hour < 11) return 'since this morning';
    if (s.hour < 15) return 'since lunch';
    return 'since ${DateFormat('h a').format(s).toLowerCase()}';
  }
  if (ago == 1) return s.hour >= 18 ? 'since last night' : 'since yesterday';
  if (ago < 7) return 'since ${DateFormat('EEEE').format(s)}';
  return 'since ${DateFormat(s.year == n.year ? 'd MMMM' : 'd MMM yyyy').format(s)}';
}

/// A chapter's heading, its quieter date line, and its label for the day dock.
class ChapterWords {
  const ChapterWords(this.title, this.date, this.dockBig, this.dockSmall);
  final String title;

  /// "Mon 25 Jan, day 3 of 6". Empty when there's nothing honest to say.
  final String date;
  final String dockBig;
  final String? dockSmall;

  factory ChapterWords.of(Chapter c, When event, {DateTime? now}) {
    final day = c.from;
    switch (c.kind) {
      case 'later':
        return const ChapterWords('No date', "Files that don't say when", 'Other', null);
      case 'unfiled':
        return const ChapterWords('Not in an album', '', 'Other', null);
      case 'album':
        final a = c.from, b = c.to;
        final f = DateFormat('EEE d MMM');
        return ChapterWords(c.title ?? 'Album', a == null || b == null ? '' : a == b ? f.format(a) : '${f.format(a)} to ${f.format(b)}', c.title ?? 'Album', null);
    }
    if (day == null) return const ChapterWords('No date', '', 'Other', null);
    final t = today(now), ago = daysBetween(day, t), nth = event.nth(day);
    final within = nth != null && event.days > 1 ? ', day $nth of ${event.days}' : '';
    final title = ago == 0
        ? 'Today'
        : ago == 1
        ? 'Yesterday'
        : nth != null && event.days <= 7
        ? DateFormat('EEEE').format(day)
        : DateFormat('d MMMM').format(day);
    final showsDate = title == DateFormat('d MMMM').format(day);
    final showsWeekday = title == DateFormat('EEEE').format(day);
    final year = day.year == t.year || (event.days > 0 && event.days <= 31) ? '' : ' yyyy';
    final date = DateFormat(showsDate
        ? 'EEEE$year'
        : showsWeekday
        ? 'd MMMM$year'
        : 'EEE d MMM$year').format(day);
    return ChapterWords(title, '$date$within', '${day.day}', ago == 0 ? 'Today' : DateFormat('EEE').format(day));
  }
}

/// "Tue 26 Jan, 6:21 pm" on the camera's clock.
String takenLine(DateTime? t, {bool withYear = false}) =>
    t == null ? 'No date on the file' : '${DateFormat(withYear ? 'EEE d MMM yyyy' : 'EEE d MMM').format(t)}, ${clock(t)}';

String clock(DateTime t) => DateFormat('h:mm a').format(t).toLowerCase();

/// "8 to 9 pm", "11 am to noon".
String hourSpan(int hour) {
  String h(int x) => x == 0 || x == 24
      ? 'midnight'
      : x == 12
      ? 'noon'
      : '${x % 12} ${x < 12 ? 'am' : 'pm'}';
  final a = h(hour), b = h(hour + 1);
  final sa = a.split(' '), sb = b.split(' ');
  if (sa.length == 2 && sb.length == 2 && sa[1] == sb[1]) return '${sa[0]} to $b';
  return '$a to $b';
}

/// A small number in words: "Three days".
String inWords(int n) => const ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'].elementAtOrNull(n) ?? num0(n);

// ─── Rolls ─────────────────────────────────────────────────────────────────

/// A roll of film is 36 photos: the app's one bit of counting for fun.
const rollSize = 36;

String rollLine(int n) => n >= rollSize * 2
    ? "That's ${num0(n ~/ rollSize)} full rolls."
    : n >= rollSize
    ? "That's one full roll."
    : '${rollSize - n} more and you fill a roll.';

/// "That's nearly six rolls.", or null when it isn't one yet.
String? rollsWorth(int n) {
  final full = n ~/ rollSize, part = n % rollSize / rollSize;
  if (n < rollSize * .85) return null;
  String many(int k) => k == 1 ? 'one roll' : '${inWords(k).toLowerCase()} rolls';
  if (part >= .8) return "That's nearly ${many(full + 1)}.";
  if (part <= .1) return "That's ${full == 1 ? 'one full roll' : '${inWords(full).toLowerCase()} full rolls'}.";
  return "That's more than ${many(full)}.";
}

/// "1 full roll, 11 of 36 on the next"
String rollProgress(int n) {
  final full = n ~/ rollSize, rest = n % rollSize;
  if (rest == 0 && full > 0) return plural(full, 'full roll');
  return '${full > 0 ? '${plural(full, 'full roll')}, ' : ''}$rest of $rollSize on ${full > 0 ? 'the next' : 'the first'}';
}
