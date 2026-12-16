import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/capture/capture.dart';
import '../../core/i18n/strings.dart';
import '../../core/i18n/strings_api.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/widgets.dart';
import '../../data/models.dart';
import '../../data/repositories.dart';
import '../../data/vendor_data.dart';

String serveLabel(WidgetRef ref, Serve? s) => switch (s) {
      Serve.household => ref.t('hh'),
      Serve.industry => ref.t('ind'),
      Serve.both => ref.t('both'),
      null => '',
    };

// ---------------------------------------------------------------- Serve

class ServeScreen extends ConsumerStatefulWidget {
  const ServeScreen({super.key});
  @override
  ConsumerState<ServeScreen> createState() => _ServeScreenState();
}

class _ServeScreenState extends ConsumerState<ServeScreen> {
  bool _err = false;

  @override
  Widget build(BuildContext context) {
    final d = ref.watch(draftProvider);
    final c = context.c;
    final opts = [
      (Serve.household, 'hh', 'svH', Icons.house_outlined),
      (Serve.industry, 'ind', 'svI', Icons.inventory_2_outlined),
      (Serve.both, 'both', 'svBo', Icons.local_shipping_outlined),
    ];
    return FlowScaffold(
      topPad: Sp.s10,
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('svT'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.t('svB'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
        const SizedBox(height: Sp.s6),
        for (final o in opts) ...[
          OptionTile(
            selected: d.serve == o.$1,
            icon: o.$4,
            title: ref.t(o.$2),
            subtitle: ref.t(o.$3),
            onTap: () {
              setState(() => _err = false);
              ref.read(draftProvider.notifier).update((s) => s.copyWith(serve: o.$1));
            },
          ),
          const SizedBox(height: Sp.s3),
        ],
        if (_err) FieldMsg(ref.t('rErr')),
      ]),
      footer: PrimaryButton(
        label: ref.t('cont'),
        onPressed: () {
          if (d.serve == null) {
            setState(() => _err = true);
          } else {
            context.push('/shop');
          }
        },
      ),
    );
  }
}

// ---------------------------------------------------------------- Step 1: shop

class ShopScreen extends ConsumerStatefulWidget {
  const ShopScreen({super.key, this.editing = false});
  final bool editing;
  @override
  ConsumerState<ShopScreen> createState() => _ShopScreenState();
}

class _ShopScreenState extends ConsumerState<ShopScreen> {
  late final ShopDraft _d0 = ref.read(draftProvider);
  late final _shop = TextEditingController(text: _d0.shop);
  late final _owner = TextEditingController(text: _d0.owner);
  late final _contact = TextEditingController(text: _d0.contact);
  late final _biz = TextEditingController(text: _d0.biz);
  late final _gst = TextEditingController(text: _d0.gst);
  late final _addr = TextEditingController(text: _d0.addr);
  late final _upi = TextEditingController(text: _d0.upi);
  Map<String, String> _e = {};

  @override
  void initState() {
    super.initState();
    // Contact is filled from the sign-in number; the owner can change it.
    if (_contact.text.isEmpty) _contact.text = ref.read(phoneProvider);
  }

  @override
  void dispose() {
    for (final c in [_shop, _owner, _contact, _biz, _gst, _addr, _upi]) {
      c.dispose();
    }
    super.dispose();
  }

  void _sync() => ref.read(draftProvider.notifier).update((s) => s.copyWith(
        shop: _shop.text,
        owner: _owner.text,
        contact: _contact.text,
        biz: _biz.text,
        gst: _gst.text,
        upi: _upi.text,
        addr: ref.read(catalogProvider).server ? _addr.text : null,
        vendorType: s.serve == Serve.household ? s.vendorType : 'Business',
      ));

  void _next() {
    _sync();
    final d = ref.read(draftProvider);
    final errs = ref.read(catalogProvider).server ? d.validateServer() : d.validateShop();
    setState(() => _e = errs);
    if (errs.isNotEmpty) return;
    widget.editing ? context.pop() : context.push('/categories');
  }

  String? _err(String k) => _e[k] == null ? null : ref.ta(_e[k]!);

