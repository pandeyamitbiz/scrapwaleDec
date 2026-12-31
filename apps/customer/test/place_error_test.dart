import 'package:the_scrapwale/data/auth_api.dart';
import 'package:the_scrapwale/features/pickup/pickup_screen.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('only an unreachable server is called an internet problem', () {
    expect(placeError(const ApiException(0, 'network', 'Could not reach the server.')), '');
    expect(placeError(const ApiException(409, 'too_many_open', 'You already have several pickups in progress.')), 'You already have several pickups in progress.');
    expect(placeError(const ApiException(500, 'server', 'Something went wrong on our side.')), kServerTrouble);
    expect(placeError(TypeError()), kServerTrouble);
  });
}
