import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vendor_ts/data/vendor_data.dart';
import 'package:vendor_ts/features/rates/rates_screen.dart';
import 'mocks.dart';

Future<void> _loaded(ProviderContainer c) async {
  c.read(ratesProvider);
  while (c.read(ratesProvider).phase == RatesPhase.loading) {
    await Future<void>.delayed(const Duration(milliseconds: 50));
  }
}

void main() {
  test('rates: empty and too-high prices block saving', () async {
    final c = ProviderContainer(overrides: mockRepos);
    addTearDown(c.dispose);
    await _loaded(c);
    final ctl = c.read(ratesProvider.notifier);
    expect(c.read(ratesProvider).items.length, 5);
    expect(c.read(ratesProvider).dirty, isFalse);

    ctl.edit('paper', '');
    ctl.edit('iron', '99999');
    expect(c.read(ratesProvider).dirty, isTrue);
    expect(await ctl.save(), isFalse);
    expect(c.read(ratesProvider).errs, {'paper': 'rErrReq', 'iron': 'rErrMax'});

    // Fixing a field clears only its error.
    ctl.edit('paper', '16');
    expect(c.read(ratesProvider).errs.keys, ['iron']);
  });

  test('rates: save keeps the old price as "previous"', () async {
    final c = ProviderContainer(overrides: mockRepos);
    addTearDown(c.dispose);
    await _loaded(c);
    final ctl = c.read(ratesProvider.notifier);
    ctl.edit('paper', '20');
    expect(await ctl.save(), isTrue);
    final paper = c.read(ratesProvider).items.firstWhere((i) => i.cat == 'paper');
    expect(paper.price, 20);
    expect(paper.prev, 14);
    expect(c.read(ratesProvider).dirty, isFalse);
  });

  test('rates: changing scrap types reloads the rows', () async {
    final c = ProviderContainer(overrides: mockRepos);
    addTearDown(c.dispose);
    await _loaded(c);
    c.read(profileProvider.notifier).setCats(['copper', 'paper']);
    await Future<void>.delayed(const Duration(milliseconds: 50));
    await _loaded(c);
    expect(c.read(ratesProvider).items.map((i) => i.cat), ['paper', 'copper']);
  });

  test('orders: active and past split', () async {
    final all = await MockOrdersRepository().pickups();
    expect(all.where((p) => !p.past).length, 2);
    expect(all.where((p) => p.past).length, 3);
  });
}
