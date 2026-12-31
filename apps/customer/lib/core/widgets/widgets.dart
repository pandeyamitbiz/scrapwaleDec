import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:share_plus/share_plus.dart';

import '../../data/repositories.dart';
import '../errors.dart';
import '../i18n/strings.dart';
import '../theme/app_theme.dart';

/// Widgets are built from prototype/core.css and prototype/vendor.css, token for token.
/// Icons are Lucide (design-system section 4).

/// `.bar` + `.content` + `.footer`: 48 px bar, scrolling body, pinned footer with no top border.
class FlowScaffold extends StatelessWidget {
  const FlowScaffold({
    super.key,
    required this.body,
    this.footer,
    this.leading,
    this.trailing,
    this.progress,
    this.topPad = 0,
    this.scroll = true,
    this.center = false,
    this.onRefresh,
  });

  /// Pull down from the top to reload. Null means the screen has nothing to reload.
  final Future<void> Function()? onRefresh;
  final Widget body;
  final Widget? footer;
  final Widget? leading;
  final Widget? trailing;
  final double? progress;
  final double topPad;
  final bool scroll;

  /// Puts the body in the middle of the free space instead of at the top.
  final bool center;

  Widget _pull(BuildContext context, Widget child) {
    final r = onRefresh;
    if (r == null) return child;
    return RefreshIndicator(
      color: context.c.primary,
      onRefresh: () async {
        try {
          await r();
        } catch (_) {
          // The screen keeps what it had.
        }
      },
      child: child,
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final content = Padding(
      padding: EdgeInsets.fromLTRB(Sp.s4, topPad + Sp.s2, Sp.s4, Sp.s4),
      child: body,
    );
    // With the keyboard up the pinned footer would take the room the field being typed in needs, so it steps aside until the keyboard closes.
    final typing = MediaQuery.viewInsetsOf(context).bottom > 0;
    return Scaffold(
      backgroundColor: c.bg,
      body: SafeArea(
        child: Column(
          children: [
            if (leading != null || trailing != null)
              SizedBox(
                height: Sp.s12,
                child: Padding(
                  padding: const EdgeInsets.only(left: Sp.s2, right: Sp.s2),
                  child: Row(
                    children: [
                      leading ?? const SizedBox(),
                      const Spacer(),
                      trailing ?? const SizedBox(),
                    ],
                  ),
                ),
              ),
            if (progress != null)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: Sp.s4),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: TweenAnimationBuilder<double>(
                    tween: Tween(end: progress),
                    duration: Motion.slow,
                    curve: Motion.curve,
                    builder: (_, v, _) => LinearProgressIndicator(
                      value: v,
                      minHeight: Sp.s1,
                      color: c.primary,
                      backgroundColor: c.sunken,
                    ),
                  ),
                ),
              ),
            Expanded(
              child: scroll
                  ? LayoutBuilder(
                      builder: (context, box) => _pull(context, SingleChildScrollView(
                        physics: onRefresh == null ? null : const AlwaysScrollableScrollPhysics(),
                        keyboardDismissBehavior:
                            ScrollViewKeyboardDismissBehavior.onDrag,
                        child: center
                            ? ConstrainedBox(
                                constraints: BoxConstraints(minHeight: box.maxHeight),
                                child: Center(child: content),
                              )
                            : content,
                      )),
                    )
                  : content,
            ),
            if (footer != null && !typing)
              Padding(
                padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s3, Sp.s4, Sp.s4),
                child: footer,
              ),
          ],
        ),
      ),
    );
  }
}

/// The pickup's order ID, so the customer can quote it to support. Tap to copy.
class OrderIdTag extends ConsumerWidget {
  const OrderIdTag(this.id, {super.key, this.compact = false});
  final String id;

  /// Just the ID, without the "Order ID" label.
  final bool compact;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    return Semantics(
      button: true,
      label: '${ref.t('oidL')} $id',
      child: InkWell(
        borderRadius: BorderRadius.circular(Rd.sm),
        onTap: () async {
          await Clipboard.setData(ClipboardData(text: id));
          if (context.mounted) showToast(context, ref.t('oidCopied'));
        },
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: Sp.s2, vertical: Sp.s1),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                compact ? id : '${ref.t('oidL')}: $id',
                style: context.tt.labelMedium!.copyWith(color: c.textMuted, letterSpacing: .3),
              ),
              const SizedBox(width: Sp.s1),
              Icon(LucideIcons.copy, size: 14, color: c.textMuted),
            ],
          ),
        ),
      ),
    );
  }
}

/// "Download invoice" for a completed pickup: fetches the PDF and opens the phone's share sheet, where it can be saved or sent.
class InvoiceButton extends ConsumerStatefulWidget {
  const InvoiceButton(this.orderId, {super.key});
  final String orderId;
  @override
  ConsumerState<InvoiceButton> createState() => _InvoiceButtonState();
}

class _InvoiceButtonState extends ConsumerState<InvoiceButton> {
  bool _busy = false;

