import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/di/injection.dart';
import '../../../data/models/market_model.dart';
import '../../../data/repositories/market_repository.dart';

/// MK-16 — Detail tawaran: foto, pemilik berlabel hubungan, ajukan kesepakatan.
class MarketListingDetailScreen extends StatefulWidget {
  final String listingId;
  const MarketListingDetailScreen({super.key, required this.listingId});

  @override
  State<MarketListingDetailScreen> createState() => _MarketListingDetailScreenState();
}

class _MarketListingDetailScreenState extends State<MarketListingDetailScreen> {
  final _repo = getIt<MarketRepository>();
  MarketListingModel? _l;
  bool _isOwner = false;
  bool _loading = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final res = await _repo.getListingRaw(widget.listingId);
      if (!mounted) return;
      setState(() {
        _l = MarketListingModel.fromJson(res);
        _isOwner = res['isOwner'] == true;
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _rp(num? n) => n == null ? '' : 'Rp ${n.toInt().toString().replaceAllMapped(RegExp(r'(\d)(?=(\d{3})+(?!\d))'), (m) => '${m[1]}.')}';

  Future<void> _request() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final dealId = await _repo.requestDeal(widget.listingId);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Pengajuan terkirim — pemilik akan menimbangnya.')),
      );
      context.pushReplacement('/market/kesepakatan/$dealId');
    } catch (e) {
      setState(() {
        _busy = false;
        _error = 'Pengajuan gagal — mungkin sudah ada pengajuan aktif, atau tawaran sudah ditutup.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = _l;
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('Tawaran'),
        backgroundColor: Colors.white,
        foregroundColor: AppColors.textPrimary,
        elevation: 0,
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : l == null
              ? const Center(child: Text('Tawaran tidak ditemukan.', style: TextStyle(color: Colors.grey)))
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    if (l.photos.isNotEmpty)
                      SizedBox(
                        height: 220,
                        child: PageView(
                          children: l.photos
                              .map((p) => ClipRRect(
                                    borderRadius: BorderRadius.circular(14),
                                    child: Image.network(MarketRepository.mediaUrl(p), fit: BoxFit.cover,
                                        errorBuilder: (context, error, stackTrace) => Container(color: Colors.grey[300], child: const Icon(Icons.broken_image_outlined))),
                                  ))
                              .toList(),
                        ),
                      ),
                    const SizedBox(height: 16),
                    Text(l.title, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 6),
                    Text(
                      '${l.mode}${l.price != null ? ' · ${_rp(l.price)}' : ''}${l.district != null ? ' · ${l.district}' : ''}',
                      style: TextStyle(color: Colors.grey[600]),
                    ),
                    if (l.description != null) ...[
                      const SizedBox(height: 12),
                      Text(l.description!, style: const TextStyle(height: 1.5)),
                    ],
                    const SizedBox(height: 16),
                    Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: AppColors.border),
                      ),
                      child: Row(
                        children: [
                          CircleAvatar(
                            backgroundColor: AppColors.primary.withValues(alpha: 0.1),
                            child: Icon(Icons.person_outline, color: AppColors.primary),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(l.ownerName ?? 'Pemilik', style: const TextStyle(fontWeight: FontWeight.w600)),
                                if (l.relationLabel != null)
                                  Text(l.relationLabel!, style: TextStyle(fontSize: 12, color: AppColors.primary)),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Nomor HP baru terbuka setelah kesepakatan disepakati — privasi dijaga, silaturahmi tetap jalan.',
                      style: TextStyle(fontSize: 11, color: Colors.grey[500]),
                    ),
                    const SizedBox(height: 20),
                    if (_error != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: Text(_error!, style: const TextStyle(color: Colors.redAccent, fontSize: 13)),
                      ),
                    if (!_isOwner && l.status == 'AKTIF')
                      SizedBox(
                        width: double.infinity,
                        child: FilledButton(
                          onPressed: _busy ? null : _request,
                          style: FilledButton.styleFrom(
                            backgroundColor: AppColors.primary,
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                          ),
                          child: _busy
                              ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                              : const Text('Ajukan kesepakatan'),
                        ),
                      ),
                    if (_isOwner)
                      Text('Ini tawaran Anda sendiri.', style: TextStyle(color: Colors.grey[500], fontSize: 13)),
                  ],
                ),
    );
  }
}