  @override
  Widget build(BuildContext context) {
    final d = ref.watch(draftProvider);
    final c = context.c;
    final catalog = ref.watch(catalogProvider);
    final server = catalog.server;
    final biz = d.needsBiz || (server && d.vendorType == 'Business');
    final steps = server ? 4 : 3;
    return FlowScaffold(
      leading: BackBtn(onTap: () => context.pop()),
      trailing: widget.editing ? null : Padding(padding: const EdgeInsets.only(right: Sp.s4), child: Text(ref.t('step', {'n': 1, 'm': steps}), style: context.tt.bodySmall)),
      progress: widget.editing ? null : 1 / steps,
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('w1t'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.t('w1b'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
        const SizedBox(height: Sp.s4),
        LabeledField(label: ref.t('shop'), controller: _shop, hint: ref.t('shopPh'), error: _err('shop')),
        const SizedBox(height: Sp.s4),
        LabeledField(label: ref.t('owner'), controller: _owner, help: ref.t('ownerH'), error: _err('owner')),
        // The server uses the number you signed in with, so it is not asked again.
        if (!server) ...[
        const SizedBox(height: Sp.s4),
        LabeledField(
          label: ref.t('contact'),
          controller: _contact,
          prefix: '+91',
          maxLength: 10,
          keyboard: TextInputType.number,
          formatters: [FilteringTextInputFormatter.digitsOnly],
          help: ref.t('contactH'),
          error: _err('contact'),
        ),
        ],
        if (server && d.serve == Serve.household) ...[
          const SizedBox(height: Sp.s4),
          Text(ref.ta('typeL'), style: context.tt.labelMedium),
          const SizedBox(height: Sp.s2),
          Wrap(spacing: Sp.s2, children: [
            for (final t in const [('Individual', 'indiv'), ('Business', 'bizType')])
              ChoiceChipX(label: ref.ta(t.$2), selected: d.vendorType == t.$1, onTap: () => ref.read(draftProvider.notifier).update((s) => s.copyWith(vendorType: t.$1))),
          ]),
        ],
        const SizedBox(height: Sp.s4),
        // With the server, the shop photo is taken on the documents step.
        if (!server) _ShopPhoto(
          path: d.shopPhoto,
          onPick: () async {
            final p = await captureImage(context, ref);
            if (p != null) ref.read(draftProvider.notifier).update((s) => s.copyWith(shopPhoto: p));
          },
        ),
        if (biz) ...[
          _Section(
            title: ref.t('bizSec'),
            subtitle: ref.t('w4b'),
            children: [
              LabeledField(label: ref.t('biz'), controller: _biz, hint: ref.t('bizPh'), error: _err('biz')),
              const SizedBox(height: Sp.s4),
              LabeledField(
                label: ref.t('gst'),
                controller: _gst,
                hint: '07ABCDE1234F1Z5',
                maxLength: 15,
                capitalize: true,
                formatters: [FilteringTextInputFormatter.allow(RegExp('[A-Za-z0-9]')), _UpperCase()],
                error: _err('gst'),
              ),
            ],
          ),
        ],
        if (server)
          _Section(title: ref.t('loc'), children: [
            const SizedBox(height: Sp.s2),
            LabeledField(label: ref.ta('addrL'), controller: _addr, hint: ref.ta('addrPh'), error: _err('loc')),
            const SizedBox(height: Sp.s4),
            Text(ref.ta('pinL'), style: context.tt.labelMedium),
            const SizedBox(height: Sp.s2),
            Wrap(spacing: Sp.s2, runSpacing: Sp.s2, children: [
              for (final p in catalog.pincodes)
                ChoiceChipX(
                  label: '${p.pincode} ${p.area}',
                  selected: d.pincode == p.pincode,
                  // The shop's own pincode is served unless unticked below.
                  onTap: () => ref.read(draftProvider.notifier).update((s) => s.copyWith(pincode: p.pincode, servicePins: {...s.servicePins, p.pincode})),
                ),
            ]),
            if (_e['pin'] != null) FieldMsg(ref.ta(_e['pin']!)),
            const SizedBox(height: Sp.s4),
            Text(ref.ta('pinsL'), style: context.tt.labelMedium),
            const SizedBox(height: Sp.s2),
            Wrap(spacing: Sp.s2, runSpacing: Sp.s2, children: [
              for (final p in catalog.pincodes)
                ChoiceChipX(
                  label: '${p.pincode} ${p.area}',
                  selected: d.servicePins.contains(p.pincode),
                  onTap: () => ref.read(draftProvider.notifier).update((s) {
                    final n = {...s.servicePins};
                    n.contains(p.pincode) ? n.remove(p.pincode) : n.add(p.pincode);
                    return s.copyWith(servicePins: n);
                  }),
                ),
            ]),
            if (_e['pins'] != null) FieldMsg(ref.ta(_e['pins']!)),
            const SizedBox(height: Sp.s4),
            LabeledField(label: ref.ta('upiL'), controller: _upi, hint: 'name@bank', help: ref.ta('upiH'), error: _err('upi')),
          ])
        else
        _Section(title: ref.t('loc'), children: [
          const SizedBox(height: Sp.s2),
          if (d.hasLocation)
            AppCard(
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const IconTile(Icons.place_outlined, size: 16),
                const SizedBox(width: Sp.s3),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(d.addr, style: context.tt.bodyMedium),
                  Text(ref.t('ll', {'a': d.lat.toStringAsFixed(4), 'b': d.lng.toStringAsFixed(4)}), style: context.tt.bodySmall),
                ])),
                TextBtn(label: ref.t('locSet'), onPressed: () => _openMap()),
              ]),
            )
          else
            OptionTile(
              selected: false,
              icon: Icons.place_outlined,
              title: ref.t('locBtn'),
              onTap: _openMap,
            ),
          if (_e['loc'] != null) FieldMsg(ref.t(_e['loc']!)),
        ]),
      ]),
      footer: PrimaryButton(label: ref.t(widget.editing ? 'cont' : 'next'), onPressed: _next),
    );
  }

  Future<void> _openMap() async {
    _sync();
    await context.push('/map');
    if (mounted) setState(() => _e.remove('loc'));
  }
}

