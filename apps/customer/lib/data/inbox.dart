import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/i18n/strings.dart';
import 'auth_api.dart';

class InboxItem {
  const InboxItem({required this.id, required this.type, required this.title, required this.body, required this.createdAt, required this.read, required this.data, required this.urgent});
  final int id;
  final String type, title, body;
  final DateTime createdAt;
  final bool read, urgent;
  final Map<String, dynamic> data;

  factory InboxItem.fromJson(Map<String, dynamic> j) => InboxItem(
        id: j['id'] as int,
        type: j['type'] as String? ?? '',
        title: j['title'] as String? ?? '',
        body: j['body'] as String? ?? '',
        createdAt: DateTime.tryParse(j['createdAt'] as String? ?? '')?.toLocal() ?? DateTime.now(),
        read: j['readAt'] != null,
        urgent: j['urgent'] == true,
        data: (j['data'] as Map?)?.cast<String, dynamic>() ?? const {},
      );

  InboxItem asRead() => InboxItem(id: id, type: type, title: title, body: body, createdAt: createdAt, read: true, data: data, urgent: urgent);
}

class InboxState {
  const InboxState({this.items = const [], this.unread = 0, this.loading = false, this.error = false});
  final List<InboxItem> items;
  final int unread;
  final bool loading, error;
  InboxState copyWith({List<InboxItem>? items, int? unread, bool? loading, bool? error}) =>
      InboxState(items: items ?? this.items, unread: unread ?? this.unread, loading: loading ?? this.loading, error: error ?? this.error);
}

/// The customer's in-app notification list. The server is the source of truth: a push the phone missed still shows here.
class InboxController extends Notifier<InboxState> {
  @override
  InboxState build() => const InboxState();

  ApiSession get _api => ref.read(apiSessionProvider);

  Future<void> load() async {
    state = state.copyWith(loading: true, error: false);
    try {
      final r = await _api.call('GET', '/v1/customer/notifications?limit=50&lang=${ref.read(langProvider)}');
      if (!ref.mounted) return;
      state = InboxState(
        items: ((r['items'] as List?) ?? const []).map((e) => InboxItem.fromJson((e as Map).cast<String, dynamic>())).toList(),
        unread: r['unread'] as int? ?? 0,
      );
    } catch (_) {
      if (ref.mounted) state = state.copyWith(loading: false, error: true);
    }
  }

  /// Just the badge number. Cheap, so it runs on launch, on resume and whenever a push arrives.
  Future<void> refreshUnread() async {
    try {
      final r = await _api.call('GET', '/v1/customer/notifications/unread-count');
      if (ref.mounted) state = state.copyWith(unread: r['unread'] as int? ?? state.unread);
    } catch (_) {}
  }

  Future<void> markRead(InboxItem item) async {
    if (item.read) return;
    state = state.copyWith(items: [for (final i in state.items) i.id == item.id ? i.asRead() : i], unread: (state.unread - 1).clamp(0, 1 << 30));
    try {
      final r = await _api.call('POST', '/v1/customer/notifications/read', {'ids': [item.id]});
      if (ref.mounted) state = state.copyWith(unread: r['unread'] as int? ?? state.unread);
    } catch (_) {}
  }

  Future<void> markAll() async {
    state = state.copyWith(items: [for (final i in state.items) i.asRead()], unread: 0);
    try {
      await _api.call('POST', '/v1/customer/notifications/read', {'all': true});
    } catch (_) {}
  }

  void clear() => state = const InboxState();
}

final inboxProvider = NotifierProvider<InboxController, InboxState>(InboxController.new);
