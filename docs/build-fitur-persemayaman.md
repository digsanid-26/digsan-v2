# Build Fitur Persemayaman

> Rancangan fitur **Persemayaman**: fasilitas milik profil (`Person`) yang berstatus **wafat**
> (`vitalStatus = DECEASED`). Kerabat terdekat mencatat tempat peristirahatan terakhir
> almarhum/almarhumah: **foto makam**, **titik lokasi di peta**, dan **QR code cetak** untuk
> ditempel di kijing/nisan. Kalau QR dipindai dengan ponsel, browser membuka halaman tentang
> siapa yang disemayamkan di sana.
>
> Daftar tugas: `docs/tasklist-penambahan.md`, bagian **Fitur Persemayaman** (PS-xx).

---

## 1. Tujuan & prinsip

| Prinsip | Artinya untuk desain |
|---|---|
| **Milik Person, bukan milik pohon** | Data makam menempel ke `Person` di graf (satu manusia = satu record). Kalau dua keluarga punya almarhum yang sama, keduanya berbagi **satu** data makam, bukan dua salinan. |
| **Hanya untuk yang wafat** | Fitur hanya muncul bila `vitalStatus = DECEASED`. Kalau status dikoreksi jadi hidup, halaman publik & QR otomatis nonaktif. Datanya tidak dihapus. |
| **QR harus awet puluhan tahun** | QR dicetak di media permanen, jadi isinya **hanya URL pendek yang stabil** dan tidak pernah memuat data pribadi. Data bisa dikoreksi kapan pun tanpa cetak ulang. |
| **Pindai tanpa login** | Peziarah cukup membuka browser, tanpa aplikasi atau akun. |
| **Wewenang lewat jalur yang ada** | Siapa yang boleh mengubah diputuskan oleh `PermissionService` / `decide()` (F2-01). Kerabat yang tidak berwenang langsung mengirim *usulan* (pola `ChangeProposal`). |
| **Hormat & privasi** | Lokasi makam di tanah pribadi (makam keluarga di pekarangan) bisa disembunyikan dari publik. Halaman publik tidak membuka kontak atau akun keluarga (aturan F2-09). |

---

## 2. Isi / konten fitur

### 2.1 Data persemayaman (diisi kerabat)

| Kelompok | Field | Catatan |
|---|---|---|
| **Identitas makam** | Nama TPU / kompleks makam, alamat, desa/kel., kecamatan, kab./kota, provinsi | Teks bebas + wilayah (bisa dipakai untuk pencarian). |
| | Blok, baris, nomor petak | TPU besar di Indonesia memakai sistem blok/petak. Paling membantu peziarah di lokasi. |
| | Jenis tempat | `TPU` · `Makam keluarga` · `Pemakaman wakaf` · `Taman makam pahlawan` · `Kolumbarium` · `Dilarung/ditabur` · `Lainnya` |
| **Waktu** | Tanggal pemakaman (+ presisi) | Pola `DatePrecision` yang sama dengan `deathDate`. |
| | Tampilkan tanggal Hijriah | Opsional. Konversi dengan `Intl.DateTimeFormat('id-ID-u-ca-islamic')` (tanpa library). Disclaimer: bisa berbeda ±1 hari dari penetapan rukyat. |
| **Lokasi peta** | Latitude, longitude, akurasi (meter) | Dari GPS ponsel saat berdiri di makam (paling akurat), atau dengan menggeser pin di peta. |
| | Visibilitas lokasi | `PUBLIK` (siapa pun yang memindai) · `KELUARGA` (kerabat login) · `PRIVAT` (pengelola). Default `PUBLIK` untuk TPU, `KELUARGA` untuk makam keluarga/tanah pribadi. |
| | Petunjuk arah | Contoh: "masuk gerbang utara, lurus 50 m, sebelah pohon kamboja besar". |
| **Foto** | Foto makam/kijing, foto nisan (tulisan), foto lingkungan/gerbang TPU | Beberapa foto, urutan bisa diatur, satu foto utama. |
| **Kenangan** | Epitaf / kalimat kenangan | Pendek, tampil di halaman QR. |
| | Doa yang ditampilkan | Preset per agama: Islam (Al-Fatihah, doa ziarah kubur), Kristen/Katolik, Hindu, Buddha, Konghucu, atau tanpa doa. **Dipilih keluarga**, tidak ditebak sistem. |
| **Pengaturan QR** | Aktif/nonaktif, regenerasi kode, tanggal pemasangan | Kode bisa dinonaktifkan (misalnya QR hilang/dicuri) lalu dibuat baru. |

