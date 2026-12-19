# Mengaktifkan Push Notification (MA-05)

Seluruh kode push sudah terpasang di aplikasi (`lib/core/notifications/push_notification_service.dart`)
dan **dorman** sampai proyek Firebase dikonfigurasi. Tanpa langkah-langkah ini aplikasi berjalan
penuh — push tidak aktif dan tidak ada error.

## Yang harus dilakukan pemilik (di konsol, tidak bisa lewat kode)

1. Buat proyek di [Firebase Console](https://console.firebase.google.com) (gratis, pakai akun Google).
2. Tambahkan aplikasi **Android** dengan package `id.digsan.app` → unduh `google-services.json`
   → letakkan di `apps/mobile/android/app/google-services.json` (jangan commit bila repo privat
   tidak dijamin — file ini sebenarnya bukan rahasia, tapi kebiasaan baik tetap gitignore).
3. Tambahkan aplikasi **iOS** dengan bundle `id.digsan.app` → unduh `GoogleService-Info.plist`
   → letakkan di `apps/mobile/ios/Runner/GoogleService-Info.plist` dan masukkan ke target Xcode.
4. Di Firebase Console → Project settings → Cloud Messaging: unggah **APNs key** (dari Apple
   Developer portal) untuk iOS.

## Langkah kode (sekali, mengikuti panduan resmi flutterfire)

```bash
# dari apps/mobile
dart pub global activate flutterfire_cli
flutterfire configure   # menghasilkan lib/firebase_options.dart
```

Lalu di `android/app/build.gradle.kts` tambahkan plugin (bagian atas file):

```kotlin
plugins {
    id("com.android.application")
    id("kotlin-android")
    id("dev.flutter.flutter-gradle-plugin")
    id("com.google.gms.google-services")   // ← tambahan
}
```

dan di `android/settings.gradle.kts` / `build.gradle.kts` root tambahkan classpath sesuai panduan
flutterfire versi terkini, plus dependensi BoM:

```kotlin
implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
```

Terakhir, di `lib/main.dart` ganti inisialisasi default dengan opsi hasil generate:

```dart
await Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform);
```

(ubahan satu baris di `push_notification_service.dart` — tandai dengan komentar di sana).

## Yang sudah beres dan tidak perlu disentuh

- Pendaftaran token ke `POST /notifications/device-token` saat login, pencabutan saat logout,
  refresh token otomatis.
- Navigasi saat notifikasi disentuh: payload `route` dibawa ke go_router.
- Izin notifikasi: Android 13+ lewat `flutter_local_notifications` (MA-06), iOS lewat
  `requestPermission` di service ini.
- **Aturan privasi (F5-14): payload notifikasi HANYA boleh membawa jenis + rute.** Isi pesan
  chat, nama pengirim, atau data keluarga tidak boleh masuk payload push — server harus mengirim
  notifikasi "data-only" generik dan aplikasi mengambil detailnya sendiri setelah dibuka.

## Sisa sisi server

Endpoint device token sudah ada (`notification.controller.ts`). Yang belum: layanan pengirim
`PushService` perlu dihubungkan ke Firebase Admin SDK (kredensial service account di secret,
bukan repo) agar notifikasi database juga terkirim sebagai push. Itu butir terpisah setelah
proyek Firebase ada.
