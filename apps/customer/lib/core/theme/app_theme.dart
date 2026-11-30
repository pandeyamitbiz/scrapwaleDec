import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// Design tokens from assets/design-tokens.json (comfortable density, app type scale).
class Sp {
  static const double s1 = 4,
      s2 = 8,
      s3 = 12,
      s4 = 16,
      s5 = 20,
      s6 = 24,
      s8 = 32,
      s10 = 40,
      s12 = 48,
      s16 = 64;
}

class Rd {
  static const double sm = 8, md = 12, lg = 16;
  static BorderRadius get mdR => BorderRadius.circular(md);
  static BorderRadius get lgR => BorderRadius.circular(lg);
}

class Motion {
  static const fast = Duration(milliseconds: 120);
  static const base = Duration(milliseconds: 200);
  static const slow = Duration(milliseconds: 320);
  static const curve = Cubic(0.2, 0, 0, 1);
}

@immutable
class AppColors extends ThemeExtension<AppColors> {
  const AppColors({
    required this.brand,
    required this.primary,
    required this.primaryPressed,
    required this.primarySubtle,
    required this.onPrimary,
    required this.secondary,
    required this.bg,
    required this.bgSubtle,
    required this.surface,
    required this.sunken,
    required this.border,
    required this.borderStrong,
    required this.text,
    required this.textMuted,
    required this.success,
    required this.successSubtle,
    required this.warning,
    required this.warningSubtle,
    required this.danger,
    required this.dangerSubtle,
    required this.dangerText,
    required this.info,
    required this.infoSubtle,
    required this.heroBg,
    required this.heroDecoA,
    required this.heroDecoB,
    required this.scrim,
    required this.accent,
    required this.accentSubtle,
    required this.brandBlue,
    required this.disabledBg,
    required this.disabledBorder,
    required this.disabledText,
  });

  final Color brand,
      primary,
      primaryPressed,
      primarySubtle,
      onPrimary,
      secondary;
  final Color bg,
      bgSubtle,
      surface,
      sunken,
      border,
      borderStrong,
      text,
      textMuted;
  final Color success,
      successSubtle,
      warning,
      warningSubtle,
      danger,
      dangerSubtle,
      dangerText;
  final Color info, infoSubtle, heroBg, heroDecoA, heroDecoB, scrim;
  final Color accent,
      accentSubtle,
      brandBlue,
      disabledBg,
      disabledBorder,
      disabledText;

  static const light = AppColors(
    brand: Color(0xFF22B24C),
    primary: Color(0xFF15803D),
    primaryPressed: Color(0xFF0C4D26),
    primarySubtle: Color(0xFFEAF8EE),
    onPrimary: Color(0xFFFFFFFF),
    secondary: Color(0xFF0F3D46),
    bg: Color(0xFFFFFFFF),
    bgSubtle: Color(0xFFF7F9F9),
    surface: Color(0xFFFFFFFF),
    sunken: Color(0xFFEEF2F3),
    border: Color(0xFFDCE3E5),
    borderStrong: Color(0xFF6B7B80),
    text: Color(0xFF14232A),
    textMuted: Color(0xFF55656A),
    success: Color(0xFF15803D),
    successSubtle: Color(0xFFEAF8EE),
    warning: Color(0xFF92400E),
    warningSubtle: Color(0xFFFFF4E0),
    danger: Color(0xFFC92A2A),
    dangerSubtle: Color(0xFFFEECEC),
    dangerText: Color(0xFFA61E1E),
    info: Color(0xFF3B5BDB),
    infoSubtle: Color(0xFFEDF1FE),
    heroBg: Color(0xFF15803D),
    heroDecoA: Color(0xFF22B24C),
    heroDecoB: Color(0xFF7CD495),
    scrim: Color(0x660A2C33),
    accent: Color(0xFF3B5BDB),
    accentSubtle: Color(0xFFEDF1FE),
    brandBlue: Color(0xFF4C6EF5),
    disabledBg: Color(0xFFEEF2F3),
    disabledBorder: Color(0xFFC3CDD0),
    disabledText: Color(0xFF6B7B80),
  );