  Future<void> _get() async {
    setState(() => _busy = true);
    try {
      final bytes = await ref.read(customerApiProvider).invoice(widget.orderId);
      final name = 'Scrapwale-invoice-${widget.orderId}.pdf';
      await SharePlus.instance.share(ShareParams(
        files: [XFile.fromData(bytes, mimeType: 'application/pdf', name: name)],
        fileNameOverrides: [name],
        subject: name,
      ));
    } catch (e) {
      if (mounted) showToast(context, errorText(ref, e, fallbackKey: 'invFail'));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      OutlinedButton.icon(
        onPressed: _busy ? null : _get,
        icon: _busy
            ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
            : const Icon(LucideIcons.fileDown, size: 18),
        label: Text(ref.t(_busy ? 'invMaking' : 'invDl')),
        style: OutlinedButton.styleFrom(
          minimumSize: const Size.fromHeight(Sp.s12),
          foregroundColor: context.c.primary,
          side: BorderSide(color: context.c.primary),
          shape: RoundedRectangleBorder(borderRadius: Rd.mdR),
        ),
      ),
      Padding(
        padding: const EdgeInsets.only(top: Sp.s2),
        child: Text(ref.t('invHint'), style: context.tt.bodySmall!.copyWith(color: context.c.textMuted)),
      ),
    ],
  );
}

/// `.icon-btn`: 48 x 48, radius md.
class IconBtn extends StatelessWidget {
  const IconBtn({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
    this.size = 24,
    this.color,
  });
  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  final double size;
  final Color? color;
  @override
  Widget build(BuildContext context) => IconButton(
    tooltip: label,
    onPressed: onTap,
    icon: Icon(icon, size: size, color: color ?? context.c.text),
    style: IconButton.styleFrom(
      minimumSize: const Size(Sp.s12, Sp.s12),
      shape: RoundedRectangleBorder(borderRadius: Rd.mdR),
    ),
  );
}

class BackBtn extends ConsumerWidget {
  const BackBtn({super.key, required this.onTap});
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context, WidgetRef ref) =>
      IconBtn(icon: LucideIcons.arrowLeft, label: ref.t('back'), onTap: onTap);
}

/// `.btn-primary`: 48 high, radius 12, loading keeps the width and shows a 20 px spinner.
class PrimaryButton extends StatelessWidget {
  const PrimaryButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.loading = false,
    this.icon,
  });
  final String label;
  final VoidCallback? onPressed;
  final bool loading;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final disabled = onPressed == null && !loading;
    return SizedBox(
      width: double.infinity,
      height: Sp.s12,
      child: FilledButton(
        onPressed: loading ? () {} : onPressed,
        style:
            FilledButton.styleFrom(
              backgroundColor: c.primary,
              foregroundColor: c.onPrimary,
              disabledBackgroundColor: c.disabledBg,
              disabledForegroundColor: c.disabledText,
              padding: const EdgeInsets.symmetric(horizontal: Sp.s6),
              shape: RoundedRectangleBorder(
                borderRadius: Rd.mdR,
                side: disabled
                    ? BorderSide(color: c.disabledBorder)
                    : BorderSide.none,
              ),
            ).copyWith(
              overlayColor: WidgetStatePropertyAll(
                c.primaryPressed.withValues(alpha: .25),
              ),
            ),
        child: loading
            ? SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: c.onPrimary,
                ),
              )
            : Row(
                mainAxisAlignment: MainAxisAlignment.center,
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (icon != null) ...[
                    Icon(icon, size: 20),
                    const SizedBox(width: Sp.s2),
                  ],
                  Flexible(
                    child: Text(
                      label,
                      textAlign: TextAlign.center,
                      style: context.tt.labelLarge!.copyWith(
                        color: disabled ? c.disabledText : c.onPrimary,
                      ),
                    ),
                  ),
                ],
              ),
      ),
    );
  }
}

