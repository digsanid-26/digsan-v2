# Tasklist Penambahan Fitur

Daftar fitur **baru** (bukan perbaikan). Perbaikan & migrasi silsilah ada di `docs/tasklist-perbaikan.md`.
Status: `[ ]` belum · `[~]` sebagian · `[x]` selesai. Setiap butir punya **DoD** (definition of done).

---

## Fitur Persemayaman

> Rancangan lengkap: `docs/build-fitur-persemayaman.md`.
> Fasilitas milik profil (`Person`) berstatus **wafat**. Kerabat terdekat mencatat tempat
> peristirahatan terakhir (foto makam, titik lokasi di peta) dan mengunduh **QR code cetak** untuk
> ditempel di kijing/nisan. Peziarah yang memindai QR melihat siapa yang disemayamkan di sana
> lewat browser, tanpa login.

### Permintaan pemilik produk (wajib)

1. **Foto kuburan**: beberapa foto (makam/kijing, nisan, lingkungan TPU), satu foto utama.
2. **Titik lokasi kuburan** yang bisa dibuka di peta, lengkap dengan tombol navigasi ke makam.
3. **QR code siap cetak** yang bisa diunduh, untuk dicetak di media awet dan ditempel di kijing/penanda makam.
4. **Pindai QR dengan ponsel** membuka halaman informasi almarhum/almarhumah di browser.

### Rekomendasi tambahan (hasil kajian)

- Identitas makam: nama TPU, alamat/wilayah, **blok/baris/nomor petak**, jenis tempat, petunjuk arah.
- Tanggal pemakaman (+ presisi), opsi **tanggal Hijriah**, epitaf, dan **preset doa per agama** yang dipilih keluarga.
- **Visibilitas lokasi** (publik/keluarga/privat) untuk makam di tanah pribadi.
- QR berisi **URL pendek stabil** (`digsan.id/m/<kode>`), bukan data pribadi. Kode bisa dinonaktifkan/diregenerasi tanpa cetak ulang data.
- Error correction **level H**, unduhan **SVG / PNG / PDF label**, dan kode cadangan yang bisa diketik manual.
- **Panduan media cetak awet** (stainless 304/316 grafir laser, aluminium anodized, keramik bakar, granit grafir), ukuran minimal 3×3 cm (disarankan 5×5 cm).
- Hapus EXIF/GPS dari foto. Halaman QR `noindex` secara default.
- Alur mobile **"Catat makam di sini"**: GPS + kamera langsung di lokasi.
- Integrasi GEDCOM `BURI`, merge/unmerge, ikon di kanvas silsilah.

### Tasklist

#### Tahap 1 — Fondasi data & wewenang

- [ ] **PS-01 — Model `Burial`, `BurialPhoto`, `BurialCodeAlias`.** Migration aditif (enum `BurialPlaceKind`, `BurialPhotoKind`; visibilitas memakai `PersonPrivacy`). Relasi 1:1 ke `Person` (`personId @unique`).
  DoD: `prisma migrate diff` bersih, migration diterapkan ke DB dev **setelah izin**, `prisma generate` & typecheck API bersih.
- [ ] **PS-02 — Aturan wewenang di `permissions.util.ts`.** Aksi baru `burial.edit`:
  - DIRECT: steward + pasangan/anak/orang tua/saudara kandung + wali early-access
  - PROPOSAL: kerabat terhubung lain
  - DENY: selain itu

  Aksi `burial.qr` hanya untuk pihak DIRECT. Kedua aksi hanya berlaku bila Person `DECEASED` dan bukan placeholder/tombstone.
  DoD: uji unit `decide()` untuk tiap peran, termasuk Person hidup → DENY.
