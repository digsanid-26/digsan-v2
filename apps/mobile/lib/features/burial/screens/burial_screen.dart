import 'dart:async';
import 'dart:io';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';
import 'package:latlong2/latlong.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/constants/api_constants.dart';
import '../../../core/di/injection.dart';
import '../../../core/constants/app_colors.dart';
import '../../../data/models/burial_model.dart';
import '../../../data/repositories/burial_repository.dart';

/// PS-10/11 — layar Persemayaman mobile untuk orang wafat.
/// Melihat data makam (setara web), mencatat titik GPS di lokasi,
/// memotret makam dengan kamera, berbagi tautan/QR, membuka navigasi.
///
/// Penegasan yang sengaja tertulis di layar: data ini untuk ziarah dan
/// kenangan keluarga — bukan publik luas kecuali keluarga memilihnya.
class BurialScreen extends StatefulWidget {
  final String personId;
  final String personName;

  const BurialScreen({super.key, required this.personId, required this.personName});

  @override
  State<BurialScreen> createState() => _BurialScreenState();
}

class _BurialScreenState extends State<BurialScreen> {
  final _repo = getIt<BurialRepository>();
  final _picker = ImagePicker();

  BurialEditorData? _data;
  String? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await _repo.getBurial(widget.personId);
      if (mounted) setState(() { _data = d; _error = null; });
    } catch (e) {
      if (mounted) setState(() => _error = 'Gagal memuat data persemayaman');
    }
  }

  void _flash(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg), behavior: SnackBarBehavior.floating));
  }

  String _media(String path) {
    if (path.startsWith('http')) return path;
    return '${ApiConstants.wsUrl}$path';
  }

  Future<void> _addPhoto() async {
    final x = await _picker.pickImage(source: ImageSource.camera, maxWidth: 1600, imageQuality: 80);
    if (x == null) return;
    setState(() => _busy = true);
    try {
      await _repo.uploadPhoto(widget.personId, x.path);
      _flash('Foto makam tersimpan');
      await _load();
    } catch (_) {
      _flash('Gagal mengunggah foto');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _shareLink(String code) async {
    await SharePlus.instance.share(ShareParams(text: '${widget.personName} — halaman ziarah: ${BurialRepository.memorialUrl(code)}'));
  }

  Future<void> _shareQrPng() async {
    setState(() => _busy = true);
    try {
      final bytes = await _repo.downloadQrPng(widget.personId);
      final dir = await getTemporaryDirectory();
      final f = File('${dir.path}/qr-makam.png');
      await f.writeAsBytes(bytes, flush: true);
      await SharePlus.instance.share(ShareParams(files: [XFile(f.path)], text: 'QR makam ${widget.personName}'));
    } catch (_) {
      _flash('Gagal membagikan QR');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _activateCode() async {
    setState(() => _busy = true);
    try {
      await _repo.activateCode(widget.personId);
      _flash('Kode QR aktif — bagikan tautannya atau unduh QR untuk dicetak');
      await _load();
    } catch (_) {
      _flash('Gagal mengaktifkan kode QR');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openNavigation(double lat, double lng) async {
    final uri = Uri.parse('https://www.google.com/maps/dir/?api=1&destination=$lat,$lng');
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  Future<void> _openRecord() async {
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => BurialRecordScreen(personId: widget.personId, personName: widget.personName, existing: _data!.burial)),
    );
    if (saved == true) {
      _flash('Tersimpan');
      await _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('Persemayaman — ${widget.personName}')),
      body: _data == null
          ? Center(child: _error != null ? Text(_error!, style: const TextStyle(color: AppColors.textSecondary)) : const CircularProgressIndicator())
          : _buildBody(),
    );
  }

  Widget _buildBody() {
    final d = _data!;
    final burial = d.burial;
    final canWrite = d.permission.edit == 'DIRECT';
    final canPropose = d.permission.edit == 'PROPOSAL';

    if (burial == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.location_on_outlined, size: 56, color: AppColors.textHint),
              const SizedBox(height: 12),
              const Text('Peristirahatan terakhir belum dicatat', textAlign: TextAlign.center),
              const SizedBox(height: 4),
              Text(
                'Catat paling akurat saat berada di lokasi makam.',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12, color: AppColors.textSecondary),
              ),
              const SizedBox(height: 20),
              if (canWrite || canPropose)
                FilledButton.icon(
                  onPressed: _busy ? null : _openRecord,
                  icon: const Icon(Icons.add_location_alt_outlined),
                  label: Text(canPropose ? 'Usulkan data makam' : 'Catat makam di sini'),
                )
              else
                Text(d.permission.editReason, textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: AppColors.textHint)),
            ],
          ),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
        children: [
          // ─── identitas makam ───
          if (burial.cemeteryName != null || burial.plotLabel.isNotEmpty || burial.region != null)
            _card(
              icon: Icons.place_outlined,
              title: 'Peristirahatan terakhir',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (burial.cemeteryName != null) Text(burial.cemeteryName!, style: const TextStyle(fontWeight: FontWeight.w600)),
                  if (burial.plotLabel.isNotEmpty) Text(burial.plotLabel, style: TextStyle(fontSize: 13, color: AppColors.textSecondary)),
                  if (burial.region != null) Text(burial.region!, style: TextStyle(fontSize: 13, color: AppColors.textSecondary)),
                ],
              ),
            ),

          // ─── lokasi + navigasi ───
          if (burial.hasLocation) ...[
            const SizedBox(height: 12),
            _card(
              icon: Icons.map_outlined,
              title: 'Lokasi makam',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: SizedBox(
                      height: 160,
                      child: FlutterMap(
                        options: MapOptions(
                          initialCenter: LatLng(burial.latitude!, burial.longitude!),
                          initialZoom: 17,
                          interactionOptions: const InteractionOptions(flags: InteractiveFlag.none),
                        ),
                        children: [
                          TileLayer(
                            urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                            userAgentPackageName: 'id.digsan.app',
                          ),
                          MarkerLayer(markers: [
                            Marker(
                              point: LatLng(burial.latitude!, burial.longitude!),
                              width: 36, height: 36,
                              child: const Icon(Icons.location_on, color: Colors.red, size: 36),
                            ),
                          ]),
                        ],
                      ),
                    ),
                  ),
                  if (burial.directions != null && burial.directions!.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Text(burial.directions!, style: TextStyle(fontSize: 12, color: AppColors.textSecondary)),
                    ),
                  const SizedBox(height: 8),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: () => _openNavigation(burial.latitude!, burial.longitude!),
                      icon: const Icon(Icons.directions_outlined),
                      label: const Text('Arahkan ke makam'),
                    ),
                  ),
                ],
              ),
            ),
          ] else if (burial.locationHidden)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text('Lokasi persis dijaga keluarga — hubungi kerabat untuk menemani ziarah.',
                  style: TextStyle(fontSize: 12, fontStyle: FontStyle.italic, color: AppColors.textHint)),
            ),

          // ─── epitaf ───
          if (burial.epitaph != null && burial.epitaph!.isNotEmpty) ...[
            const SizedBox(height: 12),
            _card(
              icon: Icons.format_quote,
              title: 'Kenangan',
              child: Text('“${burial.epitaph!}”', style: const TextStyle(fontStyle: FontStyle.italic, height: 1.4)),
            ),
          ],

          // ─── foto ───
          const SizedBox(height: 12),
          _card(
            icon: Icons.photo_camera_outlined,
            title: 'Foto makam (${burial.photos.length}/10)',
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (burial.photos.isNotEmpty)
                  SizedBox(
                    height: 96,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      itemCount: burial.photos.length,
                      separatorBuilder: (_, _) => const SizedBox(width: 8),
                      itemBuilder: (_, i) {
                        final p = burial.photos[i];
                        return ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: CachedNetworkImage(
                            imageUrl: _media(p.url),
                            width: 96, height: 96, fit: BoxFit.cover,
                            placeholder: (_, _) => Container(width: 96, height: 96, color: Colors.black12),
                            errorWidget: (_, _, _) => Container(width: 96, height: 96, color: Colors.black12, child: const Icon(Icons.broken_image_outlined)),
                          ),
                        );
                      },
                    ),
                  ),
                if (canWrite && burial.photos.length < 10) ...[
                  if (burial.photos.isNotEmpty) const SizedBox(height: 8),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: _busy ? null : _addPhoto,
                      icon: const Icon(Icons.photo_camera_outlined),
                      label: const Text('Foto dari kamera (data lokasi kamera dibuang server)'),
                    ),
                  ),
                ],
              ],
            ),
          ),

          // ─── QR & berbagi ───
          const SizedBox(height: 12),
          _card(
            icon: Icons.qr_code,
            title: 'QR nisan',
            child: burial.publicCode != null
                ? Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(burial.publicCode!, style: const TextStyle(fontFamily: 'monospace', fontSize: 16, letterSpacing: 2, fontWeight: FontWeight.w600)),
                      Text('digsan.id/m/${burial.publicCode}', style: TextStyle(fontSize: 12, color: AppColors.textSecondary)),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () => _shareLink(burial.publicCode!),
                              icon: const Icon(Icons.share_outlined, size: 18),
                              label: const Text('Bagikan tautan'),
                            ),
                          ),
                          const SizedBox(width: 8),
                          if (d.permission.qr == 'DIRECT')
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: _busy ? null : _shareQrPng,
                                icon: const Icon(Icons.qr_code_2, size: 18),
                                label: const Text('Bagikan QR'),
                              ),
                            ),
                        ],
                      ),
                    ],
                  )
                : Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('QR di nisan selalu membuka halaman terkini — bukan salinan cetak.',
                          style: TextStyle(fontSize: 12, color: AppColors.textSecondary, height: 1.35)),
                      const SizedBox(height: 8),
                      if (d.permission.qr == 'DIRECT')
                        SizedBox(
                          width: double.infinity,
                          child: FilledButton.tonalIcon(
                            onPressed: _busy ? null : _activateCode,
                            icon: const Icon(Icons.qr_code),
                            label: const Text('Aktifkan kode QR'),
                          ),
                        )
                      else
                        Text(d.permission.qrReason, style: TextStyle(fontSize: 12, color: AppColors.textHint)),
                    ],
                  ),
          ),

          // ─── catat/perbarui di lokasi ───
          if (canWrite || canPropose) ...[
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                onPressed: _busy ? null : _openRecord,
                icon: const Icon(Icons.edit_location_alt_outlined),
                label: Text(burial.hasLocation ? 'Perbarui data / titik makam' : 'Catat titik makam di sini'),
              ),
            ),
          ],
          if (canPropose)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text('Perubahan Anda terkirim sebagai usulan — menunggu persetujuan pengelola.',
                  textAlign: TextAlign.center, style: TextStyle(fontSize: 11, color: AppColors.textHint)),
            ),
        ],
      ),
    );
  }

  Widget _card({required IconData icon, required String title, required Widget child}) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Theme.of(context).cardColor,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: Colors.black12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Icon(icon, size: 16, color: AppColors.textSecondary),
            const SizedBox(width: 6),
            Text(title, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
          ]),
          const SizedBox(height: 8),
          child,
        ],
      ),
    );
  }
}

