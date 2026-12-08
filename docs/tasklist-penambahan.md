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

- [x] **CMS-01 — Model & migrasi.** `CmsHeroSlide`, `CmsCounter`, `CmsTestimonial`, `CmsArticle` (type NEWS/INFO/ANNOUNCEMENT/EVENT + field event) sesuai rancangan. **DoD:** `prisma migrate` terbuat & teraplikasi di dev; typecheck API bersih.
- [x] **CMS-02 — CRUD admin hero/counter/testimoni.** `GET/POST/PATCH/DELETE /admin/cms/hero-slides|counters|testimonials` dengan guard `@Roles('admin','super_admin')`, validasi (rating 1–5, counter DYNAMIC wajib sumber dikenal, slide wajib gambar). **DoD:** terverifikasi live (non-admin 403; CRUD round-trip).
- [x] **CMS-03 — CRUD admin artikel.** + transisi status `publish/unpublish/archive`; slug otomatis dari judul, unik, disanitasi, dikunci setelah terbit; event wajib `eventStartAt` bila type EVENT. **DoD:** terverifikasi live; draft tidak bocor ke endpoint publik.
- [x] **CMS-04 — Upload gambar CMS.** `POST /admin/cms/uploads` pola multer advertising (≤5 MB, image only, nama acak) ke `public/uploads/cms/`. **DoD:** unggahan tersaji di `/api/uploads/cms/…`.
- [x] **CMS-05 — Counter dinamis.** Resolver murni sumber → nilai: REGISTERED_USERS, PERSONS, FAMILY_UNITS, UNIONS, TREES, WORKERS; format singkat (12480 → `12K` + suffix). Teruji unit. **DoD:** uji unit lulus; query count ringan.
- [x] **CMS-06 — Endpoint publik.** `GET /public/cms/home` (bundel: slide aktif, counter ter-resolve, testimoni, N artikel terbaru, N event terdekat), `GET /public/cms/articles?type&page`, `GET /public/cms/events?when&page`, `GET /public/cms/articles/:slug` (404 untuk draft/arsip). Cache pendek + invalidasi saat simpan. **DoD:** terverifikasi live end-to-end: konten yang ditulis admin muncul di endpoint publik; draft/arsip tidak pernah tampil; tanpa login.

#### Tahap 2 — Panel admin web (fitur dapat dikelola)

- [x] **CMS-07 — Bagian `/admin/cms` + navigasi.** Entri di layout admin, 4 sub-halaman. **DoD:** `admin` melihat menu; non-admin tidak.
- [x] **CMS-08 — Admin hero.** Daftar slide (thumbnail, aktif, urutan naik/turun), tambah/edit dengan upload gambar, pratinjau. **DoD:** urutan & saklar aktif tersimpan dan tercermin di endpoint publik.
- [x] **CMS-09 — Admin counter.** Editor per butir: label, **pilihan mode statis/dinamis**, nilai statis / sumber dinamis + pratinjau nilai terhitung saat ini, suffix, urutan, aktif. **DoD:** kedua mode terverifikasi live ke endpoint publik.
- [x] **CMS-10 — Admin testimoni.** Daftar + editor (nama, peran, isi, rating bintang, foto opsional). **DoD:** CRUD round-trip live.
- [x] **CMS-11 — Admin artikel.** Tabel berfilter (jenis/status), editor markdown dengan pratinjau, sampul, field event (tanggal/lokasi/URL), tombol terbitkan/tarik/arsipkan. **DoD:** artikel ditulis → terbit → tampil di endpoint publik; edit slug terkunci setelah terbit.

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

---

## Fitur Halaman Investasi (`/invest/[slug]`)

Rancangan lengkap: `docs/build-fitur-investasi.md`. Visualisasi materi investor (`docs/investor/`) menjadi halaman dinamis ber-allowlist: nilai investasi/plan/proyeksi/risiko berbeda per halaman, diisi lewat field terstruktur, dengan kalkulator interaktif dan statistik yang dihitung otomatis dari nilai input. Berbagi infrastruktur dengan fitur CMS (renderer markdown aman, pola panel admin, upload) tetapi model datanya terpisah — konten investasi rahasia per-halaman, bukan publik.

### Permintaan wajib (dari pengguna)

