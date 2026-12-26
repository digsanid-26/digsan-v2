import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/di/injection.dart';
import '../../../data/models/market_model.dart';
import '../../../data/repositories/market_repository.dart';

/// MK-16 — Beranda Market mobile: Jelajah / Tawaran Saya / Kesepakatan.
/// Bahasa keluarga: lingkaran kepercayaan nyata, bukan pasar anonim.
class MarketHomeScreen extends StatefulWidget {
  const MarketHomeScreen({super.key});

  @override
  State<MarketHomeScreen> createState() => _MarketHomeScreenState();
}

class _MarketHomeScreenState extends State<MarketHomeScreen> with SingleTickerProviderStateMixin {
  final _repo = getIt<MarketRepository>();
  late final TabController _tab = TabController(length: 3, vsync: this);
  final _searchCtrl = TextEditingController();
  String? _mode;

  List<MarketListingModel> _browse = [];
  List<MarketListingModel> _mine = [];
  List<MarketDealModel> _deals = [];
  bool _loading = true;

  static const _modes = ['JUAL', 'SEWA', 'PINJAM', 'BERI', 'TUKAR', 'CARI'];
  static const _modeLabel = {
    'JUAL': 'Jual', 'SEWA': 'Sewa', 'PINJAM': 'Pinjam',
    'BERI': 'Beri', 'TUKAR': 'Tukar', 'CARI': 'Cari',
  };

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _tab.dispose();
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final results = await Future.wait([
        _repo.search(text: _searchCtrl.text.trim(), mode: _mode),
        _repo.myListings(),
        _repo.myDeals(),
      ]);
      if (!mounted) return;
      setState(() {
        _browse = results[0] as List<MarketListingModel>;
        _mine = results[1] as List<MarketListingModel>;
        _deals = results[2] as List<MarketDealModel>;
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _rp(num? n) => n == null ? '' : 'Rp ${n.toInt().toString().replaceAllMapped(RegExp(r'(\d)(?=(\d{3})+(?!\d))'), (m) => '${m[1]}.')}';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('Digsan Market'),
        backgroundColor: Colors.white,
        foregroundColor: AppColors.textPrimary,
        elevation: 0,
        bottom: TabBar(
          controller: _tab,
          labelColor: AppColors.primary,
          tabs: const [
            Tab(text: 'Jelajah'),
            Tab(text: 'Tawaran Saya'),
            Tab(text: 'Kesepakatan'),
          ],
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () async {
          await context.push('/market/pasang');
          _load();
        },
        icon: const Icon(Icons.add_a_photo_outlined),
        label: const Text('Pasang'),
        backgroundColor: AppColors.primary,
        foregroundColor: Colors.white,
      ),
      body: TabBarView(
        controller: _tab,
        children: [
          _buildBrowse(),
          _buildMine(),
          _buildDeals(),
        ],
      ),
    );
  }

  Widget _buildBrowse() {
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          TextField(
            controller: _searchCtrl,
            onSubmitted: (_) => _load(),
            decoration: InputDecoration(
              hintText: 'Cari di lingkaran kepercayaan Anda…',
              prefixIcon: const Icon(Icons.search),
              filled: true,
              fillColor: Colors.white,
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
            ),
          ),
          const SizedBox(height: 10),
          SizedBox(
            height: 36,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: [
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: const Text('Semua'),
                    selected: _mode == null,
                    onSelected: (_) { setState(() => _mode = null); _load(); },
                  ),
                ),
                ..._modes.map((m) => Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(_modeLabel[m] ?? m),
                        selected: _mode == m,
                        onSelected: (_) { setState(() => _mode = _mode == m ? null : m); _load(); },
                      ),
                    )),
              ],
            ),
          ),
          const SizedBox(height: 12),
          if (_loading) const Center(child: Padding(padding: EdgeInsets.all(32), child: CircularProgressIndicator())),
          if (!_loading && _browse.isEmpty)
            const Padding(
              padding: EdgeInsets.all(32),
              child: Text(
                'Belum ada tawaran di lingkaran Anda.\nTawaran keluarga besar tidak terlihat orang luar — itulah bedanya pasar keluarga.',
                textAlign: TextAlign.center,
                style: TextStyle(color: Colors.grey),
              ),
            ),
          ..._browse.map((l) => _listingCard(l)),
        ],
      ),
    );
  }

  Widget _listingCard(MarketListingModel l) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: () async {
          await context.push('/market/tawaran/${l.id}');
          _load();
        },
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(10),
                child: l.photos.isNotEmpty
                    ? Image.network(MarketRepository.mediaUrl(l.photos.first), width: 64, height: 64, fit: BoxFit.cover,
                        errorBuilder: (context, error, stackTrace) => _photoPlaceholder())
                    : _photoPlaceholder(),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(l.title, maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w600)),
                    const SizedBox(height: 2),
                    Text(
                      '${_modeLabel[l.mode] ?? l.mode}${l.price != null ? ' · ${_rp(l.price)}' : ''}${l.district != null ? ' · ${l.district}' : ''}',
                      style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                    ),
                    if (l.relationLabel != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                          decoration: BoxDecoration(
                            color: AppColors.primary.withValues(alpha: 0.08),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(l.relationLabel!, style: TextStyle(fontSize: 11, color: AppColors.primary)),
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _photoPlaceholder() => Container(
        width: 64, height: 64,
        color: Colors.grey[200],
        child: const Icon(Icons.image_outlined, color: Colors.grey),
      );

  Widget _buildMine() {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_mine.isEmpty) {
      return const Center(
        child: Padding(
          padding: EdgeInsets.all(32),
          child: Text('Anda belum memasang tawaran.\nTekan «Pasang» — foto langsung dari kamera.', textAlign: TextAlign.center, style: TextStyle(color: Colors.grey)),
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: _mine.map((l) => _listingCard(l)).toList(),
      ),
    );
  }

  Widget _buildDeals() {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_deals.isEmpty) {
      return const Center(
        child: Padding(
          padding: EdgeInsets.all(32),
          child: Text('Belum ada kesepakatan.', textAlign: TextAlign.center, style: TextStyle(color: Colors.grey)),
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: _deals.map((deal) {
          return Card(
            margin: const EdgeInsets.only(bottom: 10),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            child: ListTile(
              title: Text(deal.listingTitle ?? 'Kesepakatan', maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text(
                '${deal.status}${deal.serialNo != null ? ' · ${deal.serialNo}' : ''}${deal.isOwner ? ' · tawaran Anda' : ''}',
                style: const TextStyle(fontSize: 12),
              ),
              trailing: const Icon(Icons.chevron_right),
              onTap: () async {
                await context.push('/market/kesepakatan/${deal.id}');
                _load();
              },
            ),
          );
        }).toList(),
      ),
    );
  }
}