/// PS-10 — «Catat makam di sini»: GPS sampai akurat (target < 15 m),
/// pin dapat digeser manual di peta, foto langsung dari kamera,
/// lalu simpan ke endpoint yang sama dengan web.
class BurialRecordScreen extends StatefulWidget {
  final String personId;
  final String personName;
  final BurialModel? existing;

  const BurialRecordScreen({super.key, required this.personId, required this.personName, this.existing});

  @override
  State<BurialRecordScreen> createState() => _BurialRecordScreenState();
}

class _BurialRecordScreenState extends State<BurialRecordScreen> {
  final _repo = getIt<BurialRepository>();
  final _picker = ImagePicker();
  final _mapController = MapController();

  Position? _best; // pembacaan GPS terbaik sejauh ini
  LatLng? _pin; // titik final — selalu pusat peta
  bool _userMovedMap = false; // begitu pengguna menggeser peta, GPS berhenti memindahkan kamera
  StreamSubscription<Position>? _sub;
  String _gpsStatus = 'Meminta izin lokasi…';
  bool _busy = false;
  XFile? _photo;

  final _cemetery = TextEditingController();
  final _block = TextEditingController();
  final _row = TextEditingController();
  final _plot = TextEditingController();
  final _directions = TextEditingController();

  @override
  void initState() {
    super.initState();
    final e = widget.existing;
    if (e != null) {
      _cemetery.text = e.cemeteryName ?? '';
      _block.text = e.block ?? '';
      _row.text = e.plotRow ?? '';
      _plot.text = e.plotNumber ?? '';
      _directions.text = e.directions ?? '';
      if (e.hasLocation) _pin = LatLng(e.latitude!, e.longitude!);
    }
    _startGps();
  }

