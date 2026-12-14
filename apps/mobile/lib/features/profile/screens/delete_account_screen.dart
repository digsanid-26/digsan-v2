import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/di/injection.dart';
import '../../../data/repositories/auth_repository.dart';
import '../../auth/bloc/auth_bloc.dart';
import '../../auth/bloc/auth_event.dart';

/// MA-04 — in-app account deletion (App Store 5.1.1(v), Google Play policy).
/// Mirrors the API rules in account-deletion.util.ts.
class DeleteAccountScreen extends StatefulWidget {
  const DeleteAccountScreen({super.key});

  static const confirmPhrase = 'HAPUS AKUN SAYA';

  @override
  State<DeleteAccountScreen> createState() => _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends State<DeleteAccountScreen> {
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _password.dispose();
    _confirm.dispose();
    super.dispose();
  }

  bool get _phraseOk => _confirm.text.trim().toUpperCase() == DeleteAccountScreen.confirmPhrase;

  Future<void> _submit() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await getIt<AuthRepository>().deleteAccount(password: _password.text, confirmText: _confirm.text);
      if (!mounted) return;
      context.read<AuthBloc>().add(AuthLogoutRequested());
      Navigator.of(context).popUntil((r) => r.isFirst);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Akun Anda telah dihapus.')),
      );
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Hapus Akun')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            const Icon(Icons.warning_amber_rounded, size: 48, color: AppColors.error),
            const SizedBox(height: 12),
            const Text(
              'Penghapusan akun bersifat permanen',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: AppColors.textPrimary),
            ),
            const SizedBox(height: 16),
            const _Point('Anda tidak bisa masuk lagi dengan akun ini, dan nama, email, nomor telepon, serta foto profil dihapus.'),
            const _Point('Profil Anda di silsilah keluarga tetap ada sebagai anggota keluarga tanpa akun, karena juga menjadi bagian dari pohon keluarga kerabat Anda.'),
            const _Point('Riwayat order Digsan Kerja tetap disimpan tanpa identitas Anda, sebagai catatan transaksi.'),
            const _Point('Order Kerja yang belum selesai harus diselesaikan atau dibatalkan dulu.'),
            const SizedBox(height: 20),
            TextField(
              controller: _password,
              obscureText: true,
              decoration: const InputDecoration(
                labelText: 'Password',
                helperText: 'Kosongkan bila akun Anda tidak memakai password.',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _confirm,
              onChanged: (_) => setState(() {}),
              textCapitalization: TextCapitalization.characters,
              decoration: const InputDecoration(
                labelText: 'Ketik ${DeleteAccountScreen.confirmPhrase}',
                border: OutlineInputBorder(),
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(_error!, style: const TextStyle(color: AppColors.error)),
            ],
            const SizedBox(height: 24),
            FilledButton(
              onPressed: _busy || !_phraseOk ? null : _submit,
              style: FilledButton.styleFrom(
                backgroundColor: AppColors.error,
                padding: const EdgeInsets.symmetric(vertical: 14),
              ),
              child: _busy
                  ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Text('Hapus akun saya secara permanen'),
            ),
          ],
        ),
      ),
    );
  }
}

class _Point extends StatelessWidget {
  final String text;
  const _Point(this.text);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('•  ', style: TextStyle(color: AppColors.textSecondary)),
          Expanded(child: Text(text, style: const TextStyle(color: AppColors.textSecondary, height: 1.4))),
        ],
      ),
    );
  }
}