- [ ] **PS-03 — `BurialService` + endpoint baca/tulis.** `GET/PUT /genealogy/persons/:id/burial`:
  - compare-and-swap `version` (409 bila basi)
  - riwayat perubahan (pola `PersonRevision`)
  - jalur proposal untuk peran PROPOSAL
  - penyaringan sengketa (pola F2-07)
  - validasi koordinat & panjang teks

  DoD: uji unit aturan murni + e2e: kerabat terdekat menulis langsung, cucu menghasilkan proposal, orang luar 403, versi basi 409.

#### Tahap 2 — Editor web

- [ ] **PS-04 — Tab "Persemayaman" di `PersonPanel`** (editor `/tree`), hanya untuk orang wafat. Form identitas makam, tanggal (+ Hijriah), epitaf, preset doa, visibilitas lokasi.
  DoD: typecheck + lint web bersih. Orang hidup tidak melihat tab. Peran PROPOSAL melihat tombol "Usulkan".
- [ ] **PS-05 — Unggah foto makam.**
  - kompresi klien (sisi maks. 1600px, ±80%)
  - multer disk ke `uploads/burials/`
  - validasi MIME/ukuran (5 MB, maks. 10 foto)
  - **hapus EXIF**
  - urutan, foto utama, caption, hapus

  DoD: e2e unggah → foto tampil. File ber-EXIF-GPS terbukti bersih setelah disimpan. File non-gambar ditolak.
- [ ] **PS-06 — Pin lokasi di peta (web).** Leaflet + OpenStreetMap, dimuat dinamis (`ssr:false`): klik/geser pin, tampilkan akurasi, cari alamat (opsional).
  DoD: koordinat tersimpan dan tampil ulang dengan benar. Halaman lain tidak ikut memuat Leaflet (cek ukuran bundle).

#### Tahap 3 — QR & halaman publik (fitur siap dipakai)

- [ ] **PS-07 — Kode publik & manajemen QR.** Kode 8 karakter base32 tanpa huruf ambigu, unik, tidak pernah dipakai ulang. Bisa diaktifkan, dinonaktifkan, dan diregenerasi. Kode lama masuk `BurialCodeAlias`.
  DoD: uji unit generator (alfabet, panjang, retry saat tabrakan). E2e regenerasi: kode lama menampilkan "QR ini sudah diganti".
- [ ] **PS-08 — Unduh QR: SVG / PNG / PDF label.**
  - library `qrcode` di API (cek dulu; versi dirilis ≥ 7 hari)
  - error correction **H**, quiet zone ≥ 4 modul
  - PDF label 3×3 / 5×5 / 7×7 cm: nama, tahun, "Pindai untuk doa & info", kode cadangan, garis potong
  - halaman unduhan memuat **panduan media cetak awet**

  DoD: SVG terbaca oleh dua aplikasi pemindai berbeda. Cetak fisik 3×3 cm terbaca dari ±20 cm. Hanya pihak berwenang yang bisa mengunduh.
- [ ] **PS-09 — Halaman publik `/m/[kode]`** (Next.js, mobile-first, ringan). Isi halaman:
  - foto & nama almarhum (+ bin/binti dari graf, bisa dimatikan)
  - tanggal lahir–wafat (+ Hijriah), epitaf, doa (bisa dilipat)
  - TPU/blok/petak/petunjuk arah, peta, dan tombol **"Arahkan ke makam"**
  - galeri foto, tautan halaman keluarga
  - "Saya keluarga – masuk" dan "Laporkan QR salah tempel"
  - Open Graph untuk WhatsApp, `noindex` default

  DoD: Lighthouse mobile ≥ 90. Orang hidup / QR nonaktif menampilkan pesan netral tanpa nama. Lokasi KELUARGA/PRIVAT tidak bocor di HTML/JSON. GET publik tidak menulis apa pun. Rate limit aktif.

#### Tahap 4 — Mobile

- [ ] **PS-10 — "Catat makam di sini" (Flutter).** Tambah `geolocator`, `flutter_map`, `image_picker`, `url_launcher` (versi dirilis ≥ 7 hari) beserta izin lokasi/kamera Android & iOS. Ambil GPS sampai akurasi < 15 m (atau terima manual), foto langsung dari kamera, lalu simpan ke endpoint yang sama.
  DoD: `flutter analyze` bersih, uji bloc/widget alur simpan, uji manual di perangkat nyata di luar ruang.
