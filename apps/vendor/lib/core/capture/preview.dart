import 'dart:io' show File;

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';

/// Full-screen view of a captured picture: pinch to zoom, tap the cross to close.
Future<void> showImagePreview(BuildContext context, String path) {
  if (path.isEmpty) return Future.value();
  return Navigator.of(context, rootNavigator: true).push(MaterialPageRoute<void>(
    fullscreenDialog: true,
    builder: (_) => _Preview(path: path),
  ));
}

class _Preview extends StatelessWidget {
  const _Preview({required this.path});
  final String path;

  @override
  Widget build(BuildContext context) {
    final img = kIsWeb
        ? Image.network(path, fit: BoxFit.contain)
        : Image.file(File(path), fit: BoxFit.contain, errorBuilder: (_, _, _) => const Icon(Icons.broken_image_outlined, color: Colors.white54, size: 48));
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(backgroundColor: Colors.black, foregroundColor: Colors.white, elevation: 0),
      body: Center(child: InteractiveViewer(minScale: 1, maxScale: 5, child: img)),
    );
  }
}
