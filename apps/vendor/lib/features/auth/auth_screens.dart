import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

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

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});
  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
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
    final c = context.c;
    return FlowScaffold(
      topPad: Sp.s10,
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Wordmark(),
        const SizedBox(height: Sp.s6),
        Text(ref.t('wt'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.t('wb'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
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
        const SizedBox(height: Sp.s8),
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          TextBtn(label: ref.t('lgTT'), onPressed: () => context.push('/terms')),
          TextBtn(label: ref.t('lgT'), onPressed: () => context.push('/privacy')),
        ]),
      ]),
      footer: PrimaryButton(label: ref.t('send'), loading: _loading, onPressed: _send),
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
      if (_left <= 1) {
        t.cancel();
      }
      if (mounted) setState(() => _left = (_left - 1).clamp(0, 99));
      if (_left == 0) _checkDelivery();
    });
  }

  Future<void> _checkDelivery() async {
    final repo = ref.read(authRepoProvider);
    if (repo is! ApiAuthRepository) return;
    if (await repo.notOnWhatsApp() && mounted) showToast(context, ref.t('noWaB'));
  }

  String _mask(String p) => p.length == 10 ? '+91 ${p.substring(0, 2)}••••• ${p.substring(7)}' : '+91 $p';

  Future<void> _verify() async {
    if (_code.length < 6) {
      setState(() => _state = _OtpState.incomplete);
      return;
    }
    setState(() => _verifying = true);
    try {
      final r = await ref.read(authRepoProvider).verifyOtp(ref.read(phoneProvider), _code);
      if (!mounted) return;
      switch (r.result) {
        case OtpResult.ok:
          HapticFeedback.lightImpact();
          final kyc = await ref.read(vendorRepoProvider).kycStatus();
          final flags = kyc == KycStatus.incomplete ? await ref.read(vendorRepoProvider).flags() : const VendorFlags();
          if (!mounted) return;
          context.go(switch (kyc) {
            KycStatus.none => '/serve',
            KycStatus.incomplete => flags.feeDue && !flags.skipped ? '/setup-fee' : '/setup-pending',
            KycStatus.pending => '/pending',
            KycStatus.rejected => '/rejected',
            KycStatus.approved => '/approved',
          });
        case OtpResult.wrong:
          HapticFeedback.mediumImpact();
          setState(() {
            _state = _OtpState.wrong;
            _triesLeft = r.triesLeft;
          });
        case OtpResult.expired:
          setState(() => _state = _OtpState.expired);
        case OtpResult.locked:
          setState(() => _state = _OtpState.locked);
      }
    } catch (_) {
      if (mounted) showToast(context, ref.t('errT'));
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
    final err = _state == _OtpState.wrong || _state == _OtpState.expired || _state == _OtpState.incomplete;
    final msg = switch (_state) {
      _OtpState.wrong => ref.t('oWrong', {'n': _triesLeft}),
      _OtpState.expired => ref.t('oExp'),
      _OtpState.incomplete => ref.t('oIncomplete'),
      _ => '',
    };
    final mm = '0:${_left.toString().padLeft(2, '0')}';
    return FlowScaffold(
      leading: BackBtn(onTap: () => context.goBack()),
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('ot'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.t('ob', {'p': _mask(ref.watch(phoneProvider))}), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
        TextBtn(label: ref.t('chg'), onPressed: () => context.goBack()),
        const SizedBox(height: Sp.s2),
        OtpInput(
          key: _otp,
          hasError: err,
          enabled: !locked,
          onChanged: (v) => setState(() {
            _code = v;
            if (_state == _OtpState.incomplete) _state = _OtpState.idle;
          }),
        ),
        if (err) Center(child: FieldMsg(msg)),
        const SizedBox(height: Sp.s6),
        if (locked)
          MessageBanner(kind: MsgKind.warning, title: ref.t('lockT'), body: ref.t('lockB'))
        else
          Center(
            child: _left > 0
                ? Text(ref.t('timer', {'t': mm}), style: context.tt.bodySmall)
                : TextBtn(label: ref.t('resend'), onPressed: _resend),
          ),
      ]),
      footer: locked ? PrimaryButton(label: ref.t('chg'), onPressed: () => context.goBack()) : PrimaryButton(label: ref.t('verify'), loading: _verifying, onPressed: _verify),
    );
  }
}
