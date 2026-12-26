import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/di/injection.dart';
import '../../../data/models/ibadah_model.dart';
import '../../../data/repositories/ibadah_repository.dart';
import '../ibadah_schedule.dart';
import '../prayer_times.dart';
import '../hijri.dart';

/// IB-05 mobile — Beranda Ibadah: catat cepat, tiga angka, perbandingan,
/// streak, jadwal mendatang. Pagar ruh yang dijaga di layar:
///  - "Angka hanyalah alat bantu" selalu menyertai angka — bukan pengukur iman.
///  - Tidak ada data ibadah di profil publik, papan peringkat, atau notifikasi
///    tentang dosa. Muhasabah terenkripsi server; perangkat tidak menyimpan salinannya.
class IbadahHomeScreen extends StatefulWidget {
  const IbadahHomeScreen({super.key});

  @override
  State<IbadahHomeScreen> createState() => _IbadahHomeScreenState();
}

class _IbadahHomeScreenState extends State<IbadahHomeScreen> {
  final _repo = getIt<IbadahRepository>();

  IbadahSettings? _settings;
  IbadahSummary? _summary;
  List<IbadahItem> _items = [];
  List<IbadahSchedule> _schedules = [];
  List<IbadahLog> _todayLogs = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final settings = await _repo.getSettings();
      if (!settings.configured) {
        if (!mounted) return;
        setState(() {
          _settings = settings;
          _loading = false;
        });
        return;
      }
      final now = DateTime.now();
      final startOfDay = DateTime(now.year, now.month, now.day);
      final results = await Future.wait([
        _repo.getSummary(),
        _repo.getItems(),
        _repo.getSchedules(),
        _repo.getLogs(from: startOfDay),
      ]);
      if (!mounted) return;
      setState(() {
        _settings = settings;
        _summary = results[0] as IbadahSummary;
        _items = (results[1] as List<IbadahItem>).where((i) => !i.hidden).toList();
        _schedules = results[2] as List<IbadahSchedule>;
        _todayLogs = results[3] as List<IbadahLog>;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Gagal memuat — periksa koneksi, lalu tarik untuk memuat ulang.';
      });
    }
  }

  Future<void> _quickLog(IbadahItem item) async {
    try {
      await _repo.log(item.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text('${item.name} tercatat — angka hanyalah alat bantu.'),
        duration: const Duration(seconds: 2),
      ));
      await _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Gagal mencatat — coba lagi.')),
      );
    }
  }

  Future<void> _logWithNote(IbadahItem item) async {
    final ctrl = TextEditingController();
    final note = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Catat ${item.name}'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              controller: ctrl,
              maxLines: 3,
              decoration: const InputDecoration(
                hintText: 'Muhasabah singkat (opsional) — terenkripsi, hanya Anda yang dapat membaca',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              'Muhasabah dienkripsi di server dan tidak pernah dibagikan — bukan untuk dinilai siapa pun.',
              style: TextStyle(fontSize: 11, color: Colors.grey),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
          FilledButton(onPressed: () => Navigator.pop(ctx, ctrl.text), child: const Text('Catat')),
        ],
      ),
    );
    if (note == null) return;
    try {
      await _repo.log(item.id, note: note);
      if (!mounted) return;
      await _load();
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Gagal mencatat — coba lagi.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('Ibadah Saya'),
        backgroundColor: Colors.white,
        foregroundColor: AppColors.textPrimary,
        elevation: 0,
        actions: [
          IconButton(
            icon: const Icon(Icons.tune),
            tooltip: 'Butir & jadwal',
            onPressed: () async {
              await context.push('/ibadah/butir');
              _load();
            },
          ),
          IconButton(
            icon: const Icon(Icons.settings_outlined),
            tooltip: 'Pengaturan & data',
            onPressed: () async {
              await context.push('/ibadah/pengaturan');
              _load();
            },
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? ListView(children: [
                    Padding(
                      padding: const EdgeInsets.all(32),
                      child: Center(child: Text(_error!, textAlign: TextAlign.center)),
                    ),
                  ])
                : (_settings?.configured != true)
                    ? _ReligionPicker(repo: _repo, onConfigured: _load)
                    : _buildMain(),
      ),
    );
  }

  Widget _buildMain() {
    final s = _summary!;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // ── Skor hari ini + perbandingan ──
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(16),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    '${s.day.net}',
                    style: const TextStyle(fontSize: 40, fontWeight: FontWeight.bold, color: AppColors.primary, height: 1),
                  ),
                  const SizedBox(width: 8),
                  const Padding(
                    padding: EdgeInsets.only(bottom: 6),
                    child: Text('poin hari ini', style: TextStyle(color: Colors.grey, fontSize: 13)),
                  ),
                  const Spacer(),
                  if (s.streak > 0)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(
                        color: Colors.orange.shade50,
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Text('${s.streak} hari beruntun', style: TextStyle(fontSize: 12, color: Colors.orange.shade800)),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              _CompareRow(label: 'Kemarin', theirs: s.kemarin.net, mine: s.day.net),
              _CompareRow(label: 'Hari yang sama pekan lalu', theirs: s.mingguLalu.net, mine: s.day.net),
              _CompareRow(label: '30 hari lalu', theirs: s.bulanLalu.net, mine: s.day.net),
              const Divider(height: 20),
              Row(
                children: [
                  _MiniScore(label: 'Pekan ini', value: s.week.net),
                  _MiniScore(label: 'Bulan ini', value: s.month.net),
                  _MiniScore(label: 'Tahun ini', value: s.year.net),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        // penegasan wajib — tidak pernah hilang
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            color: Colors.teal.shade50,
            borderRadius: BorderRadius.circular(10),
          ),
          child: Text(
            'Angka hanyalah alat bantu muhasabah — bukan pengukur iman, bukan untuk dibandingkan dengan orang lain. Allah yang menilai.',
            style: TextStyle(fontSize: 11, color: Colors.teal.shade900, height: 1.4),
          ),
        ),
        const SizedBox(height: 16),

        // ── Catat cepat ──
        const Text('Catat cepat', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
        const SizedBox(height: 4),
        const Text('Ketuk untuk mencatat · tahan untuk muhasabah', style: TextStyle(fontSize: 11, color: Colors.grey)),
        const SizedBox(height: 8),
        if (_items.isEmpty)
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12)),
            child: Column(
              children: [
                const Text('Belum ada butir ibadah — pilih dari template atau buat sendiri.'),
                const SizedBox(height: 8),
                FilledButton(
                  onPressed: () async {
                    await context.push('/ibadah/butir');
                    _load();
                  },
                  child: const Text('Atur butir ibadah'),
                ),
              ],
            ),
          )
        else
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: _items.map((item) {
              final isMinus = item.kind == 'MINUS';
              return InkWell(
                onTap: () => _quickLog(item),
                onLongPress: () => _logWithNote(item),
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(
                      color: isMinus ? Colors.red.shade100 : Colors.teal.shade100,
                    ),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        isMinus ? Icons.remove_circle_outline : Icons.add_circle_outline,
                        size: 18,
                        color: isMinus ? Colors.red.shade300 : AppColors.primary,
                      ),
                      const SizedBox(width: 6),
                      Text(item.name, style: const TextStyle(fontSize: 13)),
                    ],
                  ),
                ),
              );
            }).toList(),
          ),
        const SizedBox(height: 16),

        // ── Catatan hari ini ──
        if (_todayLogs.isNotEmpty) ...[
          Text('Tercatat hari ini (${_todayLogs.length})', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
          const SizedBox(height: 8),
          ..._todayLogs.take(8).map((log) => Container(
                margin: const EdgeInsets.only(bottom: 6),
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(10)),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(log.itemName, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500)),
                          if (log.note != null && log.note!.isNotEmpty)
                            Text(
                              log.note!,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 11, color: Colors.grey),
                            ),
                        ],
                      ),
                    ),
                    Text(
                      '${log.at.hour.toString().padLeft(2, '0')}.${log.at.minute.toString().padLeft(2, '0')}',
                      style: const TextStyle(fontSize: 11, color: Colors.grey),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close, size: 16),
                      tooltip: 'Hapus catatan ini',
                      onPressed: () async {
                        await _repo.deleteLog(log.id);
                        _load();
                      },
                    ),
                  ],
                ),
              )),
          const SizedBox(height: 8),
        ],

        // ── Jadwal mendatang (IB-08/09 — dihitung di perangkat) ──
        _UpcomingSchedules(schedules: _schedules, settings: _settings!, items: _items),
        const SizedBox(height: 24),
      ],
    );
  }
}