### 2.2 Halaman publik hasil pindai QR (`/m/[kode]`)

Urutan tampilan di ponsel. Halaman dibuat mobile-first, ringan, dan cepat dibuka di area makam yang sinyalnya lemah:

1. **Foto almarhum** (bila ada), **nama lengkap**, dan nasab *bin/binti* (diturunkan dari ayah di graf, bisa dimatikan).
2. **Tanggal lahir – wafat** (Masehi, opsional Hijriah) dan usia saat wafat.
3. **Epitaf**.
4. **Doa** sesuai preset keluarga (bisa dilipat).
5. **Lokasi**: nama TPU, blok/petak, petunjuk arah, peta kecil, dan tombol **"Arahkan ke makam"** (`https://www.google.com/maps/dir/?api=1&destination=<lat>,<lng>`, membuka Google Maps atau aplikasi peta bawaan).
6. **Galeri foto makam**.
7. **Keluarga**: tautan ke halaman keluarga publik (`/family/[slug]`) bila ada. Daftar kerabat hanya untuk penonton keluarga yang login.
8. Footer: "Halaman kenangan di digsan.id", tombol **"Saya keluarga – masuk"**, dan **"Laporkan QR salah tempel"**.

Aturan halaman:
- `noindex` secara default (tidak muncul di Google). Keluarga bisa mengizinkan pengindeksan.
- Bila Person bukan `DECEASED` atau QR nonaktif, tampilkan pesan netral "Halaman ini tidak tersedia" **tanpa nama**.
- Bila lokasi `KELUARGA`/`PRIVAT`, bagian peta diganti dengan "Lokasi hanya untuk keluarga". Koordinat **tidak boleh ada** di HTML/JSON.
- Open Graph (judul + foto) supaya rapi saat dibagikan ke WhatsApp.

### 2.3 QR code cetak (diunduh untuk dicetak)

**Isi QR:** `https://digsan.id/m/<kode>`, dengan kode 8 karakter base32 tanpa huruf ambigu (contoh `K7MQ2XRA`).
- **Kenapa bukan `personId`:** id internal tidak boleh bocor. URL pendek juga membuat QR lebih jarang (modul lebih besar, tetap terbaca walau aus), dan kode bisa diganti tanpa mengubah data.
- **Jalur `/m/` wajib dijaga selamanya.** QR yang sudah tertanam di nisan tidak bisa diganti. Kalau domain atau struktur situs berubah, `/m/<kode>` harus tetap di-redirect.

**Pengaturan QR:**
- Error correction **level H** (30%), supaya tetap terbaca walau tergores, berlumut, atau tertutup sebagian.
- *Quiet zone* minimal 4 modul. Warna gelap di atas terang (jangan dibalik, banyak pemindai gagal membaca QR terbalik).
- Format unduhan:
  - **SVG** (vektor) untuk percetakan atau laser grafir. Ini format terpenting.
  - **PNG 2048 px** untuk cetak biasa.
  - **PDF label siap cetak**: ukuran 3×3, 5×5, 7×7 cm dengan garis potong.
- Template label: QR, nama, tahun lahir–wafat, teks kecil "Pindai untuk doa & info", dan **kode cadangan yang bisa diketik** (`digsan.id/m/K7MQ2XRA`) untuk berjaga kalau QR rusak.

**Panduan media cetak awet** (ditampilkan di halaman unduhan):

| Media | Daya tahan luar ruang | Catatan |
|---|---|---|
| **Stainless steel 304/316, grafir laser / etsa** | Sangat tinggi (puluhan tahun) | Paling direkomendasikan untuk kijing. Pakai SVG. 316 lebih tahan di daerah lembap atau pesisir. |
| **Aluminium anodized grafir (metal photo)** | Tinggi (10–20 th) | Kontras bagus, lebih murah dari stainless. |
| **Keramik / porselen cetak bakar** | Sangat tinggi | Lazim untuk foto nisan, warnanya tidak pudar. |
| **Granit/batu grafir langsung** | Sangat tinggi | Kontras perlu diisi cat. Ukuran minimal 5×5 cm. |
| **Akrilik cetak UV + laminasi** | Sedang (3–7 th) | Murah, tapi bisa menguning atau pudar oleh UV. |
| Stiker vinyl | Rendah (1–2 th) | Hanya untuk sementara. |