- [ ] **PS-11 — Lihat & bagikan di mobile.** Tab Persemayaman di lembar orang, buka navigasi, bagikan tautan `/m/<kode>`, unduh/bagikan file QR.
  DoD: `flutter test` lulus, field setara dengan web.

#### Tahap 5 — Integrasi

- [ ] **PS-12 — Merge/unmerge.** `MergeService` memindahkan `Burial`. Kalau kedua Person punya data makam, itu jadi **blocker** yang diselesaikan manusia. `unmerge` mengembalikannya lewat data undo.
  DoD: e2e merge (satu sisi punya makam; dua sisi → blocker), lalu unmerge.
- [ ] **PS-13 — GEDCOM `BURI`.** Export F4-05 menambah `1 BURI / 2 DATE / 2 PLAC / 3 MAP / 4 LATI / 4 LONG`. Lokasi PRIVAT tidak diekspor.
  DoD: uji unit `gedcom.util` untuk record dengan dan tanpa koordinat.
- [ ] **PS-14 — Tampilan di silsilah & notifikasi.** Ikon "Persemayaman" pada orang wafat yang punya data makam (editor, halaman keluarga, mobile). Notifikasi perubahan hanya ke kerabat (F5-14). Tidak ada poin gamification per pindaian.
  DoD: typecheck web/mobile bersih, notifikasi tidak terkirim ke pihak di luar graf.

#### Tahap 6 — Uji & rilis

- [ ] **PS-15 — E2e penuh + uji privasi.** Spec `burial.e2e-spec.ts` mencakup wewenang, CAS, foto, kode/regenerasi, halaman publik per visibilitas, dan merge.
  DoD: spec lulus (Postgres + Redis, setelah izin), tidak ada field privat di respons publik.
- [ ] **PS-16 — Uji cetak fisik & panduan pengguna.** Cetak sampel di minimal dua media (mis. stainless grafir & akrilik UV), uji pindai di luar ruang (terik, teduh, basah), lalu tulis panduan singkat di aplikasi.
  DoD: dokumentasi hasil uji + ukuran minimal yang terbukti terbaca.

#### Lanjutan (opsional, setelah inti stabil)

- [ ] **PS-17 — Pengingat haul/peringatan** (3/7/40/100/1000 hari, haul tahunan Masehi/Hijriah), bisa dipilih per keluarga.
- [ ] **PS-18 — Peta makam keluarga**: semua makam leluhur dalam satu peta + rencana rute ziarah, terhubung ke fitur Doa Arwah (`FUTURE-FEATURES.md`).
- [ ] **PS-19 — Kirim doa / buku kenangan** dengan moderasi keluarga.
- [ ] **PS-20 — Mode offline halaman QR** (PWA cache) untuk area makam tanpa sinyal.
- [ ] **PS-21 — Cetak massal label QR** beberapa leluhur dalam satu PDF.

### Keputusan yang perlu dikonfirmasi pemilik produk

- [ ] **Jalur QR permanen:** `digsan.id/m/<kode>`? Setelah dicetak tidak bisa diubah dan wajib dijaga selamanya.
- [ ] **Batas "kerabat terdekat"** yang boleh mengubah langsung: pasangan + anak + orang tua + saudara kandung? Apakah cucu juga?
- [ ] **Default visibilitas lokasi:** publik untuk TPU, keluarga untuk makam pribadi?
- [ ] **Teks preset doa per agama:** teks apa yang dipakai, dan siapa yang memvalidasi isinya?
- [ ] **Cetak plakat:** apakah digsan.id akan memfasilitasi/menjual cetak plakat QR (kerja sama vendor grafir), atau cukup unduhan mandiri?
