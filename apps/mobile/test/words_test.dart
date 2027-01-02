import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:inframe/api/models.dart';
import 'package:inframe/screens/join_screen.dart';
import 'package:inframe/state/deep_links.dart';
import 'package:inframe/util/format.dart';

final _now = DateTime(2027, 1, 26, 14, 30);

Chapter _day(String key) => Chapter({'key': key, 'kind': 'day', 'from': key, 'to': key, 'items': <dynamic>[]});

TextEditingValue _type(String text, {String before = ''}) =>
    const JoinCodeFormatter().formatEditUpdate(TextEditingValue(text: before), TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length)));

void main() {
  test('dates of an event', () {
    expect(shortDates('2027-01-23', '2027-01-28'), '23–28 Jan 2027');
    expect(shortDates('2027-01-30', '2027-02-02'), '30 Jan – 2 Feb 2027');
    expect(shortDates('2026-12-30', '2027-01-02'), '30 Dec 2026 – 2 Jan 2027');
    expect(shortDates('2026-11-08', null), '8 Nov 2026');
    expect(shortDates(null, null), isNull);
  });

  test('where today falls in an event', () {
    final goa = When('2027-01-23', '2027-01-28', now: _now);
    expect(goa.phase, Phase.live);
    expect(goa.nth(), 4);
    expect(goa.days, 6);
    expect(When('2027-01-27', null, now: _now).countdown, 'Tomorrow');
    expect(When('2027-02-06', null, now: _now).countdown, '11 days to go');
    expect(When('2027-01-20', '2027-01-25', now: _now).phase, Phase.over);
    expect(When(null, null, now: _now).phase, Phase.undated);
  });

  test('since you last looked, the way people say it', () {
    String since(DateTime d) => sinceWords(d, now: _now);
    expect(since(DateTime(2027, 1, 26, 14)), 'in the last hour');
    expect(since(DateTime(2027, 1, 26, 12, 30)), 'since lunch');
    expect(since(DateTime(2027, 1, 26, 8)), 'since this morning');
    expect(since(DateTime(2027, 1, 25, 21)), 'since last night');
    expect(since(DateTime(2027, 1, 25, 10)), 'since yesterday');
    expect(since(DateTime(2027, 1, 23, 10)), 'since Saturday');
    expect(since(DateTime(2027, 1, 2, 10)), 'since 2 January');
  });

  test('chapters are called by their day', () {
    final goa = When('2027-01-23', '2027-01-28', now: _now);
    ChapterWords words(String day) => ChapterWords.of(_day(day), goa, now: _now);
    expect((words('2027-01-26').title, words('2027-01-26').date), ('Today', 'Tue 26 Jan, day 4 of 6'));
    expect(words('2027-01-25').title, 'Yesterday');
    expect((words('2027-01-23').title, words('2027-01-23').date), ('Saturday', '23 January, day 1 of 6'));
    expect((words('2027-01-23').dockBig, words('2027-01-23').dockSmall), ('23', 'Sat'));
    // A photo from before the event isn't given a day of it.
    expect(words('2027-01-20').date, isNot(contains(', day')));
    expect(ChapterWords.of(Chapter({'key': 'later', 'kind': 'later', 'items': <dynamic>[]}), goa, now: _now).title, 'No date');
  });

  test('rolls of 36, and the busiest hour', () {
    expect(rollsWorth(12), isNull);
    expect(rollsWorth(214), "That's nearly six rolls.");
    expect(rollsWorth(72), "That's two full rolls.");
    expect(rollsWorth(90), "That's more than two rolls.");
    expect(rollLine(30), '6 more and you fill a roll.');
    expect(hourSpan(20), '8 to 9 pm');
    expect(hourSpan(11), '11 am to noon');
    expect(hourSpan(23), '11 pm to midnight');
  });

  test('counts', () {
    expect(num0(128400), '1,28,400');
    expect(photosAndVideos(42, 1), '42 photos, 1 video');
    expect(photosAndVideos(0, 0), '0 photos');
    expect(photosAndVideos(0, 3), '3 videos');
    expect(mediaWord([true, false]), 'files');
    expect(mediaWord([true]), 'video');
  });

  test('a join code, typed, pasted or scanned', () {
    expect(extractJoinCode('goag-2327'), 'GOAG2327');
    expect(extractJoinCode('https://in-frame.duckdns.org/join/GOAG-2327'), 'GOAG2327');
    expect(extractJoinCode('hello'), isNull);
    expect(_type('goag').text, 'GOAG');
    expect(_type('goag2').text, 'GOAG-2');
    expect(_type('goag2').selection.baseOffset, 6);
    expect(_type('goag 2327 99').text, 'GOAG-2327');
    expect(_type('https://in-frame.duckdns.org/join/GOAG2327').text, 'GOAG-2327');
  });

  test('which part of an event a link asks for', () {
    ({String? view, String? personId, bool recap}) part(String q) => eventPartFromLink(Uri.parse('inframe://app/events/e-1$q'));
    expect(part('?view=me').view, 'me');
    expect(part('?view=person&personId=p-1').personId, 'p-1');
    expect(part('?view=person').view, isNull);
    expect(part('?view=everything').view, isNull);
    expect(part('?play=recap').recap, isTrue);
    expect(part('').recap, isFalse);
  });

  test("Google's page coming back", () {
    expect(storageReturnFromLink(Uri.parse('inframe://app/storage?storage=connected')), 'connected');
    expect(storageReturnFromLink(Uri.parse('inframe://app/storage')), '');
    expect(storageReturnFromLink(Uri.parse('inframe://app/events/e-1')), isNull);
    expect(storageReturnFromLink(Uri.parse('https://evil.example/storage?storage=connected')), isNull);
  });
}