- Ukuran minimal **3×3 cm** (terbaca dari ±20 cm). Disarankan **5×5 cm** di nisan.
- Pasang dengan epoxy/silikon outdoor atau baut. Hindari posisi yang tergenang air hujan.
- Setelah dipasang, **uji pindai dengan dua ponsel berbeda**. Halaman QR punya tombol "Saya sudah memasang QR ini" untuk mencatat tanggal pemasangan.

---

## 3. Wewenang (siapa boleh apa)

Semua keputusan wewenang melewati `permissions.util.ts decide()` via `PermissionService`. Aturan baru ditambahkan di sana, **bukan** ditulis manual di service.

| Aksi | Siapa |
|---|---|
| Melihat halaman QR publik | Siapa pun (bagian lokasi mengikuti visibilitas) |
| **Mengubah langsung** data makam, foto, lokasi, QR | Pengelola Person (`PersonSteward`) + **kerabat terdekat**: pasangan, anak, orang tua, saudara kandung (dihitung dari graf lewat kinship). Wali early-access ikut aturan yang sama. |
| **Mengusulkan** perubahan | Kerabat lain yang terhubung di graf (cucu, keponakan, ipar, …). Usulan disetujui salah satu pihak berwenang. |
| Menonaktifkan / regenerasi QR | Pengelola Person dan kerabat terdekat |
| Konflik (dua kerabat menulis lokasi berbeda) | Mekanisme sengketa F2-07: nilai baru tidak langsung menimpa, sengketa (`Dispute`) dibuka. |

Semua perubahan tercatat di riwayat (pola `PersonRevision`). Riwayat hanya bisa ditambah, tidak bisa dihapus.

---

## 4. Rekomendasi build (teknis)

### 4.1 Model data (Prisma, migration aditif)

```prisma
model Burial {
  id                  String          @id @default(cuid())
  personId            String          @unique @map("person_id")
  placeKind           BurialPlaceKind @default(PUBLIC_CEMETERY) @map("place_kind")
  cemeteryName        String?         @map("cemetery_name")
  address             String?
  region              String?         // "Kec. X, Kab. Y, Prov. Z"
  block               String?
  plotRow             String?         @map("plot_row")
  plotNumber          String?         @map("plot_number")
  directions          String?
  latitude            Decimal?        @db.Decimal(9, 6)
  longitude           Decimal?        @db.Decimal(9, 6)
  accuracyM           Int?            @map("accuracy_m")
  locationVisibility  PersonPrivacy   @default(PUBLIC) @map("location_visibility")
  burialDate          DateTime?       @map("burial_date")
  burialDatePrecision DatePrecision   @default(UNKNOWN) @map("burial_date_precision")
  showHijri           Boolean         @default(false) @map("show_hijri")
  epitaph             String?
  prayerPreset        String?         @map("prayer_preset") // ISLAM | KRISTEN | KATOLIK | HINDU | BUDDHA | KONGHUCU | NONE
  showNasab           Boolean         @default(true) @map("show_nasab")
  allowIndexing       Boolean         @default(false) @map("allow_indexing")
  publicCode          String?         @unique @map("public_code") // null = QR nonaktif
  qrInstalledAt       DateTime?       @map("qr_installed_at")
  createdById         String          @map("created_by_id")
  version             Int             @default(0)
  createdAt           DateTime        @default(now()) @map("created_at")
  updatedAt           DateTime        @updatedAt @map("updated_at")

  person Person        @relation(fields: [personId], references: [id], onDelete: Cascade)
  photos BurialPhoto[]

  @@map("burials")
}

model BurialPhoto {
  id           String          @id @default(cuid())
  burialId     String          @map("burial_id")
  url          String          // /api/uploads/burials/<id>.webp
  kind         BurialPhotoKind @default(GRAVE) // GRAVE | HEADSTONE | SURROUNDING
  caption      String?
  sortOrder    Int             @default(0) @map("sort_order")
  uploadedById String          @map("uploaded_by_id")
  createdAt    DateTime        @default(now()) @map("created_at")

  burial Burial @relation(fields: [burialId], references: [id], onDelete: Cascade)

  @@index([burialId, sortOrder])
  @@map("burial_photos")
}

/// Kode QR lama yang sudah diganti/dinonaktifkan, supaya plakat lama menampilkan
/// "QR ini sudah diganti" dan tidak pernah menunjuk ke orang lain.
model BurialCodeAlias {
  code      String   @id
  burialId  String   @map("burial_id")
  retiredAt DateTime @default(now()) @map("retired_at")

  @@map("burial_code_aliases")
}
```

