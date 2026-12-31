import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../i18n/strings.dart';
import '../i18n/strings_api.dart';
import '../theme/app_theme.dart';

/// Screen scaffold used by flow screens: optional top bar, scrollable content, pinned footer.
class FlowScaffold extends StatelessWidget {
  const FlowScaffold({super.key, required this.body, this.footer, this.leading, this.trailing, this.progress, this.topPad = 0, this.onRefresh});
  final Widget body;
  final Widget? footer;
  final Widget? leading;
  final Widget? trailing;
  final double? progress;
  final double topPad;

  /// Pull down from the top to reload what the screen shows. Null on screens with nothing to reload.
  final Future<void> Function()? onRefresh;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Scaffold(
      backgroundColor: c.bg,
      body: SafeArea(
        child: Column(children: [
          if (leading != null || trailing != null)
            SizedBox(
              height: Sp.s12 + Sp.s2,
              child: Row(children: [
                leading ?? const SizedBox(width: Sp.s4),
                const Spacer(),
                trailing ?? const SizedBox(),
              ]),
            ),
          if (progress != null)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: Sp.s4),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(Rd.sm / 2),
                child: TweenAnimationBuilder<double>(
                  tween: Tween(end: progress),
                  duration: Motion.slow,
                  curve: Motion.curve,
                  builder: (_, v, _) => LinearProgressIndicator(value: v, minHeight: Sp.s1, color: c.primary, backgroundColor: c.sunken),
                ),
              ),
            ),
          Expanded(
            child: PullToRefresh(
              onRefresh: onRefresh,
              child: SingleChildScrollView(
                physics: onRefresh == null ? null : const AlwaysScrollableScrollPhysics(),
                keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                padding: EdgeInsets.fromLTRB(Sp.s4, topPad + Sp.s2, Sp.s4, Sp.s6),
                child: body,
              ),
            ),
          ),
          if (footer != null)
            Container(
              padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s3, Sp.s4, Sp.s4),
              decoration: BoxDecoration(color: c.bg, border: Border(top: BorderSide(color: c.border))),
              child: footer,
            ),
        ]),
      ),
    );
  }
}

class BackBtn extends ConsumerWidget {
  const BackBtn({super.key, required this.onTap});
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context, WidgetRef ref) => IconButton(
        tooltip: ref.t('back'),
        onPressed: onTap,
        icon: const Icon(Icons.arrow_back),
        iconSize: 24,
        constraints: const BoxConstraints(minWidth: Sp.s12, minHeight: Sp.s12),
      );
}

/// 48 px primary button with loading state.
class PrimaryButton extends StatelessWidget {
  const PrimaryButton({super.key, required this.label, required this.onPressed, this.loading = false, this.icon});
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
      height: 56, // large, easy to hit with a thumb
      child: FilledButton(
        onPressed: loading ? null : onPressed,
        style: FilledButton.styleFrom(
          backgroundColor: c.primary,
          foregroundColor: c.onPrimary,
          disabledBackgroundColor: loading ? c.primary : c.sunken,
          disabledForegroundColor: loading ? c.onPrimary : c.textMuted,
          shape: RoundedRectangleBorder(borderRadius: Rd.mdR),
          textStyle: context.tt.labelLarge,
        ),
        child: loading
            ? SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.5, color: c.onPrimary))
            : Row(mainAxisAlignment: MainAxisAlignment.center, mainAxisSize: MainAxisSize.min, children: [
                if (icon != null) ...[Icon(icon, size: 20), const SizedBox(width: Sp.s2)],
                Flexible(child: Text(label, textAlign: TextAlign.center, style: context.tt.labelLarge!.copyWith(color: disabled ? c.textMuted : c.onPrimary))),
              ]),
      ),
    );
  }
}

class SecondaryButton extends StatelessWidget {
  const SecondaryButton({super.key, required this.label, required this.onPressed, this.icon});
  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return SizedBox(
      width: double.infinity,
      height: 56, // large, easy to hit with a thumb
      child: OutlinedButton(
        onPressed: onPressed,
        style: OutlinedButton.styleFrom(
          side: BorderSide(color: c.borderStrong),
          shape: RoundedRectangleBorder(borderRadius: Rd.mdR),
          foregroundColor: c.text,
        ),
        child: Row(mainAxisAlignment: MainAxisAlignment.center, mainAxisSize: MainAxisSize.min, children: [
          if (icon != null) ...[Icon(icon, size: 20), const SizedBox(width: Sp.s2)],
          Flexible(child: Text(label, style: context.tt.labelLarge)),
        ]),
      ),
    );
  }
}

