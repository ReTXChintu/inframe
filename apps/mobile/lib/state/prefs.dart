import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../theme.dart';

/// Choices that live on this phone, not in the account: how the app looks, and whether photos wait
/// for Wi-Fi. Kept beside the sign-in in the phone's secure storage, so nothing new is needed for it.
class Prefs extends ChangeNotifier {
  Prefs._();
  static final Prefs instance = Prefs._();

  static const _storage = FlutterSecureStorage();
  static const _lookKey = 'inframe.look';
  static const _wifiKey = 'inframe.wifiOnly';

  DsLook _look = DsLook.pop;
  bool _wifiOnly = false;

  DsLook get look => _look;
  bool get wifiOnly => _wifiOnly;

  Future<void> load() async {
    final look = await _read(_lookKey), wifi = await _read(_wifiKey);
    _look = DsLook.values.asNameMap()[look] ?? DsLook.pop;
    _wifiOnly = wifi == 'yes';
    notifyListeners();
  }

  Future<void> setLook(DsLook v) async {
    if (v == _look) return;
    _look = v;
    notifyListeners();
    await _write(_lookKey, v.name);
  }

  Future<void> setWifiOnly(bool v) async {
    if (v == _wifiOnly) return;
    _wifiOnly = v;
    notifyListeners();
    await _write(_wifiKey, v ? 'yes' : 'no');
  }

  static Future<String?> _read(String key) async {
    try {
      return await _storage.read(key: key);
    } catch (_) {
      return null; // unreadable: the default will do
    }
  }

  static Future<void> _write(String key, String value) async {
    try {
      await _storage.write(key: key, value: value);
    } catch (e) {
      debugPrint('prefs: could not save $key: $e');
    }
  }
}

final prefs = Prefs.instance;
