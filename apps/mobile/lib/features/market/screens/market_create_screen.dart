import 'dart:io';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/constants/app_colors.dart';
import '../../../core/di/injection.dart';
import '../../../data/models/market_model.dart';
import '../../../data/repositories/market_repository.dart';

/// MK-16 — Pasang tawaran dengan kamera. Tiga langkah seperti web, tetapi
/// ringkas satu halaman: Apa? → Mau diapakan? → Untuk siapa?
class MarketCreateScreen extends StatefulWidget {
  const MarketCreateScreen({super.key});

  @override
  State<MarketCreateScreen> createState() => _MarketCreateScreenState();
}

class _MarketCreateScreenState extends State<MarketCreateScreen> {
  final _repo = getIt<MarketRepository>();
  final _picker = ImagePicker();
  final _title = TextEditingController();
  final _desc = TextEditingController();
  final _price = TextEditingController();
  final _district = TextEditingController();

  String _mode = 'JUAL';
  String _circle = 'BESAR';
  String? _categoryId;
  List<MarketCategoryModel> _cats = [];
  final List<XFile> _photos = [];
  bool _busy = false;
  String? _error;

  bool get _needsPrice => _mode == 'JUAL' || _mode == 'SEWA';

  @override
  void initState() {
    super.initState();
    _repo.getCategories().then((c) {
      if (mounted) setState(() => _cats = c.where((x) => !x.forbidden).toList());
    }).catchError((_) {});
  }

  @override
  void dispose() {
    _title.dispose();
    _desc.dispose();
    _price.dispose();
    _district.dispose();
    super.dispose();
  }

  Future<void> _addPhoto(ImageSource source) async {
    if (_photos.length >= 4) return;
    final x = await _picker.pickImage(source: source, maxWidth: 1600, imageQuality: 80);
    if (x != null && mounted) setState(() => _photos.add(x));
  }

