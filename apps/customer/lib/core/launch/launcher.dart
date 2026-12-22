import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../i18n/strings.dart';
import '../widgets/widgets.dart';

/// Opens the real phone dialer, WhatsApp, mail app and share sheet.
/// When nothing can handle the action, the value is copied and a toast says so.

String _digits(String s) => s.replaceAll(RegExp(r'[^0-9]'), '');

/// WhatsApp wants country code + number, digits only. Bare 10-digit Indian numbers get 91.
String _waNumber(String s) {
  final d = _digits(s);
  return d.length == 10 ? '91$d' : d;
}

Future<bool> _open(Uri uri) async {
  try {
    return await launchUrl(uri, mode: LaunchMode.externalApplication);
  } catch (_) {
    return false;
  }
}

Future<void> _fallback(BuildContext context, WidgetRef ref, String copy, String msgKey) async {
  await Clipboard.setData(ClipboardData(text: copy));
  if (context.mounted) showToast(context, ref.t(msgKey));
}

/// Opens the dialer with [number] filled in (the user still taps call).
Future<void> callNumber(BuildContext context, WidgetRef ref, String number) async {
  final n = '+${_digits(number).length == 10 ? '91' : ''}${_digits(number)}';
  if (!await _open(Uri(scheme: 'tel', path: n))) {
    if (context.mounted) await _fallback(context, ref, number, 'lcNoCall');
  }
}

/// Opens a WhatsApp chat with [number], optionally with [text] prefilled.
Future<void> openWhatsApp(BuildContext context, WidgetRef ref, String number, {String? text}) async {
  final uri = Uri.https('wa.me', '/${_waNumber(number)}', text == null ? null : {'text': text});
  if (!await _open(uri)) {
    if (context.mounted) await _fallback(context, ref, number, 'lcNoWa');
  }
}

/// Opens the mail app with a new message to [to].
Future<void> composeEmail(BuildContext context, WidgetRef ref, String to, {String? subject, String? body}) async {
  final uri = Uri(
    scheme: 'mailto',
    path: to,
    query: [
      if (subject != null) 'subject=${Uri.encodeComponent(subject)}',
      if (body != null) 'body=${Uri.encodeComponent(body)}',
    ].join('&'),
  );
  if (!await _open(uri)) {
    if (context.mounted) await _fallback(context, ref, to, 'lcNoMail');
  }
}

/// Opens [url] in the browser.
Future<void> openWebsite(BuildContext context, WidgetRef ref, Uri url) async {
  if (!await _open(url)) {
    if (context.mounted) await _fallback(context, ref, url.toString(), 'lcNoWeb');
  }
}

/// Opens the system share sheet with [text].
Future<void> shareText(BuildContext context, WidgetRef ref, String text, {String? subject}) async {
  try {
    await SharePlus.instance.share(ShareParams(text: text, subject: subject));
  } catch (_) {
    if (context.mounted) await _fallback(context, ref, text, 'lcNoShare');
  }
}
