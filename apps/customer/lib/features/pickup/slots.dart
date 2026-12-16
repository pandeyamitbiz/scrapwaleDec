import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/i18n/strings.dart';

const _slotsEn = ['9–11 AM', '11 AM–1 PM', '1–3 PM', '3–5 PM', '5–7 PM'];
const _slotsHi = [
  'सुबह 9–11',
  'सुबह 11–दोपहर 1',
  'दोपहर 1–3',
  'दोपहर 3–5',
  'शाम 5–7',
];
const _wdEn = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const _wdHi = ['सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि', 'रवि'];
const _monEn = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const _monHi = [
  'जन',
  'फ़र',
  'मार्च',
  'अप्रै',
  'मई',
  'जून',
  'जुल',
  'अग',
  'सित',
  'अक्टू',
  'नव',
  'दिस',
];

/// Five days starting today, five two-hour slots (prototype `rpDayL`, `rpSlotL`).
bool isHi(WidgetRef ref) => ref.read(langProvider) == 'hi';

String dayLabel(WidgetRef ref, int i) {
  if (i == 0) return ref.t('rpToday');
  if (i == 1) return ref.t('rpTmrw');
  final d = DateTime.now().add(Duration(days: i));
  return (isHi(ref) ? _wdHi : _wdEn)[d.weekday - 1];
}

int dayOfMonth(int i) => DateTime.now().add(Duration(days: i)).day;

String dayFull(WidgetRef ref, int i) {
  final d = DateTime.now().add(Duration(days: i));
  return '${dayLabel(ref, i)}, ${d.day} ${(isHi(ref) ? _monHi : _monEn)[d.month - 1]}';
}

String slotLabel(WidgetRef ref, int i) => (isHi(ref) ? _slotsHi : _slotsEn)[i];

/// Start of a slot as a local time: the five slots begin at 9, 11, 1, 3 and 5 o'clock.
DateTime slotStart(int day, int slot) {
  final d = DateTime.now().add(Duration(days: day));
  return DateTime(d.year, d.month, d.day, 9 + slot * 2);
}

/// A slot that starts in under two hours cannot be booked or moved to.
bool slotTooSoon(int day, int slot) =>
    slotStart(day, slot).isBefore(DateTime.now().add(const Duration(hours: 2)));