class TextBtn extends StatelessWidget {
  const TextBtn({super.key, required this.label, required this.onPressed, this.icon, this.fullWidth = false});
  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final bool fullWidth;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final b = TextButton(
      onPressed: onPressed,
      style: TextButton.styleFrom(
        foregroundColor: c.info,
        minimumSize: const Size(Sp.s12, Sp.s10),
        padding: const EdgeInsets.symmetric(horizontal: Sp.s2),
        shape: RoundedRectangleBorder(borderRadius: Rd.mdR),
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (icon != null) ...[Icon(icon, size: 20), const SizedBox(width: Sp.s2)],
        Flexible(child: Text(label, style: context.tt.labelLarge!.copyWith(color: c.info))),
      ]),
    );
    return fullWidth ? SizedBox(width: double.infinity, child: b) : b;
  }
}

class AppCard extends StatelessWidget {
  const AppCard({super.key, required this.child, this.padding = const EdgeInsets.all(Sp.s4)});
  final Widget child;
  final EdgeInsets padding;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Container(
      width: double.infinity,
      padding: padding,
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: Rd.lgR,
        border: Border.all(color: c.border),
        boxShadow: const [BoxShadow(color: Color(0x140F3D46), blurRadius: 2, offset: Offset(0, 1))],
      ),
      child: child,
    );
  }
}

/// Icon tile used in cards and option rows.
class IconTile extends StatelessWidget {
  const IconTile(this.icon, {super.key, this.size = 20, this.fg, this.bg});
  final IconData icon;
  final double size;
  final Color? fg, bg;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Container(
      width: Sp.s10,
      height: Sp.s10,
      decoration: BoxDecoration(color: bg ?? c.primarySubtle, borderRadius: Rd.mdR),
      child: Icon(icon, size: size, color: fg ?? c.primary),
    );
  }
}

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

/// Large selectable option (radio style) used for Serve and plan choices.
class OptionTile extends StatelessWidget {
  const OptionTile({super.key, required this.selected, required this.onTap, required this.title, this.subtitle, this.icon, this.trailing});
  final bool selected;
  final VoidCallback onTap;
  final String title;
  final String? subtitle;
  final IconData? icon;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Semantics(
      selected: selected,
      inMutuallyExclusiveGroup: true,
      button: true,
      child: InkWell(
        borderRadius: Rd.lgR,
        onTap: () {
          HapticFeedback.selectionClick();
          onTap();
        },
        child: AnimatedContainer(
          duration: Motion.base,
          curve: Motion.curve,
          constraints: const BoxConstraints(minHeight: Sp.s16),
          padding: const EdgeInsets.all(Sp.s4),
          decoration: BoxDecoration(
            color: selected ? c.primarySubtle : c.surface,
            borderRadius: Rd.lgR,
            border: Border.all(color: selected ? c.primary : c.border, width: selected ? 2 : 1),
          ),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (icon != null) ...[IconTile(icon!, size: 24), const SizedBox(width: Sp.s3)],
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: context.tt.labelLarge),
                if (subtitle != null) Text(subtitle!, style: context.tt.bodyMedium!.copyWith(color: c.textMuted)),
              ]),
            ),
            ?trailing,
            const SizedBox(width: Sp.s2),
            AnimatedContainer(
              duration: Motion.fast,
              width: 24,
              height: 24,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: selected ? c.primary : Colors.transparent,
                border: Border.all(color: selected ? c.primary : c.borderStrong, width: 2),
              ),
              child: selected ? Icon(Icons.check, size: 16, color: c.onPrimary) : null,
            ),
          ]),
        ),
      ),
    );
  }
}

