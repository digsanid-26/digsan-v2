# Build Fitur — Aplikasi Mobile Native (Android & iOS)

> Status: **rancangan rilis** · Tasklist: `docs/tasklist-penambahan.md` → *Fitur Mobile App* (MA-xx)
> Basis kode: `apps/mobile` (Flutter, `flutter_bloc` + `go_router` + `dio` + `get_it`). Rencana lama: `MOBILE_APP_PLAN_LEGACY.md`, push: `FIREBASE_FCM_SETUP.md`.

## 1. Posisi: bukan membangun dari nol

Aplikasi Flutter **sudah ada** dan dikembangkan bersama web. Fitur yang sudah ada: auth, beranda, silsilah graf ("Silsilah Saya" dengan kanvas, legenda, tanda cerai), chat, Kerja, gamifikasi, notifikasi, dan profil. Flutter mengompilasi ke **kode mesin native** (ARM) untuk Android dan iOS, sehingga sudah memenuhi kebutuhan "aplikasi native yang diinstal". Menulis ulang dalam Kotlin/Swift akan menggandakan biaya tanpa manfaat berarti.

Pekerjaan utamanya adalah **membuat aplikasi layak rilis ke Play Store & App Store**, lalu menyusul fitur-fitur baru.

## 2. Kondisi teknis saat ini (hasil pemeriksaan)

| Area | Temuan | Dampak |
|---|---|---|
| Endpoint API | `ApiConstants.baseUrl = 'http://10.0.2.2:4000/api'` (alamat emulator) | Build rilis tidak bisa terhubung ke server produksi. **Pemblokir rilis.** |
| Penandatanganan Android | `release` memakai `signingConfigs.debug` | Play Store menolak. Perlu keystore rilis + Play App Signing. |
| Identitas aplikasi | Android `id.digsan.digsan_mobile`, iOS `id.digsan.digsanMobile` | Tidak konsisten. Putuskan sebelum unggahan pertama karena **tidak bisa diganti** setelah terbit. |
| Push notification | Model `DeviceToken` ada di API, tetapi paket `firebase_messaging` belum ada dan `google-services.json` / `GoogleService-Info.plist` belum ada | Notifikasi hanya muncul saat aplikasi dibuka. |
| Deep link | Belum ada App Links / Universal Links | Tautan undangan, `/family/<slug>`, QR makam `/m/<kode>`, `/invest/<slug>` tidak membuka aplikasi. |
| CI/CD | Tidak ada workflow | Build & unggah masih manual dan rawan salah. |
| Uji | `flutter test` ada (golden layout graf, bloc test) | Fondasi baik. |

## 3. Kewajiban toko aplikasi yang memengaruhi desain

| Kewajiban | Sumber | Tindakan |
|---|---|---|
| **Hapus akun dari dalam aplikasi** | Apple 5.1.1(v), Google Play (sejak 2024) | Layar "Hapus akun" + endpoint API + halaman web untuk permintaan hapus. Sesuaikan dengan aturan silsilah: Person bersama tetap ada sebagai profil non-akun. |
| **Sign in with Apple** bila menyediakan login Google | Apple 4.8 | Tambah Sign in with Apple di iOS (+ endpoint API). |
| **Pembelian digital wajib In-App Purchase** | Apple 3.1.1, Google Play Billing | Langganan Superagen (tier digital) di aplikasi **wajib IAP**. Barang/jasa fisik (Market, Kerja) **boleh** gateway sendiri (iPaymu). Alternatif: aplikasi hanya menampilkan status tier, dan pembelian di web tanpa tautan pembelian di aplikasi. |
| Kebijakan privasi + formulir *Data safety* / *Privacy Nutrition Label* | kedua toko | Deklarasikan data yang dikumpulkan (lokasi dibulatkan, foto, kontak tidak). Data Ibadah dinyatakan terenkripsi dan tidak dibagikan. |
| Konten buatan pengguna (chat, Market, foto) | Apple 1.2 | Fitur lapor + blokir pengguna + moderasi. Market & chat wajib memilikinya. |
| Izin yang dijelaskan | kedua toko | Teks `NSCameraUsageDescription`, `NSLocationWhenInUseUsageDescription`, notifikasi, berbahasa Indonesia, hanya diminta saat dibutuhkan. |
| Target API Android terbaru | Google Play | `targetSdk` mengikuti batas tahunan Play. |

## 4. Arsitektur rilis

