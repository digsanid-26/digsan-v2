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

---

## Fitur CMS (Homepage Dinamis)

> Rancangan lengkap: `docs/build-fitur-cms.md`.
> Mengubah homepage `digsan.id` (`apps/landing`) yang statis menjadi dinamis dan dapat
> dikelola admin: **hero** banner (slide bergambar), **grow counter** (statis/dinamis),
> **testimoni**, **news** (berita/informasi/pengumuman), dan **event** kegiatan publik.
> Konten ditulis lewat panel admin web `/(dashboard)/admin/cms` — tanpa deploy ulang.

### Permintaan pemilik produk (wajib)

1. **Hero**: gambar/image banner; bila lebih dari satu, kumpulan gambar dengan navigasi slide.
2. **Grow counter**: angka statistik dengan opsi **statis** atau **dinamis** per butir, dipilih admin.
3. **Testimoni**: dikelola admin (menggantikan yang hardcoded sekarang).
4. **News**: artikel yang dibuat admin — berita, informasi, maupun pengumuman.
5. **Event**: artikel tipe kegiatan yang diset untuk **publik/umum**.

### Tasklist

#### Tahap 1 — Fondasi data & API

- [ ] **CMS-01 — Model & migrasi.** `CmsHeroSlide`, `CmsCounter`, `CmsTestimonial`, `CmsArticle` (type NEWS/INFO/ANNOUNCEMENT/EVENT + field event) sesuai rancangan. **DoD:** `prisma migrate` terbuat & teraplikasi di dev; typecheck API bersih.
- [ ] **CMS-02 — CRUD admin hero/counter/testimoni.** `GET/POST/PATCH/DELETE /admin/cms/hero-slides|counters|testimonials` dengan guard `@Roles('admin','super_admin')`, validasi (rating 1–5, counter DYNAMIC wajib sumber dikenal, slide wajib gambar). **DoD:** terverifikasi live (non-admin 403; CRUD round-trip).
- [ ] **CMS-03 — CRUD admin artikel.** + transisi status `publish/unpublish/archive`; slug otomatis dari judul, unik, disanitasi, dikunci setelah terbit; event wajib `eventStartAt` bila type EVENT. **DoD:** terverifikasi live; draft tidak bocor ke endpoint publik.
- [ ] **CMS-04 — Upload gambar CMS.** `POST /admin/cms/uploads` pola multer advertising (≤5 MB, image only, nama acak) ke `public/uploads/cms/`. **DoD:** unggahan tersaji di `/api/uploads/cms/…`.
- [ ] **CMS-05 — Counter dinamis.** Resolver murni sumber → nilai: REGISTERED_USERS, PERSONS, FAMILY_UNITS, UNIONS, TREES, WORKERS; format singkat (12480 → `12K` + suffix). Teruji unit. **DoD:** uji unit lulus; query count ringan.
- [ ] **CMS-06 — Endpoint publik.** `GET /public/cms/home` (bundel: slide aktif, counter ter-resolve, testimoni, N artikel terbaru, N event terdekat), `GET /public/cms/articles?type&page`, `GET /public/cms/events?when&page`, `GET /public/cms/articles/:slug` (404 untuk draft/arsip). Cache pendek + invalidasi saat simpan. **DoD:** terverifikasi live end-to-end: konten yang ditulis admin muncul di endpoint publik; draft/arsip tidak pernah tampil; tanpa login.

#### Tahap 2 — Panel admin web (fitur dapat dikelola)