Catatan desain:
- **`publicCode` tidak pernah dipakai ulang.** Kode yang sudah pensiun masuk `BurialCodeAlias`.
- Visibilitas memakai enum `PersonPrivacy` yang sudah ada (`PUBLIC/FAMILY/PRIVATE`), jadi tidak perlu enum baru.
- Untuk makam yang profil almarhumnya belum ada, buat dulu `Person` wafat. Fitur ini selalu milik Person.

### 4.2 Penyimpanan foto

- Foto makam **jangan disimpan base64 di DB** seperti foto profil (256px). Foto makam butuh resolusi lebih besar supaya tulisan di nisan terbaca.
- Pakai pola unggahan disk yang sudah ada di proyek: `multer diskStorage` ke `public/uploads/…`, disajikan lewat `/api/uploads/`. Simpan di `uploads/burials/`.
- Kompresi di klien sebelum unggah (sisi maks. 1600px, WebP/JPEG kualitas ±80). Batas 5 MB per file, maks. 10 foto per makam, validasi MIME di server.
- **Hapus metadata EXIF** (termasuk GPS kamera) sebelum disimpan, supaya lokasi PRIVAT tidak bocor lewat foto.
- Bungkus dengan abstraksi `StorageService` supaya kelak bisa pindah ke object storage (S3-compatible) tanpa mengubah kode fitur.

### 4.3 Peta

- **Web:** Leaflet + `react-leaflet` dengan tile **OpenStreetMap**. Gratis, tanpa API key, cukup untuk satu pin. Muat dinamis (`next/dynamic`, `ssr:false`) supaya halaman QR tetap ringan.
- **Navigasi:** tidak perlu membangun routing sendiri. Tombol "Arahkan" membuka Google Maps atau aplikasi peta bawaan lewat URL universal.
- **Mobile (Flutter):**
  - `geolocator`: ambil koordinat di lokasi, tampilkan akurasi, tunggu sampai < 15 m.
  - `flutter_map`: pin/geser.
  - `image_picker`: foto langsung dari kamera.
  - `url_launcher`: buka navigasi.

  Paket ini **belum ada** di `pubspec.yaml`. Pakai versi yang dirilis minimal 7 hari lalu, dan lengkapi izin lokasi/kamera di Android & iOS.
- **Alur emas fitur ini:** keluarga berziarah, membuka aplikasi, menekan "Catat makam di sini", lalu GPS dan foto langsung tersimpan.

### 4.4 QR

- Library `qrcode` (npm) di **API**, endpoint `GET /genealogy/persons/:id/burial/qr?format=svg|png|pdf&size=5`. QR dibuat di server supaya hasil web dan mobile identik.
- PDF label: `pdfkit` atau render SVG ke PDF. Cek dulu apakah library sudah ada sebelum menambah.
- Unduhan hanya untuk pihak berwenang. Endpoint publik hanya mengembalikan data halaman.

### 4.5 Endpoint (ringkas)

| Method | Path | Fungsi |
|---|---|---|
| `GET` | `/genealogy/persons/:id/burial` | Data lengkap untuk editor (sesuai wewenang) |
| `PUT` | `/genealogy/persons/:id/burial` | Buat/ubah (DIRECT atau jadi proposal). Wajib `version` untuk compare-and-swap (409 bila basi). |
| `POST` | `/genealogy/persons/:id/burial/photos` | Unggah foto (multipart) |
| `PATCH` / `DELETE` | `/genealogy/burial-photos/:photoId` | Ubah caption/urutan, hapus |
| `POST` | `/genealogy/persons/:id/burial/code` | Aktifkan / regenerasi kode QR |
| `DELETE` | `/genealogy/persons/:id/burial/code` | Nonaktifkan QR |
| `GET` | `/genealogy/persons/:id/burial/qr` | Unduh SVG / PNG / PDF |
| `GET` | `/public/burial/:code` | Data halaman QR publik. Tanpa login, rate-limited, **tidak menulis apa pun**. |
| `POST` | `/public/burial/:code/report` | Laporkan QR salah tempel (rate-limited, diteruskan ke pengelola) |

