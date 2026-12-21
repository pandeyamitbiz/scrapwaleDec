import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/i18n/strings.dart';
import 'api_repositories.dart';
import 'models.dart';
import 'repositories.dart';

/// "12 Nov 2026" / "12 नव॰ 2026" using the app's own month strings (no intl locale data needed).
String fmtDate(String lang, DateTime d) => '${d.day} ${tr(lang, 'mon${d.month}')} ${d.year}';

// ------------------------------------------------------------ shop details

class ShopDetails {
  const ShopDetails({required this.shop, required this.owner, required this.phone, this.biz = '', this.gst = '', this.addr = ''});
  final String shop, owner, phone, biz, gst, addr;

  ShopDetails copyWith({String? shop, String? owner, String? biz, String? gst, String? addr}) => ShopDetails(
        shop: shop ?? this.shop,
        owner: owner ?? this.owner,
        phone: phone,
        biz: biz ?? this.biz,
        gst: gst ?? this.gst,
        addr: addr ?? this.addr,
      );

  /// Business name and GST are what the reviewer checked, so changing them needs a re-check. The address is locked and never changes here.
  bool needsRecheck(ShopDetails old) => biz.trim() != old.biz.trim() || gst.trim() != old.gst.trim();

  /// Field -> i18n error key. Reuses the onboarding rules.
  Map<String, String> validate(Serve serve) =>
      ShopDraft(serve: serve, shop: shop, owner: owner, contact: phone, biz: biz, gst: gst.trim().toUpperCase(), addr: addr, pincode: RegExp(r'\b[1-9]\d{5}\b').firstMatch(addr)?.group(0) ?? '').validateShop();
}

abstract class ShopRepository {
  Future<ShopDetails> details();

  /// Saves the edit. Returns true when the change goes to our team for a re-check.
  /// Backend later: update vendors row; if a reviewed field changed, set kyc_recheck and notify admin.
  Future<bool> save(ShopDetails d);
}

class MockShopRepository implements ShopRepository {
  MockShopRepository(this._vendor, this._auth);
  final VendorRepository _vendor;
  final AuthRepository _auth;

  String _biz = 'Sharma Traders Pvt Ltd', _gst = '07ABCDE1234F1Z5', _addr = 'Sector 18, Noida, Uttar Pradesh 201301';

  @override
  Future<ShopDetails> details() async {
    await Future<void>.delayed(const Duration(milliseconds: 700));
    final r = await Future.wait<String?>([_vendor.shopName(), _vendor.ownerName(), _auth.currentPhone()]);
    return ShopDetails(shop: r[0]!, owner: r[1]!, phone: r[2] ?? '9876543210', biz: _biz, gst: _gst, addr: _addr);
  }

  @override
  Future<bool> save(ShopDetails d) async {
    final old = await details();
    await _vendor.updateProfile(shop: d.shop.trim(), owner: d.owner.trim());
    final recheck = d.needsRecheck(old);
    _biz = d.biz.trim();
    _gst = d.gst.trim().toUpperCase();
    _addr = d.addr.trim();
    return recheck;
  }
}

final shopRepoProvider = Provider<ShopRepository>((ref) => ApiShopRepository(ref));
final shopDetailsProvider = FutureProvider.autoDispose<ShopDetails>((ref) => ref.watch(shopRepoProvider).details());

// ----------------------------------------------------------------- billing

class PaymentRecord {
  const PaymentRecord({required this.id, required this.date, required this.planId, required this.amount, required this.invoiceNo, this.planName});
  final String id, planId, invoiceNo;
  final String? planName;
  final DateTime date;
  final num amount;
}

class PlanOption {
  const PlanOption(this.id, this.amount, {this.name, this.yearly = false});
  final String id;
  final String? name; // null for the sample plans, which have translated titles
  final num amount;
  final bool yearly;
}

abstract class BillingRepository {
  Future<List<PaymentRecord>> history();

  /// Charges the plan. True when the payment went through and the plan is active.
  /// Backend later: `subscription-checkout`, then `payment-webhook` extends the plan and issues the invoice.
  Future<bool> pay(String planId);

  /// The web page to pay on, or null when `pay` charges here (sample data).
  Future<Uri?> checkoutPage(String planId);

  /// False while the server has no payment keys.
  Future<bool> onlinePayments();

  Future<List<PlanOption>> options();

  /// Free plan days from a coupon code. Returns the new end date.
  Future<DateTime> redeem(String code);
}

class MockBillingRepository implements BillingRepository {
  MockBillingRepository(this._vendor);
  final VendorRepository _vendor;

  final List<PaymentRecord> _all = [
    PaymentRecord(id: 'p3', date: DateTime(2026, 11, 12), planId: 'm', amount: 499, invoiceNo: 'TS-2026-001284'),
    PaymentRecord(id: 'p2', date: DateTime(2026, 10, 12), planId: 'm', amount: 499, invoiceNo: 'TS-2026-001107'),
    PaymentRecord(id: 'p1', date: DateTime(2026, 9, 12), planId: 'm', amount: 499, invoiceNo: 'TS-2026-000931'),
  ];

