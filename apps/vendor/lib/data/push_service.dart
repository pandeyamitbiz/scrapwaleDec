import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/i18n/strings.dart';
import 'alert_sounds.dart';
import 'auth_api.dart';

/// Android channel ids. The server sends the same ids. A channel's sound and importance cannot change after the first install,
/// so these are fixed on purpose: `new_orders` is the loud Rapido-style ring for pickup requests.
/// The alerts with their own sound (`new_orders`, `order_assigned`, `order_cancelled`, `account`) come from [AlertKind].
const kChannelOrders = 'new_orders', kChannelUpdates = 'order_updates', kChannelAccount = 'account';

final _local = FlutterLocalNotificationsPlugin();
bool _localReady = false;

/// True once Firebase started. Without google-services.json the app still works, just without push.
bool get pushAvailable => Firebase.apps.isNotEmpty;

Future<void> _initLocal({void Function(NotificationResponse)? onTap}) async {
  if (_localReady) return;
  await _local.initialize(
    settings: const InitializationSettings(android: AndroidInitializationSettings('@mipmap/ic_launcher')),
    onDidReceiveNotificationResponse: onTap,
  );
  _localReady = true;
}

Future<void> _createChannels(String lang) async {
  final a = _local.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
  if (a == null) return;
  final hi = lang == 'hi';
  await a.createNotificationChannel(AndroidNotificationChannel(
    kChannelOrders, hi ? 'नई पिकअप रिक्वेस्ट' : 'New pickup requests',
    description: hi ? 'नए ऑर्डर की तेज़ आवाज़ वाली सूचना' : 'Loud alert for a new pickup request',
    importance: Importance.max,
    sound: const RawResourceAndroidNotificationSound('new_order'),
    enableVibration: true,
    vibrationPattern: Int64List.fromList([0, 600, 300, 600, 300, 600]),
  ));
  await a.createNotificationChannel(AndroidNotificationChannel(kChannelUpdates, hi ? 'ऑर्डर अपडेट' : 'Order updates', importance: Importance.high));
  await a.createNotificationChannel(AndroidNotificationChannel(
    AlertKind.assigned.channelId, hi ? 'आपको सौंपे गए पिकअप' : 'Pickups assigned to you',
    description: hi ? 'टीम ने आपको पिकअप सौंपा' : 'The team gave you a pickup',
    importance: Importance.max,
    sound: RawResourceAndroidNotificationSound(AlertKind.assigned.rawName),
    enableVibration: true,
  ));
  await a.createNotificationChannel(AndroidNotificationChannel(
    AlertKind.cancelled.channelId, hi ? 'रद्द हुए पिकअप' : 'Cancelled pickups',
    description: hi ? 'ग्राहक ने पिकअप रद्द किया' : 'A customer cancelled a pickup',
    importance: Importance.high,
    sound: RawResourceAndroidNotificationSound(AlertKind.cancelled.rawName),
    enableVibration: true,
  ));
  await a.createNotificationChannel(AndroidNotificationChannel(
    kChannelAccount, hi ? 'अकाउंट' : 'Account',
    importance: Importance.defaultImportance,
    sound: RawResourceAndroidNotificationSound(AlertKind.account.rawName),
  ));
}

/// What the system shows for a message. Data-only offers are drawn here (ringing until answered or expired); the rest arrive ready-made from Firebase.
Future<void> showLocal(RemoteMessage m) async {
  final d = m.data;
  final type = d['type'] ?? '';
  final title = m.notification?.title ?? d['title'];
  final body = m.notification?.body ?? d['body'];
  if (title == null) return;
  final offer = type == 'offer.new';
  int? timeout;
  final exp = DateTime.tryParse(d['expiresAt'] ?? '');
  if (offer && exp != null) timeout = exp.difference(DateTime.now()).inMilliseconds;
  if (timeout != null && timeout <= 0) return; // already expired while the phone slept
  final channel = d['channel'] ?? (offer ? kChannelOrders : kChannelUpdates);
  await _local.show(
    id: offer ? (int.tryParse(d['assignmentId'] ?? '') ?? 1) : (int.tryParse(d['notificationId'] ?? '') ?? DateTime.now().millisecondsSinceEpoch ~/ 1000),
    title: title,
    body: body,
    notificationDetails: NotificationDetails(
      android: AndroidNotificationDetails(
        channel,
        switch (channel) {
          kChannelOrders => 'New pickup requests',
          kChannelAccount => 'Account',
          'order_assigned' => 'Pickups assigned to you',
          'order_cancelled' => 'Cancelled pickups',
          _ => 'Order updates',
        },
        importance: offer ? Importance.max : Importance.high,
        priority: Priority.high,
        category: offer ? AndroidNotificationCategory.call : AndroidNotificationCategory.status,
        sound: AlertKind.forChannel(channel) == null ? null : RawResourceAndroidNotificationSound(AlertKind.forChannel(channel)!.rawName),
        // FLAG_INSISTENT: keep ringing until the vendor opens it or it expires.
        additionalFlags: offer ? Int32List.fromList([4]) : null,
        timeoutAfter: timeout,
        icon: '@mipmap/ic_launcher',
      ),
    ),
    payload: jsonEncode({'type': type, ...d}),
  );
}