/// `.btn-secondary`: bg fill, 1 px border-strong.
class SecondaryButton extends StatelessWidget {
  const SecondaryButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.leading,
    this.fit = false,
  });

  /// Width follows the label (prototype `width:auto; padding:0 16px`) instead of filling the row.
  final bool fit;
  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final Widget? leading;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final off = onPressed == null;
    return SizedBox(
      width: fit ? null : double.infinity,
      height: Sp.s12,
      child: OutlinedButton(
        onPressed: onPressed,
        style: OutlinedButton.styleFrom(
          backgroundColor: off ? c.disabledBg : c.bg,
          side: BorderSide(color: off ? c.disabledBorder : c.borderStrong),
          padding: EdgeInsets.symmetric(horizontal: fit ? Sp.s4 : Sp.s6),
          shape: RoundedRectangleBorder(borderRadius: Rd.mdR),
          foregroundColor: c.text,
        ).copyWith(overlayColor: WidgetStatePropertyAll(c.sunken)),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [
            if (leading != null) ...[leading!, const SizedBox(width: Sp.s2)],
            if (icon != null) ...[
              Icon(icon, size: 20),
              const SizedBox(width: Sp.s2),
            ],
            Flexible(
              child: Text(
                label,
                textAlign: TextAlign.center,
                style: context.tt.labelLarge!.copyWith(
                  color: off ? c.disabledText : c.text,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// `.btn-text`: accent text, 48 high (40 with compact), padding 16.
class TextBtn extends StatelessWidget {
  const TextBtn({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.fullWidth = false,
    this.compact = false,
    this.flush = false,
    this.danger = false,
  });
  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final bool fullWidth, compact, flush, danger;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final b = TextButton(
      onPressed: onPressed,
      style: TextButton.styleFrom(
        foregroundColor: danger ? c.dangerText : c.accent,
        minimumSize: Size(Sp.s12, compact ? Sp.s10 : Sp.s12),
        padding: EdgeInsets.symmetric(
          horizontal: flush ? 0 : (compact ? Sp.s2 : Sp.s4),
        ),
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        shape: RoundedRectangleBorder(borderRadius: Rd.mdR),
      ).copyWith(overlayColor: WidgetStatePropertyAll(c.accentSubtle)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 20),
            const SizedBox(width: Sp.s2),
          ],
          Flexible(
            child: Text(
              label,
              style: context.tt.labelLarge!.copyWith(
                color: onPressed == null
                    ? c.disabledText
                    : (danger ? c.dangerText : c.accent),
              ),
            ),
          ),
        ],
      ),
    );
    return fullWidth ? SizedBox(width: double.infinity, child: b) : b;
  }
}

/// `.card`: surface, 1 px border, radius 12, padding 16, no shadow.
class AppCard extends StatelessWidget {
  const AppCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(Sp.s4),
    this.onTap,
  });
  final Widget child;
  final EdgeInsets padding;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final box = Container(
      width: double.infinity,
      padding: padding,
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: Rd.mdR,
        border: Border.all(color: c.border),
      ),
      child: child,
    );
    if (onTap == null) return box;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: Rd.mdR,
        splashColor: c.sunken,
        highlightColor: c.sunken,
        onTap: onTap,
        child: box,
      ),
    );
  }
}

/// `.tile`: surface-sunken square with a Lucide icon. 40 (option cards) or 28 (rows), radius 8.
class IconTile extends StatelessWidget {
  const IconTile(
    this.icon, {
    super.key,
    this.size = 20,
    this.box = 40,
    this.fg,
    this.bg,
  });
  final IconData icon;
  final double size, box;
  final Color? fg, bg;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Container(
      width: box,
      height: box,
      decoration: BoxDecoration(
        color: bg ?? c.sunken,
        borderRadius: BorderRadius.circular(Rd.sm),
      ),
      child: Icon(icon, size: size, color: fg ?? c.text),
    );
  }
}

/// `.bigtile`: 64 square, radius 16, status colours.
class BigTile extends StatelessWidget {
  const BigTile({super.key, required this.icon, required this.kind});
  final IconData icon;
  final String kind; // ok | wait | no
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final (bg, fg) = switch (kind) {
      'ok' => (c.successSubtle, c.success),
      'wait' => (c.warningSubtle, c.warning),
      _ => (c.dangerSubtle, c.dangerText),
    };
    return Container(
      width: Sp.s16,
      height: Sp.s16,
      decoration: BoxDecoration(color: bg, borderRadius: Rd.lgR),
      child: Icon(icon, size: 32, color: fg),
    );
  }
}

