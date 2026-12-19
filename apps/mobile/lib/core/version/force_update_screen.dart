import 'dart:io';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../constants/app_colors.dart';
import 'version_service.dart';
import 'version_check.dart';

/// MA-08 — layar pembaruan. Mode forced memblokir seluruh aplikasi (tanpa
/// tombol tutup); mode soft adalah pengingat yang bisa dilewati.
class ForceUpdateScreen extends StatelessWidget {
  const ForceUpdateScreen({super.key, required this.status, this.onDismiss});

  final VersionStatus status;

  /// Hanya ada pada mode soft — forced tidak dapat ditutup.
  final VoidCallback? onDismiss;

  bool get _forced => status.decision == UpdateDecision.forced;

  Future<void> _openStore() async {
    final url = Platform.isAndroid ? status.storeUrlAndroid : status.storeUrlIos;
    if (url.isEmpty) return;
    final uri = Uri.parse(url);
    if (await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    }
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: !_forced,
      child: Scaffold(
        backgroundColor: AppColors.background,
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(28),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Icon(Icons.system_update_alt, size: 72, color: AppColors.primary),
                const SizedBox(height: 24),
                Text(
                  _forced ? 'Perbarui Aplikasi Digsan' : 'Versi Baru Tersedia',
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: AppColors.textPrimary),
                ),
                const SizedBox(height: 12),
                Text(
                  _forced
                      ? 'Versi aplikasi Anda (${status.current}) sudah tidak didukung. Perbarui untuk melanjutkan — data Anda aman tersimpan.'
                      : 'Ada versi terbaru dengan perbaikan dan fitur baru. Anda bisa memperbarui nanti.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 14, color: AppColors.textSecondary, height: 1.5),
                ),
                const SizedBox(height: 32),
                ElevatedButton(
                  onPressed: _openStore,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppColors.primary,
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: const Text('Perbarui Sekarang', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                ),
                if (!_forced && onDismiss != null) ...[
                  const SizedBox(height: 8),
                  TextButton(onPressed: onDismiss, child: const Text('Nanti saja')),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
