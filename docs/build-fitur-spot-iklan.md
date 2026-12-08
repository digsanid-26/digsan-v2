# Build Fitur — Bisnis: Spot Iklan Santun (pengembangan sistem Advertising)

> Status: **rancangan** · Tasklist: `docs/tasklist-penambahan.md` → *Fitur Spot Iklan* (AD-xx)
> Membangun di atas: modul `apps/api/src/modules/advertising` (model `AdSpot`, `AdBanner`, `AdAssignment`), komponen web `AdSpotBanner.tsx`, panel `/admin/advertising` (Ads Builder AI + Ads Manager).

## 1. Kondisi saat ini (hasil kajian kode)

| Yang ada | Catatan |
|---|---|
| Model spot/banner/penugasan + tarif + `discountRole` | Fondasi admin sudah baik. |
| Endpoint `GET /ads/spot/:key`, `GET /ads/page/:page` | Tanpa pencatatan impresi/klik. |
| `AdSpotBanner` dipasang di **`TreeExplorer`** (3 slot `tree-l-r1/1-0x`) | Komponen ini kini hanya dipakai di `/tree/legacy`. Editor silsilah baru (`GraphTreeEditor`) **tidak** memuat spot, jadi slot ini praktis sudah tidak terlihat pengguna. |
| `family-sidebar-3-1` di `/family/[slug]` | Satu-satunya spot yang benar-benar tayang. |
| `dash-in` (3:1 di dasbor) | Tertulis selesai di `FUTURE-FEATURES.md`, tapi **tidak ditemukan** di `dashboard/page.tsx`. Perlu dipasang ulang. |
| Mobile | Belum ada spot sama sekali. |

Kesimpulan: sisi admin siap, tetapi **inventaris tayang hampir nol** dan **tidak ada pengukuran**. Tanpa angka impresi, tarif tidak bisa dipertanggungjawabkan ke pengiklan.

## 2. Prinsip "iklan santun"

1. **Satu iklan per layar pandang**. Tidak pernah dua iklan berdampingan, tidak ada pop-up, interstitial, video berbunyi, atau iklan yang mengikuti scroll.
2. **Selalu berlabel** "Sponsor" atau "Info Digsan" (iklan internal), dengan gaya kartu yang serasi dengan UI. Iklan tidak boleh menyamar sebagai konten.
3. **Tidak menggeser tata letak**: ruang disediakan dengan rasio tetap sejak awal (tanpa *layout shift*) dan dimuat malas (*lazy*).
4. **Zona bebas iklan** (keras, tidak bisa diubah admin):
   - chat dan pesan,
   - halaman **persemayaman/QR makam**, duka, dan doa,
   - **fitur Ibadah**,
   - profil anak di bawah umur,
   - formulir (login, register, pembayaran, verifikasi KTP),
   - halaman investasi,
   - editor silsilah saat menyunting.
5. **Kategori terlarang**: judi, pinjol ilegal, rokok/vape, alkohol, konten dewasa, politik praktis/SARA, pengobatan tanpa izin BPOM, investasi bodong. Semua banner melalui **persetujuan** admin sebelum tayang.
6. **Frekuensi terbatas**: banner yang sama paling banyak *n* kali per pengguna per hari.
7. **Privasi**: penargetan hanya kasar dan kontekstual (halaman, wilayah tingkat kabupaten, bahasa). **Tidak ada** penargetan berdasarkan data silsilah, agama, atau kesehatan.
8. **Pilihan bebas iklan**: Superagen ke atas mendapat tampilan ringan/bebas iklan (lihat keanggotaan). Pemilik halaman keluarga Digsan Family mendapat **bagi hasil** iklan di halamannya.

## 3. Peta spot yang diusulkan (web)

