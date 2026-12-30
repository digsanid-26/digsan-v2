# Panduan Instalasi PWA Digsan (SES-04)

Memasang Digsan di layar utama membuatnya terbuka **fullscreen seperti aplikasi** —
tanpa bilah biru custom-tab peramban yang membingungkan, dan selalu membawa sesi
login yang sama.

## Chrome / Edge Android

1. Buka `app.digsan.id` dan masuk.
2. Setelah beberapa saat di dashboard, kartu **«Pasang Digsan di layar utama»** muncul —
   ketuk **Pasang sekarang** lalu konfirmasi dialog browser.
3. Atau manual: menu **⋮** → **Tambahkan ke layar utama** / **Instal aplikasi**.

Bila kartu tidak muncul: kemungkinan aplikasi sudah terpasang, atau browser belum
menganggap situs memenuhi syarat instalasi (butuh beberapa kunjungan). Cara manual
selalu tersedia lewat menu ⋮.

## Safari iOS (iPhone/iPad)

Safari **tidak** menyediakan dialog instalasi otomatis — satu-satunya jalan memang manual:

1. Buka `app.digsan.id` di **Safari** (bukan Chrome — iOS membatasi fitur ini ke Safari).
2. Ketuk tombol **Bagikan** (kotak dengan panah ke atas) di bilah bawah.
3. Gulir dan pilih **«Tambah ke Layar Utama»** → **Tambah**.

Kartu pengingat di aplikasi akan menampilkan panduan ini secara otomatis di iPhone.

## Firefox Android

Menu **⋮** → **Instal** (atau ikon **+** di bilah alamat bila tersedia).

## Yang berubah setelah terpasang

- Ikon Digsan di layar utama membuka aplikasi **standalone** — tanpa bilah alamat,
  tanpa bilah custom-tab biru, tanpa tombol X yang membingungkan.
- Sesi login **sama** dengan sesi browser (cookie/localStorage dibagi per profil browser),
  jadi tidak perlu login ulang.
- Notifikasi sistem (bila diaktifkan) membuka langsung ke aplikasi terpasang.

## Catatan teknis

- Manifest: `apps/web/public/manifest.webmanifest` (display standalone, ikon maskable).
- Prompt: `apps/web/src/app/components/InstallPrompt.tsx` — hanya di area dashboard
  (setelah login), sekali per perangkat (`localStorage`), tidak pernah tampil bila
  aplikasi sudah berjalan standalone.
- PWA ini **belum** mencakup mode offline (service worker caching) — itu cakupan
  PS-20 bila diprioritaskan.
