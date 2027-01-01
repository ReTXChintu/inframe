import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// The three looks, the same names as in SpendLog. Pop is the default.
enum DsLook {
  pop('Pop'),
  night('Night'),
  clean('Clean');

  const DsLook(this.label);
  final String label;
}

/// One look's colours, heading font and card corner (docs/redesign-2026-12/SPEC.md).
/// Field names mirror the design's CSS custom properties, so the two read the same.
///
/// [p] is a fill, never a text colour: pink text is always [pk].
@immutable
class DsColors extends ThemeExtension<DsColors> {
  const DsColors({
    required this.look,
    required this.bg,
    required this.card,
    required this.soft,
    required this.line,
    required this.ink,
    required this.sub,
    required this.p,
    required this.pt,
    required this.pk,
    required this.a,
    required this.at,
    required this.hero,
    required this.ht,
    required this.hs,
    required this.hk,
    required this.good,
    required this.bad,
    required this.display,
    required this.rad,
    required this.tight,
  });

  final DsLook look;

  /// Page, card, quiet fill, hairline.
  final Color bg, card, soft, line;

  /// Text and quieter text.
  final Color ink, sub;

  /// The app's colour as a fill, text on it, and the same colour as text.
  final Color p, pt, pk;

  /// The second colour (sky) and text on it.
  final Color a, at;

  /// The big poster cards: fill, text, quieter text, and a faint shape on it.
  final Color hero, ht, hs, hk;
  final Color good, bad;

  /// Heading font.
  final String display;

  /// Card corner.
  final double rad;

  /// Letter spacing of headings, in em.
  final double tight;

  bool get isDark => look == DsLook.night;

  static const pop = DsColors(
    look: DsLook.pop,
    bg: Color(0xFFFFF6F7),
    card: Color(0xFFFFFFFF),
    soft: Color(0xFFFFE6EB),
    line: Color(0xFFF5CFD8),
    ink: Color(0xFF26090F),
    sub: Color(0xFF6E4650),
    p: Color(0xFFFF5C86),
    pt: Color(0xFF26090F),
    pk: Color(0xFFB80F45),
    a: Color(0xFFA9E4FF),
    at: Color(0xFF062A3C),
    hero: Color(0xFFFF5C86),
    ht: Color(0xFF26090F),
    hs: Color(0xFF4F1323),
    hk: Color(0x2926090F),
    good: Color(0xFF0B7A4B),
    bad: Color(0xFFB3261E),
    display: 'Baloo 2',
    rad: 22,
    tight: 0,
  );

  static const night = DsColors(
    look: DsLook.night,
    bg: Color(0xFF110D0F),
    card: Color(0xFF1C1618),
    soft: Color(0xFF2A2124),
    line: Color(0xFF3D3034),
    ink: Color(0xFFFBF1F3),
    sub: Color(0xFFC9B3B9),
    p: Color(0xFFFF8FAB),
    pt: Color(0xFF22070E),
    pk: Color(0xFFFF9DB5),
    a: Color(0xFF7FD3F7),
    at: Color(0xFF06202D),
    hero: Color(0xFF2C1820),
    ht: Color(0xFFFBF1F3),
    hs: Color(0xFFDDBFC8),
    hk: Color(0x29FFFFFF),
    good: Color(0xFF5ED9A0),
    bad: Color(0xFFFF8A80),
    display: 'Sora',
    rad: 18,
    tight: -.02,
  );

  static const clean = DsColors(
    look: DsLook.clean,
    bg: Color(0xFFFFFFFF),
    card: Color(0xFFFFFFFF),
    soft: Color(0xFFF5F3F4),
    line: Color(0xFFE5E0E2),
    ink: Color(0xFF141113),
    sub: Color(0xFF5F585B),
    p: Color(0xFFC2185B),
    pt: Color(0xFFFFFFFF),
    pk: Color(0xFFB0124F),
    a: Color(0xFFD9F1FD),
    at: Color(0xFF0B3A52),
    hero: Color(0xFFC2185B),
    ht: Color(0xFFFFFFFF),
    hs: Color(0xFFFFFFFF),
    hk: Color(0x42FFFFFF),
    good: Color(0xFF0B7A4B),
    bad: Color(0xFFB3261E),
    display: Ds.sans,
    rad: 16,
    tight: -.02,
  );

  static DsColors ofLook(DsLook look) => switch (look) {
    DsLook.pop => pop,
    DsLook.night => night,
    DsLook.clean => clean,
  };

