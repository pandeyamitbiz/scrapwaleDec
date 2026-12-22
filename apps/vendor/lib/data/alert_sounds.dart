import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Every vendor alert has its own sound. To change one, replace the file in `assets/sounds/` and run `tools/sync_alert_sounds.sh`
/// (see `assets/sounds/README.md`). Nothing else needs to change.
enum AlertKind {
  /// A pickup request to accept before the window ends. Rings until answered.
  newOrder('new_orders', 'new_order'),

  /// The team handed you a pickup.
  assigned('order_assigned', 'order_assigned'),

  /// The customer cancelled a pickup you accepted.
  cancelled('order_cancelled', 'order_cancelled'),

  /// Shop approved, documents need a fix, and other account news.
  account('account', 'account');

  const AlertKind(this.channelId, this.rawName);

  /// Android notification channel id. The server sends the same id (backend `OWN_CHANNEL` and `EVENTS`).
  /// A channel's sound is fixed once a phone has created it; use a new id to change it on phones that already have the app.
  final String channelId;

  /// File name without extension, in `assets/sounds/` and in `android/app/src/main/res/raw/`.
  final String rawName;

  /// The asset the app plays while it is open.
  String get asset => 'sounds/$rawName.wav';

  static AlertKind? forChannel(String id) => AlertKind.values.where((k) => k.channelId == id).firstOrNull;

  /// The alert a push type belongs to, or null for ones that stay quiet (the default notification sound applies).
  static AlertKind? forType(String type) => switch (type) {
        'offer.new' => AlertKind.newOrder,
        'order.assigned' => AlertKind.assigned,
        'order.cancelled_vendor' => AlertKind.cancelled,
        'kyc.approved' || 'kyc.rejected' || 'kyc.reminder' => AlertKind.account,
        _ => null,
      };
}

/// Plays an alert sound while the app is open. When the app is closed, Android plays the notification channel's sound instead.
class AlertSounds {
  AlertSounds([AudioPlayer Function()? make]) : _make = make ?? AudioPlayer.new;
  final AudioPlayer Function() _make;
  AudioPlayer? _player;

  Future<void> play(AlertKind kind) async {
    try {
      final p = _player ??= _make();
      await p.stop();
      await p.setReleaseMode(ReleaseMode.release);
      await p.play(AssetSource(kind.asset));
    } catch (e) {
      // A missing sound must never break the screen.
      debugPrint('Alert sound failed: $e');
    }
  }

  Future<void> dispose() async => _player?.dispose();
}

final alertSoundsProvider = Provider<AlertSounds>((ref) {
  final s = AlertSounds();
  ref.onDispose(s.dispose);
  return s;
});
