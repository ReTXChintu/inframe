import 'dart:async';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

import 'support/fonts.dart';

/// Runs around every test file: the app's real fonts, so text takes the room it takes on a phone, and
/// an empty in-memory keychain for each test.
Future<void> testExecutable(FutureOr<void> Function() testMain) async {
  setUpAll(loadFonts);
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));
  await testMain();
}