class _UpperCase extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue o, TextEditingValue n) => n.copyWith(text: n.text.toUpperCase());
}

class _Section extends StatelessWidget {
  const _Section({required this.title, required this.children, this.subtitle});
  final String title;
  final String? subtitle;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Container(
      margin: const EdgeInsets.only(top: Sp.s6),
      padding: const EdgeInsets.only(top: Sp.s4),
      decoration: BoxDecoration(border: Border(top: BorderSide(color: c.border))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: context.tt.titleMedium),
        if (subtitle != null) Padding(padding: const EdgeInsets.only(top: Sp.s1, bottom: Sp.s4), child: Text(subtitle!, style: context.tt.bodyMedium!.copyWith(color: c.textMuted))),
        ...children,
      ]),
    );
  }
}

// ---------------------------------------------------------------- Map picker

/// Prototype map: a draggable pin on a plain grid with a fake reverse geocode.
/// Production swaps this for google_maps_flutter + Places + Geocoding (needs an API key),
/// behind the same `PickedPlace` result so callers don't change.
class PickedPlace {
  const PickedPlace(this.addr, this.lat, this.lng);
  final String addr;
  final double lat, lng;
}

class MapScreen extends ConsumerStatefulWidget {
  const MapScreen({super.key});
  @override
  ConsumerState<MapScreen> createState() => _MapScreenState();
}

class _MapScreenState extends ConsumerState<MapScreen> {
  Offset _pin = const Offset(.5, .5); // fraction of the map box
  bool _locating = false, _off = false;
  final _q = TextEditingController();
  List<(String, double, double)> _hits = [];

  static const _places = [
    ('Lajpat Nagar Market, New Delhi', .2, .4),
    ('Sector 18 Market, Noida', .5, .55),
    ('Cyber Hub, Gurugram', .8, .45),
    ('Karol Bagh, New Delhi', .15, .7),
  ];

  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  String get _addr => _pin.dx < .34
      ? 'Lajpat Nagar, New Delhi, Delhi 110024'
      : _pin.dx < .67
          ? 'Sector 18, Noida, Uttar Pradesh 201301'
          : 'Sector 29, Gurugram, Haryana 122001';
  double get _lat => 28.6139 + (.5 - _pin.dy) * .12;
  double get _lng => 77.2090 + (_pin.dx - .5) * .3;

