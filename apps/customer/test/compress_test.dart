import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:the_scrapwale/core/capture/compress.dart';

img.Image _photo(int w, int h) {
  final im = img.Image(width: w, height: h);
  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      im.setPixelRgb(x, y, (x * 255 ~/ w + (x * y) % 37) % 256, (y * 255 ~/ h + (x ^ y) % 29) % 256, ((x + y) * 3) % 256);
    }
  }
  return im;
}

void main() {
  test('a large photo comes out under 100 KB and is still an image', () {
    final src = Uint8List.fromList(img.encodeJpg(_photo(2400, 1800), quality: 95));
    expect(src.length, greaterThan(kMaxImageBytes));
    final out = compressImageBytes(src);
    expect(out.length, lessThanOrEqualTo(kMaxImageBytes));
    final back = img.decodeJpg(out)!;
    expect(back.width, lessThanOrEqualTo(1280));
    expect(back.width, greaterThan(300));
  });

  test('an unreadable file is returned untouched', () {
    final junk = Uint8List.fromList([1, 2, 3]);
    expect(compressImageBytes(junk), junk);
  });
}