1. Halaman khusus seperti landing page dengan URL unik `/invest/nama-halaman`.
2. Hanya dapat diakses seseorang yang login dengan akun yang dibuatkan/diizinkan admin.
3. Admin dapat membuat satu atau lebih halaman investasi — nilai (besar investasi, plan, proyeksi, risiko, dst.) berbeda per halaman dan dapat diedit lewat field yang disediakan.
4. Kalkulator bawaan + statistik otomatis yang menyesuaikan nilai input dan tampil di bagian yang membutuhkannya.

> **Catatan implementasi backend (2026-12-08):** CMS-01 s/d CMS-06 dan INV-01 s/d INV-05 selesai sisi API — migrasi `20261208130000_cms_invest` teraplikasi, uji unit 17/17 (cms.util + invest-calc.util), verifikasi live 36/36 klaim: guard non-admin 403; CRUD hero/counter/testimoni/artikel round-trip; slug terkunci setelah terbit; draft tidak pernah bocor ke publik; counter dinamis ter-resolve format `12.4K+`; bundle home tanpa login; untuk investasi: 404 (bukan 403) untuk non-allowlist, equity 20%/post-money/alokasi/proyeksi terhitung benar, akun investor baru + password sekali-tampil bisa login, cabut akses menutup halaman, `copyFrom` menyalin variabel. Belum: CMS-04 diuji lewat endpoint tapi belum diverifikasi file tersaji (pola sama dengan evidence yang sudah terbukti); panel admin web (CMS-07+), landing dinamis (CMS-12+), UI investasi (INV-06+).

### Butir tugas

#### Tahap 1 — Fondasi & model

- [x] **INV-01 — Model Prisma + migrasi.** `InvestPage`, `InvestSection`, `InvestVariable`, `InvestAccess` persis rancangan §6. **DoD:** migrasi ter-generate & teraplikasi dev; prisma generate bersih.
- [x] **INV-02 — Modul hitung murni `invest-calc.util.ts` + uji.** Casting variabel per kind; turunan (equity aktual, post-money, dana per kategori, proyeksi Y1–Y5 dari asumsi); tidak ada div-by-zero/NaN — input kosong menghasilkan sel kosong, bukan error. **DoD:** uji unit meliputi tabel contoh dari `03-financial-projections.md`; seluruh rumus terdokumentasi di kode.
- [x] **INV-03 — Service + endpoint admin CRUD halaman/section/variabel.** Guard role admin; validasi kind variabel; slug unik; `copyFrom` untuk menggandakan halaman. **DoD:** uji/service terhadap dev DB atau e2e menyatakan: buat → isi variabel → gandakan → nilai ikut tersalin.

#### Tahap 2 — Kontrol akses (kritis)

- [x] **INV-04 — Allowlist + endpoint investor.** `GET /invest/pages` (milik sendiri) dan `GET /invest/:slug` — 404 (bukan 403) untuk non-allowlist termasuk pengguna terdaftar lain; admin selalu boleh. **DoD:** diverifikasi live: investor A membuka halamannya (200), membuka halaman investor B (404), anonim diarahkan login.
- [x] **INV-05 — Manajemen akses admin.** Tambah akun yang sudah ada by email; buat akun baru (nama+email, password sistem-acak atau ditentukan) dengan password awal sekali-tampil; cabut akses. **DoD:** akun baru bisa login dan langsung melihat halamannya; password tidak pernah tampil kedua kali; mencabut akses langsung menutup halaman.

#### Tahap 3 — Halaman investor

- [ ] **INV-06 — Renderer `/invest/[slug]`** (apps/web): semua jenis section §4.2 kecuali kalkulator; statistik & tabel proyeksi membaca hasil hitung server; grafik alokasi SVG sederhana; print-friendly. **DoD:** typecheck bersih; halaman lengkap tampil dari data dummy; narasi markdown aman (uji payload XSS).
- [ ] **INV-07 — Kalkulator interaktif.** Slider/input jumlah investasi; output live equity %, post-money, proyeksi nilai & ROI; memakai modul calc yang sama (di-share ke klien); rentang min-max dari config section; disclaimer "proyeksi, bukan janji imbal hasil" selalu tampil. **DoD:** mengubah input mengubah semua output secara konsisten dengan rumus server (bandingkan nilai yang sama).
- [ ] **INV-08 — Indeks `/invest`**: daftar halaman milik pengguna + tautan kelola untuk admin. **DoD:** investor hanya melihat halamannya; pengguna tanpa akses apa pun melihat keadaan kosong yang sopan.