class _CompareRow extends StatelessWidget {
  final String label;
  final num theirs;
  final num mine;
  const _CompareRow({required this.label, required this.theirs, required this.mine});

  @override
  Widget build(BuildContext context) {
    final diff = mine - theirs;
    final icon = diff > 0
        ? Icon(Icons.arrow_upward, size: 13, color: Colors.green.shade700)
        : diff < 0
            ? Icon(Icons.arrow_downward, size: 13, color: Colors.grey.shade500)
            : Icon(Icons.remove, size: 13, color: Colors.grey.shade400);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        children: [
          Expanded(child: Text(label, style: const TextStyle(fontSize: 12, color: Colors.grey))),
          Text('$theirs', style: const TextStyle(fontSize: 12, color: Colors.grey)),
          const SizedBox(width: 8),
          icon,
          Text(
            diff == 0 ? 'sama' : '${diff.abs()}',
            style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
          ),
        ],
      ),
    );
  }
}

class _MiniScore extends StatelessWidget {
  final String label;
  final num value;
  const _MiniScore({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        children: [
          Text('$value', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          Text(label, style: const TextStyle(fontSize: 10, color: Colors.grey)),
        ],
      ),
    );
  }
}

/// Jadwal mendatang — dihitung DI PERANGKAT dari aturan (IB-09):
/// server tidak pernah memproses jadwal.
class _UpcomingSchedules extends StatelessWidget {
  final List<IbadahSchedule> schedules;
  final IbadahSettings settings;
  final List<IbadahItem> items;
  const _UpcomingSchedules({required this.schedules, required this.settings, required this.items});

