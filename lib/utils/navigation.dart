import 'package:material_ui/material_ui.dart';

/// Navigates to [routeName] and refreshes the current screen when the pushed
/// route closes. Admin and booking changes often happen on sub-screens, so the
/// caller's cached list/details would otherwise stay stale until a manual
/// reload.
Future<T?> pushAndRefresh<T extends Object?>(
  BuildContext context,
  String routeName, {
  Object? arguments,
  Future<void> Function()? onRefresh,
}) async {
  final result = await Navigator.pushNamed<T>(
    context,
    routeName,
    arguments: arguments,
  );
  if (context.mounted) await onRefresh?.call();
  return result;
}