#### Tahap 4 — Panel admin & konten awal

- [ ] **INV-09 — Panel admin `/admin/invest`.** Daftar halaman + buat baru; editor tab Section (tambah/urut/sembunyi/isi per jenis), tab Variabel (field per kind), tab Akses, tab Pratinjau. **DoD:** admin bisa membangun satu halaman lengkap tanpa menyentuh DB; pratinjau persis tampilan investor.
- [ ] **INV-10 — Migrasi konten awal.** Seed satu kali: halaman template dari `docs/investor/*.md` — section narrative per dokumen, keyvalue term sheet, projection/useOfFunds/calculator menunggu variabel, risk/SWOT/FAQ dari dokumen 08/10. **DoD:** template terbuka utuh di `/invest/template` (atau slug terpilih) oleh admin; variabel kosong tampil sebagai "—", bukan error.

#### Tahap 5 — Penguat

- [ ] **INV-11 — Uji & hardening.** E2e alur lengkap (buat halaman → isi variabel → undang akun → investor login → hitung konsisten → cabut akses → 404). **DoD:** suite lulus; tidak ada endpoint yang membocorkan judul/slug halaman yang tidak berhak.
- [ ] **INV-12 — Dokumentasi operasional.** Panduan admin: cara menggandakan template per investor, variabel yang dikenal sistem & rumusnya, cara menyampaikan password awal. **DoD:** masuk `docs/`, tertaut dari rancangan.

### Keputusan yang perlu dikonfirmasi (INV-00)

- [ ] Setuju kalkulator menampilkan proyeksi ROI dengan disclaimer tegas? (implikasi hukum "janji imbal hasil")
- [ ] Indeks `/invest` untuk investor: tampilkan daftar halaman yang diizinkan, atau akses hanya lewat tautan langsung? (usulan: tampilkan — lebih ramah, tidak mengurangi keamanan)
- [ ] Akun investor = akun aplikasi biasa (bisa membuat silsilah)? (usulan: ya)
- [ ] Slug halaman investasi: bebas dipilih admin, atau sistem mengusulkan slug panjang tak-tebak? (usulan: bebas, keamanan dari allowlist)

---

## Fitur World Tree (dari tasklist-perbaikan Fase 6)

**Konsep.** Lingkaran pusat bersimbol asal-usul manusia (Adam & Hawa), cincin konsentris = generasi,
cincin terluar = pengguna digsan.id. Setiap pengguna menarik garis ke dalam melalui leluhur yang sudah
diketahui; saat dua keluarga menemukan leluhur yang sama, garisnya **bertemu**. Di antara leluhur terjauh yang
diketahui dan pusat, digambar garis putus-putus *"jalur belum terlacak"*, mengundang pengguna mengisi
slot kosong (ayah, ibu, kakek, nenek, buyut, …).

**Catatan desain yang perlu diputuskan**

- Koneksi ke pusat bersifat **simbolis/ilustratif**, bukan klaim genealogis; tampilkan disclaimer. Label &
  visibilitas simpul pusat sebaiknya dapat diatur admin karena pengguna berasal dari latar keyakinan beragam.
- Data silsilah sebenarnya berbentuk **DAG** (bukan pohon murni) karena pedigree collapse; layout hierarki D3
  butuh pohon, jadi DAG perlu dipotong menjadi pohon tampilan (node ganda dengan penanda) atau memakai
  layout radial kustom.
- Skala: SVG nyaman hingga ±2–5 ribu node; Canvas untuk puluhan ribu; WebGL (PixiJS / deck.gl / sigma.js)
  untuk ratusan ribu ke atas, dengan agregasi (cluster per keluarga/marga/daerah) dan *semantic zoom*.

**Kemampuan D3.js yang relevan:** `d3-hierarchy` (`d3.tree` / `d3.cluster` dengan `size([2π, radius])` untuk
layout radial), `d3.linkRadial` (konektor melengkung), `d3-zoom` (zoom/pan), `d3-transition` (animasi fokus),
`d3-scale` (warna per generasi), `d3-force` (opsional, untuk cluster), `d3-quadtree` (hit-test cepat pada
Canvas). D3 tidak menggambar WebGL; untuk skala sangat besar D3 dipakai untuk layout & matematika, dan
render diserahkan ke Canvas/WebGL.

