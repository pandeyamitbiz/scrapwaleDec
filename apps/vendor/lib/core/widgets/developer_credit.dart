import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../launch/launcher.dart';
import '../theme/app_theme.dart';

/// "Designed and Developed by Amit Pandey" line at the bottom of the Account page. Tapping it opens the website.
class DeveloperCredit extends ConsumerWidget {
  const DeveloperCredit({super.key});

  static final Uri url = Uri.parse('https://ameetpandey.com');

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    return Center(
      child: TextButton(
        onPressed: () => openWebsite(context, ref, url),
        child: Text.rich(
          TextSpan(
            text: 'Designed and Developed by ',
            children: [
              TextSpan(
                text: 'Amit Pandey',
                style: TextStyle(color: c.primary, decoration: TextDecoration.underline, decorationColor: c.primary),
              ),
            ],
          ),
          textAlign: TextAlign.center,
          style: context.tt.bodySmall!.copyWith(color: c.textMuted),
        ),
      ),
    );
  }
}
