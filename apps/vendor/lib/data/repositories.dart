import 'dart:async';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_repositories.dart';
import 'auth_api.dart';
import 'models.dart';

/// Repository interfaces. Screens talk to these through providers, never to a backend directly.
/// Today the Mock* classes below back them (no Supabase project exists yet).
/// Swap the provider overrides for Supabase implementations in Phase 2/4 without touching UI.
abstract class AuthRepository {
  Future<bool> hasSession();
  Future<void> sendOtp(String phone);
  Future<OtpCheck> verifyOtp(String phone, String code);
  Future<String?> currentPhone();
  Future<void> signOut();
}

abstract class VendorRepository {
  Future<KycStatus> kycStatus();
  Future<void> submitKyc(ShopDraft draft);
  Future<KycStatus> refreshKyc();

  /// KYC files and their state for the "KYC documents" screen.
  Future<KycDocs> kycDocs();

  /// Replaces one file while KYC is Pending. The server refuses it once the shop is approved.
  Future<void> replaceKycDoc(String kind, String path);

  /// The stored picture of one file, or null when it is not an image or cannot be read.
  Future<Uint8List?> kycDocBytes(String kind);

  /// Setup fee, KYC and Pending state, fresh from the server.
  Future<VendorFlags> flags();

  /// "Skip for now" on the setup fee screen.
  Future<void> skipSetup();

  /// The secure Razorpay page for the one-time setup fee, or null when online payment is not available.
  Future<Uri?> feeCheckoutPage();

  /// KYC sent after sign-up: the photos in the draft plus optional UPI and GST.
  Future<void> sendKyc(ShopDraft draft);

  /// Whether the admin requires a vendor fee (platform_settings / vendor_fee_plans).
  Future<bool> feeRequired();
  Future<bool> pay(String planId);
  Future<void> activate();
  Future<bool> isActive();
  Future<SubStatus> subscription();
  Future<String> shopName();
  Future<String> ownerName();

  /// Shop name and owner can be edited without a new KYC review.
  Future<void> updateProfile({required String shop, required String owner});

  /// Account deletion request (BACKEND_SPEC section 6). Backend later: a deletion_requests row
  /// plus the scheduled job that removes or anonymises the data.
  Future<void> requestDeletion({required String reason, String note = ''});

  /// Saves what the shop buys.
  Future<void> setCategories(List<String> cats);

  /// After a rejection: what the team asked to fix, and the form as last sent. Empty and null for the sample data.
  Future<List<String>> rejectionNotes();
  Future<ShopDraft?> sentDraft();
}

const _kSession = 'ts_vendor_session';
const _kPhone = 'ts_vendor_phone';
const _kKyc = 'ts_vendor_kyc';
const _kShop = 'ts_vendor_shop';
const _kOwner = 'ts_vendor_owner';
const _kActive = 'ts_vendor_active';

/// Prototype behaviour: the code is always 123456; three wrong tries locks the number.
class MockAuthRepository implements AuthRepository {
  int _tries = 3;
  DateTime? _sentAt;

  @override
  Future<bool> hasSession() async => (await SharedPreferences.getInstance()).getBool(_kSession) ?? false;

  @override
  Future<String?> currentPhone() async => (await SharedPreferences.getInstance()).getString(_kPhone);

  @override
  Future<void> sendOtp(String phone) async {
    await Future<void>.delayed(const Duration(milliseconds: 900));
    _tries = 3;
    _sentAt = DateTime.now();
  }

  @override
  Future<OtpCheck> verifyOtp(String phone, String code) async {
    await Future<void>.delayed(const Duration(milliseconds: 800));
    if (_tries <= 0) return const OtpCheck(OtpResult.locked);
    if (_sentAt == null || DateTime.now().difference(_sentAt!) > const Duration(minutes: 10)) {
      return const OtpCheck(OtpResult.expired);
    }
    if (code == '123456') {
      final p = await SharedPreferences.getInstance();
      await p.setBool(_kSession, true);
      await p.setString(_kPhone, phone);
      return const OtpCheck(OtpResult.ok);
    }
    _tries--;
    return _tries <= 0 ? const OtpCheck(OtpResult.locked) : OtpCheck(OtpResult.wrong, triesLeft: _tries);
  }

  @override
  Future<void> signOut() async {
    final p = await SharedPreferences.getInstance();
    for (final k in [_kSession, _kPhone, _kKyc, _kShop, _kOwner, _kActive]) {
      await p.remove(k);
    }
  }
}

class MockVendorRepository implements VendorRepository {
  int _checks = 0;

