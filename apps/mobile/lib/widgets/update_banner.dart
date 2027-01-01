import 'package:flutter/foundation.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/api.dart';

/// The server publishes `/app-version.json` next to `/inframe.apk` on every release. If its build
/// number is newer than ours, the app says so and offers the download.
class AppUpdate extends ChangeNotifier {
  AppUpdate._();
  static final instance = AppUpdate._();

  /// This app: "1.8.0".
  String version = '';

  /// The newer one, when there is one.
  String? newer;
  String? _url;
  bool looking = false;

  /// Looks for a newer version. False when the server didn't answer.
  Future<bool> check() async {
    looking = true;
    notifyListeners();
    try {
      final info = await PackageInfo.fromPlatform();
      version = info.version;
      final latest = await api.publicJson('/app-version.json');
      if (latest == null) return false;
      final theirs = int.tryParse('${latest['build'] ?? ''}') ?? 0, ours = int.tryParse(info.buildNumber) ?? 0;
      newer = theirs > ours ? '${latest['version'] ?? ''}' : null;
      _url = api.resolve('${latest['url'] ?? '/inframe.apk'}');
      return true;
    } catch (_) {
      return false;
    } finally {
      looking = false;
      notifyListeners();
    }
  }

  Future<bool> download() async {
    final url = _url;
    if (url == null) return false;
    try {
      return await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
    } catch (_) {
      return false;
    }
  }

  @visibleForTesting
  void pretend({required String version, String? newer}) {
    this.version = version;
    this.newer = newer;
    notifyListeners();
  }
}

final appUpdate = AppUpdate.instance;
