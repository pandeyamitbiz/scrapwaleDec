import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:vendor_ts/core/theme/app_theme.dart';
import 'package:vendor_ts/data/catalog.dart';
import 'package:vendor_ts/data/models.dart';
import 'package:vendor_ts/data/repositories.dart';
import 'package:vendor_ts/data/vendor_data.dart';
import 'package:vendor_ts/features/setup/setup_screens.dart';
import 'package:vendor_ts/features/status/status_screens.dart';


class _Repo extends MockVendorRepository {
  _Repo(this.f, [this.notes = const []]);
  final VendorFlags f;
  final List<String> notes;
  @override
  Future<VendorFlags> flags() async => f;
  @override
  Future<List<String>> rejectionNotes() async => notes;
}

Future<void> _show(WidgetTester t, Widget screen, _Repo repo) async {
  SharedPreferences.setMockInitialValues({});
  final box = ProviderContainer(overrides: [vendorRepoProvider.overrideWith((ref) => repo)]);
  addTearDown(box.dispose);
  box.read(catalogProvider.notifier).set(const Catalog(server: true, categories: [], items: []));
  await t.pumpWidget(UncontrolledProviderScope(container: box, child: MaterialApp(theme: buildTheme(dark: false, hindi: false), home: screen)));
  await t.pumpAndSettle();
}

void main() {
  test('gaps are read from the server and an older server means nothing to say', () {
    final g = KycGaps.fromJson({'missing': ['selfie'], 'redo': <String>[], 'needsUpi': true, 'ready': false, 'unsent': <String>[]});
    expect((g.missing, g.needsUpi, g.needsDocs, g.ready), (g.missing, true, true, false));
    expect(KycGaps.fromJson(null).needsDocs, isFalse);
  });

  testWidgets('a vendor who never sent KYC sees which documents are needed', (t) async {
    await _show(t, const PendingSetupScreen(), _Repo(const VendorFlags(kycComplete: false, pending: true, gaps: KycGaps(missing: ['id_proof'], needsUpi: true))));
    expect(find.text('KYC is not complete'), findsOneWidget);
    expect(find.textContaining('Aadhaar card, front side'), findsOneWidget);
    expect(find.textContaining('Add your UPI ID'), findsOneWidget);
    expect(find.textContaining('both steps'), findsNothing); // there is no setup fee to pay
  });

  testWidgets('when every file is uploaded it says only sending is left', (t) async {
    await _show(t, const PendingSetupScreen(), _Repo(const VendorFlags(kycComplete: false, pending: true, gaps: KycGaps(ready: true))));
    expect(find.text('KYC not sent yet'), findsOneWidget);
  });

  testWidgets('a rejected vendor sees the reason, the file to redo and a way to edit the shop too', (t) async {
    await _show(t, const RejectedScreen(), _Repo(const VendorFlags(kycComplete: false, pending: true, gaps: KycGaps(redo: ['id_proof'])), ['Aadhaar front: Blurred']));
    expect(find.text('Aadhaar front: Blurred'), findsOneWidget);
    expect(find.textContaining('Take a new photo of'), findsOneWidget);
    expect(find.text('Fix and resubmit'), findsOneWidget);
    expect(find.text('Edit shop details'), findsOneWidget);
  });
}