/// `.opt`: selectable card. 12 px corners, 1 px border-strong, selected = primary-subtle + 2 px primary, round tick.
class OptionTile extends StatelessWidget {
  const OptionTile({
    super.key,
    required this.selected,
    required this.onTap,
    required this.title,
    this.subtitle,
    this.icon,
    this.trailing,
    this.topAlign = false,
    this.subtitleBody = false,
    this.iconSize = 24,
    this.below,
    this.titleSuffix,
    this.small = false,
  });
  final double iconSize;
  final Widget? below;
  final String? titleSuffix;
  final bool small;
  final bool selected;
  final VoidCallback onTap;
  final String title;
  final String? subtitle;
  final IconData? icon;
  final Widget? trailing;
  final bool topAlign, subtitleBody;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Semantics(
      selected: selected,
      inMutuallyExclusiveGroup: true,
      button: true,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: Rd.mdR,
          splashColor: c.sunken,
          highlightColor: c.sunken,
          onTap: () {
            HapticFeedback.selectionClick();
            onTap();
          },
          child: AnimatedContainer(
            duration: Motion.fast,
            curve: Motion.curve,
            constraints: const BoxConstraints(minHeight: Sp.s12),
            padding: const EdgeInsets.all(Sp.s4),
            decoration: BoxDecoration(
              color: selected ? c.primarySubtle : c.surface,
              borderRadius: Rd.mdR,
              border: Border.all(
                color: selected ? c.primary : c.borderStrong,
                width: selected ? 2 : 1,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: topAlign
                      ? CrossAxisAlignment.start
                      : CrossAxisAlignment.center,
                  children: [
                    if (icon != null) ...[
                      IconTile(icon!, size: iconSize),
                      const SizedBox(width: Sp.s3),
                    ],
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text.rich(
                            TextSpan(
                              children: [
                                TextSpan(text: title),
                                if (titleSuffix != null)
                                  TextSpan(
                                    text: ' · $titleSuffix',
                                    style: context.tt.bodySmall!.copyWith(
                                      color: c.textMuted,
                                    ),
                                  ),
                              ],
                            ),
                            style:
                                (small
                                        ? context.tt.labelMedium
                                        : context.tt.labelLarge)!
                                    .copyWith(
                                      color: selected ? c.primary : c.text,
                                    ),
                          ),
                          if (subtitle != null)
                            Text(
                              subtitle!,
                              style: subtitleBody
                                  ? context.tt.bodyMedium!.copyWith(
                                      color: c.textMuted,
                                    )
                                  : context.tt.bodySmall,
                            ),
                        ],
                      ),
                    ),
                    ?trailing,
                    const SizedBox(width: Sp.s3),
                    AnimatedContainer(
                      duration: Motion.fast,
                      width: Sp.s6,
                      height: Sp.s6,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: selected ? c.primary : Colors.transparent,
                        border: Border.all(
                          color: selected ? c.primary : c.borderStrong,
                        ),
                      ),
                      child: selected
                          ? Icon(
                              LucideIcons.check,
                              size: 16,
                              color: c.onPrimary,
                            )
                          : null,
                    ),
                  ],
                ),
                ?below,
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// `.chip`: 32 high, radius full, border-strong; selected = primary-subtle with check.
class ChoiceChipX extends StatelessWidget {
  const ChoiceChipX({
    super.key,
    required this.label,
    required this.selected,
    required this.onTap,
    this.disabled = false,
  });
  final String label;
  final bool selected, disabled;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final fg = disabled ? c.disabledText : (selected ? c.primary : c.text);
    return Semantics(
      selected: selected,
      button: true,
      enabled: !disabled,
      child: InkWell(
        borderRadius: BorderRadius.circular(999),
        onTap: disabled
            ? null
            : () {
                HapticFeedback.selectionClick();
                onTap();
              },
        child: ConstrainedBox(
          constraints: const BoxConstraints(
            minHeight: Sp.s12,
            minWidth: Sp.s12,
          ),
          child: Center(
            widthFactor: 1,
            child: AnimatedContainer(
              duration: Motion.fast,
              height: Sp.s8,
              padding: const EdgeInsets.symmetric(horizontal: Sp.s3),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(999),
                color: disabled
                    ? c.disabledBg
                    : (selected ? c.primarySubtle : c.bg),
                border: Border.all(
                  color: disabled
                      ? c.disabledBorder
                      : (selected ? c.primary : c.borderStrong),
                ),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (selected) ...[
                    Icon(LucideIcons.check, size: 16, color: fg),
                    const SizedBox(width: Sp.s1),
                  ],
                  Text(
                    label,
                    style: context.tt.labelMedium!.copyWith(color: fg),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// `.schip`: read-only status pill, 24 high, icon 16 + caption.
class StatusChip extends StatelessWidget {
  const StatusChip({
    super.key,
    required this.label,
    this.icon,
    required this.bg,
    required this.fg,
  });
  final String label;
  final IconData? icon;
  final Color bg, fg;
  @override
  Widget build(BuildContext context) => Container(
    height: Sp.s6,
    padding: const EdgeInsets.symmetric(horizontal: Sp.s2),
    decoration: BoxDecoration(
      color: bg,
      borderRadius: BorderRadius.circular(999),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (icon != null) ...[
          Icon(icon, size: 16, color: fg),
          const SizedBox(width: Sp.s1),
        ],
        Flexible(
          child: Text(
            label,
            style: context.tt.bodySmall!.copyWith(color: fg),
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    ),
  );
}

/// `.delta`: 24 high, radius 8 (rate change chips).
class DeltaChip extends StatelessWidget {
  const DeltaChip({
    super.key,
    required this.label,
    required this.up,
    this.icon,
  });
  final String label;
  final bool up;
  final IconData? icon;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final fg = up ? c.primary : c.textMuted;
    return Container(
      height: Sp.s6,
      padding: const EdgeInsets.symmetric(horizontal: Sp.s2),
      decoration: BoxDecoration(
        color: up ? c.primarySubtle : c.sunken,
        borderRadius: BorderRadius.circular(Rd.sm),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 16, color: fg),
            const SizedBox(width: Sp.s1),
          ],
          Text(label, style: context.tt.bodySmall!.copyWith(color: fg)),
        ],
      ),
    );
  }
}

enum MsgKind { info, warning, error, success }

/// `.msg`: radius 12, padding 12, icon 20, title label, body; text takes the status colour.
class MessageBanner extends StatelessWidget {
  const MessageBanner({
    super.key,
    required this.kind,
    this.title,
    required this.body,
    this.action,
    this.icon,
  });
  final MsgKind kind;
  final IconData? icon;
  final String? title;
  final String body;
  final Widget? action;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final (bg, fg, kindIcon) = switch (kind) {
      MsgKind.info => (c.infoSubtle, c.info, LucideIcons.info),
      MsgKind.warning => (
        c.warningSubtle,
        c.warning,
        LucideIcons.triangleAlert,
      ),
      MsgKind.error => (
        c.dangerSubtle,
        c.dangerText,
        LucideIcons.triangleAlert,
      ),
      MsgKind.success => (c.successSubtle, c.success, LucideIcons.circleCheck),
    };
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(Sp.s3),
      decoration: BoxDecoration(color: bg, borderRadius: Rd.mdR),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon ?? kindIcon, size: 20, color: fg),
          const SizedBox(width: Sp.s3),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (title != null)
                  Text(
                    title!,
                    style: context.tt.labelMedium!.copyWith(color: fg),
                  ),
                Text(body, style: context.tt.bodyMedium!.copyWith(color: fg)),
                ?action,
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// `.fmsg`: caption in danger-text with a 16 px alert icon.
class FieldMsg extends StatelessWidget {
  const FieldMsg(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.only(top: Sp.s2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(LucideIcons.circleAlert, size: 16, color: c.dangerText),
          const SizedBox(width: Sp.s1),
          Expanded(
            child: Text(
              text,
              style: context.tt.bodySmall!.copyWith(color: c.dangerText),
            ),
          ),
        ],
      ),
    );
  }
}

/// `.field`: label above (8 gap), 48 high input, helper or error below.
class LabeledField extends StatelessWidget {
  const LabeledField({
    super.key,
    required this.label,
    required this.controller,
    this.hint,
    this.help,
    this.error,
    this.prefix,
    this.maxLength,
    this.keyboard,
    this.formatters,
    this.capitalize = false,
    this.onChanged,
    this.minLines,
    this.maxLines = 1,
    this.prefixIcon,
    this.action,
  });

  /// The keyboard's bottom-right key: `next` jumps to the following field.
  final TextInputAction? action;
  final int? minLines, maxLines;
  final String label;
  final TextEditingController controller;
  final String? hint, help, error, prefix;
  final IconData? prefixIcon;
  final int? maxLength;
  final TextInputType? keyboard;
  final List<TextInputFormatter>? formatters;
  final bool capitalize;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final hasErr = error != null;
    final multi = (maxLines ?? 1) > 1;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (label.isNotEmpty) ...[
          Text(label, style: context.tt.labelMedium),
          const SizedBox(height: Sp.s2),
        ],
        TextField(
          controller: controller,
          keyboardType: keyboard,
          textInputAction: action,
          maxLength: maxLength,
          minLines: minLines,
          maxLines: maxLines,
          onChanged: onChanged,
          textCapitalization: capitalize
              ? TextCapitalization.characters
              : TextCapitalization.words,
          inputFormatters: formatters,
          style: context.tt.bodyLarge,
          cursorColor: c.primary,
          // Keep the line being typed well clear of the keyboard and the buttons.
          scrollPadding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s4, Sp.s4, 160),
          decoration: InputDecoration(
            counterText: '',
            hintText: hint,
            isDense: false,
            contentPadding: EdgeInsets.symmetric(
              horizontal: Sp.s4,
              vertical: multi ? Sp.s3 : 0,
            ),
            prefixIcon: prefix == null && prefixIcon == null
                ? null
                : Padding(
                    padding: EdgeInsets.only(
                      left: Sp.s4,
                      right: prefix != null ? Sp.s3 : Sp.s3,
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        prefix != null
                            ? Container(
                                height: 29,
                                padding: const EdgeInsets.only(right: Sp.s3),
                                alignment: Alignment.center,
                                decoration: BoxDecoration(
                                  border: Border(
                                    right: BorderSide(color: c.border),
                                  ),
                                ),
                                child: Text(
                                  prefix!,
                                  style: context.tt.bodyLarge,
                                ),
                              )
                            : Icon(prefixIcon, size: 20),
                      ],
                    ),
                  ),
            enabledBorder: OutlineInputBorder(
              borderRadius: Rd.mdR,
              borderSide: BorderSide(
                color: hasErr ? c.danger : c.borderStrong,
                width: hasErr ? 2 : 1,
              ),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: Rd.mdR,
              borderSide: BorderSide(
                color: hasErr ? c.danger : c.info,
                width: 2,
              ),
            ),
          ),
        ),
        if (hasErr)
          FieldMsg(error!)
        else if (help != null)
          Padding(
            padding: const EdgeInsets.only(top: Sp.s2),
            child: Text(help!, style: context.tt.bodySmall),
          ),
      ],
    );
  }
}