  void _move(Offset local, Size size) => setState(() => _pin = Offset((local.dx / size.width).clamp(.02, .98), (local.dy / size.height).clamp(.12, .98)));

  Future<void> _gps() async {
    setState(() {
      _locating = true;
      _off = false;
    });
    await Future<void>.delayed(const Duration(milliseconds: 1400));
    if (mounted) {
      setState(() {
        _locating = false;
        _pin = const Offset(.5, .55);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final noRes = _q.text.trim().isNotEmpty && _hits.isEmpty;
    return Scaffold(
      backgroundColor: c.bg,
      body: SafeArea(
        child: Column(children: [
          SizedBox(
            height: Sp.s12 + Sp.s2,
            child: Row(children: [
              BackBtn(onTap: () => context.pop()),
              Text(ref.t('map'), style: context.tt.labelLarge),
            ]),
          ),
          Expanded(
            child: LayoutBuilder(builder: (context, box) {
              final size = Size(box.maxWidth, box.maxHeight);
              return GestureDetector(
                onPanDown: (e) => _move(e.localPosition, size),
                onPanUpdate: (e) => _move(e.localPosition, size),
                child: Stack(children: [
                  Positioned.fill(child: CustomPaint(painter: _GridPainter(c.sunken, c.border, c.primarySubtle, c.infoSubtle))),
                  Positioned(
                    left: _pin.dx * size.width - 24,
                    top: _pin.dy * size.height - 48,
                    child: IgnorePointer(child: Icon(Icons.place, size: 48, color: c.primary)),
                  ),
                  Positioned(
                    left: Sp.s4,
                    right: Sp.s4,
                    top: Sp.s3,
                    child: Column(children: [
                      TextField(
                        controller: _q,
                        decoration: InputDecoration(hintText: ref.t('srch'), prefixIcon: const Icon(Icons.search)),
                        onChanged: (v) => setState(() {
                          final s = v.trim().toLowerCase();
                          _hits = s.isEmpty ? [] : _places.where((p) => p.$1.toLowerCase().contains(s)).toList();
                        }),
                      ),
                      if (_q.text.trim().isNotEmpty)
                        Container(
                          margin: const EdgeInsets.only(top: Sp.s2),
                          decoration: BoxDecoration(color: c.surface, borderRadius: Rd.mdR, border: Border.all(color: c.border)),
                          child: Column(children: [
                            if (_hits.isEmpty)
                              Padding(padding: const EdgeInsets.all(Sp.s4), child: Text(ref.t('noT'), style: context.tt.bodyMedium))
                            else
                              for (final p in _hits)
                                ListTile(
                                  leading: const Icon(Icons.place_outlined, size: 16),
                                  title: Text(p.$1, style: context.tt.bodyMedium),
                                  onTap: () => setState(() {
                                    _pin = Offset(p.$2, p.$3);
                                    _q.text = p.$1;
                                    _hits = [];
                                    FocusScope.of(context).unfocus();
                                  }),
                                ),
                          ]),
                        ),
                    ]),
                  ),
                  Positioned(left: Sp.s4, bottom: Sp.s4, child: ChoiceChipX(label: ref.t('cur'), selected: true, onTap: _gps)),
                  if (_locating)
                    Positioned.fill(
                      child: Container(
                        color: c.scrim,
                        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                          const CircularProgressIndicator(color: Colors.white),
                          const SizedBox(height: Sp.s3),
                          Text(ref.t('finding'), style: context.tt.labelMedium!.copyWith(color: Colors.white)),
                        ]),
                      ),
                    ),
                ]),
              );
            }),
          ),
          Container(
            padding: const EdgeInsets.fromLTRB(Sp.s4, Sp.s3, Sp.s4, Sp.s4),
            decoration: BoxDecoration(color: c.surface, boxShadow: const [BoxShadow(color: Color(0x1F0F3D46), blurRadius: 16, offset: Offset(0, -4))]),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (_off) ...[MessageBanner(kind: MsgKind.warning, title: ref.t('offT'), body: ref.t('offB')), const SizedBox(height: Sp.s3)],
              if (noRes) ...[MessageBanner(kind: MsgKind.info, title: ref.t('noT'), body: ref.t('noB')), const SizedBox(height: Sp.s3)],
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const IconTile(Icons.place_outlined, size: 16),
                const SizedBox(width: Sp.s3),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(_addr, style: context.tt.bodyMedium),
                  Text(ref.t('ll', {'a': _lat.toStringAsFixed(4), 'b': _lng.toStringAsFixed(4)}), style: context.tt.bodySmall),
                ])),
              ]),
              Padding(padding: const EdgeInsets.symmetric(vertical: Sp.s2), child: Text(ref.t('hint'), style: context.tt.bodySmall)),
              PrimaryButton(
                label: ref.t('conf'),
                onPressed: () {
                  final place = PickedPlace(_addr, _lat, _lng);
                  ref.read(draftProvider.notifier).update((s) => s.copyWith(addr: place.addr, lat: place.lat, lng: place.lng));
                  context.pop();
                },
              ),
            ]),
          ),
        ]),
      ),
    );
  }
}