- **Konfigurasi per lingkungan** lewat `--dart-define` / flavor: `dev` (emulator), `staging`, `prod` (`https://api.digsan.id/api`, socket `https://api.digsan.id`). URL tidak pernah ditanam di kode.
- **Identitas final** (usulan): `id.digsan.app` di kedua platform, nama tampilan "Digsan".
- **Push**: Firebase Cloud Messaging (Android + APNs via FCM untuk iOS). Token didaftarkan ke `DeviceToken` saat login dan dicabut saat logout. Isi notifikasi tetap generik untuk hal sensitif (sudah menjadi aturan F5-14).
- **Notifikasi lokal** (`flutter_local_notifications`) untuk pengingat Ibadah dan jatuh tempo Market/Kerja. Pengingat ini bekerja luring dan tidak membocorkan jadwal ke server.
- **Deep link**: App Links (`assetlinks.json`) + Universal Links (`apple-app-site-association`) di `app.digsan.id` dan `digsan.id` untuk `/family/*`, `/id/*`, `/invite/*`, `/m/*`, `/invest/*`, `/kerja/*`. Bila aplikasi belum terpasang, tautan jatuh ke web.
- **Penyimpanan aman**: token di `flutter_secure_storage` (sudah dipakai). Data Ibadah mode hanya-perangkat disimpan di basis data lokal terenkripsi.
- **Pembaruan paksa**: endpoint `AppConfig` (model sudah ada) berisi versi minimum. Aplikasi lama diminta memperbarui bila API berubah tidak kompatibel.
- **Pemantauan**: Crashlytics (atau Sentry) + analitik layar minimal tanpa data pribadi.

## 5. Matriks fitur (paritas web ↔ mobile)

| Fitur | Web | Mobile sekarang | Target rilis 1.0 | Sesudahnya |
|---|---|---|---|---|
| Auth (email/WA/Google) | ✅ | ✅ | + Sign in with Apple, hapus akun | — |
| Silsilah Saya (graf) | ✅ | ✅ | tambah/ubah kerabat, konfirmasi relasi | evidence, varian nama, presisi tanggal |
| Halaman keluarga publik | ✅ | sebagian | buka via deep link | — |
| Chat | ✅ | ✅ | push | — |
| Digsan Kerja | ✅ | ✅ | push status order, pembayaran iPaymu | — |
| Gamifikasi | ✅ | ✅ | — | — |
| Persemayaman (catat makam di lokasi) | rancangan | — | — | GPS + kamera langsung (PS tahap 4) |
| Market | rancangan | — | — | MVP keluarga (kamera untuk foto tawaran & serah-terima) |
| Keanggotaan | rancangan | — | lihat status tier | IAP / tautan web, kartu Agen |
| Ibadah | rancangan | — | — | **mobile-first**: pengingat lokal, waktu salat luring, QR check-in |
| Spot iklan | ✅ sebagian | — | — | `AdSpotCard` santun |
| CMS berita/kegiatan | landing | — | — | tab Kabar |

## 6. Pipeline build & rilis

1. **Penandatanganan**: keystore rilis Android (disimpan di secret CI, tidak di repo) + Play App Signing. Untuk iOS: Apple Developer Program (berbayar tahunan), sertifikat distribusi, profil provisioning, dikelola fastlane *match* atau Codemagic.
2. **CI** (GitHub Actions atau Codemagic): `flutter analyze` + `flutter test` di setiap push → build `appbundle` (Android) dan `ipa` (iOS, perlu runner macOS) pada tag `mobile-v*`.
3. **Jalur rilis**: Play *Internal testing* → *Closed testing*. Akun developer pribadi baru di Play mewajibkan uji tertutup dengan ≥ 12 penguji selama 14 hari sebelum produksi. iOS: TestFlight internal → eksternal → App Review.
4. **Versi**: `pubspec.yaml version` = `x.y.z+build`. Build number naik otomatis di CI.
5. **Aset toko**: ikon adaptif, splash, tangkapan layar 6,7" & 5,5" (iOS) + ponsel/tablet (Android), deskripsi berbahasa Indonesia, kategori *Sosial* atau *Gaya hidup*.

## 7. Tahapan yang disarankan

1. **Siap rilis (pemblokir)**: konfigurasi lingkungan, identitas final, keystore rilis, ikon/splash, izin & teks izin, hapus akun, Sign in with Apple, kebijakan privasi.
2. **Push & deep link**: FCM end-to-end, App/Universal Links, notifikasi lokal.
3. **CI/CD & uji tertutup**: pipeline, Play closed testing 14 hari, TestFlight, perbaikan dari penguji.
4. **Rilis 1.0** ke kedua toko.
5. **Fitur baru mobile-first**: Ibadah, Persemayaman lapangan, Market (kamera), status keanggotaan.

## 8. Keputusan yang perlu dikonfirmasi

1. Identitas aplikasi final: `id.digsan.app` di kedua platform? (Tidak bisa diubah setelah terbit.)
2. Akun developer: Google Play & Apple Developer atas nama **badan usaha** (disarankan, butuh D-U-N-S) atau pribadi?
3. Langganan tier di aplikasi: IAP atau beli lewat web saja?
4. Penyedia CI: GitHub Actions (+ runner macOS berbayar) atau Codemagic?
5. Penyedia pemantauan crash: Firebase Crashlytics atau Sentry?
