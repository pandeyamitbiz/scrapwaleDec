import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

import '../core/i18n/strings.dart';
import 'models.dart';
import 'repositories.dart';

const kApiUrl = String.fromEnvironment('API_URL', defaultValue: 'https://api.scrapwale.tech');
const _appName = 'customer';

const _kAccess = 'customer_access';
const _kRefresh = 'customer_refresh';
const _kPhoneKey = 'customer_phone';
const _kDevice = 'customer_device';

class ApiException implements Exception {
  const ApiException(this.status, this.code, this.message, {this.triesLeft});

  /// 0 when the server could not be reached.
  final int status;
  final String code;
  final String message;
  final int? triesLeft;

  @override
  String toString() => 'ApiException($status, $code)';
}

/// HTTP to our API, with the tokens kept in the platform keystore.
class ApiSession {
  ApiSession({http.Client? client, this.storage = const FlutterSecureStorage()}) : _http = client ?? http.Client();

  final http.Client _http;
  final FlutterSecureStorage storage;
  Future<void>? _refreshing;

  Future<String?> read(String key) async {
    try {
      return await storage.read(key: key);
    } catch (_) {
      // A keystore entry that cannot be decrypted (restored backup) means signed out.
      await storage.deleteAll();
      return null;
    }
  }

  Future<bool> hasSession() async => await read(_kRefresh) != null;

  Future<String?> phone() => read(_kPhoneKey);

  Future<String> deviceId() async {
    var id = await read(_kDevice);
    if (id == null) {
      final r = Random.secure();
      id = List.generate(16, (_) => r.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
      await storage.write(key: _kDevice, value: id);
    }
    return id;
  }

  Future<void> save(Map<String, dynamic> tokens, {String? phone}) async {
    await storage.write(key: _kAccess, value: tokens['accessToken'] as String);
    await storage.write(key: _kRefresh, value: tokens['refreshToken'] as String);
    if (phone != null) await storage.write(key: _kPhoneKey, value: phone);
  }

  Future<void> clear() async {
    for (final k in [_kAccess, _kRefresh, _kPhoneKey]) {
      await storage.delete(key: k);
    }
  }

  /// A request without the access token, for the sign-in endpoints.
  Future<Map<String, dynamic>> send(String method, String path, [Object? body, String? token]) async {
    final http.Response res;
    try {
      final req = http.Request(method, Uri.parse('$kApiUrl$path'));
      if (token != null) req.headers['authorization'] = 'Bearer $token';
      if (body != null) {
        req.headers['content-type'] = 'application/json';
        req.body = jsonEncode(body);
      }
      res = await http.Response.fromStream(await _http.send(req).timeout(const Duration(seconds: 20)));
    } catch (_) {
      throw const ApiException(0, 'network', 'Could not reach the server.');
    }
    Object? data;
    try {
      data = jsonDecode(utf8.decode(res.bodyBytes));
    } catch (_) {
      data = null;
    }
    final map = data is Map<String, dynamic> ? data : <String, dynamic>{};
    if (res.statusCode >= 400) {
      throw ApiException(res.statusCode, map['code'] as String? ?? 'error', map['message'] as String? ?? '', triesLeft: map['triesLeft'] as int?);
    }
    return map;
  }

  /// A signed-in request. An expired access token is renewed once and the request repeated.
  Future<Map<String, dynamic>> call(String method, String path, [Object? body]) async {
    final token = await read(_kAccess);
    try {
      return await send(method, path, body, token);
    } on ApiException catch (e) {
      if (e.status != 401) rethrow;
      // Another request may have renewed the token while this one was in flight.
      if (await read(_kAccess) == token) await refresh();
      return send(method, path, body, await read(_kAccess));
    }
  }

  /// A signed-in GET that answers with a file (the invoice PDF). An expired access token is renewed once.
  Future<List<int>> download(String path) async {
    for (var attempt = 0;; attempt++) {
      final token = await read(_kAccess);
      final http.Response res;
      try {
        final req = http.Request('GET', Uri.parse('$kApiUrl$path'))..headers['authorization'] = 'Bearer $token';
        res = await http.Response.fromStream(await _http.send(req).timeout(const Duration(seconds: 60)));
      } catch (_) {
        throw const ApiException(0, 'network', 'Could not reach the server.');
      }
      if (res.statusCode == 401 && attempt == 0) {
        await refresh();
        continue;
      }
      if (res.statusCode >= 400) {
        Object? data;
        try {
          data = jsonDecode(utf8.decode(res.bodyBytes));
        } catch (_) {
          data = null;
        }
        final map = data is Map<String, dynamic> ? data : <String, dynamic>{};
        throw ApiException(res.statusCode, map['code'] as String? ?? 'error', map['message'] as String? ?? '');
      }
      return res.bodyBytes;
    }
  }

  /// A file goes up as the raw request body. An expired access token is renewed once.
  Future<void> upload(String path, List<int> bytes) async {
    for (var attempt = 0;; attempt++) {
      final token = await read(_kAccess);
      final http.Response res;
      try {
        final req = http.Request('POST', Uri.parse('$kApiUrl$path'))
          ..headers['authorization'] = 'Bearer $token'
          ..headers['content-type'] = 'application/octet-stream'
          ..bodyBytes = bytes;
        res = await http.Response.fromStream(await _http.send(req).timeout(const Duration(seconds: 90)));
      } catch (_) {
        throw const ApiException(0, 'network', 'Could not reach the server.');
      }
      if (res.statusCode == 401 && attempt == 0) {
        await refresh();
        continue;
      }
      if (res.statusCode >= 400) {
        Object? data;
        try {
          data = jsonDecode(utf8.decode(res.bodyBytes));
        } catch (_) {
          data = null;
        }
        final map = data is Map ? data : const {};
        throw ApiException(res.statusCode, map['code'] as String? ?? 'error', map['message'] as String? ?? '');
      }
      return;
    }
  }

  /// Refresh tokens work once, so parallel callers share one renewal.
  Future<void> refresh() => _refreshing ??= _renew().whenComplete(() => _refreshing = null);

  Future<void> _renew() async {
    final token = await read(_kRefresh);
    if (token == null) throw const ApiException(401, 'auth', 'Please sign in again.');
    try {
      await save(await send('POST', '/v1/auth/refresh', {'refreshToken': token}));
    } on ApiException catch (e) {
      if (e.status == 401) await clear();
      rethrow;
    }
  }
}

final apiSessionProvider = Provider<ApiSession>((_) => ApiSession());

/// The unticked-by-default promotions box on the sign-in screen.
class MarketingOptIn extends Notifier<bool> {
  @override
  bool build() => false;
  void set(bool v) => state = v;
}

final marketingOptInProvider = NotifierProvider<MarketingOptIn, bool>(MarketingOptIn.new);

/// WhatsApp code sign-in against our backend.
class ApiAuthRepository implements AuthRepository {
  ApiAuthRepository(this.ref);
  final Ref ref;
  String? _challengeId;