### 4.6 Integrasi dengan sistem yang sudah ada

| Sistem | Yang harus dikerjakan |
|---|---|
| `MergeService` (F2-06) | Saat dua Person digabung, `Burial` ikut dipindah. Kalau **keduanya** punya data makam, itu jadi *blocker* yang diselesaikan manusia. `unmerge` harus mengembalikannya lewat data undo. |
| Privasi (F2-09) | Respons publik melewati aturan privasi yang sama: tanpa id akun, tanpa kontak. Lokasi mengikuti `locationVisibility`. |
| Editor `/tree`, halaman keluarga `/family/[slug]`, mobile | Ikon kecil "Persemayaman" di orang wafat yang punya data makam. Panel orang mendapat tab "Persemayaman". |
| Export GEDCOM (F4-05) | Tambah `1 BURI` → `2 DATE`, `2 PLAC`, `3 MAP` / `4 LATI` / `4 LONG`. Formatnya baku dan langsung berguna. |
| Notifikasi (F5-14) | "X menambahkan foto makam Simbah" hanya untuk kerabat, tidak pernah ke pihak luar. |
| Gamification | Boleh memberi poin untuk "melengkapi data makam", tapi **tidak** per pindaian/kunjungan. |

### 4.7 Keamanan & penyalahgunaan

- Kode acak 8 karakter base32 (≈ 10¹² kombinasi) + rate limit di `/public/burial/:code` supaya kode tidak bisa ditebak beruntun.
- GET publik tidak menulis apa pun (aturan proyek). Kalau statistik pindaian dibutuhkan, catat **agregat harian saja** (tanpa IP/UA) lewat mekanisme terpisah.
- Validasi koordinat (−90..90 / −180..180, maks. 6 desimal ≈ 10 cm) dan panjang teks.
- Laporan "QR salah tempel" dikirim ke pengelola. QR tidak langsung dinonaktifkan oleh laporan.

---

## 5. Pengembangan lanjutan (opsional, setelah inti stabil)

- **Pengingat haul/peringatan** (3, 7, 40, 100, 1000 hari, haul tahunan Masehi/Hijriah) untuk kerabat. Bisa dipilih per keluarga karena tradisi berbeda-beda.
- **Peta makam keluarga**: semua makam leluhur dalam satu peta untuk merencanakan rute ziarah. Bisa terhubung ke fitur **Doa Arwah** di `FUTURE-FEATURES.md`.
- **Kirim doa / buku kenangan** dari pengunjung, dengan moderasi keluarga.
- **Pencarian per TPU**: "siapa saja keluarga kita di TPU ini?"
- **Mode offline** halaman QR (PWA cache) untuk area makam tanpa sinyal.
- **Cetak massal** label QR beberapa leluhur dalam satu PDF.

---

## 6. Urutan build yang disarankan

1. **Fondasi data & wewenang** (PS-01 – PS-03): model, migration, aturan `decide()`, endpoint baca/tulis, uji.
2. **Editor web** (PS-04 – PS-06): tab Persemayaman, unggah foto, pin peta.
3. **QR & halaman publik** (PS-07 – PS-09): kode, unduhan SVG/PNG/PDF, `/m/[kode]`. **Setelah tahap ini fitur sudah bisa dipakai.**
4. **Mobile** (PS-10 – PS-11): catat di lokasi (GPS + kamera), lihat & bagikan.
5. **Integrasi** (PS-12 – PS-14): merge/unmerge, GEDCOM `BURI`, ikon di kanvas, notifikasi.
6. **Uji & rilis** (PS-15 – PS-16): e2e, uji cetak fisik, panduan pengguna.
7. **Lanjutan** (PS-17+): haul, peta makam keluarga, offline, cetak massal.
