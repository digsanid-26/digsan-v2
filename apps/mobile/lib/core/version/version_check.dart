/// MA-08 — perbandingan versi semver sederhana ("2.1.0").
/// Murni agar mudah diuji: tidak membaca package_info di sini.
library;

/// Parse "2.1.0" / "2.1" / "v2.1.0+3" menjadi [2,1,0]. Bagian yang hilang = 0.
List<int> parseVersion(String raw) {
  var s = raw.trim();
  if (s.startsWith('v')) s = s.substring(1);
  s = s.split('+').first.split('-').first;
  final parts = s.split('.').map((p) => int.tryParse(p) ?? 0).toList();
  while (parts.length < 3) {
    parts.add(0);
  }
  return parts.take(3).toList();
}

/// negative bila a < b, 0 bila sama, positive bila a > b.
int compareVersion(String a, String b) {
  final pa = parseVersion(a);
  final pb = parseVersion(b);
  for (var i = 0; i < 3; i++) {
    if (pa[i] != pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

/// Keputusan pembaruan berdasarkan versi terpasang.
enum UpdateDecision {
  /// current < minVersion → wajib perbarui, aplikasi tidak bisa dipakai.
  forced,

  /// current < latestVersion → pengingat lunak (bisa dilewati).
  soft,

  /// sudah cukup baru / konfigurasi tidak ada.
  none,
}

UpdateDecision decideUpdate({
  required String current,
  String? minVersion,
  String? latestVersion,
}) {
  if (minVersion != null && minVersion.trim().isNotEmpty && compareVersion(current, minVersion) < 0) {
    return UpdateDecision.forced;
  }
  if (latestVersion != null && latestVersion.trim().isNotEmpty && compareVersion(current, latestVersion) < 0) {
    return UpdateDecision.soft;
  }
  return UpdateDecision.none;
}
