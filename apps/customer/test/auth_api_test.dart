import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:the_scrapwale/data/auth_api.dart';
import 'package:the_scrapwale/data/models.dart';
import 'package:the_scrapwale/data/repositories.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final calls = <String>[];
  var access = 'a1';

  http.Response json(Object body, [int status = 200]) => http.Response(jsonEncode(body), status);

  ProviderContainer container() {
    final client = MockClient((req) async {
      calls.add(req.url.path);
      final body = req.body.isEmpty ? <String, dynamic>{} : jsonDecode(req.body) as Map<String, dynamic>;
      switch (req.url.path) {
        case '/v1/auth/otp/request':
          expect(body['consent'], true);
          expect(body['app'], 'customer');
          return json({'challengeId': 'c1'});
        case '/v1/auth/otp/verify':
          if (body['code'] != '123456') return json({'code': 'wrong_code', 'triesLeft': 4}, 401);
          return json({'accessToken': 'a1', 'refreshToken': 'r1'});
        case '/v1/auth/refresh':
          access = 'a2';
          return json({'accessToken': 'a2', 'refreshToken': 'r2'});
        case '/thing':
          return req.headers['authorization'] == 'Bearer $access' ? json({'ok': true}) : json({'code': 'auth'}, 401);
        default:
          return json({});
      }
    });
    final c = ProviderContainer(overrides: [apiSessionProvider.overrideWithValue(ApiSession(client: client))]);
    addTearDown(c.dispose);
    return c;
  }

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    SharedPreferences.setMockInitialValues({});
    calls.clear();
    access = 'a1';
  });

  test('signs in with the code and signs out', () async {
    final c = container();
    final auth = c.read(authRepoProvider);
    await auth.sendOtp('9876543210');
    final wrong = await auth.verifyOtp('9876543210', '000000');
    expect((wrong.result, wrong.triesLeft), (OtpResult.wrong, 4));
    expect(await auth.hasSession(), isFalse);
    expect((await auth.verifyOtp('9876543210', '123456')).result, OtpResult.ok);
    expect(await auth.hasSession(), isTrue);
    await auth.signOut();
    expect(await auth.hasSession(), isFalse);
    expect(calls.last, '/v1/auth/logout');
  });

  test('renews an expired access token once for parallel calls', () async {
    final c = container();
    final api = c.read(apiSessionProvider);
    await api.save({'accessToken': 'old', 'refreshToken': 'r0'});
    access = 'a2';
    final results = await Future.wait([api.call('GET', '/thing'), api.call('GET', '/thing')]);
    expect(results.map((r) => r['ok']), [true, true]);
    expect(calls.where((p) => p == '/v1/auth/refresh'), hasLength(1));
  });
}