/// `.otp`: six 48 x 48 boxes, 8 gap, centred; auto-advance, backspace-back and paste.
class OtpInput extends StatefulWidget {
  const OtpInput({
    super.key,
    required this.onChanged,
    this.hasError = false,
    this.enabled = true,
  });
  final ValueChanged<String> onChanged;
  final bool hasError;
  final bool enabled;
  @override
  State<OtpInput> createState() => OtpInputState();
}

class OtpInputState extends State<OtpInput> {
  final _ctrls = List.generate(6, (_) => TextEditingController());
  final _nodes = List.generate(6, (_) => FocusNode());

  String get code => _ctrls.map((e) => e.text).join();

  void clear() {
    for (final e in _ctrls) {
      e.clear();
    }
    _nodes[0].requestFocus();
    widget.onChanged('');
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && widget.enabled) _nodes[0].requestFocus();
    });
  }

  @override
  void dispose() {
    for (final e in _ctrls) {
      e.dispose();
    }
    for (final n in _nodes) {
      n.dispose();
    }
    super.dispose();
  }

  void _fill(String digits, int from) {
    final d = digits.replaceAll(RegExp(r'\D'), '');
    var i = from;
    for (final ch in d.split('')) {
      if (i > 5) break;
      _ctrls[i].text = ch;
      i++;
    }
    _nodes[(i > 5 ? 5 : i)].requestFocus();
    widget.onChanged(code);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    OutlineInputBorder b(Color col, double w) => OutlineInputBorder(
      borderRadius: Rd.mdR,
      borderSide: BorderSide(color: col, width: w),
    );
    return LayoutBuilder(builder: (context, box) {
      final w = ((box.maxWidth - 5 * Sp.s2) / 6).clamp(36.0, Sp.s12).toDouble();
      return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: List.generate(6, (i) {
        return Padding(
          padding: EdgeInsets.only(left: i == 0 ? 0 : Sp.s2),
          child: SizedBox(
            width: w,
            height: Sp.s12,
            child: KeyboardListener(
              focusNode: FocusNode(skipTraversal: true),
              onKeyEvent: (e) {
                if (e is KeyDownEvent &&
                    e.logicalKey == LogicalKeyboardKey.backspace &&
                    _ctrls[i].text.isEmpty &&
                    i > 0) {
                  _ctrls[i - 1].clear();
                  _nodes[i - 1].requestFocus();
                  widget.onChanged(code);
                }
              },
              child: TextField(
                controller: _ctrls[i],
                focusNode: _nodes[i],
                enabled: widget.enabled,
                textAlign: TextAlign.center,
                keyboardType: TextInputType.number,
                style: context.tt.titleMedium,
                decoration: InputDecoration(
                  counterText: '',
                  contentPadding: EdgeInsets.zero,
                  enabledBorder: b(
                    widget.hasError ? c.danger : c.borderStrong,
                    widget.hasError ? 2 : 1,
                  ),
                  focusedBorder: b(widget.hasError ? c.danger : c.info, 2),
                  disabledBorder: b(c.disabledBorder, 1),
                  fillColor: widget.enabled ? c.bg : c.disabledBg,
                ),
                inputFormatters: [
                  TextInputFormatter.withFunction((old, nw) {
                    final digits = nw.text.replaceAll(RegExp(r'\D'), '');
                    if (digits.length > 1) {
                      WidgetsBinding.instance.addPostFrameCallback(
                        (_) => _fill(digits, i),
                      );
                      return old;
                    }
                    return nw.copyWith(
                      text: digits,
                      selection: TextSelection.collapsed(offset: digits.length),
                    );
                  }),
                ],
                onChanged: (v) {
                  if (v.isNotEmpty && i < 5) _nodes[i + 1].requestFocus();
                  widget.onChanged(code);
                },
              ),
            ),
          ),
        );
      }),
    );
    });
  }
}