  @override
  Widget build(BuildContext context) {
    if (schedules.isEmpty) return const SizedBox.shrink();

    final tzH = settings.timezone == 'Asia/Makassar'
        ? 8.0
        : settings.timezone == 'Asia/Jayapura'
            ? 9.0
            : 7.0;

    Map<String, int>? prayerLookup(CivilDate date) {
      if (settings.lat == null || settings.lng == null) return null;
      final t = prayerTimes(
        year: date.year, month: date.month, day: date.day,
        latitude: settings.lat!, longitude: settings.lng!, timezone: tzH,
      );
      return {
        'subuh': t.subuh, 'terbit': t.terbit, 'dzuhur': t.dzuhur,
        'ashar': t.ashar, 'maghrib': t.maghrib, 'isya': t.isya,
      };
    }

    HijriYmd hijriLookup(CivilDate date) {
      final h = gregorianToHijri(date.year, date.month, date.day);
      return HijriYmd(h.year, h.month, h.day);
    }

    final now = DateTime.now();
    final today = CivilDate(now.year, now.month, now.day);
    final quietStart = _parseHm(settings.quietStart);
    final quietEnd = _parseHm(settings.quietEnd);

    final upcoming = <_Upcoming>[];
    for (final sch in schedules) {
      final occs = nextOccurrences(sch.rule, today, prayerLookup, hijriLookup, 1,
          scanDays: 14, quietStart: quietStart, quietEnd: quietEnd);
      for (final occ in occs) {
        final at = DateTime(occ.date.year, occ.date.month, occ.date.day, occ.minutes ~/ 60, occ.minutes % 60);
        if (at.isAfter(now)) {
          final name = sch.itemName.isNotEmpty
              ? sch.itemName
              : items.where((i) => i.id == sch.itemId).map((i) => i.name).firstOrNull ?? 'Ibadah';
          upcoming.add(_Upcoming(name, at));
        }
      }
    }
    upcoming.sort((a, b) => a.at.compareTo(b.at));
    final shown = upcoming.take(5).toList();
    if (shown.isEmpty) return const SizedBox.shrink();

    const hari = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('Jadwal mendatang', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
        const SizedBox(height: 4),
        const Text('Dihitung di perangkat — server tidak memproses jadwal Anda',
            style: TextStyle(fontSize: 10, color: Colors.grey)),
        const SizedBox(height: 8),
        ...shown.map((u) {
          final isToday = u.at.year == now.year && u.at.month == now.month && u.at.day == now.day;
          final label = isToday ? 'Hari ini' : hari[u.at.weekday - 1];
          final jam = '${u.at.hour.toString().padLeft(2, '0')}.${u.at.minute.toString().padLeft(2, '0')}';
          return Container(
            margin: const EdgeInsets.only(bottom: 6),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(10)),
            child: Row(
              children: [
                Icon(Icons.event_outlined, size: 16, color: Colors.teal.shade400),
                const SizedBox(width: 8),
                Expanded(child: Text(u.name, style: const TextStyle(fontSize: 13))),
                Text('$label · $jam', style: const TextStyle(fontSize: 12, color: Colors.grey)),
              ],
            ),
          );
        }),
      ],
    );
  }

  static int? _parseHm(String? hm) {
    if (hm == null) return null;
    final parts = hm.split(':');
    if (parts.length != 2) return null;
    final h = int.tryParse(parts[0]);
    final m = int.tryParse(parts[1]);
    if (h == null || m == null) return null;
    return h * 60 + m;
  }
}

