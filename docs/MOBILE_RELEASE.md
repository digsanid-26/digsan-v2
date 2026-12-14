# Rilis Aplikasi Mobile (Android & iOS)

Panduan operasional untuk `apps/mobile`. Rancangan: `docs/build-fitur-mobile-app.md`, tasklist MA-xx di `docs/tasklist-penambahan.md`.

## Identitas aplikasi (MA-02, sudah dikunci)

| | Nilai |
|---|---|
| Android `applicationId` | `id.digsan.app` |
| iOS bundle ID | `id.digsan.app` |
| Nama tampilan | Digsan |

**Jangan pernah mengganti ID ini setelah unggahan pertama.** Toko aplikasi memperlakukan ID baru sebagai aplikasi yang berbeda. `namespace` Android (`id.digsan.digsan_mobile`) hanyalah nama paket Kotlin, tidak terlihat di toko, dan boleh dibiarkan.

## Lingkungan API (MA-01)

| Perintah | Server |
|---|---|
| `flutter run` | dev: `http://10.0.2.2:4000` (emulator Android → komputer host) |
| `flutter build appbundle` / `flutter build ipa` | **prod** `https://api.digsan.id`, otomatis untuk build rilis |
| `--dart-define=API_URL=https://…/api --dart-define=WS_URL=https://…` | server lain (staging, IP LAN untuk HP fisik) |

Untuk HP fisik saat pengembangan: `flutter run --dart-define=API_URL=http://<IP-komputer>:4000/api --dart-define=WS_URL=http://<IP-komputer>:4000`.

## Ikon & splash (MA-02)

Sumber gambar ada di `apps/mobile/assets/branding/` (dibuat dari `apps/web/public/logo-icon.png`). Setelah mengganti gambar:

```bash
cd apps/mobile
dart run flutter_launcher_icons
dart run flutter_native_splash:create
```

## Penandatanganan Android (MA-03)

Sekali saja, lalu **simpan keystore dan password-nya di tempat aman (dua salinan)**. Bila keystore hilang, pembaruan aplikasi tidak bisa diunggah tanpa proses reset kunci di Play Console.

```bash
keytool -genkey -v -keystore digsan-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

Buat `apps/mobile/android/key.properties` (sudah di-*gitignore*, **jangan di-commit**):

```properties
storeFile=C:/path/aman/digsan-upload.jks
storePassword=...
keyAlias=upload
keyPassword=...
```

Lalu build:

```bash
cd apps/mobile
flutter build appbundle --release   # → build/app/outputs/bundle/release/app-release.aab
```

Tanpa `key.properties`, build rilis memakai kunci debug dan menampilkan peringatan. Bundle seperti itu **ditolak** Play Console. Aktifkan **Play App Signing** saat unggahan pertama, karena Google menyimpan kunci aplikasi, sedangkan `digsan-upload.jks` hanya kunci unggah.

## Penandatanganan iOS (MA-03)

Membutuhkan Mac dengan Xcode dan keanggotaan **Apple Developer Program** (berbayar tahunan; disarankan atas nama badan usaha, perlu nomor D-U-N-S).

1. Di developer.apple.com, daftarkan App ID `id.digsan.app`.
2. Buka `apps/mobile/ios/Runner.xcworkspace` di Xcode → target Runner → *Signing & Capabilities* → pilih Team, aktifkan *Automatically manage signing*.
3. `flutter build ipa --release`, lalu unggah `build/ios/ipa/*.ipa` lewat Transporter atau Xcode Organizer ke App Store Connect (TestFlight).

## Kepatuhan toko (MA-04)

| Kewajiban | Status |
|---|---|
| Hapus akun dari dalam aplikasi | ✅ Profil → *Hapus akun* (API `DELETE /users/me`; juga tersedia di web `/profile`) |
| URL web untuk hapus akun (Play) | ✅ `https://digsan.id/hapus-akun` |
| URL kebijakan privasi | ✅ `https://digsan.id/privasi`. **Minta tinjauan hukum sebelum diajukan ke toko.** |
| Sign in with Apple (Apple 4.8) | Tidak diperlukan saat ini: aplikasi mobile hanya punya login email/password, tanpa login pihak ketiga. **Wajib ditambahkan bila login Google/WA-OAuth dipasang di aplikasi.** |
| Teks izin kamera/lokasi | Belum diperlukan: aplikasi belum memakai kamera/lokasi. Tambahkan `NSCameraUsageDescription` dll. bersamaan dengan fitur yang memakainya (Persemayaman, Market). |
| Lapor & blokir di chat (Apple 1.2) | ⏳ Belum. Perlu model + endpoint + UI (sisa MA-04). |
| Izin INTERNET di manifest rilis | ✅ (sebelumnya hanya ada di manifest debug, sehingga build rilis tidak bisa mengakses jaringan) |