/// `.sk`: shimmering skeleton block.
class Skeleton extends StatefulWidget {
  const Skeleton({super.key, required this.height, this.width});
  final double height;
  final double? width;
  @override
  State<Skeleton> createState() => _SkeletonState();
}

class _SkeletonState extends State<Skeleton>
    with SingleTickerProviderStateMixin {
  late final AnimationController _a = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1200),
  )..repeat();
  @override
  void dispose() {
    _a.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return AnimatedBuilder(
      animation: _a,
      builder: (_, _) => Container(
        height: widget.height,
        width: widget.width,
        decoration: BoxDecoration(
          borderRadius: Rd.mdR,
          gradient: LinearGradient(
            begin: Alignment(-1 + _a.value * 3, 0),
            end: Alignment(0 + _a.value * 3, 0),
            colors: [c.sunken, c.bgSubtle, c.sunken],
          ),
        ),
      ),
    );
  }
}

/// `.wm`: "Scrap" in brand green, "wale" in blue-500, small TM.
class Wordmark extends StatelessWidget {
  const Wordmark({super.key, this.size = 28});
  final double size;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Semantics(
      label: 'Scrapwale',
      child: ExcludeSemantics(
        child: Text.rich(
          TextSpan(
            children: [
              TextSpan(
                text: 'Scrap',
                style: TextStyle(color: c.brand),
              ),
              TextSpan(
                text: 'wale',
                style: TextStyle(color: c.brandBlue),
              ),
              WidgetSpan(
                alignment: PlaceholderAlignment.top,
                child: Padding(
                  padding: const EdgeInsets.only(left: Sp.s1),
                  child: Text('TM', style: context.tt.bodySmall),
                ),
              ),
            ],
          ),
          style: context.tt.displayMedium!.copyWith(
            fontSize: size,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
    );
  }
}

/// `.dots`: onboarding progress, 8 px dots, active one is a 24 px pill.
class Dots extends StatelessWidget {
  const Dots(this.index, {super.key, this.count = 4});
  final int index, count;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: Sp.s4),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          for (var i = 0; i < count; i++)
            AnimatedContainer(
              duration: Motion.base,
              margin: const EdgeInsets.symmetric(horizontal: Sp.s1),
              width: i == index ? Sp.s6 : Sp.s2,
              height: Sp.s2,
              decoration: BoxDecoration(
                color: i == index
                    ? c.primary
                    : c.borderStrong.withValues(alpha: .5),
                borderRadius: BorderRadius.circular(999),
              ),
            ),
        ],
      ),
    );
  }
}

