import 'package:flutter_test/flutter_test.dart';
import 'package:digsan_mobile/core/version/version_check.dart';

void main() {
  group('parseVersion', () {
    test('lengkap dan tidak lengkap', () {
      expect(parseVersion('2.1.0'), [2, 1, 0]);
      expect(parseVersion('2.1'), [2, 1, 0]);
      expect(parseVersion('v2.1.3+10'), [2, 1, 3]);
      expect(parseVersion('3'), [3, 0, 0]);
    });
  });

  group('compareVersion', () {
    test('urutan benar', () {
      expect(compareVersion('2.0.0', '2.0.1'), lessThan(0));
      expect(compareVersion('2.1.0', '2.0.9'), greaterThan(0));
      expect(compareVersion('2.0.0', '2.0.0'), 0);
      expect(compareVersion('1.9.9', '2.0.0'), lessThan(0));
    });
  });

  group('decideUpdate', () {
    test('di bawah minimum = forced', () {
      expect(
        decideUpdate(current: '1.9.0', minVersion: '2.0.0', latestVersion: '2.1.0'),
        UpdateDecision.forced,
      );
    });
    test('di atas minimum tapi di bawah latest = soft', () {
      expect(
        decideUpdate(current: '2.0.0', minVersion: '2.0.0', latestVersion: '2.1.0'),
        UpdateDecision.soft,
      );
    });
    test('sudah latest = none', () {
      expect(
        decideUpdate(current: '2.1.0', minVersion: '2.0.0', latestVersion: '2.1.0'),
        UpdateDecision.none,
      );
    });
    test('tanpa konfigurasi tidak pernah memaksa', () {
      expect(decideUpdate(current: '0.0.1'), UpdateDecision.none);
      expect(decideUpdate(current: '0.0.1', minVersion: null, latestVersion: null), UpdateDecision.none);
    });
    test('string kosong dianggap tidak ada', () {
      expect(decideUpdate(current: '1.0.0', minVersion: '', latestVersion: ' '), UpdateDecision.none);
    });
  });
}
