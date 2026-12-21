import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:vendor_ts/core/capture/preview.dart';

void main() {
  testWidgets('a picture file is drawn, and a missing file shows the fallback icon', (tester) async {
    final dir = Directory.systemTemp.createTempSync();
    final f = File('${dir.path}/a.jpg')..writeAsBytesSync(img.encodeJpg(img.Image(width: 20, height: 20)));
    await tester.runAsync(() async {
      await tester.pumpWidget(MaterialApp(home: SizedBox(width: 100, height: 100, child: LocalPicture(path: f.path))));
      await Future<void>.delayed(const Duration(milliseconds: 100));
    });
    await tester.pump();
    expect(find.byType(Image), findsOneWidget);

    await tester.runAsync(() async {
      await tester.pumpWidget(MaterialApp(home: SizedBox(width: 100, height: 100, child: LocalPicture(path: '${dir.path}/none.jpg'))));
      await Future<void>.delayed(const Duration(milliseconds: 100));
    });
    await tester.pump();
    expect(find.byIcon(Icons.broken_image_outlined), findsOneWidget);
  });
}
