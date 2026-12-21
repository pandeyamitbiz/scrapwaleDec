import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/i18n/strings_api.dart';
import '../../core/i18n/strings_work.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/customer_rating.dart';

/// After a pickup is complete the vendor scores the customer on a few questions. Only our team sees it.
class RateCustomerCard extends ConsumerStatefulWidget {
  const RateCustomerCard({super.key, required this.pickupId});
  final String pickupId;
  @override
  ConsumerState<RateCustomerCard> createState() => _RateCustomerState();
}

class _RateCustomerState extends ConsumerState<RateCustomerCard> {
  final Map<String, int> _stars = {};
  final _comment = TextEditingController();
  bool _busy = false, _missing = false;

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_stars.length < customerRatingParams.length) {
      setState(() => _missing = true);
      return;
    }
    setState(() => _busy = true);
    try {
      await ref.read(customerRatingRepoProvider).rate(widget.pickupId, _stars, _comment.text);
      if (!mounted) return;
      ref.invalidate(customerRatingProvider(widget.pickupId));
      showToast(context, ref.tw('rcSent'));
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showToast(context, ref.errText(e));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final given = ref.watch(customerRatingProvider(widget.pickupId));
    return given.when(
      loading: () => const SizedBox.shrink(),
      error: (_, _) => const SizedBox.shrink(), // rating is optional, so a failure must not get in the way
      data: (r) {
        if (r != null) {
          return AppCard(
            child: Row(children: [
              Icon(Icons.star, color: c.warning),
              const SizedBox(width: Sp.s2),
              Expanded(child: Text(ref.tw('rcDone', {'s': r.stars}), style: context.tt.labelMedium)),
            ]),
          );
        }
        return AppCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(ref.tw('rcT'), style: context.tt.titleMedium),
            Text(ref.tw('rcB'), style: context.tt.bodySmall),
            const SizedBox(height: Sp.s3),
            for (final k in customerRatingParams)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: Sp.s1),
                child: Row(children: [
                  Expanded(child: Text(ref.tw('rc${k[0].toUpperCase()}${k.substring(1)}'), style: context.tt.bodyMedium)),
                  for (var n = 1; n <= 5; n++)
                    IconButton(
                      tooltip: '$n',
                      visualDensity: VisualDensity.compact,
                      constraints: const BoxConstraints(minWidth: Sp.s8, minHeight: Sp.s12),
                      padding: EdgeInsets.zero,
                      icon: Icon((_stars[k] ?? 0) >= n ? Icons.star : Icons.star_border, color: (_stars[k] ?? 0) >= n ? c.warning : c.textMuted),
                      onPressed: () => setState(() {
                        _stars[k] = n;
                        _missing = false;
                      }),
                    ),
                ]),
              ),
            const SizedBox(height: Sp.s2),
            LabeledField(label: ref.tw('rcComment'), controller: _comment, maxLength: 300, minLines: 1, maxLines: 3),
            if (_missing) ...[const SizedBox(height: Sp.s2), FieldMsg(ref.tw('rcNeed'))],
            const SizedBox(height: Sp.s3),
            PrimaryButton(label: ref.tw('rcSend'), loading: _busy, onPressed: _busy ? null : _send),
          ]),
        );
      },
    );
  }
}