  /// The look around [context]. Pop when the surrounding theme isn't one of ours (some tests).
  static DsColors of(BuildContext context) => Theme.of(context).extension<DsColors>() ?? pop;

  /// A heading: the display font at 800.
  TextStyle h(double size, {Color? color, double height = 1.08, double? em}) => TextStyle(
    fontFamily: display,
    fontSize: size,
    height: height,
    fontWeight: FontWeight.w800,
    letterSpacing: (em ?? tight) * size,
    color: color ?? ink,
    leadingDistribution: TextLeadingDistribution.even,
    fontFeatures: Ds.tabular,
  );

  /// Body text.
  TextStyle t(double size, {FontWeight w = FontWeight.w400, Color? color, double height = 1.4}) => TextStyle(
    fontFamily: Ds.sans,
    fontSize: size,
    height: height,
    fontWeight: w,
    color: color ?? ink,
    leadingDistribution: TextLeadingDistribution.even,
  );

  /// Quiet text under a title.
  TextStyle get subText => t(13, color: sub);

  @override
  DsColors copyWith() => this;

  @override
  DsColors lerp(ThemeExtension<DsColors>? other, double t) {
    if (other is! DsColors) return this;
    Color l(Color a, Color b) => Color.lerp(a, b, t)!;
    final near = t < .5 ? this : other;
    return DsColors(
      look: near.look,
      bg: l(bg, other.bg),
      card: l(card, other.card),
      soft: l(soft, other.soft),
      line: l(line, other.line),
      ink: l(ink, other.ink),
      sub: l(sub, other.sub),
      p: l(p, other.p),
      pt: l(pt, other.pt),
      pk: l(pk, other.pk),
      a: l(a, other.a),
      at: l(at, other.at),
      hero: l(hero, other.hero),
      ht: l(ht, other.ht),
      hs: l(hs, other.hs),
      hk: l(hk, other.hk),
      good: l(good, other.good),
      bad: l(bad, other.bad),
      display: near.display,
      rad: rad + (other.rad - rad) * t,
      tight: near.tight,
    );
  }
}

extension DsContext on BuildContext {
  DsColors get ds => DsColors.of(this);
}

/// Sizes, colours that never change with the look, and small helpers.
abstract final class Ds {
  static const sans = 'Plus Jakarta Sans';
  static const pad = 16.0;
  static const tabular = [FontFeature.tabularFigures()];

  /// The photo viewer: near black in every look.
  static const stage = Color(0xFF0B0708);

  /// Behind the camera and the selfie ring.
  static const booth = Color(0xFF12090C);

  /// Behind a frame that has no picture yet, on dark.
  static const unexposed = Color(0xFF2A1A1F);

  /// The dark film strip.
  static const film = Color(0xFF170C0F);

  /// Pink on dark, whatever the look: hearts, the live dot, the ring.
  static const rose = Color(0xFFFF7FA0);
  static const roseDeep = Color(0xFFFF5C86);
  static const rosePale = Color(0xFFFFB3C6);
  static const sky = Color(0xFFA9E4FF);

  /// Quiet text on dark.
  static const onDark = Color(0xFFE3CDD3);

  /// Text written on a white print.
  static const printInk = Color(0xFF26090F);
  static const printSub = Color(0xFF6E4650);

  static const settle = Cubic(.2, .9, .3, 1);
  static const bounce = Cubic(.2, 1.1, .4, 1);

  /// The status bar's icons for this look, or white ones over a photo.
  static SystemUiOverlayStyle bars(DsColors c, {bool onPhoto = false}) {
    final light = onPhoto || c.isDark;
    return SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness: light ? Brightness.light : Brightness.dark,
      statusBarBrightness: light ? Brightness.dark : Brightness.light,
      systemNavigationBarColor: onPhoto ? stage : c.card,
      systemNavigationBarIconBrightness: light ? Brightness.light : Brightness.dark,
    );
  }
}

/// Whether the phone asks for less movement: every entrance, bloom and pulse then simply is.
bool stillness(BuildContext context) => MediaQuery.maybeDisableAnimationsOf(context) ?? false;

