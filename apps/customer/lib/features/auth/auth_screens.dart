import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/errors.dart';
import '../../core/i18n/strings.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/auth_api.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';

/// Which message explains a failed send.
String _sendError(Object e) => switch (e) {
      ApiException(code: 'rate_limited') => 'sRate',
      ApiException(code: 'not_on_whatsapp') => 'noWaB',
      ApiException(code: 'number_in_use') => 'noVend',
      _ => 'sErrB',
    };

/// One tick box with its text; the whole row toggles it.
class _Consent extends StatelessWidget {
  const _Consent({required this.value, required this.label, required this.onChanged});
  final bool value;
  final String label;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) => InkWell(
        onTap: () => onChanged(!value),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: Sp.s2),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(width: 24, height: 24, child: Checkbox(value: value, onChanged: (v) => onChanged(v ?? false))),
            const SizedBox(width: Sp.s3),
            Expanded(child: Text(label, style: context.tt.bodySmall)),
          ]),
        ),
      );
}

/// WhatsApp is the only way in.
class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});
  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return FlowScaffold(
      center: true,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Wordmark(),
          const SizedBox(height: Sp.s8),
          Text(ref.t('wt'), style: context.tt.titleLarge),
          const SizedBox(height: Sp.s2),
          Text(
            ref.t('wb'),
            style: context.tt.bodyLarge!.copyWith(color: c.textMuted),
          ),
          const SizedBox(height: Sp.s6),
          for (final r in const [
            (LucideIcons.shieldCheck, 'p1'),
            (LucideIcons.indianRupee, 'p2'),
            (LucideIcons.truck, 'p3'),
          ])
            SizedBox(
              height: Sp.s10,
              child: Row(
                children: [
                  IconTile(r.$1, size: 16, box: 28),
                  const SizedBox(width: Sp.s3),
                  Expanded(
                    child: Text(ref.t(r.$2), style: context.tt.bodyMedium),
                  ),
                ],
              ),
            ),
        ],
      ),
      footer: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          SecondaryButton(
            label: ref.t('wa'),
            icon: LucideIcons.messageCircle,
            onPressed: () => context.push('/phone'),
          ),
          const SizedBox(height: Sp.s2),
          Text(
            ref.t('legal'),
            textAlign: TextAlign.center,
            style: context.tt.bodySmall,
          ),
        ],
      ),
    );
  }
}

class PhoneScreen extends ConsumerStatefulWidget {
  const PhoneScreen({super.key});
  @override
  ConsumerState<PhoneScreen> createState() => _PhoneScreenState();
}

class _PhoneScreenState extends ConsumerState<PhoneScreen> {
  late final _ctrl = TextEditingController(text: ref.read(phoneProvider));
  bool _err = false, _loading = false, _agreed = false, _consentErr = false;
  String? _failed;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final phone = _ctrl.text;
    if (phone.length != 10) {
      setState(() => _err = true);
      return;
    }
    if (!_agreed) {
      setState(() => _consentErr = true);
      return;
    }
    setState(() {
      _err = false;
      _failed = null;
      _loading = true;
    });
    ref.read(phoneProvider.notifier).set(phone);
    try {
      await ref.read(authRepoProvider).sendOtp(phone);
      if (mounted) context.push('/otp');
    } catch (e) {
      if (mounted) setState(() => _failed = _sendError(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return FlowScaffold(
      center: true,
      leading: BackBtn(onTap: () => context.goBack()),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(ref.t('pt'), style: context.tt.titleLarge),
          const SizedBox(height: Sp.s6),
          LabeledField(
            label: ref.t('pl'),
            controller: _ctrl,
            prefix: '+91',
            hint: ref.t('pph'),
            help: ref.t('ph'),
            error: _err ? ref.t('pErr') : null,
            maxLength: 10,
            keyboard: TextInputType.number,
            formatters: [FilteringTextInputFormatter.digitsOnly],
            onChanged: (_) {
              if (_err) setState(() => _err = false);
            },
          ),
          const SizedBox(height: Sp.s4),
          _Consent(
            value: _agreed,
            label: ref.t('consentReq'),
            onChanged: (v) => setState(() {
              _agreed = v;
              _consentErr = false;
            }),
          ),
          _Consent(
            value: ref.watch(marketingOptInProvider),
            label: ref.t('consentOpt'),
            onChanged: ref.read(marketingOptInProvider.notifier).set,
          ),
          if (_consentErr) FieldMsg(ref.t('consentErr')),
          if (_failed != null) ...[
            const SizedBox(height: Sp.s4),
            MessageBanner(kind: MsgKind.error, title: ref.t('sErrT'), body: ref.t(_failed!)),
          ],
        ],
      ),
      footer: PrimaryButton(
        label: ref.t('send'),
        loading: _loading,
        onPressed: _send,
      ),
    );
  }
}

enum _OtpState { idle, incomplete, wrong, expired, locked }

class OtpScreen extends ConsumerStatefulWidget {
  const OtpScreen({super.key});
  @override
  ConsumerState<OtpScreen> createState() => _OtpScreenState();
}

