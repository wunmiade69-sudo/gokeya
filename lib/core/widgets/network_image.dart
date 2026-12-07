import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// A resilient remote image used throughout GOKEYA.
///
/// The bitmap is decoded at the size it is displayed, which reduces memory use
/// on low-memory Android devices. Loading and failure states use the GOKEYA
/// palette and never expose raw network errors to shoppers.
class PaxiNetworkImage extends StatefulWidget {
  const PaxiNetworkImage({
    super.key,
    required this.url,
    this.width,
    this.height,
    this.fit = BoxFit.cover,
    this.alignment = Alignment.center,
    this.semanticLabel,
    this.showRetry = true,
  });

  final String url;
  final double? width;
  final double? height;
  final BoxFit fit;
  final Alignment alignment;
  final String? semanticLabel;
  final bool showRetry;

  @override
  State<PaxiNetworkImage> createState() => _PaxiNetworkImageState();
}

class _PaxiNetworkImageState extends State<PaxiNetworkImage> {
  int _attempt = 0;

  void _retry() {
    if (!mounted) return;
    setState(() => _attempt++);
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final pixelRatio = MediaQuery.devicePixelRatioOf(context);
        final availableWidth = constraints.maxWidth.isFinite
            ? constraints.maxWidth
            : 256;
        final requestedWidth = widget.width;
        final logicalWidth = requestedWidth != null && requestedWidth.isFinite
            ? requestedWidth
            : availableWidth;
        final decodedWidth = (logicalWidth * pixelRatio)
            .round()
            .clamp(1, 4096)
            .toInt();

        return Image.network(
          widget.url,
          key: ValueKey('${widget.url}::$_attempt'),
          width: widget.width,
          height: widget.height,
          fit: widget.fit,
          alignment: widget.alignment,
          semanticLabel: widget.semanticLabel,
          cacheWidth: decodedWidth,
          gaplessPlayback: true,
          filterQuality: FilterQuality.medium,
          loadingBuilder: (context, child, progress) {
            if (progress == null) return child;
            return const _ImagePlaceholder(showProgress: true);
          },
          errorBuilder: (context, error, stackTrace) => _ImagePlaceholder(
            onRetry: widget.showRetry ? _retry : null,
          ),
        );
      },
    );
  }
}

class _ImagePlaceholder extends StatelessWidget {
  const _ImagePlaceholder({this.onRetry, this.showProgress = false});

  final VoidCallback? onRetry;
  final bool showProgress;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: AppTheme.softLavender,
      child: Center(
        child: showProgress
            ? const SizedBox.square(
                dimension: 20,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: AppTheme.primary,
                ),
              )
            : Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(
                    Icons.image_outlined,
                    color: AppTheme.primary,
                    size: 24,
                  ),
                  if (onRetry != null)
                    IconButton(
                      tooltip: 'Retry image',
                      onPressed: onRetry,
                      icon: const Icon(
                        Icons.refresh_rounded,
                        color: AppTheme.primary,
                        size: 18,
                      ),
                      constraints: const BoxConstraints(
                        minWidth: 32,
                        minHeight: 32,
                      ),
                      padding: EdgeInsets.zero,
                    ),
                ],
              ),
      ),
    );
  }
}