class _Upcoming {
  final String name;
  final DateTime at;
  _Upcoming(this.name, this.at);
}

/// Pemilih agama — pertama kali, atau bila belum dikonfigurasi.
/// Pilihan ini terpisah dari data profil dan tidak pernah tampil publik.
class _ReligionPicker extends StatefulWidget {
  final IbadahRepository repo;
  final VoidCallback onConfigured;
  const _ReligionPicker({required this.repo, required this.onConfigured});

  @override
  State<_ReligionPicker> createState() => _ReligionPickerState();
}

class _ReligionPickerState extends State<_ReligionPicker> {
  List<IbadahReligion>? _religions;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    widget.repo.getReligions().then((r) {
      if (mounted) setState(() => _religions = r);
    }).catchError((_) {
      if (mounted) setState(() => _error = 'Gagal memuat daftar — tarik untuk memuat ulang.');
    });
  }

  Future<void> _choose(String key) async {
    setState(() => _busy = true);
    try {
      await widget.repo.putSettings({'religionKey': key});
      widget.onConfigured();
    } catch (_) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = 'Gagal menyimpan — coba lagi.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const SizedBox(height: 12),
        Icon(Icons.spa_outlined, size: 44, color: Colors.teal.shade300),
        const SizedBox(height: 12),
        const Text(
          'Ruang ibadah pribadi Anda',
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 10),
        Text(
          'Fitur ini membantu muhasabah Anda sendiri — angka hanyalah alat bantu, bukan pengukur iman.\n\n'
          'Janji privasi: catatan ibadah tidak pernah tampil di profil publik, papan peringkat, atau analitik. '
          'Muhasabah Anda terenkripsi. Pilihan agama di sini terpisah dari data profil Anda.',
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 12, color: Colors.grey.shade600, height: 1.5),
        ),
        const SizedBox(height: 20),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: Colors.red, fontSize: 12)),
          ),
        if (_religions == null)
          const Center(child: CircularProgressIndicator())
        else
          ..._religions!.map((r) => Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: SizedBox(
                  width: double.infinity,
                  child: OutlinedButton(
                    onPressed: _busy ? null : () => _choose(r.key),
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      side: BorderSide(color: Colors.teal.shade200),
                    ),
                    child: Text(r.name, style: const TextStyle(fontSize: 15)),
                  ),
                ),
              )),
      ],
    );
  }
}