class _GridPainter extends CustomPainter {
  _GridPainter(this.bg, this.line, this.park, this.water);
  final Color bg, line, park, water;
  @override
  void paint(Canvas canvas, Size s) {
    canvas.drawRect(Offset.zero & s, Paint()..color = bg);
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(s.width * .1, s.height * .48, s.width * .34, s.height * .22), const Radius.circular(Rd.md)), Paint()..color = park);
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(s.width * .78, s.height * .2, s.width * .3, s.height * .6), const Radius.circular(Rd.lg)), Paint()..color = water);
    final p = Paint()..color = line;
    for (double x = 0; x < s.width; x += 48) {
      canvas.drawLine(Offset(x, 0), Offset(x, s.height), p);
    }
    for (double y = 0; y < s.height; y += 48) {
      canvas.drawLine(Offset(0, y), Offset(s.width, y), p);
    }
  }

  @override
  bool shouldRepaint(_GridPainter o) => o.bg != bg;
}

// ---------------------------------------------------------------- Step 2: categories

class CategoriesScreen extends ConsumerStatefulWidget {
  const CategoriesScreen({super.key, this.editing = false});
  final bool editing;
  @override
  ConsumerState<CategoriesScreen> createState() => _CategoriesScreenState();
}

class _CategoriesScreenState extends ConsumerState<CategoriesScreen> {
  bool _err = false;

  Widget _group(String titleKey, List<String> keys, Set<String> sel) {
    return Padding(
      padding: const EdgeInsets.only(top: Sp.s6),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t(titleKey), style: context.tt.labelMedium),
        const SizedBox(height: Sp.s3),
        Wrap(spacing: Sp.s2, runSpacing: Sp.s2, children: [
          for (final k in keys)
            ChoiceChipX(
              label: ref.catName(k),
              selected: sel.contains(k),
              onTap: () {
                setState(() => _err = false);
                ref.read(draftProvider.notifier).update((s) {
                  final n = {...s.cats};
                  n.contains(k) ? n.remove(k) : n.add(k);
                  return s.copyWith(cats: n);
                });
              },
            ),
        ]),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final d = ref.watch(draftProvider);
    final c = context.c;
    final s = d.serve;
    final catalog = ref.watch(catalogProvider);
    final server = catalog.server;
    final steps = server ? 4 : 3;
    return FlowScaffold(
      leading: BackBtn(onTap: () => context.pop()),
      trailing: widget.editing ? null : Padding(padding: const EdgeInsets.only(right: Sp.s4), child: Text(ref.t('step', {'n': 2, 'm': steps}), style: context.tt.bodySmall)),
      progress: widget.editing ? null : 2 / steps,
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('w2t'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.t('w2b'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
        if (server)
          for (final g in catalog.categories) _group(g.title, g.keys, d.cats)
        else ...[
          if (s != Serve.industry) _group('gH', householdCats, d.cats),
          if (s != Serve.household) _group('gI', industryCats, d.cats),
        ],
        Padding(padding: const EdgeInsets.only(top: Sp.s4), child: Text(ref.t('sel', {'n': d.cats.length}), style: context.tt.bodySmall)),
        if (_err) FieldMsg(ref.t('catE')),
      ]),
      footer: PrimaryButton(
        label: ref.t(widget.editing ? 'cont' : 'next'),
        onPressed: () {
          if (d.validateCats().isNotEmpty) {
            setState(() => _err = true);
            return;
          }
          widget.editing ? context.pop() : context.push(server ? '/documents' : '/review');
        },
      ),
    );
  }
}