  @override
  void dispose() {
    _sub?.cancel();
    _cemetery.dispose();
    _block.dispose();
    _row.dispose();
    _plot.dispose();
    _directions.dispose();
    super.dispose();
  }

  Future<void> _startGps() async {
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        setState(() => _gpsStatus = 'Izin lokasi ditolak — geser pin di peta secara manual');
        return;
      }
      setState(() => _gpsStatus = 'Mencari sinyal GPS…');
      const settings = LocationSettings(accuracy: LocationAccuracy.best, distanceFilter: 0);
      _sub = Geolocator.getPositionStream(locationSettings: settings).listen((pos) {
        if (!mounted) return;
        setState(() {
          if (_best == null || pos.accuracy < _best!.accuracy) {
            _best = pos;
            // GPS memindahkan kamera hanya selama pengguna belum menggeser peta sendiri
            if (!_userMovedMap) {
              try {
                _mapController.move(LatLng(pos.latitude, pos.longitude), 18);
              } catch (_) {}
            }
          }
          _gpsStatus = pos.accuracy <= 15
              ? 'Akurat — ±${pos.accuracy.toStringAsFixed(0)} m'
              : 'Mempertajam… ±${pos.accuracy.toStringAsFixed(0)} m (target < 15 m)';
        });
        if (pos.accuracy <= 15) _sub?.cancel(); // target tercapai — hemat baterai
      }, onError: (_) {
        if (mounted) setState(() => _gpsStatus = 'GPS tidak tersedia — geser pin manual');
      });
      // batas waktu 30 detik: setelah itu pengguna menerima manual
      Timer(const Duration(seconds: 30), () {
        _sub?.cancel();
        if (mounted && (_best == null || _best!.accuracy > 15)) {
          setState(() => _gpsStatus = _best != null
              ? 'Akurasi terbaik ±${_best!.accuracy.toStringAsFixed(0)} m — periksa pin lalu simpan'
              : 'GPS lemah — geser pin di peta secara manual');
        }
      });
    } catch (_) {
      if (mounted) setState(() => _gpsStatus = 'GPS tidak tersedia — geser pin manual');
    }
  }

  Future<void> _takePhoto() async {
    final x = await _picker.pickImage(source: ImageSource.camera, maxWidth: 1600, imageQuality: 80);
    if (x != null) setState(() => _photo = x);
  }

  Future<void> _save() async {
    if (_pin == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Tentukan titik makam dulu — tunggu GPS atau geser peta')));
      return;
    }
    setState(() => _busy = true);
    try {
      final payload = <String, dynamic>{
        'latitude': double.parse(_pin!.latitude.toStringAsFixed(6)),
        'longitude': double.parse(_pin!.longitude.toStringAsFixed(6)),
        if (_best != null) 'accuracyM': _best!.accuracy.round(),
      };
      if (_cemetery.text.trim().isNotEmpty) payload['cemeteryName'] = _cemetery.text.trim();
      if (_block.text.trim().isNotEmpty) payload['block'] = _block.text.trim();
      if (_row.text.trim().isNotEmpty) payload['plotRow'] = _row.text.trim();
      if (_plot.text.trim().isNotEmpty) payload['plotNumber'] = _plot.text.trim();
      if (_directions.text.trim().isNotEmpty) payload['directions'] = _directions.text.trim();
      if (widget.existing != null) payload['version'] = widget.existing!.version;

      final direct = await _repo.putBurial(widget.personId, payload);
      if (_photo != null) {
        try {
          await _repo.uploadPhoto(widget.personId, _photo!.path);
        } catch (_) {
          // foto gagal tidak menggagalkan catatan makam
        }
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(direct ? 'Titik makam tersimpan' : 'Usulan terkirim — menunggu persetujuan pengelola'),
      ));
      Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Gagal menyimpan — coba lagi')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final accurate = _best != null && _best!.accuracy <= 15;
    return Scaffold(
      appBar: AppBar(title: const Text('Catat makam di sini')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
        children: [
          // status GPS
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(
              color: accurate ? Colors.green.withValues(alpha: 0.12) : Colors.orange.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Row(children: [
              Icon(accurate ? Icons.gps_fixed : Icons.gps_not_fixed, size: 18, color: accurate ? Colors.green : Colors.orange),
              const SizedBox(width: 8),
              Expanded(child: Text(_gpsStatus, style: const TextStyle(fontSize: 13))),
            ]),
          ),
          const SizedBox(height: 12),

          // peta — pin di tengah, digeser dengan menggerakkan peta
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: SizedBox(
              height: 240,
              child: Stack(
                children: [
                  FlutterMap(
                    mapController: _mapController,
                    options: MapOptions(
                      initialCenter: _pin ?? const LatLng(-6.2, 106.816),
                      initialZoom: _pin != null ? 18 : 5,
                      onPositionChanged: (pos, hasGesture) {
                        _pin = pos.center;
                        if (hasGesture) _userMovedMap = true;
                      },
                    ),
                    children: [
                      TileLayer(
                        urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                        userAgentPackageName: 'id.digsan.app',
                      ),
                    ],
                  ),
                  const Center(
                    child: Padding(
                      padding: EdgeInsets.only(bottom: 34),
                      child: Icon(Icons.location_on, color: Colors.red, size: 40),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 6),
          Text('Geser peta sampai pin tepat di posisi makam. Paling akurat dicatat saat berdiri di sisi makam.',
              style: TextStyle(fontSize: 11, color: AppColors.textHint, height: 1.35)),

          const SizedBox(height: 16),
          _field(_cemetery, 'Nama TPU / kompleks makam'),
          Row(children: [
            Expanded(child: _field(_block, 'Blok')),
            const SizedBox(width: 8),
            Expanded(child: _field(_row, 'Baris')),
            const SizedBox(width: 8),
            Expanded(child: _field(_plot, 'Petak')),
          ]),
          _field(_directions, 'Petunjuk arah di lokasi (opsional)', maxLines: 2),

          const SizedBox(height: 8),
          OutlinedButton.icon(
            onPressed: _busy ? null : _takePhoto,
            icon: const Icon(Icons.photo_camera_outlined),
            label: Text(_photo == null ? 'Foto makam dari kamera (opsional)' : 'Foto terambil — ketuk untuk ulangi'),
          ),
          if (_photo != null) ...[
            const SizedBox(height: 8),
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: Image.file(File(_photo!.path), height: 140, width: double.infinity, fit: BoxFit.cover),
            ),
          ],

          const SizedBox(height: 20),
          SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              onPressed: _busy ? null : _save,
              icon: const Icon(Icons.save_outlined),
              label: Text(_busy ? 'Menyimpan…' : 'Simpan catatan makam'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _field(TextEditingController c, String label, {int maxLines = 1}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: TextField(
        controller: c,
        maxLines: maxLines,
        decoration: InputDecoration(
          labelText: label,
          isDense: true,
          border: const OutlineInputBorder(),
        ),
      ),
    );
  }
}