  @override
  Future<KycStatus> kycStatus() async {
    final v = (await SharedPreferences.getInstance()).getString(_kKyc);
    return KycStatus.values.firstWhere((e) => e.name == v, orElse: () => KycStatus.none);
  }

  @override
  Future<KycDocs> kycDocs() async => KycDocs(status: await kycStatus(), items: const []);

  @override
  Future<void> replaceKycDoc(String kind, String path) async {}

  @override
  Future<Uint8List?> kycDocBytes(String kind) async => null;

  @override
  Future<VendorFlags> flags() async => const VendorFlags();

  @override
  Future<void> skipSetup() async {}

  @override
  Future<Uri?> feeCheckoutPage() async => null;

  @override
  Future<void> sendKyc(ShopDraft d) async => _setKyc(KycStatus.pending);

  Future<void> _setKyc(KycStatus s) async => (await SharedPreferences.getInstance()).setString(_kKyc, s.name);

  @override
  Future<void> submitKyc(ShopDraft d) async {
    await Future<void>.delayed(const Duration(milliseconds: 1100));
    final p = await SharedPreferences.getInstance();
    await p.setString(_kShop, d.shop);
    await p.setString(_kOwner, d.owner);
    _checks = 0;
    await _setKyc(KycStatus.pending);
  }

  /// Mock: approves on the second check. Debug builds can force a result from the Pending screen.
  @override
  Future<KycStatus> refreshKyc() async {
    await Future<void>.delayed(const Duration(milliseconds: 1000));
    final cur = await kycStatus();
    if (cur != KycStatus.pending) return cur;
    _checks++;
    if (_checks >= 2) await _setKyc(KycStatus.approved);
    return kycStatus();
  }

  Future<void> debugSet(KycStatus s) => _setKyc(s);

  @override
  Future<bool> feeRequired() async => true;

  @override
  Future<bool> pay(String planId) async {
    await Future<void>.delayed(const Duration(milliseconds: 1200));
    return true;
  }

  @override
  Future<void> activate() async => (await SharedPreferences.getInstance()).setBool(_kActive, true);

  @override
  Future<bool> isActive() async => (await SharedPreferences.getInstance()).getBool(_kActive) ?? false;

  @override
  Future<SubStatus> subscription() async => SubStatus.active;

  @override
  Future<String> shopName() async => (await SharedPreferences.getInstance()).getString(_kShop) ?? 'Sharma Scrap Traders';

  @override
  Future<String> ownerName() async => (await SharedPreferences.getInstance()).getString(_kOwner) ?? 'Rajesh Kumar';

  @override
  Future<void> updateProfile({required String shop, required String owner}) async {
    await Future<void>.delayed(const Duration(milliseconds: 700));
    final p = await SharedPreferences.getInstance();
    await p.setString(_kShop, shop);
    await p.setString(_kOwner, owner);
  }

  @override
  Future<void> requestDeletion({required String reason, String note = ''}) async => Future<void>.delayed(const Duration(milliseconds: 900));

  @override
  Future<void> setCategories(List<String> cats) async {}

  @override
  Future<List<String>> rejectionNotes() async => const [];

  @override
  Future<ShopDraft?> sentDraft() async => null;
}

final authRepoProvider = Provider<AuthRepository>((ref) => ApiAuthRepository(ref));
final vendorRepoProvider = Provider<VendorRepository>((ref) => ApiVendorRepository(ref));

/// Onboarding draft shared across wizard screens.
class DraftController extends Notifier<ShopDraft> {
  @override
  ShopDraft build() => const ShopDraft();
  void update(ShopDraft Function(ShopDraft) f) => state = f(state);
  void reset() => state = const ShopDraft();

  /// Debug / returning-after-rejection helper: prefill what the vendor entered before.
  void prefill() => state = const ShopDraft(
        serve: Serve.both,
        shop: 'Sharma Scrap Traders',
        owner: 'Rajesh Kumar',
        contact: '9876543210',
        biz: 'Sharma Traders Pvt Ltd',
        gst: '07ABCDE1234F1Z5',
        addr: 'Sector 18, Noida, Uttar Pradesh 201301',
        pincode: '201301',
        lat: 28.5708,
        lng: 77.3262,
        cats: {'paper', 'iron', 'plastic', 'imetal'},
      );
}

final draftProvider = NotifierProvider<DraftController, ShopDraft>(DraftController.new);

/// Phone number typed on the sign-in screen; carried to the OTP screen.
class PhoneController extends Notifier<String> {
  @override
  String build() => '';
  void set(String v) => state = v;
}

final phoneProvider = NotifierProvider<PhoneController, String>(PhoneController.new);