/// `.hero`: green card, radius 16, two solid decorative circles (64 top-right, 48 bottom-left), content above them.
class HeroBox extends StatelessWidget {
  const HeroBox({
    super.key,
    required this.child,
    this.padding = Sp.s5,
    this.height,
    this.bigDecor = false,
  });
  final Widget child;
  final double padding;
  final double? height;
  final bool bigDecor;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final a = bigDecor ? Sp.s16 * 2 : Sp.s16, b = bigDecor ? Sp.s16 : Sp.s12;
    return ClipRRect(
      borderRadius: Rd.lgR,
      child: Container(
        width: double.infinity,
        height: height,
        color: c.heroBg,
        child: Stack(
          children: [
            Positioned(
              right: -Sp.s4,
              top: -Sp.s4,
              child: Container(
                width: a,
                height: a,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: c.heroDecoA,
                ),
              ),
            ),
            Positioned(
              left: bigDecor ? -Sp.s4 : -Sp.s3,
              bottom: -Sp.s4,
              child: Container(
                width: b,
                height: b,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: c.heroDecoB,
                ),
              ),
            ),
            Padding(padding: EdgeInsets.all(padding), child: child),
          ],
        ),
      ),
    );
  }
}

/// Hero button: white, 40 high, radius 12, dark teal label.
class HeroButton extends StatelessWidget {
  const HeroButton({super.key, required this.label, required this.onTap});
  final String label;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => SizedBox(
    height: Sp.s10,
    child: FilledButton(
      onPressed: onTap,
      style: FilledButton.styleFrom(
        backgroundColor: Colors.white,
        foregroundColor: const Color(0xFF0A2C33),
        padding: const EdgeInsets.symmetric(horizontal: Sp.s6),
        shape: RoundedRectangleBorder(borderRadius: Rd.mdR),
      ).copyWith(overlayColor: WidgetStatePropertyAll(context.c.primarySubtle)),
      child: Text(
        label,
        style: context.tt.labelLarge!.copyWith(color: const Color(0xFF0A2C33)),
      ),
    ),
  );
}

/// `.row .tile` + label, used for list rows.
Widget rowTile(BuildContext context, IconData icon) =>
    IconTile(icon, size: 16, box: 28);

/// Bottom sheet: surface, radius 16 on top, 24 x 4 handle, sheet shadow, scrim behind.
Future<T?> showAppSheet<T>(BuildContext context, WidgetBuilder builder) =>
    showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      backgroundColor: context.c.surface,
      barrierColor: context.c.scrim,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(Rd.lg)),
      ),
      builder: (ctx) => Container(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.vertical(top: Radius.circular(Rd.lg)),
          boxShadow: const [
            BoxShadow(
              color: Color(0x1F0F3D46),
              blurRadius: 16,
              offset: Offset(0, -4),
            ),
          ],
        ),
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s2, Sp.s4, Sp.s4),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(
                  child: Container(
                    width: Sp.s6,
                    height: Sp.s1,
                    margin: const EdgeInsets.only(bottom: Sp.s3),
                    decoration: BoxDecoration(
                      color: ctx.c.borderStrong,
                      borderRadius: BorderRadius.circular(4),
                    ),
                  ),
                ),
                builder(ctx),
              ],
            ),
          ),
        ),
      ),
    );

/// `.toast`: text fill, bg-coloured body text, radius 12, shadow-md, 4 seconds.
void showToast(BuildContext context, String msg) {
  final c = context.c;
  final m = ScaffoldMessenger.of(context);
  m.hideCurrentSnackBar();
  m.showSnackBar(
    SnackBar(
      content: Text(msg, style: context.tt.bodyMedium!.copyWith(color: c.bg)),
      duration: const Duration(seconds: 4),
      behavior: SnackBarBehavior.floating,
      backgroundColor: c.text,
      elevation: 4,
      margin: const EdgeInsets.fromLTRB(Sp.s4, 0, Sp.s4, Sp.s6),
      padding: const EdgeInsets.symmetric(horizontal: Sp.s4, vertical: Sp.s3),
      shape: RoundedRectangleBorder(borderRadius: Rd.mdR),
    ),
  );
}