  static const dark = AppColors(
    brand: Color(0xFF4BC36D),
    primary: Color(0xFF22B24C),
    primaryPressed: Color(0xFF7CD495),
    primarySubtle: Color(0xFF0F3D46),
    onPrimary: Color(0xFF0A2C33),
    secondary: Color(0xFF0F3D46),
    bg: Color(0xFF0A2C33),
    bgSubtle: Color(0xFF0F3D46),
    surface: Color(0xFF0F3D46),
    sunken: Color(0xFF164B56),
    border: Color(0xFF164B56),
    borderStrong: Color(0xFF6FA3AE),
    text: Color(0xFFF7F9F9),
    textMuted: Color(0xFFC2D9DE),
    success: Color(0xFF4BC36D),
    successSubtle: Color(0xFF0F3D46),
    warning: Color(0xFFF6C26B),
    warningSubtle: Color(0xFF3A3118),
    danger: Color(0xFFF59A9A),
    dangerSubtle: Color(0xFF3A1E22),
    dangerText: Color(0xFFF59A9A),
    info: Color(0xFF9DB0F9),
    infoSubtle: Color(0xFF0F3D46),
    heroBg: Color(0xFF116A33),
    heroDecoA: Color(0xFF22B24C),
    heroDecoB: Color(0xFF7CD495),
    scrim: Color(0x660A2C33),
    accent: Color(0xFF9DB0F9),
    accentSubtle: Color(0xFF164B56),
    brandBlue: Color(0xFF9DB0F9),
    disabledBg: Color(0xFF164B56),
    disabledBorder: Color(0xFF164B56),
    disabledText: Color(0xFF6FA3AE),
  );

  @override
  AppColors copyWith() => this;

  @override
  AppColors lerp(ThemeExtension<AppColors>? other, double t) =>
      t < .5 ? this : (other as AppColors? ?? this);
}

extension AppThemeX on BuildContext {
  AppColors get c => Theme.of(this).extension<AppColors>()!;
  TextTheme get tt => Theme.of(this).textTheme;
  bool get isHindi => Localizations.localeOf(this).languageCode == 'hi';
}

/// Type scale from `type-scale-app` (Hindi gets taller line heights).
class AppText {
  static TextStyle _s(
    Color color,
    double size,
    double line,
    FontWeight w, {
    bool hi = false,
    double hiLine = 0,
  }) => GoogleFonts.poppins(
    fontSize: size,
    height: (hi ? hiLine : line) / size,
    fontWeight: w,
    color: color,
  ).copyWith(fontFamilyFallback: const ['Noto Sans Devanagari']);

  static TextTheme build(AppColors c, {required bool hi}) => TextTheme(
    displayMedium: _s(c.text, 28, 36, FontWeight.w600, hi: hi, hiLine: 40),
    titleLarge: _s(c.text, 22, 28, FontWeight.w600, hi: hi, hiLine: 32),
    titleMedium: _s(c.text, 18, 24, FontWeight.w600, hi: hi, hiLine: 28),
    bodyLarge: _s(c.text, 16, 24, FontWeight.w400, hi: hi, hiLine: 28),
    labelLarge: _s(c.text, 16, 24, FontWeight.w500, hi: hi, hiLine: 28),
    bodyMedium: _s(c.text, 14, 20, FontWeight.w400, hi: hi, hiLine: 24),
    labelMedium: _s(c.text, 14, 20, FontWeight.w500, hi: hi, hiLine: 24),
    bodySmall: _s(c.textMuted, 12, 16, FontWeight.w400, hi: hi, hiLine: 20),
  );
}

ThemeData buildTheme({required bool dark, required bool hindi}) {
  final c = dark ? AppColors.dark : AppColors.light;
  final tt = AppText.build(c, hi: hindi);
  OutlineInputBorder ob(Color col, [double w = 1]) => OutlineInputBorder(
    borderRadius: Rd.mdR,
    borderSide: BorderSide(color: col, width: w),
  );
  return ThemeData(
    useMaterial3: true,
    brightness: dark ? Brightness.dark : Brightness.light,
    scaffoldBackgroundColor: c.bg,
    colorScheme: ColorScheme(
      brightness: dark ? Brightness.dark : Brightness.light,
      primary: c.primary,
      onPrimary: c.onPrimary,
      secondary: c.secondary,
      onSecondary: Colors.white,
      error: c.danger,
      onError: Colors.white,
      surface: c.surface,
      onSurface: c.text,
    ),
    textTheme: tt,
    extensions: [c],
    dividerColor: c.border,
    splashFactory: InkRipple.splashFactory,
    appBarTheme: AppBarTheme(
      backgroundColor: c.bg,
      elevation: 0,
      scrolledUnderElevation: 0,
      foregroundColor: c.text,
      titleTextStyle: tt.labelLarge,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: c.surface,
      contentPadding: const EdgeInsets.symmetric(
        horizontal: Sp.s4,
        vertical: Sp.s3,
      ),
      hintStyle: tt.bodyLarge!.copyWith(
        color: c.textMuted.withValues(alpha: .7),
      ),
      border: ob(c.borderStrong),
      enabledBorder: ob(c.borderStrong),
      focusedBorder: ob(c.info, 2),
      errorBorder: ob(c.danger),
      focusedErrorBorder: ob(c.danger, 2),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: c.secondary,
      contentTextStyle: tt.bodyMedium!.copyWith(color: Colors.white),
      shape: RoundedRectangleBorder(borderRadius: Rd.mdR),
    ),
  );
}