| Halaman | Spot key | Rasio | Posisi santun | Prioritas |
|---|---|---|---|---|
| `/dashboard` | `dash-in` | 3:1 | Di bawah judul kartu "Informasi" (pasang ulang) | Tinggi |
| `/dashboard` | `dash-feed-native` | 4:1 | Satu kartu di antara blok, setelah blok ke-3 | Sedang |
| `/family/[slug]` | `family-sidebar-3-1` | 3:1 | Sudah ada | — |
| `/family/[slug]` | `family-footer-4-1` | 4:1 | Di atas footer, setelah daftar anggota | Tinggi |
| `/family/[slug]/[username]` | `member-sidebar-1-1` | 1:1 | Kolom samping, di bawah info profil (**tidak** untuk profil anak/almarhum) | Sedang |
| `/id/[username]` | `profile-bottom-4-1` | 4:1 | Bawah halaman profil publik | Sedang |
| `/tree` (editor baru) | `tree-panel-1-1` | 1:1 | Di **panel kosong** (saat tidak ada orang dipilih), tidak di kanvas | Sedang |
| `/kerja`, `/kerja/search`, kategori | `kerja-list-native` | 4:1 | Satu kartu setelah hasil ke-6 (cocok untuk promosi mitra jasa) | Tinggi |
| `/gamification` | `gami-reward-3-1` | 3:1 | Di atas katalog hadiah (sponsor hadiah) | Rendah |
| `/notifications` | — | — | Tidak ada iklan (zona fokus) | — |
| Market (nanti) | `market-list-native` | 4:1 | Satu kartu per 10 tawaran. **Tidak** di halaman kesepakatan | Saat Market rilis |
| Landing `/berita`, `/kegiatan` | `news-inline-4-1` | 4:1 | Setelah paragraf ke-3 artikel | Rendah |

`/tree/legacy`: slot lama dipensiunkan bersama halaman legacy.

**Mobile**: spot setara di beranda, daftar Kerja, dan halaman keluarga publik. Komponen `AdSpotCard` mengikuti aturan yang sama.

## 4. Pengukuran dan pertanggungjawaban

- **Impresi** dihitung bila ≥ 50% luas banner terlihat ≥ 1 detik (IntersectionObserver), dikirim berkelompok (*batched*).
- **Klik** lewat redirect `GET /ads/c/:assignmentId` yang mencatat lalu meneruskan ke `linkUrl`. Tautan tetap bisa dibagikan.
- Penyimpanan berupa **agregat per jam** (`AdStatHourly`: assignment, jam, impresi, klik, perangkat), bukan log per pengguna. Deduplikasi harian memakai hash sesi yang berumur 24 jam.
- **Laporan pengiklan**: halaman `/ads/report/:token` (tautan rahasia per kampanye) berisi impresi, klik, CTR, dan periode tayang, plus ekspor CSV.
- **Tarif**: CPM/CPD/flat per periode tersimpan di `AdAssignment.rate`. Pendapatan per spot tampil di dasbor Advertising.
- **Atribusi bagi hasil**: impresi di halaman keluarga diberi tag `familyUnitId` sehingga pendapatan bisa dibagi ke pemilik Digsan Family.

## 5. Iklan internal dan fallback

Bila spot tidak punya kampanye berbayar, tampilkan **iklan rumah** (program Digsan: undang keluarga, jadi Agen, kegiatan CMS terdekat). Jika tidak ada juga, ruang **disembunyikan**. Pengguna tidak boleh melihat placeholder "Slot Iklan". Placeholder hanya tampil untuk admin dalam mode pratinjau.

## 6. Penjualan mandiri (lanjutan)

Superagen dapat memesan spot lokal untuk UMKM di wilayahnya. Alurnya: pilih spot dan periode → unggah atau buat banner (Ads Builder AI) → bayar (iPaymu) → menunggu persetujuan admin → tayang. Komisi Superagen dicatat di ledger keanggotaan.

## 7. Rancangan teknis

```
AdSpot          + allowedCategories[], frequencyCap, excludedAudience(Json: minors, deceased)
AdBanner        + category, status(PENDING_REVIEW|APPROVED|REJECTED), reviewedById, advertiserName
AdAssignment    + pricingModel(FLAT|CPM|CPD), targetRegions[], familyUnitId?, reportToken
AdStatHourly    assignmentId, hour, impressions, clicks, device
AdZonePolicy    (konstanta di kode, bukan DB) daftar rute bebas iklan + kategori terlarang
```

- Aturan murni `ad-eligibility.util.ts` menentukan apakah banner boleh tayang di konteks tertentu (zona, kategori, umur subjek halaman, tier penonton, frekuensi). Aturan ini teruji unit, dan endpoint `/ads/*` selalu melewatinya.
- `AdSpotBanner` versi baru: tanpa placeholder untuk publik, label "Sponsor", lazy load, beacon impresi, dan menghormati tier bebas iklan.

## 8. Keputusan yang perlu dikonfirmasi

1. Daftar zona bebas iklan di §2.4: ada yang ingin ditambah/dikurangi?
2. Model tarif awal: flat per periode (sederhana) atau CPM (butuh pengukuran yang sudah stabil)?
3. Superagen: bebas iklan penuh atau "ringan" (hanya iklan rumah)?
4. Bagi hasil Digsan Family: persentase dari pendapatan iklan di halaman keluarganya.
5. Integrasi jaringan eksternal (AdSense) untuk spot sisa: diizinkan dengan filter kategori, atau hanya iklan langsung?
