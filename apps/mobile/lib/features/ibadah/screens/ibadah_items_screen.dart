import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/di/injection.dart';
import '../../../data/models/ibadah_model.dart';
import '../../../data/repositories/ibadah_repository.dart';
import '../ibadah_reminder_sync.dart';

/// Kelola butir ibadah + jadwal pengingat. Template masih berstatus draf
/// (menunggu dewan peninjau IB-10) — disebutkan jujur di layar.
class IbadahItemsScreen extends StatefulWidget {
  const IbadahItemsScreen({super.key});

  @override
  State<IbadahItemsScreen> createState() => _IbadahItemsScreenState();
}

class _IbadahItemsScreenState extends State<IbadahItemsScreen> {
  final _repo = getIt<IbadahRepository>();
  List<IbadahItem> _items = [];
  List<IbadahReligion> _religions = [];
  List<IbadahSchedule> _schedules = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final results = await Future.wait([
        _repo.getItems(),
        _repo.getReligions(),
        _repo.getSchedules(),
      ]);
      if (!mounted) return;
      setState(() {
        _items = results[0] as List<IbadahItem>;
        _religions = results[1] as List<IbadahReligion>;
        _schedules = results[2] as List<IbadahSchedule>;
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _addFromTemplate(IbadahTemplate t) async {
    try {
      await _repo.addItem({'templateId': t.id});
      await _load();
    } catch (_) {
      _snack('Gagal menambah butir.');
    }
  }

  Future<void> _addCustom() async {
    final ctrl = TextEditingController();
    final name = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Butir ibadah kustom'),
        content: TextField(
          controller: ctrl,
          autofocus: true,
          decoration: const InputDecoration(
            hintText: 'mis. Membaca Alkitab, Sedekah Jumat',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, ctrl.text.trim()),
            child: const Text('Tambah'),
          ),
        ],
      ),
    );
    if (name == null || name.isEmpty) return;
    try {
      await _repo.addItem({'customName': name, 'kind': 'PLUS'});
      await _load();
    } catch (_) {
      _snack('Gagal menambah butir.');
    }
  }

  Future<void> _addSchedule(IbadahItem item) async {
    TimeOfDay? time = await showTimePicker(context: context, initialTime: const TimeOfDay(hour: 5, minute: 0));
    if (time == null) return;
    final minutes = time.hour * 60 + time.minute;
    try {
      await _repo.addSchedule(item.id, {
        'kind': 'daily',
        'time': {'anchor': 'fixed', 'minutes': minutes},
      });
      // Sinkronkan pengingat lokal (IB-09) — dijadwalkan di perangkat.
      try {
        await getIt<IbadahReminderSync>().syncSafe();
      } catch (_) { /* pengingat bantuan, bukan syarat */ }
      if (mounted) _snack('Jadwal harian tercatat — pengingat berbunyi lokal di perangkat.');
      await _load();
    } catch (_) {
      _snack('Gagal menyimpan jadwal.');
    }
  }

  void _snack(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
  }

  @override
  Widget build(BuildContext context) {
    final religionTemplates = _religions.expand((r) => r.templates).toList();
    final unusedTemplates = religionTemplates.where((t) => !_items.any((i) => i.templateId == t.id)).toList();

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('Butir & Jadwal'),
        backgroundColor: Colors.white,
        foregroundColor: AppColors.textPrimary,
        elevation: 0,
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                const Text('Butir saya', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                const SizedBox(height: 8),
                if (_items.isEmpty)
                  const Padding(
                    padding: EdgeInsets.only(bottom: 8),
                    child: Text('Belum ada butir — tambahkan dari template di bawah atau buat kustom.',
                        style: TextStyle(fontSize: 12, color: Colors.grey)),
                  ),
                ..._items.map((item) {
                  final schedules = _schedules.where((s) => s.itemId == item.id).toList();
                  return Container(
                    margin: const EdgeInsets.only(bottom: 8),
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12)),
                    child: Column(
                      children: [
                        ListTile(
                          dense: true,
                          title: Text(item.name, style: const TextStyle(fontSize: 14)),
                          subtitle: Text(
                            '${item.kind == 'MINUS' ? 'pengurang' : item.kind == 'REPENT' ? 'taubat' : 'kebaikan'} · bobot ${item.weight}${item.target != null ? ' · target ${item.target}' : ''}',
                            style: const TextStyle(fontSize: 11),
                          ),
                          trailing: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              IconButton(
                                icon: const Icon(Icons.alarm_add_outlined, size: 20),
                                tooltip: 'Jadwalkan pengingat harian',
                                onPressed: () => _addSchedule(item),
                              ),
                              IconButton(
                                icon: const Icon(Icons.delete_outline, size: 20),
                                tooltip: 'Hapus butir',
                                onPressed: () async {
                                  final ok = await _confirm('Hapus butir «${item.name}»? Riwayat catatannya ikut terhapus.');
                                  if (ok) {
                                    await _repo.deleteItem(item.id);
                                    _load();
                                  }
                                },
                              ),
                            ],
                          ),
                        ),
                        if (schedules.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(left: 16, right: 16, bottom: 8),
                            child: Row(
                              children: [
                                Icon(Icons.schedule, size: 13, color: Colors.teal.shade400),
                                const SizedBox(width: 4),
                                Expanded(
                                  child: Text(
                                    schedules.map((s) => _describeRule(s.rule)).join(' · '),
                                    style: TextStyle(fontSize: 11, color: Colors.teal.shade700),
                                  ),
                                ),
                                ...schedules.map((s) => InkWell(
                                      onTap: () async {
                                        await _repo.deleteSchedule(s.id);
                                        try {
                                          await getIt<IbadahReminderSync>().syncSafe();
                                        } catch (_) {}
                                        _load();
                                      },
                                      child: const Padding(
                                        padding: EdgeInsets.all(4),
                                        child: Icon(Icons.close, size: 14, color: Colors.grey),
                                      ),
                                    )),
                              ],
                            ),
                          ),
                      ],
                    ),
                  );
                }),
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  onPressed: _addCustom,
                  icon: const Icon(Icons.add, size: 18),
                  label: const Text('Butir kustom'),
                ),
                const SizedBox(height: 20),
                const Text('Template ibadah', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                const SizedBox(height: 4),
                Text(
                  'Template masih draf menunggu peninjauan dewan agama (IB-10) — bobot seragam 1, silakan sesuaikan sendiri setelah ditambahkan.',
                  style: TextStyle(fontSize: 11, color: Colors.grey.shade600, height: 1.4),
                ),
                const SizedBox(height: 8),
                ...unusedTemplates.map((t) => Container(
                      margin: const EdgeInsets.only(bottom: 6),
                      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(10)),
                      child: ListTile(
                        dense: true,
                        title: Text(t.name, style: const TextStyle(fontSize: 13)),
                        subtitle: t.kind == 'MINUS' ? const Text('pengurang (muhasabah)', style: TextStyle(fontSize: 11)) : null,
                        trailing: IconButton(
                          icon: const Icon(Icons.add_circle_outline, color: AppColors.primary),
                          onPressed: () => _addFromTemplate(t),
                        ),
                      ),
                    )),
              ],
            ),
    );
  }

  Future<bool> _confirm(String msg) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        content: Text(msg),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Ya')),
        ],
      ),
    );
    return ok == true;
  }

  String _describeRule(Map<String, dynamic> rule) {
    final kind = rule['kind'];
    final time = rule['time'];
    String jam = '';
    if (time is Map) {
      if (time['anchor'] == 'fixed' && time['minutes'] is num) {
        final m = time['minutes'] as num;
        jam = ' ${(m ~/ 60).toString().padLeft(2, '0')}.${(m % 60).toString().padLeft(2, '0')}';
      } else if (time['anchor'] == 'prayer') {
        jam = ' mengikuti ${time['prayer']}';
      }
    }
    switch (kind) {
      case 'daily':
        return 'harian$jam';
      case 'weekly':
        return 'mingguan$jam';
      case 'lunarMonthly':
        return 'tiap tanggal ${rule['lunarDay']} lunar$jam';
      case 'lunarYearly':
        return 'tahunan lunar$jam';
      default:
        return 'terjadwal$jam';
    }
  }
}
