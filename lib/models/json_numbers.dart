/// MySQL DECIMAL columns arrive as JSON strings (for example "500.00").
/// These helpers accept both real JSON numbers and numeric strings so model
/// parsing does not fail on responses from the live API.
double? jsonNullableDouble(Object? value) {
  if (value == null) return null;
  if (value is num) return value.toDouble();
  return double.tryParse(value.toString().trim());
}

double jsonDouble(Object? value) => jsonNullableDouble(value) ?? 0.0;

int? jsonNullableInt(Object? value) {
  if (value == null) return null;
  if (value is num) return value.toInt();
  return int.tryParse(value.toString().trim());
}

int jsonInt(Object? value) => jsonNullableInt(value) ?? 0;
