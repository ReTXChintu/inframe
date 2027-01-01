import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';

import '../api/api.dart';
import '../util/format.dart';

/// The last answers from the server, kept on the phone so events still open without internet.
/// Forgotten at sign-out.
class Keep {
  Keep._();
  static Directory? _dir;

  static Future<File?> _file(String key) async {
    try {
      final d = _dir ??= Directory('${(await getApplicationSupportDirectory()).path}/kept');
      return File('${d.path}/${key.replaceAll(RegExp(r'[^\w-]'), '_')}.json');
    } catch (_) {
      return null; // nowhere to keep things (tests)
    }
  }

  static Future<Map<String, dynamic>?> read(String key) async {
    try {
      final f = await _file(key);
      if (f == null || !await f.exists()) return null;
      return Map<String, dynamic>.from(jsonDecode(await f.readAsString()) as Map);
    } catch (_) {
      return null;
    }
  }

  static Future<void> write(String key, Map<String, dynamic> json) async {
    try {
      final f = await _file(key);
      if (f == null) return;
      await f.parent.create(recursive: true);
      await f.writeAsString(jsonEncode(json));
    } catch (e) {
      debugPrint('keep: could not write $key: $e');
    }
  }

  static Future<void> clear() async {
    try {
      final f = await _file('x');
      if (f != null && await f.parent.exists()) await f.parent.delete(recursive: true);
    } catch (e) {
      debugPrint('keep: could not clear: $e');
    }
  }
}

/// One screen's data: loading, there, failed, or an older copy because there's no internet.
class Loaded<T> extends ChangeNotifier {
  Loaded({required this.fetch, required this.parse, this.keepAs});

  final Future<Map<String, dynamic>> Function() fetch;
  final T Function(Map<String, dynamic> json) parse;

  /// Keep the answer on the phone under this name.
  final String? keepAs;

  T? data;
  Object? error;
  bool loading = false;

  /// Showing what the phone kept, because the server can't be reached.
  bool old = false;
  bool _gone = false;
  int _turn = 0;

  bool get offline => isOffline(error);
  bool get first => data == null && error == null;

  Future<void> load() async {
    final turn = ++_turn;
    loading = true;
    _tell();
    if (data == null && keepAs != null) {
      final kept = await Keep.read(keepAs!);
      if (kept != null && data == null && turn == _turn) {
        try {
          data = parse(kept);
          _tell();
        } catch (_) {
          // An older app's shape: the server's answer replaces it.
        }
      }
    }
    try {
      final json = await fetch();
      if (turn != _turn) return;
      data = parse(json);
      error = null;
      old = false;
      if (keepAs != null) unawaited(Keep.write(keepAs!, json));
    } on ApiException catch (e) {
      if (turn != _turn) return;
      error = e;
      old = data != null && isOffline(e);
    } finally {
      if (turn == _turn) {
        loading = false;
        _tell();
      }
    }
  }

  void set(T value) {
    data = value;
    _tell();
  }

  void _tell() {
    if (!_gone) notifyListeners();
  }

  @override
  void dispose() {
    _gone = true;
    super.dispose();
  }
}