- [ ] **CMS-07 — Bagian `/admin/cms` + navigasi.** Entri di layout admin, 4 sub-halaman. **DoD:** `admin` melihat menu; non-admin tidak.
- [ ] **CMS-08 — Admin hero.** Daftar slide (thumbnail, aktif, urutan naik/turun), tambah/edit dengan upload gambar, pratinjau. **DoD:** urutan & saklar aktif tersimpan dan tercermin di endpoint publik.
- [ ] **CMS-09 — Admin counter.** Editor per butir: label, **pilihan mode statis/dinamis**, nilai statis / sumber dinamis + pratinjau nilai terhitung saat ini, suffix, urutan, aktif. **DoD:** kedua mode terverifikasi live ke endpoint publik.
- [ ] **CMS-10 — Admin testimoni.** Daftar + editor (nama, peran, isi, rating bintang, foto opsional). **DoD:** CRUD round-trip live.
- [ ] **CMS-11 — Admin artikel.** Tabel berfilter (jenis/status), editor markdown dengan pratinjau, sampul, field event (tanggal/lokasi/URL), tombol terbitkan/tarik/arsipkan. **DoD:** artikel ditulis → terbit → tampil di endpoint publik; edit slug terkunci setelah terbit.

#### Tahap 3 — Landing page (fitur tampil ke publik)

- [ ] **CMS-12 — Hero carousel.** Komponen client di landing: slide bergambar dengan panah + indikator + auto-maju pelan; teks overlay judul/subjudul/CTA per slide. **Fallback hero teks sekarang bila tidak ada slide aktif atau API gagal.** **DoD:** typecheck landing bersih; tampil benar di desktop+mobile; tanpa slide = tampilan lama.
- [ ] **CMS-13 — Counter & testimoni dinamis.** Homepage memakai data `/public/cms/home` dengan fallback statis; render server-side dengan revalidate pendek. **DoD:** konten admin tampil; fallback terbukti (API mati → konten statis).
- [ ] **CMS-14 — Seksi kabar & kegiatan di homepage.** Kartu artikel terbaru + kegiatan mendatang; seksi hanya dirender bila ada isi; tautan navbar kondisional. **DoD:** tidak ada seksi kosong; urutan event dari yang terdekat, yang lewat berlabel "telah berlangsung".
- [ ] **CMS-15 — Halaman indeks & detail.** `/berita`, `/berita/[slug]`, `/kegiatan`, `/kegiatan/[slug]` di landing; markdown dirender aman (tanpa HTML mentah); paginasi indeks. **DoD:** semua halaman render server-side; artikel draft 404; XSS tidak mungkin (uji dengan payload `<script>`/`<img onerror>`).

#### Tahap 4 — Penguat

- [ ] **CMS-16 — Uji & hardening.** E2e API untuk alur lengkap (buat draft → terbit → tampil → arsip → hilang); uji counter dinamis terhadap data nyata; verifikasi cache invalidation. **DoD:** suite lulus; tidak ada query N+1 di endpoint home.
- [ ] **CMS-17 — Migrasi konten awal.** Seed satu kali (bukan migration): slide default opsional, 4 counter yang sekarang hardcoded (mode statis), 3 testimoni sekarang — supaya homepage tidak berubah tampilannya saat fitur pertama dinyalakan. **DoD:** setelah seed, homepage identik dengan sebelum CMS.
- [ ] **CMS-18 — Dokumentasi operasional.** Panduan singkat admin (format gambar hero, ukuran disarankan, cara kerja mode counter). **DoD:** masuk `docs/`, tertaut dari rancangan.

### Keputusan yang perlu dikonfirmasi (CM-01)

- [ ] Jenis news (NEWS/INFO/ANNOUNCEMENT): label visual saja dalam satu indeks, atau indeks terpisah? (usulan: satu indeks)
- [ ] Posisi carousel: menggantikan hero teks atau banner di atasnya? (usulan: menggantikan dengan overlay teks; hero lama = fallback)
- [ ] Format dinamis: `12K+` atau `12,4 rb+`? (usulan: `12K+` konsisten dengan sekarang)
- [ ] Setuju: tanpa komentar/reaksi artikel di tahap pertama?
- [ ] Testimoni murni tulisan admin, atau ada alur kirim-setujui dari pengguna kelak? (tahap pertama: admin)