  Future<void> _submit() async {
    final title = _title.text.trim();
    if (title.length < 4) {
      setState(() => _error = 'Judul terlalu pendek — sebutkan barangnya dengan jelas.');
      return;
    }
    if (_needsPrice && (double.tryParse(_price.text.replaceAll('.', '')) ?? 0) <= 0) {
      setState(() => _error = 'Harga wajib untuk mode ini — isi yang wajar.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final id = await _repo.createListing({
        'mode': _mode,
        'title': title,
        if (_desc.text.trim().isNotEmpty) 'description': _desc.text.trim(),
        if (_needsPrice) 'price': double.parse(_price.text.replaceAll('.', '')),
        if (_categoryId != null) 'categoryId': _categoryId,
        'circle': _circle,
        if (_district.text.trim().isNotEmpty) 'district': _district.text.trim(),
      });
      if (_photos.isNotEmpty) {
        await _repo.uploadListingPhotos(id, _photos.map((x) => x.path).toList());
      }
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      setState(() {
        _busy = false;
        _error = 'Gagal memasang tawaran. Periksa isian dan coba lagi.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('Pasang Tawaran'),
        backgroundColor: Colors.white,
        foregroundColor: AppColors.textPrimary,
        elevation: 0,
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          // foto — kamera dulu, ini pasar barang nyata
          SizedBox(
            height: 96,
            child: ListView(
              scrollDirection: Axis.horizontal,
              children: [
                ..._photos.map((x) => Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: Stack(
                        children: [
                          ClipRRect(
                            borderRadius: BorderRadius.circular(12),
                            child: Image.file(File(x.path), width: 96, height: 96, fit: BoxFit.cover),
                          ),
                          Positioned(
                            top: 2, right: 2,
                            child: GestureDetector(
                              onTap: () => setState(() => _photos.remove(x)),
                              child: const CircleAvatar(radius: 11, backgroundColor: Colors.black54, child: Icon(Icons.close, size: 14, color: Colors.white)),
                            ),
                          ),
                        ],
                      ),
                    )),
                if (_photos.length < 4) ...[
                  _photoButton(Icons.photo_camera, 'Kamera', () => _addPhoto(ImageSource.camera)),
                  const SizedBox(width: 8),
                  _photoButton(Icons.photo_library, 'Galeri', () => _addPhoto(ImageSource.gallery)),
                ],
              ],
            ),
          ),
          const SizedBox(height: 6),
          Text('Foto diperiksa ulang server — lokasi kamera (EXIF) tidak ikut tersimpan.',
              style: TextStyle(fontSize: 11, color: Colors.grey[500])),
          const SizedBox(height: 16),

          DropdownButtonFormField<String>(
            initialValue: _mode,
            decoration: _deco('Mau diapakan?'),
            items: const [
              DropdownMenuItem(value: 'JUAL', child: Text('Jual — berpindah tangan berharga')),
              DropdownMenuItem(value: 'SEWA', child: Text('Sewa — dipakai sementara berharga')),
              DropdownMenuItem(value: 'PINJAM', child: Text('Pinjam — dipakai sementara, gratis')),
              DropdownMenuItem(value: 'BERI', child: Text('Beri — menghibahkan, gratis')),
              DropdownMenuItem(value: 'TUKAR', child: Text('Tukar — barter dengan tawaran lain')),
              DropdownMenuItem(value: 'CARI', child: Text('Cari — saya yang membutuhkan')),
            ],
            onChanged: (v) => setState(() => _mode = v ?? 'JUAL'),
          ),
          const SizedBox(height: 12),
          TextField(controller: _title, decoration: _deco('Apa barangnya?'), maxLength: 80),
          TextField(controller: _desc, decoration: _deco('Ceritakan kondisinya (opsional)'), maxLines: 3),
          if (_needsPrice)
            TextField(
              controller: _price,
              decoration: _deco(_mode == 'JUAL' ? 'Harga (Rp)' : 'Harga sewa per hari (Rp)'),
              keyboardType: TextInputType.number,
            ),
          const SizedBox(height: 4),
          if (_cats.isNotEmpty)
            DropdownButtonFormField<String?>(
              initialValue: _categoryId,
              decoration: _deco('Kategori (opsional)'),
              items: [
                const DropdownMenuItem<String?>(value: null, child: Text('Tanpa kategori')),
                ..._cats.map((c) => DropdownMenuItem<String?>(value: c.id, child: Text(c.name))),
              ],
              onChanged: (v) => setState(() => _categoryId = v),
            ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            initialValue: _circle,
            decoration: _deco('Untuk siapa? (lingkaran)'),
            items: const [
              DropdownMenuItem(value: 'INTI', child: Text('Keluarga inti saja')),
              DropdownMenuItem(value: 'BESAR', child: Text('Keluarga besar')),
              DropdownMenuItem(value: 'VERIFIED', child: Text('Anggota terverifikasi')),
              DropdownMenuItem(value: 'PUBLIK', child: Text('Terbuka — semua anggota')),
            ],
            onChanged: (v) => setState(() => _circle = v ?? 'BESAR'),
          ),
          if (_circle == 'PUBLIK' || _circle == 'VERIFIED')
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                'Lingkaran terbuka memerlukan identitas terverifikasi — tanggung jawab lebih besar.',
                style: TextStyle(fontSize: 11, color: Colors.orange[800]),
              ),
            ),
          const SizedBox(height: 12),
          TextField(controller: _district, decoration: _deco('Kecamatan (opsional, untuk logistik)')),
          const SizedBox(height: 8),
          Text(
            'Uang tidak lewat Digsan — kesepakatan dicatat, pembayaran langsung antar pihak.',
            style: TextStyle(fontSize: 11, color: Colors.grey[500]),
          ),
          const SizedBox(height: 16),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(_error!, style: const TextStyle(color: Colors.redAccent, fontSize: 13)),
            ),
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: _busy ? null : _submit,
              style: FilledButton.styleFrom(
                backgroundColor: AppColors.primary,
                padding: const EdgeInsets.symmetric(vertical: 14),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              ),
              child: _busy
                  ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Text('Pasang tawaran'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _photoButton(IconData icon, String label, VoidCallback onTap) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 96, height: 96,
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.border),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, color: AppColors.primary),
            const SizedBox(height: 4),
            Text(label, style: const TextStyle(fontSize: 11)),
          ],
        ),
      ),
    );
  }

  InputDecoration _deco(String label) => InputDecoration(
        labelText: label,
        filled: true,
        fillColor: Colors.white,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
      );
}
