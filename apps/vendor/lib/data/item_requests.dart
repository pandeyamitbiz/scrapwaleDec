import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'auth_api.dart';

/// A scrap item the vendor asked us to add. Our team answers: added to a category, same as an item we have, or not added.
class ItemRequest {
  const ItemRequest({required this.id, required this.name, required this.unit, required this.status, this.item, this.adminNote});
  final String id, name, unit, status; // status: Pending | Approved | Mapped | Rejected
  final String? item, adminNote;

  factory ItemRequest.fromJson(Map<String, dynamic> j) => ItemRequest(
        id: j['id'] as String,
        name: j['name'] as String,
        unit: j['unit'] as String? ?? 'kg',
        status: j['status'] as String? ?? 'Pending',
        item: j['item'] as String?,
        adminNote: j['adminNote'] as String?,
      );
}

abstract class ItemRequestRepository {
  Future<List<ItemRequest>> mine();
  Future<void> send({required String name, String? categoryId, String unit = 'kg', String note = ''});
}

class ApiItemRequestRepository implements ItemRequestRepository {
  ApiItemRequestRepository(this.ref);
  final Ref ref;
  ApiSession get _s => ref.read(apiSessionProvider);

  @override
  Future<List<ItemRequest>> mine() async => [for (final r in (await _s.call('GET', '/v1/vendor/item-requests'))['requests'] as List) ItemRequest.fromJson(r as Map<String, dynamic>)];

  @override
  Future<void> send({required String name, String? categoryId, String unit = 'kg', String note = ''}) async {
    await _s.call('POST', '/v1/vendor/item-requests', {'name': name.trim(), 'categoryId': ?categoryId, 'unit': unit, 'note': note.trim()});
  }
}

final itemRequestRepoProvider = Provider<ItemRequestRepository>((ref) => ApiItemRequestRepository(ref));
final itemRequestsProvider = FutureProvider.autoDispose<List<ItemRequest>>((ref) => ref.watch(itemRequestRepoProvider).mine());
