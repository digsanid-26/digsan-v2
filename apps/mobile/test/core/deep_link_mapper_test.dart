import 'package:flutter_test/flutter_test.dart';
import 'package:digsan_mobile/core/deeplink/deep_link_mapper.dart';

void main() {
  Uri u(String s) => Uri.parse(s);

  group('host & skema', () {
    test('host tidak dikenal = null', () {
      expect(mapDeepLink(u('https://evil.example/id/abc')), isNull);
    });
    test('skema non-http = null', () {
      expect(mapDeepLink(u('ftp://digsan.id/id/abc')), isNull);
    });
    test('ketiga host diakui', () {
      for (final h in ['digsan.id', 'app.digsan.id', 'www.digsan.id']) {
        expect(mapDeepLink(u('https://$h/family/slamet'))?.route, '/tree');
      }
    });
  });

  group('pemetaan rute', () {
    test('family dan id ke silsilah', () {
      expect(mapDeepLink(u('https://digsan.id/family/keluarga-slamet'))?.route, '/tree');
      expect(mapDeepLink(u('https://app.digsan.id/id/abc123'))?.route, '/tree');
    });
    test('invite ke login tanpa syarat auth', () {
      final t = mapDeepLink(u('https://digsan.id/invite/token-xyz'));
      expect(t?.route, '/login');
      expect(t?.requiresAuth, isFalse);
    });
    test('invite tanpa token = null', () {
      expect(mapDeepLink(u('https://digsan.id/invite')), isNull);
    });
    test('market & invest fallback web (belum ada di mobile)', () {
      expect(mapDeepLink(u('https://digsan.id/m/toko-berkah')), isNull);
      expect(mapDeepLink(u('https://digsan.id/invest/proyek-a')), isNull);
    });
    test('kerja root dan sub-rute', () {
      expect(mapDeepLink(u('https://digsan.id/kerja'))?.route, '/job');
      expect(mapDeepLink(u('https://digsan.id/kerja/search'))?.route, '/job/search');
      expect(mapDeepLink(u('https://digsan.id/kerja/service/babysitter'))?.route, '/job/service/babysitter');
      expect(mapDeepLink(u('https://digsan.id/kerja/order/ord-1'))?.route, '/job/order/ord-1');
      expect(mapDeepLink(u('https://digsan.id/kerja/order'))?.route, '/job/orders');
    });
    test('path tidak dikenal = null', () {
      expect(mapDeepLink(u('https://digsan.id/')), isNull);
      expect(mapDeepLink(u('https://digsan.id/privasi')), isNull);
    });
  });
}