// ---------------------------------------------------------------- Step 3: review

class ReviewScreen extends ConsumerStatefulWidget {
  const ReviewScreen({super.key});
  @override
  ConsumerState<ReviewScreen> createState() => _ReviewScreenState();
}

class _ReviewScreenState extends ConsumerState<ReviewScreen> {
  bool _loading = false;

  Widget _sec(String titleKey, List<(String, String)> rows, {required VoidCallback onEdit, bool fix = false}) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.only(top: Sp.s3),
      child: AppCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(
              child: Wrap(spacing: Sp.s2, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(ref.ta(titleKey), style: context.tt.titleMedium),
                if (fix)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: Sp.s2, vertical: 2),
                    decoration: BoxDecoration(color: c.dangerSubtle, borderRadius: BorderRadius.circular(999)),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Icon(Icons.error_outline, size: 16, color: c.dangerText),
                      const SizedBox(width: Sp.s1),
                      Text(ref.t('fix'), style: context.tt.bodySmall!.copyWith(color: c.dangerText)),
                    ]),
                  ),
              ]),
            ),
            TextBtn(label: ref.t('edit'), onPressed: onEdit),
          ]),
          for (final r in rows)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: Sp.s1),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(r.$1, style: context.tt.bodyMedium!.copyWith(color: c.textMuted)),
                const SizedBox(width: Sp.s4),
                Expanded(child: Text(r.$2, textAlign: TextAlign.right, style: context.tt.bodyMedium)),
              ]),
            ),
        ]),
      ),
    );
  }

  Future<void> _submit() async {
    final d = ref.read(draftProvider);
    final server = ref.read(catalogProvider).server;
    final errs = {...server ? d.validateServer() : d.validateShop(), ...d.validateCats()};
    if (errs.isNotEmpty) {
      showToast(context, ref.ta(errs.values.first));
      return;
    }
    if (server && d.missingDocs.isNotEmpty) {
      showToast(context, ref.ta('docMissing'));
      return;
    }
    setState(() => _loading = true);
    try {
      await ref.read(vendorRepoProvider).submitKyc(d);
      HapticFeedback.mediumImpact();
      if (mounted) context.go('/pending');
    } catch (e) {
      if (mounted) showToast(context, ref.errText(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = ref.watch(draftProvider);
    final c = context.c;
    final f = d.fixes;
    final server = ref.watch(catalogProvider).server;
    final steps = server ? 4 : 3;
    return FlowScaffold(
      leading: BackBtn(onTap: () => context.pop()),
      trailing: Padding(padding: const EdgeInsets.only(right: Sp.s4), child: Text(ref.t('step', {'n': steps, 'm': steps}), style: context.tt.bodySmall)),
      progress: 1,
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.t('w5t'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.t('w5b'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
        _sec('sShop', [
          (ref.t('shop'), d.shop),
          (ref.t('owner'), d.owner),
          (ref.t('contact'), '+91 ${d.contact}'),
          (ref.t('addr'), server ? '${d.addr} ${d.pincode}' : d.addr),
          if (server) (ref.ta('pinsL'), d.servicePins.join(', ')),
          if (server) (ref.ta('upiL'), d.upi),
        ], onEdit: () => context.push('/shop', extra: true), fix: f.contains('loc') || f.contains('shop')),
        if (d.needsBiz || (server && d.vendorType == 'Business')) _sec('bizSec', [(ref.t('biz'), d.biz), (ref.t('gst'), d.gst)], onEdit: () => context.push('/shop', extra: true), fix: f.contains('gst')),
        _sec('sCats', [
          (ref.t('serveL'), serveLabel(ref, d.serve)),
          (ref.t('sCats'), d.cats.map(ref.catName).join(', ')),
        ], onEdit: () => context.push('/categories', extra: true), fix: f.contains('cats')),
        if (server)
          _sec('sDocs', [(ref.ta('sDocs'), ref.ta('docN', {'n': d.requiredDocs.length - d.missingDocs.length}))], onEdit: () => context.push('/documents', extra: true)),
        const SizedBox(height: Sp.s4),
        MessageBanner(kind: MsgKind.info, body: ref.t('reviewTime')),
      ]),
      footer: PrimaryButton(label: ref.t(f.isNotEmpty ? 'resubmit' : 'submit'), loading: _loading, onPressed: _submit),
    );
  }
}

// ---------------------------------------------------------------- Documents (server sign-up)

class DocumentsScreen extends ConsumerStatefulWidget {
  const DocumentsScreen({super.key, this.editing = false});
  final bool editing;
  @override
  ConsumerState<DocumentsScreen> createState() => _DocumentsScreenState();
}

class _DocumentsScreenState extends ConsumerState<DocumentsScreen> {
  bool _err = false;

  Future<void> _pick(String kind) async {
    final path = await captureImage(context, ref);
    if (path == null) return;
    ref.read(draftProvider.notifier).update((s) => s.copyWith(docs: {...s.docs, kind: path}));
  }

  @override
  Widget build(BuildContext context) {
    final d = ref.watch(draftProvider);
    final c = context.c;
    return FlowScaffold(
      leading: BackBtn(onTap: () => context.pop()),
      trailing: widget.editing ? null : Padding(padding: const EdgeInsets.only(right: Sp.s4), child: Text(ref.t('step', {'n': 3, 'm': 4}), style: context.tt.bodySmall)),
      progress: widget.editing ? null : 3 / 4,
      body: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(ref.ta('docT'), style: context.tt.titleLarge),
        const SizedBox(height: Sp.s2),
        Text(ref.ta('docB'), style: context.tt.bodyLarge!.copyWith(color: c.textMuted)),
        for (final k in d.requiredDocs) ...[
          const SizedBox(height: Sp.s4),
          Text(ref.ta('doc_$k'), style: context.tt.labelMedium),
          if (!d.docs.containsKey(k) && d.sentDocs.contains(k)) Text(ref.ta('docSent'), style: context.tt.bodySmall!.copyWith(color: c.textMuted)),
          const SizedBox(height: Sp.s2),
          Row(children: [
            if (d.docs[k] != null) ...[CaptureThumb(path: d.docs[k]!), const SizedBox(width: Sp.s3)],
            Expanded(child: SecondaryButton(label: ref.ta(d.docs.containsKey(k) || d.sentDocs.contains(k) ? 'docRepl' : 'docAdd'), icon: Icons.add_a_photo_outlined, onPressed: () => _pick(k))),
          ]),
        ],
        if (_err && d.missingDocs.isNotEmpty) FieldMsg(ref.ta('docMissing')),
      ]),
      footer: PrimaryButton(
        label: ref.t(widget.editing ? 'cont' : 'next'),
        onPressed: () {
          if (d.missingDocs.isNotEmpty) {
            setState(() => _err = true);
            return;
          }
          widget.editing ? context.pop() : context.push('/review');
        },
      ),
    );
  }
}

/// Optional shop-front photo on the shop step.
class _ShopPhoto extends ConsumerWidget {
  const _ShopPhoto({required this.path, required this.onPick});
  final String path;
  final VoidCallback onPick;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final has = path.isNotEmpty;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(ref.t('shopPhoto'), style: context.tt.labelMedium),
      const SizedBox(height: Sp.s1),
      Text(ref.t('shopPhotoB'), style: context.tt.bodySmall!.copyWith(color: context.c.textMuted)),
      const SizedBox(height: Sp.s2),
      Row(children: [
        if (has) ...[CaptureThumb(path: path), const SizedBox(width: Sp.s3)],
        Expanded(child: SecondaryButton(label: ref.t(has ? 'shopPhotoRepl' : 'shopPhotoAdd'), icon: Icons.add_a_photo_outlined, onPressed: onPick)),
      ]),
    ]);
  }
}