class _OtpScreenState extends ConsumerState<OtpScreen> {
  final _otp = GlobalKey<OtpInputState>();
  String _code = '';
  _OtpState _state = _OtpState.idle;
  int _triesLeft = 3;
  bool _verifying = false;
  int _left = 30;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _startTimer();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _startTimer() {
    _timer?.cancel();
    setState(() => _left = 30);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (_left <= 1) t.cancel();
      if (mounted) setState(() => _left = (_left - 1).clamp(0, 99));
      if (_left == 0) _checkDelivery();
    });
  }

  Future<void> _checkDelivery() async {
    final repo = ref.read(authRepoProvider);
    if (repo is! ApiAuthRepository) return;
    if (await repo.notOnWhatsApp() && mounted) showToast(context, ref.t('noWaB'));
  }

  String _mask(String p) => p.length == 10
      ? '+91 ${p.substring(0, 2)}••••• ${p.substring(7)}'
      : '+91 $p';

  Future<void> _verify() async {
    if (_code.length < 6) {
      setState(() => _state = _OtpState.incomplete);
      return;
    }
    setState(() => _verifying = true);
    try {
      final r = await ref
          .read(authRepoProvider)
          .verifyOtp(ref.read(phoneProvider), _code);
      if (!mounted) return;
      switch (r.result) {
        case OtpResult.ok:
          HapticFeedback.lightImpact();
          await ref.read(customerProvider.notifier).load();
          if (!mounted) return;
          context.go(ref.read(customerProvider).hasProfile ? '/home' : '/name');
        case OtpResult.wrong:
          HapticFeedback.mediumImpact();
          _otp.currentState?.clear();
          setState(() {
            _state = _OtpState.wrong;
            _triesLeft = r.triesLeft;
          });
        case OtpResult.expired:
          _otp.currentState?.clear();
          setState(() => _state = _OtpState.expired);
        case OtpResult.locked:
          setState(() => _state = _OtpState.locked);
      }
    } catch (e) {
      if (mounted) {
        _otp.currentState?.clear();
        showToast(context, e is ApiException && e.code == 'number_in_use' ? ref.t('noVend') : errorText(ref, e));
      }
    } finally {
      if (mounted) setState(() => _verifying = false);
    }
  }

  Future<void> _resend() async {
    try {
      await ref.read(authRepoProvider).sendOtp(ref.read(phoneProvider));
    } catch (e) {
      if (mounted) showToast(context, ref.t(_sendError(e)));
      return;
    }
    if (!mounted) return;
    _otp.currentState?.clear();
    setState(() => _state = _OtpState.idle);
    _startTimer();
    showToast(context, ref.t('sent'));
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final locked = _state == _OtpState.locked;
    final err =
        _state == _OtpState.wrong ||
        _state == _OtpState.expired ||
        _state == _OtpState.incomplete;
    final msg = switch (_state) {
      _OtpState.wrong => ref.t('oWrong', {'n': _triesLeft}),
      _OtpState.expired => ref.t('oExp'),
      _OtpState.incomplete => ref.t('oIncomplete'),
      _ => '',
    };
    final mm = '0:${_left.toString().padLeft(2, '0')}';
    return FlowScaffold(
      center: true,
      leading: BackBtn(onTap: () => context.goBack()),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Text(ref.t('ot'), textAlign: TextAlign.center, style: context.tt.titleLarge),
          const SizedBox(height: Sp.s2),
          Text(
            ref.t('ob', {'p': _mask(ref.watch(phoneProvider))}),
            textAlign: TextAlign.center,
            style: context.tt.bodyLarge!.copyWith(color: c.textMuted),
          ),
          Padding(
            padding: const EdgeInsets.only(top: Sp.s2),
            child: TextBtn(
              label: ref.t('chg'),
              flush: true,
              onPressed: () => context.goBack(),
            ),
          ),
          const SizedBox(height: Sp.s4),
          OtpInput(
            key: _otp,
            hasError: err,
            enabled: !locked,
            onChanged: (v) {
              setState(() {
                _code = v;
                if (_state != _OtpState.idle && _state != _OtpState.locked) _state = _OtpState.idle;
              });
              // The sixth digit checks the code at once.
              if (v.length == 6 && !_verifying) _verify();
            },
          ),
          if (err) Center(child: FieldMsg(msg)),
          const SizedBox(height: Sp.s6),
          if (locked)
            MessageBanner(
              kind: MsgKind.warning,
              title: ref.t('lockT'),
              body: ref.t('lockB'),
            )
          else
            Center(
              child: _left > 0
                  ? Text(ref.t('timer', {'t': mm}), style: context.tt.bodySmall)
                  : TextBtn(label: ref.t('resend'), onPressed: _resend),
            ),
        ],
      ),
      footer: locked
          ? PrimaryButton(label: ref.t('chg'), onPressed: () => context.goBack())
          : PrimaryButton(
              label: ref.t('verify'),
              loading: _verifying,
              onPressed: _verify,
            ),
    );
  }
}

class NameScreen extends ConsumerStatefulWidget {
  const NameScreen({super.key});
  @override
  ConsumerState<NameScreen> createState() => _NameScreenState();
}

class _NameScreenState extends ConsumerState<NameScreen> {
  late final _ctrl = TextEditingController(
    text: ref.read(customerProvider).name,
  );
  bool _err = false, _loading = false;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  Future<void> _finish() async {
    if (_ctrl.text.trim().isEmpty) {
      setState(() => _err = true);
      return;
    }
    setState(() => _loading = true);
    await ref.read(customerProvider.notifier).createHousehold(_ctrl.text);
    if (mounted) context.go('/home');
  }

  @override
  Widget build(BuildContext context) {
    return FlowScaffold(
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(ref.t('nt'), style: context.tt.titleLarge),
          const SizedBox(height: Sp.s2),
          Text(
            ref.t('nb'),
            style: context.tt.bodyLarge!.copyWith(color: context.c.textMuted),
          ),
          const SizedBox(height: Sp.s6),
          LabeledField(
            label: ref.t('nl'),
            controller: _ctrl,
            hint: ref.t('nph'),
            error: _err ? ref.t('nErr') : null,
            onChanged: (_) {
              if (_err) setState(() => _err = false);
            },
          ),
        ],
      ),
      footer: PrimaryButton(
        label: ref.t('fin'),
        loading: _loading,
        onPressed: _finish,
      ),
    );
  }
}