  ApiSession get _api => ref.read(apiSessionProvider);

  @override
  Future<bool> hasSession() => _api.hasSession();

  /// The screen calls this only after the consent box is ticked.
  @override
  Future<void> sendOtp(String phone) async {
    final r = await _api.send('POST', '/v1/auth/otp/request', {
      'phone': phone,
      'app': _appName,
      'language': ref.read(langProvider),
      'consent': true,
      'marketingConsent': ref.read(marketingOptInProvider),
      'deviceId': await _api.deviceId(),
    });
    _challengeId = r['challengeId'] as String?;
  }

  /// True if WhatsApp has told the server since sending that the number is not on WhatsApp.
  Future<bool> notOnWhatsApp() async {
    if (_challengeId == null) return false;
    try {
      final r = await _api.send('POST', '/v1/auth/otp/status', {'challengeId': _challengeId});
      return r['notOnWhatsApp'] == true;
    } on ApiException {
      return false;
    }
  }

  @override
  Future<OtpCheck> verifyOtp(String phone, String code) async {
    try {
      final r = await _api.send('POST', '/v1/auth/otp/verify', {'phone': phone, 'app': _appName, 'code': code, 'deviceId': await _api.deviceId()});
      await _api.save(r, phone: phone);
      return const OtpCheck(OtpResult.ok);
    } on ApiException catch (e) {
      return switch (e.code) {
        'wrong_code' => OtpCheck(OtpResult.wrong, triesLeft: e.triesLeft ?? 0),
        'expired' => const OtpCheck(OtpResult.expired),
        'locked' => const OtpCheck(OtpResult.locked),
        _ => throw e,
      };
    }
  }

  @override
  Future<void> signOut() async {
    final token = await _api.read(_kRefresh);
    // Stop pushes for this account on this phone before the session is gone, so the next person to sign in is not sent its updates.
    try {
      await _api.call('DELETE', '/v1/customer/devices/${await _api.deviceId()}');
      await FirebaseMessaging.instance.deleteToken();
    } catch (_) {}
    await _api.clear();
    await clearLocalCustomerData();
    if (token != null) {
      try {
        await _api.send('POST', '/v1/auth/logout', {'refreshToken': token});
      } on ApiException {
        // Offline: the token is already gone from this phone.
      }
    }
  }

  @override
  Future<void> signInWithGoogle() => throw UnsupportedError('Sign-in is by WhatsApp only.');

  /// Asks our team to erase the account (the server refuses while a pickup is open), then signs out.
  @override
  Future<void> deleteAccount({required String reason, String note = ''}) async {
    await _api.call('POST', '/v1/customer/account/delete', <String, Object>{'reason': reason, 'note': note.trim()});
    await signOut();
  }
}
