import 'dart:io';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/di/injection.dart';
import '../../../data/repositories/market_repository.dart';

/// MK-16 — Halaman kesepakatan mobile: aksi dua pihak, serah-terima dengan
/// foto kondisi. Pagar P4 dipegang: satu pihak tidak pernah menyelesaikan
/// apa pun sendirian — tertulis di layar.
class MarketDealDetailScreen extends StatefulWidget {
  final String dealId;
  const MarketDealDetailScreen({super.key, required this.dealId});

  @override
  State<MarketDealDetailScreen> createState() => _MarketDealDetailScreenState();
}

class _MarketDealDetailScreenState extends State<MarketDealDetailScreen> {
  final _repo = getIt<MarketRepository>();
  final _picker = ImagePicker();
  Map<String, dynamic>? _d;
  bool _loading = true;
  bool _busy = false;
  String? _error;
  final List<XFile> _hoPhotos = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await _repo.getDeal(widget.dealId);
      if (!mounted) return;
      setState(() {
        _d = d;
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _act(String action, String okMsg) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await _repo.dealAction(widget.dealId, action);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(okMsg)));
      }
      await _load();
    } catch (e) {
      setState(() => _error = _errText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _confirmHandover(String kind) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      List<String>? urls;
      if (_hoPhotos.isNotEmpty) {
        urls = await _repo.uploadHandoverPhotos(widget.dealId, _hoPhotos.map((x) => x.path).toList());
      }
      final res = await _repo.confirmHandover(widget.dealId, kind, photos: urls);
      _hoPhotos.clear();
      if (!mounted) return;
      final waiting = res['menungguPihakLain'] == true;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(waiting
            ? 'Konfirmasi Anda tercatat — menunggu pihak kedua. Dua mata untuk setiap serah-terima.'
            : 'Serah-terima selesai dikonfirmasi kedua pihak.'),
      ));
      await _load();
    } catch (e) {
      setState(() => _error = _errText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String _errText(Object e) {
    final s = e.toString();
    if (s.contains('Pembayaran belum dikonfirmasi')) {
      return 'Pembayaran belum dikonfirmasi penerima — selesaikan pencatatan pembayaran dulu di aplikasi web.';
    }
    return 'Aksi gagal — periksa status kesepakatan lalu coba lagi.';
  }

  Future<void> _addHoPhoto() async {
    if (_hoPhotos.length >= 3) return;
    final x = await _picker.pickImage(source: ImageSource.camera, maxWidth: 1600, imageQuality: 80);
    if (x != null && mounted) setState(() => _hoPhotos.add(x));
  }

  @override
  Widget build(BuildContext context) {
    final d = _d;
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('Kesepakatan'),
        backgroundColor: Colors.white,
        foregroundColor: AppColors.textPrimary,
        elevation: 0,
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : d == null
              ? const Center(child: Text('Kesepakatan tidak ditemukan.', style: TextStyle(color: Colors.grey)))
              : _buildBody(d),
    );
  }

  Widget _buildBody(Map<String, dynamic> d) {
    final status = d['status'] as String? ?? '';
    final myRole = d['myRole'] as String? ?? '';
    final listing = d['listing'] is Map ? d['listing'] as Map<String, dynamic> : const <String, dynamic>{};
    final other = d['otherParty'] is Map ? d['otherParty'] as Map<String, dynamic> : null;
    final handovers = (d['handovers'] as List?) ?? const [];

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(listing['title'] as String? ?? 'Kesepakatan',
                    style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
                const SizedBox(height: 6),
                Text('Status: $status${d['serialNo'] != null ? '\nBukti: ${d['serialNo']}' : ''}',
                    style: TextStyle(color: Colors.grey[700], height: 1.4)),
                if (d['agreedPrice'] != null)
                  Text('Nilai: Rp ${num.parse(d['agreedPrice'].toString()).toInt().toString().replaceAllMapped(RegExp(r'(\d)(?=(\d{3})+(?!\d))'), (m) => '${m[1]}.')}',
                      style: TextStyle(color: Colors.grey[700])),
                const Divider(height: 20),
                Row(
                  children: [
                    Icon(Icons.person_outline, size: 18, color: AppColors.primary),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        '${other?['name'] ?? 'Pihak lawan'}${d['relationLabel'] != null ? ' — ${d['relationLabel']}' : ''}${other?['phone'] != null ? '\n${other?['phone']}' : ''}',
                        style: const TextStyle(fontSize: 13, height: 1.4),
                      ),
                    ),
                  ],
                ),
                if (other?['phone'] == null)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text('Nomor HP terbuka setelah disepakati.',
                        style: TextStyle(fontSize: 11, color: Colors.grey[500])),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),

        // aksi sesuai status + peran
        if (status == 'DIAJUKAN' && myRole == 'owner')
          _actionRow([
            _btn('Setujui', Colors.teal, () => _act('accept', 'Kesepakatan disepakati — nomor bukti terbit.')),
            _btn('Tolak', Colors.redAccent, () => _act('reject', 'Pengajuan ditolak dengan hormat.'), filled: false),
          ]),
        if (status == 'DIAJUKAN' && myRole == 'requester')
          _infoBox('Pengajuan Anda sedang ditimbang pemilik. Anda dapat membatalkannya.'),
        if (['DIAJUKAN', 'DISEPAKATI'].contains(status))
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: _btn('Batalkan kesepakatan', Colors.grey, () => _act('cancel', 'Kesepakatan dibatalkan.'), filled: false),
          ),

        // serah-terima
        if (['DISEPAKATI', 'BERLANGSUNG'].contains(status)) ...[
          const SizedBox(height: 16),
          Text('Serah-terima', style: TextStyle(fontWeight: FontWeight.w600, color: Colors.grey[800])),
          const SizedBox(height: 6),
          Text(
            'Foto kondisi barang melindungi kedua pihak — terutama untuk sewa/pinjam.',
            style: TextStyle(fontSize: 11, color: Colors.grey[500]),
          ),
          const SizedBox(height: 8),
          SizedBox(
            height: 72,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: [
                ..._hoPhotos.map((x) => Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(10),
                        child: Image.file(File(x.path), width: 72, height: 72, fit: BoxFit.cover),
                      ),
                    )),
                if (_hoPhotos.length < 3)
                  GestureDetector(
                    onTap: _addHoPhoto,
                    child: Container(
                      width: 72, height: 72,
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: AppColors.border),
                      ),
                      child: const Icon(Icons.add_a_photo_outlined, color: Colors.grey),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 10),
          if (status == 'DISEPAKATI')
            _wideBtn('Konfirmasi serah barang', () => _confirmHandover('SERAH')),
          if (status == 'BERLANGSUNG')
            _wideBtn('Konfirmasi pengembalian', () => _confirmHandover('KEMBALI')),
        ],

        // riwayat serah-terima
        if (handovers.isNotEmpty) ...[
          const SizedBox(height: 16),
          Text('Catatan serah-terima', style: TextStyle(fontWeight: FontWeight.w600, color: Colors.grey[800])),
          const SizedBox(height: 6),
          ...handovers.map((h) {
            final m = h as Map<String, dynamic>;
            final byOwner = m['confirmedByOwnerAt'] != null;
            final byReq = m['confirmedByRequesterAt'] != null;
            final photos = (m['photos'] as List?) ?? const [];
            return Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: AppColors.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${m['kind'] == 'SERAH' ? 'Serah barang' : 'Pengembalian'} — pemilik ${byOwner ? '✓' : '…'} · penerima ${byReq ? '✓' : '…'}',
                      style: const TextStyle(fontSize: 13),
                    ),
                    if (photos.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: SizedBox(
                          height: 56,
                          child: ListView(
                            scrollDirection: Axis.horizontal,
                            children: photos
                                .map((p) => Padding(
                                      padding: const EdgeInsets.only(right: 6),
                                      child: ClipRRect(
                                        borderRadius: BorderRadius.circular(8),
                                        child: Image.network(MarketRepository.mediaUrl(p.toString()),
                                            width: 56, height: 56, fit: BoxFit.cover,
                                            errorBuilder: (context, error, stackTrace) => const SizedBox(width: 56, height: 56)),
                                      ),
                                    ))
                                .toList(),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            );
          }),
        ],

        const SizedBox(height: 12),
        Text(
          'Serah-terima selalu dua pihak — satu orang tidak pernah menyelesaikan apa pun sendirian. Uang tidak lewat Digsan; pembayaran dicatat, bukan dialirkan.',
          style: TextStyle(fontSize: 11, color: Colors.grey[500], height: 1.5),
        ),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Text(_error!, style: const TextStyle(color: Colors.redAccent, fontSize: 13)),
          ),
        if (_busy)
          const Padding(
            padding: EdgeInsets.only(top: 12),
            child: Center(child: CircularProgressIndicator()),
          ),
      ],
    );
  }

  Widget _actionRow(List<Widget> children) => Row(
        children: children.map((w) => Expanded(child: Padding(padding: const EdgeInsets.only(right: 8), child: w))).toList(),
      );

  Widget _btn(String label, Color color, VoidCallback onTap, {bool filled = true}) {
    return filled
        ? FilledButton(
            onPressed: _busy ? null : onTap,
            style: FilledButton.styleFrom(backgroundColor: color, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
            child: Text(label),
          )
        : OutlinedButton(
            onPressed: _busy ? null : onTap,
            style: OutlinedButton.styleFrom(foregroundColor: color, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
            child: Text(label),
          );
  }

  Widget _wideBtn(String label, VoidCallback onTap) => SizedBox(
        width: double.infinity,
        child: FilledButton.icon(
          onPressed: _busy ? null : onTap,
          icon: const Icon(Icons.handshake_outlined),
          label: Text(label),
          style: FilledButton.styleFrom(
            backgroundColor: AppColors.primary,
            padding: const EdgeInsets.symmetric(vertical: 12),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          ),
        ),
      );

  Widget _infoBox(String text) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: Colors.amber[50],
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: Colors.amber[200]!),
        ),
        child: Text(text, style: const TextStyle(fontSize: 13)),
      );
}