class ChoiceChipX extends StatelessWidget {
  const ChoiceChipX({super.key, required this.label, required this.selected, required this.onTap});
  final String label;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Semantics(
      selected: selected,
      button: true,
      child: InkWell(
        borderRadius: BorderRadius.circular(999),
        onTap: () {
          HapticFeedback.selectionClick();
          onTap();
        },
        child: AnimatedContainer(
          duration: Motion.fast,
          height: Sp.s10,
          padding: const EdgeInsets.symmetric(horizontal: Sp.s4),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(999),
            color: selected ? c.primarySubtle : c.surface,
            border: Border.all(color: selected ? c.primary : c.borderStrong),
          ),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            if (selected) ...[Icon(Icons.check, size: 16, color: c.primary), const SizedBox(width: Sp.s1)],
            Text(label, style: context.tt.labelMedium!.copyWith(color: selected ? c.primary : c.text)),
          ]),
        ),
      ),
    );
  }
}

enum MsgKind { info, warning, error, success }

class MessageBanner extends StatelessWidget {
  const MessageBanner({super.key, required this.kind, this.title, required this.body, this.action});
  final MsgKind kind;
  final String? title;
  final String body;
  final Widget? action;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final (bg, fg, icon) = switch (kind) {
      MsgKind.info => (c.infoSubtle, c.info, Icons.info_outline),
      MsgKind.warning => (c.warningSubtle, c.warning, Icons.warning_amber_rounded),
      MsgKind.error => (c.dangerSubtle, c.dangerText, Icons.error_outline),
      MsgKind.success => (c.successSubtle, c.success, Icons.check_circle_outline),
    };
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(Sp.s3),
      decoration: BoxDecoration(color: bg, borderRadius: Rd.mdR),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, size: 20, color: fg),
        const SizedBox(width: Sp.s3),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (title != null) Text(title!, style: context.tt.labelMedium!.copyWith(color: fg)),
            Text(body, style: context.tt.bodyMedium!.copyWith(color: c.text)),
            ?action,
          ]),
        ),
      ]),
    );
  }
}

class FieldMsg extends StatelessWidget {
  const FieldMsg(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.only(top: Sp.s1),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(Icons.error_outline, size: 16, color: c.dangerText),
        const SizedBox(width: Sp.s1),
        Expanded(child: Text(text, style: context.tt.bodySmall!.copyWith(color: c.dangerText))),
      ]),
    );
  }
}

/// Labelled text field with help/error text and optional +91 prefix.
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
    this.enabled = true,
  });
  final int? minLines, maxLines;

  /// False shows the value read-only (greyed, no keyboard).
  final bool enabled;
  final String label;
  final TextEditingController controller;
  final String? hint, help, error, prefix;
  final int? maxLength;
  final TextInputType? keyboard;
  final List<TextInputFormatter>? formatters;
  final bool capitalize;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final hasErr = error != null;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(label, style: context.tt.labelMedium),
      const SizedBox(height: Sp.s1),
      TextField(
        controller: controller,
        enabled: enabled,
        keyboardType: keyboard,
        maxLength: maxLength,
        minLines: minLines,
        maxLines: maxLines,
        onChanged: onChanged,
        textCapitalization: capitalize ? TextCapitalization.characters : TextCapitalization.words,
        inputFormatters: formatters,
        style: context.tt.bodyLarge,
        decoration: InputDecoration(
          counterText: '',
          hintText: hint,
          prefixIcon: prefix == null
              ? null
              : Padding(
                  padding: const EdgeInsets.only(left: Sp.s4, right: Sp.s2),
                  child: Center(widthFactor: 1, child: Text(prefix!, style: context.tt.bodyLarge!.copyWith(color: c.textMuted))),
                ),
          enabledBorder: hasErr ? OutlineInputBorder(borderRadius: Rd.mdR, borderSide: BorderSide(color: c.danger, width: 1.5)) : null,
        ),
      ),
      if (hasErr) FieldMsg(error!) else if (help != null) Padding(padding: const EdgeInsets.only(top: Sp.s1), child: Text(help!, style: context.tt.bodySmall)),
    ]);
  }
}