  @override
  Future<List<PaymentRecord>> history() async {
    await Future<void>.delayed(const Duration(milliseconds: 700));
    return List.unmodifiable(_all);
  }

  @override
  Future<List<PlanOption>> options() async => [for (final p in plans) PlanOption(p.id, p.amount, yearly: p.id == 'y')];

  @override
  Future<DateTime> redeem(String code) async => DateTime.now().add(const Duration(days: 30));

  @override
  Future<Uri?> checkoutPage(String planId) async => null;

  @override
  Future<bool> onlinePayments() async => true;

  @override
  Future<bool> pay(String planId) async {
    final ok = await _vendor.pay(planId);
    if (!ok) return false;
    await _vendor.activate();
    final n = _all.length + 1;
    _all.insert(
      0,
      PaymentRecord(id: 'p$n', date: DateTime.now(), planId: planId, amount: plans.firstWhere((p) => p.id == planId).amount, invoiceNo: 'TS-2026-${(1284 + n).toString().padLeft(6, '0')}'),
    );
    return true;
  }
}

final billingRepoProvider = Provider<BillingRepository>((ref) => ApiBillingRepository(ref));
final onlinePaymentsProvider = FutureProvider.autoDispose<bool>((ref) => ref.watch(billingRepoProvider).onlinePayments());
final planOptionsProvider = FutureProvider.autoDispose<List<PlanOption>>((ref) => ref.watch(billingRepoProvider).options());
final paymentsProvider = FutureProvider.autoDispose<List<PaymentRecord>>((ref) => ref.watch(billingRepoProvider).history());

// ----------------------------------------------------------------- support

enum TicketStatus { open, replied, closed }

const ticketTopics = ['plan', 'pickups', 'rates', 'kyc', 'other'];

class Ticket {
  const Ticket({required this.id, required this.topic, required this.message, required this.created, required this.status, this.reply});
  final String id, topic, message;
  final DateTime created;
  final TicketStatus status;
  final String? reply;

  Ticket copyWith({TicketStatus? status}) => Ticket(id: id, topic: topic, message: message, created: created, status: status ?? this.status, reply: reply);
}

/// Backend later: support_tickets (+ admin replies) with RLS to the owner.
abstract class SupportRepository {
  Future<List<Ticket>> tickets();
  Future<Ticket?> ticket(String id);
  Future<Ticket> create(String topic, String message);

  /// The vendor withdraws their own request. The record stays, marked closed.
  Future<void> close(String id);
}

class MockSupportRepository implements SupportRepository {
  final List<Ticket> _all = [
    Ticket(
      id: 't1',
      topic: 'plan',
      message: 'I paid for the monthly plan but it still shows trial.',
      created: DateTime(2026, 11, 10),
      status: TicketStatus.replied,
      reply: 'Thank you. Your plan is active now. Please pull down on the Account screen to refresh.',
    ),
  ];

  @override
  Future<List<Ticket>> tickets() async {
    await Future<void>.delayed(const Duration(milliseconds: 600));
    return List.unmodifiable(_all);
  }

  @override
  Future<Ticket?> ticket(String id) async => _all.where((t) => t.id == id).firstOrNull;

  @override
  Future<Ticket> create(String topic, String message) async {
    await Future<void>.delayed(const Duration(milliseconds: 900));
    final t = Ticket(id: 't${_all.length + 1}', topic: topic, message: message.trim(), created: DateTime.now(), status: TicketStatus.open);
    _all.insert(0, t);
    return t;
  }

  @override
  Future<void> close(String id) async {
    await Future<void>.delayed(const Duration(milliseconds: 500));
    final i = _all.indexWhere((t) => t.id == id);
    if (i >= 0) _all[i] = _all[i].copyWith(status: TicketStatus.closed);
  }
}

final supportRepoProvider = Provider<SupportRepository>((ref) => ApiSupportRepository(ref));
final ticketsProvider = FutureProvider.autoDispose<List<Ticket>>((ref) => ref.watch(supportRepoProvider).tickets());
final ticketProvider = FutureProvider.autoDispose.family<Ticket?, String>((ref, id) => ref.watch(supportRepoProvider).ticket(id));

// ------------------------------------------------------------ notifications

/// New pickup requests are always on, so they are not a field here.
/// Backend later: notification_preferences row for this user.
class NotifPrefs {
  const NotifPrefs({this.whatsapp = true, this.rates = true, this.plan = true, this.tips = false});
  final bool whatsapp, rates, plan, tips;

  NotifPrefs copyWith({bool? whatsapp, bool? rates, bool? plan, bool? tips}) =>
      NotifPrefs(whatsapp: whatsapp ?? this.whatsapp, rates: rates ?? this.rates, plan: plan ?? this.plan, tips: tips ?? this.tips);
}

class NotifController extends Notifier<NotifPrefs> {
  @override
  NotifPrefs build() => const NotifPrefs();
  void set(String key, bool v) => state = switch (key) {
        'whatsapp' => state.copyWith(whatsapp: v),
        'rates' => state.copyWith(rates: v),
        'plan' => state.copyWith(plan: v),
        _ => state.copyWith(tips: v),
      };
}

final notifProvider = NotifierProvider<NotifController, NotifPrefs>(NotifController.new);