/// Runs in its own isolate when a data-only message arrives and the app is closed or in the background.
@pragma('vm:entry-point')
Future<void> pushBackgroundHandler(RemoteMessage m) async {
  await Firebase.initializeApp();
  if (m.notification != null) return; // Firebase already showed it
  await _initLocal();
  await showLocal(m);
}

/// Starts Firebase in main(). Returns quietly when the app has no Firebase config.
Future<void> initPush() async {
  try {
    await Firebase.initializeApp();
    FirebaseMessaging.onBackgroundMessage(pushBackgroundHandler);
  } catch (e) {
    debugPrint('Push is off: $e');
  }
}

/// A tapped notification: where to go. Set by the signed-in shell.
typedef PushOpen = void Function(String type, Map<String, dynamic> data);

class PushService {
  PushService(this.ref);
  final Ref ref;
  StreamSubscription<String>? _refresh;
  StreamSubscription<RemoteMessage>? _fg, _opened;
  bool _started = false;

  ApiSession get _api => ref.read(apiSessionProvider);

  /// Call once the vendor is signed in. [onOpen] runs when they tap a notification, [onFresh] when anything arrives while the app is open.
  Future<void> start({required PushOpen onOpen, required VoidCallback onFresh, required void Function() onOffer}) async {
    if (_started || !pushAvailable) return;
    _started = true;
    void tap(NotificationResponse r) {
      final p = r.payload;
      if (p == null) return;
      try {
        final d = (jsonDecode(p) as Map).cast<String, dynamic>();
        onOpen(d['type'] as String? ?? '', d);
      } catch (_) {}
    }

    await _initLocal(onTap: tap);
    await _createChannels(ref.read(langProvider));
    _fg = FirebaseMessaging.onMessage.listen((m) async {
      final offer = m.data['type'] == 'offer.new';
      if (offer) {
        onOffer(); // the offer card on Home appears at once, and rings itself
      } else {
        await showLocal(m);
      }
      onFresh();
    });
    _opened = FirebaseMessaging.onMessageOpenedApp.listen((m) => onOpen(m.data['type'] ?? '', m.data));
    final first = await FirebaseMessaging.instance.getInitialMessage();
    if (first != null) onOpen(first.data['type'] ?? '', first.data);
    final launch = await _local.getNotificationAppLaunchDetails();
    if (launch?.didNotificationLaunchApp == true && launch!.notificationResponse != null) tap(launch.notificationResponse!);

    _refresh = FirebaseMessaging.instance.onTokenRefresh.listen((t) => register(token: t));
    await register();
  }

  /// Tells the server this phone's token. Safe to repeat; the server keeps one token per phone.
  Future<void> register({String? token}) async {
    if (!pushAvailable) return;
    try {
      final t = token ?? await FirebaseMessaging.instance.getToken();
      if (t == null) return;
      await _api.call('POST', '/v1/vendor/devices', {
        'fcmToken': t,
        'deviceId': await _api.deviceId(),
        'platform': 'android',
        'language': ref.read(langProvider),
      });
    } catch (e) {
      debugPrint('Could not register for push: $e');
    }
  }

  /// True when the system will show our notifications. Android 13+ asks only when [ask] is set and the person has not decided yet.
  Future<bool> allowed({bool ask = false}) async {
    if (!pushAvailable) return false;
    final m = FirebaseMessaging.instance;
    var s = await m.getNotificationSettings();
    if (ask && s.authorizationStatus == AuthorizationStatus.notDetermined) s = await m.requestPermission();
    return s.authorizationStatus == AuthorizationStatus.authorized || s.authorizationStatus == AuthorizationStatus.provisional;
  }

  Future<bool> needsAsk() async {
    if (!pushAvailable) return false;
    return (await FirebaseMessaging.instance.getNotificationSettings()).authorizationStatus == AuthorizationStatus.notDetermined;
  }

  void stop() {
    _refresh?.cancel();
    _fg?.cancel();
    _opened?.cancel();
    _started = false;
  }
}

final pushServiceProvider = Provider<PushService>((ref) {
  final s = PushService(ref);
  ref.onDispose(s.stop);
  return s;
});

/// Explains why, then asks. Called when the vendor first goes online, the moment a missed notification costs them an order.
Future<void> askForPush(BuildContext context, WidgetRef ref) async {
  final svc = ref.read(pushServiceProvider);
  if (!await svc.needsAsk() || !context.mounted) return;
  final yes = await showDialog<bool>(
    context: context,
    builder: (_) => AlertDialog(
      title: Text(ref.t('pushAskT')),
      content: Text(ref.t('pushAskB')),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context, false), child: Text(ref.t('pushLater'))),
        FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(ref.t('pushAllow'))),
      ],
    ),
  );
  if (yes == true) {
    await svc.allowed(ask: true);
    await svc.register();
  }
}