/// Six boxes with auto-advance, backspace-back and paste support.
class OtpInput extends StatefulWidget {
  const OtpInput({super.key, required this.onChanged, this.hasError = false, this.enabled = true});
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
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: List.generate(6, (i) {
        return SizedBox(
          width: 48,
          height: 56,
          child: KeyboardListener(
            focusNode: FocusNode(skipTraversal: true),
            onKeyEvent: (e) {
              if (e is KeyDownEvent && e.logicalKey == LogicalKeyboardKey.backspace && _ctrls[i].text.isEmpty && i > 0) {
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
                enabledBorder: OutlineInputBorder(borderRadius: Rd.mdR, borderSide: BorderSide(color: widget.hasError ? c.danger : c.borderStrong, width: widget.hasError ? 1.5 : 1)),
                focusedBorder: OutlineInputBorder(borderRadius: Rd.mdR, borderSide: BorderSide(color: widget.hasError ? c.danger : c.primary, width: 2)),
                disabledBorder: OutlineInputBorder(borderRadius: Rd.mdR, borderSide: BorderSide(color: c.border)),
              ),
              inputFormatters: [
                // Allow paste of the whole code into any box; we split it ourselves.
                TextInputFormatter.withFunction((old, nw) {
                  final digits = nw.text.replaceAll(RegExp(r'\D'), '');
                  if (digits.length > 1) {
                    WidgetsBinding.instance.addPostFrameCallback((_) => _fill(digits, i));
                    return old;
                  }
                  return nw.copyWith(text: digits, selection: TextSelection.collapsed(offset: digits.length));
                }),
              ],
              onChanged: (v) {
                if (v.isNotEmpty && i < 5) _nodes[i + 1].requestFocus();
                widget.onChanged(code);
              },
            ),
          ),
        );
      }),
    );
  }
}

/// Shimmer-style skeleton block.
class Skeleton extends StatefulWidget {
  const Skeleton({super.key, required this.height});
  final double height;
  @override
  State<Skeleton> createState() => _SkeletonState();
}

class _SkeletonState extends State<Skeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _a = AnimationController(vsync: this, duration: const Duration(milliseconds: 1200))..repeat();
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

class Wordmark extends StatelessWidget {
  const Wordmark({super.key, this.size = 32});
  final double size;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Semantics(
      label: 'Scrapwale',
      child: ExcludeSemantics(
        child: Text.rich(TextSpan(children: [
          TextSpan(text: 'Scrap', style: TextStyle(color: c.secondary == c.bg ? c.text : (Theme.of(context).brightness == Brightness.dark ? c.text : c.secondary))),
          TextSpan(text: 'wale', style: TextStyle(color: c.brand)),
        ]), style: context.tt.displayMedium!.copyWith(fontSize: size, fontWeight: FontWeight.w600)),
      ),
    );
  }
}

void showToast(BuildContext context, String msg) {
  final m = ScaffoldMessenger.of(context);
  m.hideCurrentSnackBar();
  m.showSnackBar(SnackBar(content: Text(msg), duration: const Duration(seconds: 4)));
}

/// Back that never dead-ends: pops when there is a page below, otherwise lands on Home.
/// A bare `context.pop()` does nothing (or throws) after a `go()`, a notification tap or a restored route.
extension SafeBack on BuildContext {
  void goBack() => canPop() ? pop() : go('/home');
}

/// Wraps a scrollable so it can be pulled down from the top to refresh. Without [onRefresh] it is just the child.
/// A failed refresh shows why in a toast instead of failing silently.
class PullToRefresh extends ConsumerWidget {
  const PullToRefresh({super.key, required this.onRefresh, required this.child});
  final Future<void> Function()? onRefresh;
  final Widget child;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final go = onRefresh;
    if (go == null) return child;
    return RefreshIndicator(
      color: context.c.primary,
      onRefresh: () async {
        try {
          await go();
        } catch (e) {
          if (context.mounted) showToast(context, ref.errText(e));
        }
      },
      child: child,
    );
  }
}

/// A list that can always be pulled down to refresh, even when it is short or empty.
class RefreshList extends StatelessWidget {
  const RefreshList({super.key, required this.onRefresh, required this.children, this.padding});
  final Future<void> Function() onRefresh;
  final List<Widget> children;
  final EdgeInsetsGeometry? padding;
  @override
  Widget build(BuildContext context) => PullToRefresh(
        onRefresh: onRefresh,
        child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: padding, children: children),
      );
}