/// `.sumrow`: key left (muted), value right-aligned, 4 px vertical padding.
class SumRow extends StatelessWidget {
  const SumRow(
    this.k,
    this.v, {
    super.key,
    this.kStyle,
    this.vStyle,
    this.kColor,
  });
  final String k, v;
  final TextStyle? kStyle, vStyle;
  final Color? kColor;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: Sp.s1),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          k,
          style:
              kStyle ??
              context.tt.bodyMedium!.copyWith(
                color: kColor ?? context.c.textMuted,
              ),
        ),
        const SizedBox(width: Sp.s4),
        Flexible(
          child: Text(
            v,
            textAlign: TextAlign.right,
            style: vStyle ?? context.tt.bodyMedium,
          ),
        ),
      ],
    ),
  );
}

/// `.map` backdrop: sunken fill, 48 px grid, a park and a water block. Mock until Google Maps is wired.
class MapBackdrop extends StatelessWidget {
  const MapBackdrop({super.key});
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return LayoutBuilder(
      builder: (_, box) {
        final w = box.maxWidth, h = box.maxHeight;
        return Stack(
          clipBehavior: Clip.hardEdge,
          children: [
            Positioned.fill(
              child: CustomPaint(painter: _GridPainter(c.sunken, c.border)),
            ),
            Positioned(
              left: w * .10,
              top: h * .48,
              width: w * .34,
              height: h * .22,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: c.primarySubtle,
                  borderRadius: Rd.mdR,
                ),
              ),
            ),
            Positioned(
              right: -w * .08,
              top: h * .20,
              width: w * .30,
              height: h * .60,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: c.accentSubtle,
                  borderRadius: Rd.lgR,
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

class _GridPainter extends CustomPainter {
  _GridPainter(this.bg, this.line);
  final Color bg, line;
  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = bg);
    final p = Paint()
      ..color = line
      ..strokeWidth = 1;
    for (double x = 0; x < size.width; x += 48) {
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), p);
    }
    for (double y = 0; y < size.height; y += 48) {
      canvas.drawLine(Offset(0, y), Offset(size.width, y), p);
    }
  }

  @override
  bool shouldRepaint(_GridPainter o) => o.bg != bg || o.line != line;
}

/// `.pin`: 48 box, icon 24 at the bottom centre, small ground shadow. Place with [Positioned] so the tip is at the point.
class MapPin extends StatelessWidget {
  const MapPin({super.key, required this.icon, this.color});
  final IconData icon;
  final Color? color;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return SizedBox(
      width: 48,
      height: 48,
      child: Stack(
        alignment: Alignment.bottomCenter,
        clipBehavior: Clip.none,
        children: [
          Positioned(
            bottom: -4,
            child: Container(
              width: 8,
              height: 4,
              decoration: BoxDecoration(
                color: c.scrim,
                borderRadius: BorderRadius.circular(999),
              ),
            ),
          ),
          Icon(
            icon,
            size: 24,
            color: color ?? c.primary,
            shadows: [
              Shadow(color: c.scrim, blurRadius: 2, offset: const Offset(0, 2)),
            ],
          ),
        ],
      ),
    );
  }
}

/// Lucide `star`, optionally filled (the prototype fills rating stars with currentColor).
class StarIcon extends StatelessWidget {
  const StarIcon({
    super.key,
    this.size = 24,
    required this.color,
    this.filled = false,
  });
  final double size;
  final Color color;
  final bool filled;
  @override
  Widget build(BuildContext context) => CustomPaint(
    size: Size.square(size),
    painter: _StarPainter(color, filled),
  );
}

class _StarPainter extends CustomPainter {
  _StarPainter(this.color, this.filled);
  final Color color;
  final bool filled;
  static const _pts = [
    (12.0, 2.0),
    (15.09, 8.26),
    (22.0, 9.27),
    (17.0, 14.14),
    (18.18, 21.02),
    (12.0, 17.77),
    (5.82, 21.02),
    (7.0, 14.14),
    (2.0, 9.27),
    (8.91, 8.26),
  ];
  @override
  void paint(Canvas canvas, Size size) {
    final k = size.width / 24;
    final path = Path()..moveTo(_pts.first.$1 * k, _pts.first.$2 * k);
    for (final p in _pts.skip(1)) {
      path.lineTo(p.$1 * k, p.$2 * k);
    }
    path.close();
    final stroke = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2 * k
      ..strokeJoin = StrokeJoin.round;
    if (filled) canvas.drawPath(path, Paint()..color = color);
    canvas.drawPath(path, stroke);
  }

  @override
  bool shouldRepaint(_StarPainter o) => o.color != color || o.filled != filled;
}

/// Back that never dead-ends: pops when there is a page below, otherwise lands on Home.
/// A bare `context.pop()` does nothing (or throws) after a `go()`, a notification tap or a restored route.
extension SafeBack on BuildContext {
  void goBack() => canPop() ? pop() : go('/home');
}
