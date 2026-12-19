import 'package:dio/dio.dart';
import 'package:package_info_plus/package_info_plus.dart';
import '../constants/api_constants.dart';
import 'version_check.dart';

/// MA-08 — membaca konfigurasi versi dari server (endpoint publik) dan
/// memutuskan apakah aplikasi harus memaksa pembaruan. Endpoint dibaca
/// langsung dengan Dio polos karena publik (tidak perlu token/interceptor).
class VersionService {
  VersionService([Dio? dio]) : _dio = dio ?? Dio(BaseOptions(connectTimeout: const Duration(seconds: 6), receiveTimeout: const Duration(seconds: 6)));

  final Dio _dio;

  Future<VersionStatus> check() async {
    final info = await PackageInfo.fromPlatform();
    final current = info.version;
    try {
      final res = await _dio.get<Map<String, dynamic>>('${ApiConstants.baseUrl}/mobile-config/version');
      final data = res.data ?? const {};
      final decision = decideUpdate(
        current: current,
        minVersion: data['minVersion'] as String?,
        latestVersion: data['latestVersion'] as String?,
      );
      return VersionStatus(
        current: current,
        decision: decision,
        storeUrlAndroid: data['storeUrlAndroid'] as String? ?? '',
        storeUrlIos: data['storeUrlIos'] as String? ?? '',
        reachable: true,
      );
    } catch (_) {
      // Server tak terjangkau tidak boleh mengunci pemakai — anggap none.
      return VersionStatus(current: current, decision: UpdateDecision.none, storeUrlAndroid: '', storeUrlIos: '', reachable: false);
    }
  }
}

class VersionStatus {
  const VersionStatus({
    required this.current,
    required this.decision,
    required this.storeUrlAndroid,
    required this.storeUrlIos,
    required this.reachable,
  });

  final String current;
  final UpdateDecision decision;
  final String storeUrlAndroid;
  final String storeUrlIos;
  final bool reachable;
}
