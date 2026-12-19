import 'package:flutter_test/flutter_test.dart';
import 'package:digsan_mobile/core/notifications/reminder_planner.dart';

void main() {
  final now = DateTime(2026, 6, 10, 12, 0);
  final schedule = DateTime(2026, 6, 12, 9, 0);

  test('order aktif menghasilkan dua pengingat', () {
    final plans = planOrderReminders(orderId: 'ord1', status: 'PAID', scheduledDate: schedule, now: now);
    expect(plans.length, 2);
    expect(plans[0].key, 'order-ord1-h1');
    expect(plans[1].key, 'order-ord1-h2jam');
    expect(plans[0].route, '/job/order/ord1');
    expect(plans[0].at, DateTime(2026, 6, 11, 18, 0));
    expect(plans[1].at, DateTime(2026, 6, 12, 7, 0));
  });

  test('tanpa jadwal = tanpa pengingat', () {
    expect(planOrderReminders(orderId: 'o', status: 'PAID', scheduledDate: null, now: now), isEmpty);
  });

  test('status selesai/batal tidak diingatkan', () {
    for (final s in ['COMPLETED', 'CANCELLED', 'DISPUTED', 'REFUNDED']) {
      expect(planOrderReminders(orderId: 'o', status: s, scheduledDate: schedule, now: now), isEmpty, reason: s);
    }
  });

  test('waktu lampau tidak dijadwalkan', () {
    final late = DateTime(2026, 6, 12, 8, 30);
    final plans = planOrderReminders(orderId: 'o', status: 'PAID', scheduledDate: schedule, now: late);
    expect(plans, isEmpty); // h-1 dan h-2jam keduanya sudah lewat
  });

  test('sebagian lewat: hanya yang masih depan', () {
    final almost = DateTime(2026, 6, 12, 6, 0); // h-1 lewat, h-2jam (07:00) belum
    final plans = planOrderReminders(orderId: 'o', status: 'PAID', scheduledDate: schedule, now: almost);
    expect(plans.length, 1);
    expect(plans[0].key, 'order-o-h2jam');
  });

  test('konten generik tanpa nama/alamat', () {
    final plans = planOrderReminders(orderId: 'o', status: 'PAID', scheduledDate: schedule, now: now);
    for (final p in plans) {
      expect(p.title.contains('Bu '), isFalse);
      expect(p.body.contains('Jl.'), isFalse);
    }
  });
}
