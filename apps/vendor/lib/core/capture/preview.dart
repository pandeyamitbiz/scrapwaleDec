import 'dart:io' show File;
import 'dart:typed_data';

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

/// Shows a picture from its file path. The bytes are read once and drawn from memory, so a file that was rewritten
/// in place (the GPS stamp) never shows a stale or blank cached picture, and a bad file shows an icon, not a blank box.
class LocalPicture extends StatefulWidget {
  const LocalPicture({super.key, required this.path, this.fit = BoxFit.cover, this.cacheWidth, this.fallback});
  final String path;
  final BoxFit fit;
  final int? cacheWidth;
  final Widget? fallback;
  @override
  State<LocalPicture> createState() => _LocalPictureState();
}

class _LocalPictureState extends State<LocalPicture> {
  Future<Uint8List>? _bytes;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(LocalPicture old) {
    super.didUpdateWidget(old);
    if (old.path != widget.path) _load();
  }

  void _load() => _bytes = kIsWeb ? null : File(widget.path).readAsBytes();

  @override
  Widget build(BuildContext context) {
    final bad = widget.fallback ?? const Center(child: Icon(Icons.broken_image_outlined, color: Colors.white54, size: 40));
    if (kIsWeb) return Image.network(widget.path, fit: widget.fit, errorBuilder: (_, _, _) => bad);
    return FutureBuilder<Uint8List>(
      future: _bytes,
      builder: (_, snap) {
        if (snap.hasError) return bad;
        if (!snap.hasData) return const SizedBox.shrink();
        return Image.memory(
          snap.data!,
          fit: widget.fit,
          cacheWidth: widget.cacheWidth,
          gaplessPlayback: true,
          errorBuilder: (_, _, _) => bad,
        );
      },
    );
  }
}

class _Preview extends StatelessWidget {
  const _Preview({required this.path});
  final String path;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(backgroundColor: Colors.black, foregroundColor: Colors.white, elevation: 0),
      // The viewer gives its child unbounded room, so the picture is boxed to the screen first.
      body: InteractiveViewer(
        minScale: 1,
        maxScale: 5,
        child: SizedBox.expand(child: LocalPicture(path: path, fit: BoxFit.contain)),
      ),
    );
  }
}
