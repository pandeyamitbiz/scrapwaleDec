import 'dart:io' show File;
import 'dart:typed_data';

import 'package:flutter/foundation.dart' show compute, kIsWeb;
import 'package:image/image.dart' as img;

/// Every picture leaves the phone under this size (100 KB), whatever the camera produced.
const int kMaxImageBytes = 100 * 1024;

/// Aim a little below the cap so headers and rounding never push a file over it.
const int _target = kMaxImageBytes - 2 * 1024;

/// Encodes [im] as a JPEG under the cap. Quality is lowered first (down to 40, still clear for text), then the picture
/// is made smaller. With [allowShrink] false the size is never reduced, so burned-in text keeps its pixels.
Uint8List encodeUnderLimit(img.Image im, {int maxSide = 1280, bool allowShrink = true}) {
  var cur = im;
  var side = maxSide;
  Uint8List? last;
  while (true) {
    if (cur.width > side || cur.height > side) {
      cur = img.copyResize(im, width: im.width >= im.height ? side : null, height: im.height > im.width ? side : null, interpolation: img.Interpolation.average);
    }
    for (final q in const [78, 68, 58, 48, 40]) {
      last = Uint8List.fromList(img.encodeJpg(cur, quality: q));
      if (last.length <= _target) return last;
    }
    if (!allowShrink || side <= 320) return last!;
    side = (side * 0.8).round();
  }
}

/// Resizes and re-encodes any JPG/PNG so it is under 100 KB. Returns the input untouched when it cannot be read.
Uint8List compressImageBytes(Uint8List bytes, {int maxSide = 1280}) {
  final src = img.decodeImage(bytes);
  if (src == null) return bytes;
  return encodeUnderLimit(img.bakeOrientation(src), maxSide: maxSide);
}

Uint8List _compress(Uint8List b) => compressImageBytes(b);

/// Compresses the picture at [path] in another isolate and returns the path to upload (a new file next to it).
/// On any failure the original path comes back; the upload then refuses it if it is still too large.
Future<String> compressImageFile(String path) async {
  if (kIsWeb || path.isEmpty) return path;
  try {
    final bytes = await File(path).readAsBytes();
    if (bytes.length <= _target && _looksJpeg(bytes)) return path;
    final out = await compute(_compress, bytes);
    final target = File('$path.c.jpg');
    await target.writeAsBytes(out, flush: true);
    return target.path;
  } catch (_) {
    return path;
  }
}

bool _looksJpeg(Uint8List b) => b.length > 3 && b[0] == 0xff && b[1] == 0xd8 && b[2] == 0xff;