**6A — Dummy *Future Concept* (frontend saja, bisa dikerjakan sekarang, tidak bergantung Fase 0–5)**

- [ ] **F6-01 — Tambah dependensi** `d3` (pin versi stabil yang sudah lama rilis, mis. `7.9.0`) + `@types/d3` di `apps/web` (saat ini belum ada library visualisasi graf di repo).
- [ ] **F6-02 — Generator data sintetis ber-seed** (deterministik): ±300–1.500 "pengguna" di cincin luar, kedalaman leluhur acak 1–8 generasi, beberapa leluhur bersama untuk memperlihatkan konvergensi, slot kosong.
- [ ] **F6-03 — Komponen `WorldTreeConcept.tsx`** (client-only, `dynamic(..., { ssr: false })`): layout radial, simpul pusat, cincin generasi berlabel (Diri, Orang Tua, Simbah, Buyut, Canggah, …), garis konvergensi, garis putus-putus "belum terlacak", zoom/pan, tooltip saat hover, klik untuk fokus satu cabang (menampilkan slot leluhur kosong 2ⁿ).
- [ ] **F6-04 — Halaman `/world-tree`** dengan heading & badge **"Future Concept"**, penjelasan singkat, legenda, disclaimer simbolis, CTA "Lengkapi leluhur Anda" → `/tree`. Tambahkan kotak status "World Tree — Coming Soon/Inactive" di dashboard, mengikuti pola kotak status yang sudah ada.
- [ ] **F6-05 — Aksesibilitas & tema:** dark mode, `prefers-reduced-motion`, tampilan mobile (versi sederhana/statis), teks alternatif.
- [ ] **F6-06 — (Opsional) Teaser di `apps/landing`** berupa SVG/gambar ringan.
- [ ] **F6-07 — Pengaturan admin** label & tampil/tidaknya simpul pusat (via `AppConfig`).

**6B — World Tree dengan data nyata (setelah Fase 3; skala besar setelah Fase 7)**

- [ ] **F6-08 — Job pra-komputasi layout** dari graf `Person/Parentage` → snapshot layout per tingkat zoom (LOD), disimpan & di-cache (Redis/CDN).
- [ ] **F6-09 — API** `GET /world-tree/overview`, `GET /world-tree/branch/:personId`, `GET /world-tree/viewport?…` (hanya node dalam viewport).
- [ ] **F6-10 — Privasi:** orang hidup ditampilkan anonim (titik) kecuali opt-in publik; anak di bawah umur & Parentage sensitif tidak pernah tampil; hanya agregat untuk cabang privat.
- [ ] **F6-11 — "Temukan tempat saya" & "Apa hubungan saya dengan X?"** (memakai API jalur hubungan Fase 7).
- [ ] **F6-12 — Deteksi konvergensi** (dua keluarga berbagi leluhur) → rekomendasi koneksi (selaras dengan *Asisten/Helper* di `FUTURE-FEATURES.md`) + poin pengabdian untuk mengisi slot leluhur & konvergensi yang terkonfirmasi.
- [ ] **F6-13 — Renderer Canvas/WebGL** saat node terlihat > ±5.000; D3 tetap untuk layout.
- [ ] **F6-14 — Mobile (Flutter):** WebView atau `CustomPainter` dengan data LOD yang sama.

---

## Arsitektur Hybrid PostgreSQL + Graph DB (dari tasklist-perbaikan Fase 7)

**Rekomendasi:** PostgreSQL tetap **Source of Truth** (profil, foto, akun, transaksi, artikel, langganan,
*dan* fakta silsilah). Graph DB hanya **proyeksi baca** (read model) untuk query multi-hop. Adopsi
dilakukan **bertahap berdasarkan ukuran & benchmark**, bukan sejak awal:

| Tahap | Kapan | Teknologi |
|---|---|---|
| 1 | Sekarang s/d jutaan Person | PostgreSQL recursive CTE + tabel closure leluhur terbatas kedalaman (cepat untuk leluhur/keturunan & leluhur bersama) |
| 2 | Query jalur hubungan mulai lambat, ingin Cypher tanpa server baru | **Apache AGE** (ekstensi PostgreSQL, openCypher; kompatibel PostgreSQL 16 yang dipakai di `docker-compose.yml`) — tetap satu database, tanpa sinkronisasi |
| 3 | Skala sangat besar / beban query graf tinggi | **Neo4j** sebagai microservice silsilah terpisah, disinkronkan dari PostgreSQL |