/// The Material theme for a look. Most of the app draws its own widgets (widgets/ds); this keeps
/// everything Material shows by itself (menus, selection handles, licences) in the same colours.
ThemeData dsTheme(DsColors c) {
  final b = c.isDark ? Brightness.dark : Brightness.light;
  final r14 = BorderRadius.circular(14);
  final body = c.t(14.5);
  final button = c.t(14.5, w: FontWeight.w700, height: 1.2);
  OutlineInputBorder ob(Color col, double w) => OutlineInputBorder(borderRadius: r14, borderSide: BorderSide(color: col, width: w));

  return ThemeData(
    useMaterial3: true,
    brightness: b,
    colorScheme: ColorScheme(
      brightness: b,
      primary: c.p,
      onPrimary: c.pt,
      primaryContainer: c.soft,
      onPrimaryContainer: c.ink,
      secondary: c.a,
      onSecondary: c.at,
      secondaryContainer: c.soft,
      onSecondaryContainer: c.ink,
      error: c.bad,
      onError: c.bg,
      surface: c.bg,
      onSurface: c.ink,
      onSurfaceVariant: c.sub,
      surfaceContainerLowest: c.bg,
      surfaceContainerLow: c.card,
      surfaceContainer: c.card,
      surfaceContainerHigh: c.card,
      surfaceContainerHighest: c.soft,
      outline: c.line,
      outlineVariant: c.line,
      inverseSurface: c.ink,
      onInverseSurface: c.bg,
      inversePrimary: c.p,
      surfaceTint: Colors.transparent,
    ),
    scaffoldBackgroundColor: c.bg,
    canvasColor: c.bg,
    fontFamily: Ds.sans,
    textTheme: TextTheme(
      headlineMedium: c.h(29),
      headlineSmall: c.h(22),
      titleLarge: c.h(24),
      titleMedium: c.t(16, w: FontWeight.w700),
      titleSmall: c.t(14.5, w: FontWeight.w700),
      bodyLarge: c.t(15.5),
      bodyMedium: body,
      bodySmall: c.subText,
      labelLarge: button,
      labelMedium: c.t(12.5, w: FontWeight.w600, color: c.sub),
      labelSmall: c.t(12, w: FontWeight.w600, color: c.sub),
    ),
    extensions: [c],
    splashFactory: InkSparkle.splashFactory,
    splashColor: c.ink.withValues(alpha: .05),
    highlightColor: c.ink.withValues(alpha: .04),
    dividerTheme: DividerThemeData(color: c.line, thickness: 1, space: 1),
    appBarTheme: AppBarTheme(
      backgroundColor: c.bg,
      foregroundColor: c.ink,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: c.h(22),
      systemOverlayStyle: Ds.bars(c),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: ButtonStyle(
        backgroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.disabled) ? c.soft : c.p),
        foregroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.disabled) ? c.sub : c.pt),
        minimumSize: const WidgetStatePropertyAll(Size(44, 48)),
        padding: const WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: 18)),
        shape: WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: r14)),
        textStyle: WidgetStatePropertyAll(button),
        elevation: const WidgetStatePropertyAll(0),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: ButtonStyle(
        foregroundColor: WidgetStatePropertyAll(c.pk),
        minimumSize: const WidgetStatePropertyAll(Size(44, 44)),
        shape: WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: r14)),
        textStyle: WidgetStatePropertyAll(c.t(13.5, w: FontWeight.w700, height: 1.2)),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: c.card,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      hintStyle: c.t(15.5, color: c.sub, height: 1.35),
      helperStyle: c.subText,
      errorStyle: c.t(13.5, w: FontWeight.w600, color: c.bad),
      counterStyle: c.subText,
      border: ob(c.line, 1.5),
      enabledBorder: ob(c.line, 1.5),
      focusedBorder: ob(c.pk, 2),
      errorBorder: ob(c.bad, 1.5),
      focusedErrorBorder: ob(c.bad, 2),
      disabledBorder: ob(c.line, 1.5),
      suffixIconColor: c.ink,
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: c.bg,
      elevation: 0,
      surfaceTintColor: Colors.transparent,
      barrierColor: const Color(0x8F0E0609),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26)),
      titleTextStyle: c.h(24),
      contentTextStyle: c.t(15),
    ),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: Colors.transparent,
      modalBackgroundColor: Colors.transparent,
      modalBarrierColor: Color(0x8F0E0609),
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      modalElevation: 0,
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: c.p, linearTrackColor: c.soft, circularTrackColor: Colors.transparent, refreshBackgroundColor: c.card),
    textSelectionTheme: TextSelectionThemeData(cursorColor: c.pk, selectionColor: c.p.withValues(alpha: .35), selectionHandleColor: c.pk),
    pageTransitionsTheme: const PageTransitionsTheme(builders: {TargetPlatform.android: PredictiveBackPageTransitionsBuilder()}),
  );
}

ThemeData themeFor(DsLook look) => dsTheme(DsColors.ofLook(look));
