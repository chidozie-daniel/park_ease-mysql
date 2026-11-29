import 'package:material_ui/material_ui.dart';

/// Circular profile avatar showing the user's initial.
///
/// The content is explicitly centered so the character does not stick to the
/// top-left corner of the circle (which happened when the Container only had
/// a size and a decoration, with no [Alignment]).
class UserAvatar extends StatelessWidget {
  final String? name;
  final double size;
  final double fontSize;
  final bool showEditBadge;
  final VoidCallback? onEdit;

  const UserAvatar({
    super.key,
    this.name,
    this.size = 100,
    this.fontSize = 48,
    this.showEditBadge = false,
    this.onEdit,
  });

  @override
  Widget build(BuildContext context) {
    final trimmed = name?.trim() ?? '';
    final initial = trimmed.isEmpty ? null : trimmed[0].toUpperCase();

    final avatar = Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: const Color(0xFF9894BD).withValues(alpha: 0.15),
        shape: BoxShape.circle,
        border: Border.all(
          color: const Color(0xFF9894BD).withValues(alpha: 0.25),
          width: 1,
        ),
      ),
      child: initial != null
          ? Text(
              initial,
              textAlign: TextAlign.center,
              style: TextStyle(
                color: const Color(0xFF9894BD),
                fontSize: fontSize,
                fontWeight: FontWeight.w700,
                height: 1,
              ),
            )
          : Icon(
              Icons.person_outlined,
              size: fontSize,
              color: const Color(0xFF9894BD),
            ),
    );

    if (!showEditBadge) return avatar;

    return Stack(
      alignment: Alignment.center,
      children: [
        avatar,
        Positioned(
          right: 0,
          bottom: 0,
          child: Material(
            color: const Color(0xFF9894BD),
            shape: const CircleBorder(),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: onEdit,
              child: SizedBox(
                width: size * 0.32,
                height: size * 0.32,
                child: const Icon(
                  Icons.camera_alt_outlined,
                  color: Colors.white,
                  size: 18,
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