Catatan pencarian "sepupu derajat ke-12": leluhur bersama berada 13 generasi ke atas (≤ 2¹³ ≈ 8.192 slot
leluhur per orang, sering jauh lebih sedikit karena pedigree collapse & data tidak lengkap). Pencarian
dua arah (leluhur A ∩ leluhur B) masih realistis di PostgreSQL dengan indeks/closure table. Neo4j paling
unggul untuk *shortest path* yang mencampur jalur darah + pernikahan pada graf sangat besar dan pola
multi-hop yang beragam.

**Tasklist**

- [ ] **F7-01 — ADR & benchmark.** Dataset sintetis 1 juta & 10 juta Person. Query: leluhur kedalaman 15, keturunan, leluhur bersama, derajat sepupu, *shortest path* lewat darah+pernikahan. Bandingkan PostgreSQL CTE/closure vs Apache AGE vs Neo4j (latensi p95, RAM, biaya operasional di VPS IDCloudHost). Tetapkan ambang pindah tahap.
- [ ] **F7-02 — Optimasi PostgreSQL dulu:** tabel `PersonAncestor(personId, ancestorId, depth, viaKinds)` dibatasi kedalaman (mis. 15), dipelihara via job/trigger saat `Parentage` berubah; endpoint kinship memakai irisan dua arah.
- [ ] **F7-03 — `GraphRepository` interface** (sudah disiapkan di F1-02) dengan implementasi `PostgresGraphRepository`; tambah `AgeGraphRepository` / `Neo4jGraphRepository` tanpa mengubah service di atasnya.
- [ ] **F7-04 — Skema proyeksi graf (minimal data):** `(:Person {id, sex, birthYear, vitalStatus, privacy, isPlaceholder})`, `(:Union {id, status})`, `[:PARENT_OF {kind, certainty, visibility}]`, `[:PARTNER_IN]` (Person → Union), `[:CHILD_OF_UNION]`. Union dimodelkan sebagai **node** agar anak bisa dikaitkan ke ikatan tertentu. Disarankan **tanpa nama/PII** (pencarian nama tetap di PostgreSQL) supaya permukaan kebocoran data kecil; jika nama tetap disimpan, perlakukan sebagai replika yang ikut aturan privasi.
- [ ] **F7-05 — Sinkronisasi andal:** tabel `GraphOutbox` ditulis dalam **transaksi yang sama** dengan perubahan `Person/Parentage/Union`; worker (berbasis Redis yang sudah ada di stack) mengonsumsi secara idempoten & berurutan per Person; job *full rebuild*; rekonsiliasi harian (hitung & bandingkan checksum); metrik lag.
- [ ] **F7-06 — API silsilah lanjutan:** `GET /genealogy/relation?from=&to=` → jalur + label ("sepupu derajat ke-12, 1 kali tersingkir"), `GET /genealogy/common-ancestors`, `GET /genealogy/cousins?degree=n`. Alur: graph DB mengembalikan ID node & edge → backend mengambil profil dari PostgreSQL dalam **satu batch** (`WHERE id IN (...)`) → filter privasi diterapkan **di backend setelah hidrasi** (selain pre-filter di query graf).
- [ ] **F7-07 — Degradasi aman:** jika graph service tidak tersedia, fallback ke implementasi PostgreSQL (dengan batas kedalaman) alih-alih error.
- [ ] **F7-08 — Infrastruktur:** service baru di `docker/docker-compose.yml` (tidak diekspos publik, auth wajib), variabel di `env.validation.ts`, backup terjadwal, sizing RAM (heap + page cache), update `docs/DEPLOY_IDCLOUDHOST.md`. Catat lisensi: Neo4j Community (GPLv3) tanpa clustering/hot backup; fitur tersebut ada di Enterprise (berbayar). Apache AGE berlisensi Apache 2.0.
- [ ] **F7-09 — Keamanan & privasi graf:** query graf tidak pernah dipanggil langsung dari klien; batas kedalaman & timeout per query; rate limit untuk endpoint pencarian hubungan (mencegah pemetaan massal jaringan keluarga orang lain).
- [ ] **F7-10 — Load test** sesuai target F7-01 sebelum dipakai World Tree (F6-08 dst.).

---
