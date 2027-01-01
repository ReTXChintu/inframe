import 'package:flutter/foundation.dart';

/// "Something about your events changed": a photo landed, an event was made, joined or left, a face
/// was added. The tabs listen and look again.
class Changes extends ChangeNotifier {
  Changes._();
  static final instance = Changes._();
  void bump() => notifyListeners();
}

final changes = Changes.instance;
