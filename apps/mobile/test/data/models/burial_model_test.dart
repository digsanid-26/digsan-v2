import 'package:flutter_test/flutter_test.dart';
import 'package:digsan_mobile/data/models/burial_model.dart';

void main() {
  group('BurialModel', () {
    test('fromJson parses lengkap dengan foto dan kode QR', () {
      final json = {
        'placeKind': 'PUBLIC_CEMETERY',
        'cemeteryName': 'TPU Karet Bivak',
        'region': 'Jakarta Pusat',
        'block': 'A',
        'plotRow': '3',
        'plotNumber': '12',
        'directions': 'masuk gerbang utara',
        'latitude': -6.2,
        'longitude': 106.8,
        'accuracyM': 8,
        'locationVisibility': 'FAMILY',
        'burialDate': '2024-01-15T00:00:00.000Z',
        'burialDatePrecision': 'EXACT',
        'showHijri': true,
        'epitaph': 'Selamat jalan',
        'prayerPreset': 'ISLAM',
        'showNasab': true,
        'allowIndexing': false,
        'publicCode': 'BCKGPZST',
        'qrInstalledAt': '2026-01-01T00:00:00.000Z',
        'version': 3,
        'photos': [
          {'id': 'p1', 'url': '/api/uploads/burials/x.jpg', 'kind': 'GRAVE', 'caption': 'nisan', 'isPrimary': true},
        ],
      };
      final b = BurialModel.fromJson(json);
      expect(b.cemeteryName, 'TPU Karet Bivak');
      expect(b.latitude, closeTo(-6.2, 1e-9));
      expect(b.hasLocation, isTrue);
      expect(b.plotLabel, 'Blok A · baris 3 · petak 12');
      expect(b.publicCode, 'BCKGPZST');
      expect(b.version, 3);
      expect(b.photos.single.isPrimary, isTrue);
    });

    test('latitude Decimal terserialisasi sebagai string tetap terbaca', () {
      final b = BurialModel.fromJson(const {
        'latitude': '-6.200000',
        'longitude': '106.800000',
      });
      expect(b.hasLocation, isTrue);
      expect(b.latitude, closeTo(-6.2, 1e-9));
    });

    test('tanpa koordinat: hasLocation false, plotLabel kosong tanpa blok', () {
      final b = BurialModel.fromJson(const {});
      expect(b.hasLocation, isFalse);
      expect(b.plotLabel, '');
      expect(b.locationVisibility, 'PUBLIC');
      expect(b.version, 0);
      expect(b.photos, isEmpty);
    });
  });

  group('BurialEditorData', () {
    test('burial null + permission terbaca', () {
      final d = BurialEditorData.fromJson(const {
        'burial': null,
        'permission': {
          'edit': {'decision': 'DIRECT', 'reason': 'ok'},
          'qr': {'decision': 'DENY', 'reason': 'hanya kerabat terdekat'},
        },
      });
      expect(d.burial, isNull);
      expect(d.permission.edit, 'DIRECT');
      expect(d.permission.qr, 'DENY');
      expect(d.permission.qrReason, contains('kerabat'));
    });

    test('lokasi tersembunyi terbaca dari flag server', () {
      final d = BurialEditorData.fromJson(const {
        'burial': {'locationHidden': true},
        'permission': {'edit': {'decision': 'DENY'}, 'qr': {'decision': 'DENY'}},
      });
      expect(d.burial!.locationHidden, isTrue);
    });
  });
}
