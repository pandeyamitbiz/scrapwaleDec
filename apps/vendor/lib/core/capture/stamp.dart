import 'dart:io' show File;
import 'dart:typed_data';

import 'package:flutter/foundation.dart' show compute, kIsWeb;
import 'package:image/image.dart' as img;

import 'compress.dart';

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// "16 Dec 2026, 07:42:10 PM (UTC+05:30)" in the phone's own time zone.
String stampTime(DateTime t) {
  final l = t.toLocal(), o = l.timeZoneOffset;
  final h = l.hour % 12 == 0 ? 12 : l.hour % 12;
  String two(int n) => n.toString().padLeft(2, '0');
  final sign = o.isNegative ? '-' : '+', abs = o.abs();
  return '${l.day} ${_months[l.month - 1]} ${l.year}, ${two(h)}:${two(l.minute)}:${two(l.second)} ${l.hour < 12 ? 'AM' : 'PM'} (UTC$sign${two(abs.inHours)}:${two(abs.inMinutes % 60)})';
}

/// Burns the time and GPS position into the bottom of a JPEG so they travel with the picture itself.
/// Returns the original bytes if the image cannot be read. Plain ASCII only: the built-in bitmap fonts have no other glyphs.
Uint8List stampBytes(Uint8List bytes, {required List<String> lines}) {
  final src = img.decodeImage(bytes);
  if (src == null) return bytes;
  final base = img.bakeOrientation(src);
  Uint8List? out;
  // The stamp is drawn after resizing, so it stays sharp. If quality alone cannot reach 100 KB, redo it a size smaller.
  for (final maxSide in const [1024, 820, 656, 524, 420]) {
    final im = (base.width > maxSide || base.height > maxSide)
        ? img.copyResize(base, width: base.width >= base.height ? maxSide : null, height: base.height > base.width ? maxSide : null, interpolation: img.Interpolation.average)
        : img.Image.from(base);
    final font = im.width > 900 ? img.arial48 : img.arial24;
    final pad = font.lineHeight ~/ 3, lineH = font.lineHeight + 4;
    final h = lines.length * lineH + pad * 2;
    img.fillRect(im, x1: 0, y1: im.height - h, x2: im.width, y2: im.height, color: img.ColorRgba8(0, 0, 0, 170));
    for (var i = 0; i < lines.length; i++) {
      img.drawString(im, lines[i], font: font, x: pad * 2, y: im.height - h + pad + i * lineH, color: img.ColorRgb8(255, 255, 255));
    }
    out = encodeUnderLimit(im, allowShrink: false);
    if (out.length <= kMaxImageBytes) break;
  }
  return out!;
}

Uint8List _stamp(Map<String, Object> a) => stampBytes(a['bytes']! as Uint8List, lines: (a['lines']! as List).cast<String>());

/// Rewrites the photo at [path] with the stamp on it (in another isolate, so the screen does not freeze). Returns the path to use.
Future<String> stampFile(String path, List<String> lines) async {
  if (kIsWeb || path.isEmpty) return path;
  final f = File(path);
  final out = await compute(_stamp, {'bytes': await f.readAsBytes(), 'lines': lines});
  // A new file, so nothing still holding the untouched picture (the picker's cache, an image cache) can show it.
  final dot = path.lastIndexOf('.');
  final stamped = File('${dot > path.lastIndexOf('/') && dot > 0 ? path.substring(0, dot) : path}.stamped.jpg');
  await stamped.writeAsBytes(out, flush: true);
  return stamped.path;
}
