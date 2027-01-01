import 'package:flutter/material.dart';

/// The app's navigator, for opening screens from outside the widget tree (links, notifications).
final appNavigatorKey = GlobalKey<NavigatorState>();

/// The tab showing on the home screen: Events, You, People, Me.
enum HomeTab { events, you, people, me }

final homeTab = ValueNotifier<HomeTab>(HomeTab.events);

/// Whose photos the You tab shows. Null: your own.
final youPerson = ValueNotifier<String?>(null);

/// Back to the home screen, on [tab].
void goHome(HomeTab tab) {
  appNavigatorKey.currentState?.popUntil((r) => r.isFirst);
  homeTab.value = tab;
}
