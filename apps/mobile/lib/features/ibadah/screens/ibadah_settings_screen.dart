import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/di/injection.dart';
import '../../../data/models/ibadah_model.dart';
import '../../../data/repositories/ibadah_repository.dart';

/// Pengaturan ibadah + hak data pribadi (UU PDP): ekspor dan hapus total.
/// Hapus total adalah penghilangan permanen — bukan soft delete — dan layar
/// ini mengatakannya dengan jelas, bukan dengan bahasa yang menenangkan palsu.
class IbadahSettingsScreen extends StatefulWidget {
  const IbadahSettingsScreen({super.key});

  @override
  State<IbadahSettingsScreen> createState() => _IbadahSettingsScreenState();
}

class _IbadahSettingsScreenState extends State<IbadahSettingsScreen> {
  final _repo = getIt<IbadahRepository>();
  IbadahSettings? _settings;
  List<IbadahReligion> _religions = [];
  bool _loading = true;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final results = await Future.wait([_repo.getSettings(), _repo.getReligions()]);
      if (!mounted) return;
      setState(() {
        _settings = results[0] as IbadahSettings;
        _religions = results[1] as List<IbadahReligion>;
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _save(Map<String, dynamic> patch) async {
    setState(() => _busy = true);
    try {
      await _repo.putSettings(patch);
      await _load();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Gagal menyimpan — coba lagi.')));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _export() async {
    try {
      final data = await _repo.exportData();
      final json = const JsonEncoder.withIndent('  ').convert(data);
      await Clipboard.setData(ClipboardData(text: json));
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content: Text('Ekspor tersalin ke clipboard — tempelkan di tempat aman milik Anda sendiri.'),
        ));
      }
      return;
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Gagal mengekspor — coba lagi.')));
      }
    }
  }

  Future<void> _eraseAll() async {
    final first = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Hapus TOTAL data ibadah?'),
        content: const Text(
          'Seluruh catatan, butir, jadwal, dan pengaturan ibadah Anda akan dihapus PERMANEN dari server — bukan soft delete, tidak dapat dikembalikan oleh siapa pun, termasuk kami.\n\nLanjutkan?',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Ya, lanjut'),
          ),
        ],
      ),
    );
    if (first != true) return;
    if (!mounted) return;
    final ctrl = TextEditingController();
    final second = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Konfirmasi terakhir'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('Ketik HAPUS untuk memastikan keputusan ini sungguh kehendak Anda.'),
            const SizedBox(height: 8),
            TextField(controller: ctrl, decoration: const InputDecoration(border: OutlineInputBorder())),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(ctx, ctrl.text.trim().toUpperCase() == 'HAPUS'),
            child: const Text('Hapus permanen'),
          ),
        ],
      ),
    );
    if (second != true) return;
    try {
      await _repo.eraseAll();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Seluruh data ibadah telah dihapus permanen.')),
      );
      Navigator.of(context).pop();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Gagal menghapus — coba lagi.')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = _settings;
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('Pengaturan Ibadah'),
        backgroundColor: Colors.white,
        foregroundColor: AppColors.textPrimary,
        elevation: 0,
      ),
      body: _loading || s == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                // Agama
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Agama', style: TextStyle(fontWeight: FontWeight.bold)),
                      const SizedBox(height: 4),
                      const Text('Terpisah dari data profil — tidak pernah tampil publik.',
                          style: TextStyle(fontSize: 11, color: Colors.grey)),
                      const SizedBox(height: 8),
                      DropdownButtonFormField<String>(
                        initialValue: s.religionKey,
                        decoration: const InputDecoration(border: OutlineInputBorder(), isDense: true),
                        items: _religions
                            .map((r) => DropdownMenuItem(value: r.key, child: Text(r.name)))
                            .toList(),
                        onChanged: _busy ? null : (v) => v != null ? _save({'religionKey': v}) : null,
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),

                // Pengurang
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: const Text('Butir pengurang (muhasabah)', style: TextStyle(fontSize: 14)),
                        subtitle: const Text(
                          'Mencatat keliru/dosa untuk muhasabah sendiri. Tidak ada notifikasi tentang dosa — ini ruang Anda sendiri.',
                          style: TextStyle(fontSize: 11),
                        ),
                        value: s.minusEnabled,
                        onChanged: _busy ? null : (v) => _save({'minusEnabled': v}),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),

                // Jam tenang
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Jam tenang', style: TextStyle(fontWeight: FontWeight.bold)),
                      const SizedBox(height: 4),
                      const Text('Pengingat di dalam rentang ini digeser ke akhir jam tenang.',
                          style: TextStyle(fontSize: 11, color: Colors.grey)),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: () async {
                                final t = await showTimePicker(context: context, initialTime: const TimeOfDay(hour: 21, minute: 0));
                                if (t != null) {
                                  _save({'quietStart': '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}'});
                                }
                              },
                              child: Text('Mulai ${s.quietStart ?? '--:--'}'),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: OutlinedButton(
                              onPressed: () async {
                                final t = await showTimePicker(context: context, initialTime: const TimeOfDay(hour: 4, minute: 0));
                                if (t != null) {
                                  _save({'quietEnd': '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}'});
                                }
                              },
                              child: Text('Selesai ${s.quietEnd ?? '--:--'}'),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),

                // Hak data pribadi
                const Text('Data Anda', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  onPressed: _export,
                  icon: const Icon(Icons.download_outlined, size: 18),
                  label: const Text('Ekspor seluruh data ibadah (JSON)'),
                ),
                const SizedBox(height: 8),
                OutlinedButton.icon(
                  onPressed: _eraseAll,
                  icon: const Icon(Icons.delete_forever_outlined, size: 18, color: Colors.red),
                  label: const Text('Hapus TOTAL data ibadah', style: TextStyle(color: Colors.red)),
                  style: OutlinedButton.styleFrom(side: const BorderSide(color: Colors.redAccent)),
                ),
                const SizedBox(height: 12),
                Text(
                  'Ekspor dan penghapusan adalah hak Anda menurut UU Perlindungan Data Pribadi. '
                  'Penghapusan bersifat permanen — baris hilang dari server, bukan disembunyikan.',
                  style: TextStyle(fontSize: 11, color: Colors.grey.shade600, height: 1.4),
                ),
              ],
            ),
    );
  }
}
