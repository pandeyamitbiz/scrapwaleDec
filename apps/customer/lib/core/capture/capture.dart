import 'dart:io' show File;

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show PlatformException;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../i18n/strings.dart';
import '../theme/app_theme.dart';
import '../widgets/widgets.dart';
import 'compress.dart';
import 'preview.dart';

/// Real photo capture: asks "camera or gallery" in a sheet, opens the system picker and
/// returns the local file path (or null if the user cancelled or it failed).
/// The picture is shrunk to under 100 KB here, before it is ever uploaded.
Future<String?> captureImage(BuildContext context, WidgetRef ref, {ImagePicker? picker}) async {
  final c = context.c;
  final src = await showModalBottomSheet<ImageSource>(
    context: context,
    backgroundColor: c.surface,
    showDragHandle: true,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Sp.s5))),
    builder: (ctx) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(Sp.s4, 0, Sp.s4, Sp.s4),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(ref.t('capTitle'), style: ctx.tt.titleMedium),
          const SizedBox(height: Sp.s2),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(Icons.photo_camera_outlined, color: ctx.c.primary),
            title: Text(ref.t('capCamera')),
            onTap: () => Navigator.pop(ctx, ImageSource.camera),
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(Icons.photo_library_outlined, color: ctx.c.primary),
            title: Text(ref.t('capGallery')),
            onTap: () => Navigator.pop(ctx, ImageSource.gallery),
          ),
        ]),
      ),
    ),
  );
  if (src == null || !context.mounted) return null;
  try {
    // Downscaled so a 12 MP phone photo does not sit in memory at full size.
    final f = await (picker ?? ImagePicker()).pickImage(source: src, maxWidth: 1600, maxHeight: 1600, imageQuality: 80);
    return f == null ? null : await compressImageFile(f.path);
  } on PlatformException catch (e) {
    if (context.mounted) showToast(context, ref.t(e.code.contains('denied') ? 'capDenied' : 'capFail'));
  } catch (_) {
    if (context.mounted) showToast(context, ref.t('capFail'));
  }
  return null;
}

/// Square thumbnail of a captured image. An empty path (or a file that cannot be read) shows a plain icon.
class CaptureThumb extends StatelessWidget {
  const CaptureThumb({super.key, required this.path, this.size = Sp.s16, this.preview = true});
  final String path;
  final double size;

  /// Tapping the thumbnail opens the picture full screen.
  final bool preview;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final fallback = Center(child: Icon(Icons.image_outlined, color: c.textMuted));
    final Widget img = path.isEmpty
        ? fallback
        : (kIsWeb ? Image.network(path, fit: BoxFit.cover) : Image.file(File(path), fit: BoxFit.cover, cacheWidth: 300, errorBuilder: (_, _, _) => fallback));
    final box = Container(
      width: size,
      height: size,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: c.sunken, borderRadius: Rd.mdR),
      child: img,
    );
    if (!preview || path.isEmpty) return box;
    return GestureDetector(behavior: HitTestBehavior.opaque, onTap: () => showImagePreview(context, path), child: box);
  }
}
