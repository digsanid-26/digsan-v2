/// MA-06 — merencanakan pengingat lokal dari jadwal order Kerja.
/// Murni agar mudah diuji: hanya memutuskan kapan & apa, tidak menjadwalkan.
library;

class ReminderPlan {
  const ReminderPlan({
    required this.key,
    required this.title,
    required this.body,
    required this.at,
    required this.route,
  });

  /// Kunci stabil per order per titik waktu — penjadwalan ulang menimpa.
  final String key;
  final String title;
  final String body;
  final DateTime at;
  final String route;
}

/// Status order yang masih membutuhkan pengingat.
const _activeStatuses = {'PENDING', 'PAID', 'ACCEPTED', 'IN_PROGRESS'};

/// Rencanakan pengingat untuk satu order:
/// - H-1 hari jam 18.00 waktu lokal sebelum jadwal
/// - 2 jam sebelum jadwal
/// Keduanya hanya bila masih di masa depan. Mengembalikan daftar (bisa kosong).
/// Konten generik (F5-14): tanpa nama penyedia/pelanggan atau detail alamat.
List<ReminderPlan> planOrderReminders({
  required String orderId,
  required String status,
  required DateTime? scheduledDate,
  required DateTime now,
}) {
  if (scheduledDate == null) return const [];
  if (!_activeStatuses.contains(status.toUpperCase())) return const [];

  final plans = <ReminderPlan>[];

  final dayBefore = DateTime(scheduledDate.year, scheduledDate.month, scheduledDate.day - 1, 18, 0);
  if (dayBefore.isAfter(now)) {
    plans.add(ReminderPlan(
      key: 'order-$orderId-h1',
      title: 'Pengingat jadwal besok',
      body: 'Ada jadwal pekerjaan besok. Buka untuk detailnya.',
      at: dayBefore,
      route: '/job/order/$orderId',
    ));
  }

  final twoHours = scheduledDate.subtract(const Duration(hours: 2));
  if (twoHours.isAfter(now)) {
    plans.add(ReminderPlan(
      key: 'order-$orderId-h2jam',
      title: 'Jadwal sebentar lagi',
      body: 'Jadwal pekerjaan dimulai sekitar 2 jam lagi.',
      at: twoHours,
      route: '/job/order/$orderId',
    ));
  }

  return plans;
}
