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

- [x] **PS-01 — Model `Burial`, `BurialPhoto`, `BurialCodeAlias`.** Migration aditif (enum `BurialPlaceKind`, `BurialPhotoKind`; visibilitas memakai `PersonPrivacy`). Relasi 1:1 ke `Person` (`personId @unique`).
  DoD: `prisma migrate diff` bersih, migration diterapkan ke DB dev **setelah izin**, `prisma generate` & typecheck API bersih.
- [x] **PS-02 — Aturan wewenang di `permissions.util.ts`.** Aksi baru `burial.edit`:
  - DIRECT: steward + pasangan/anak/orang tua/saudara kandung + wali early-access
  - PROPOSAL: kerabat terhubung lain
  - DENY: selain itu

  Aksi `burial.qr` hanya untuk pihak DIRECT. Kedua aksi hanya berlaku bila Person `DECEASED` dan bukan placeholder/tombstone.
  DoD: uji unit `decide()` untuk tiap peran, termasuk Person hidup → DENY.
- [x] **PS-03 — `BurialService` + endpoint baca/tulis.** `GET/PUT /genealogy/persons/:id/burial`:
  - compare-and-swap `version` (409 bila basi)
  - riwayat perubahan (pola `PersonRevision`)
  - jalur proposal untuk peran PROPOSAL
  - penyaringan sengketa (pola F2-07)
  - validasi koordinat & panjang teks

  DoD: uji unit aturan murni + e2e: kerabat terdekat menulis langsung, cucu menghasilkan proposal, orang luar 403, versi basi 409.

#### Tahap 2 — Editor web

- [x] **PS-04 — Tab "Persemayaman" di `PersonPanel`** (editor `/tree`), hanya untuk orang wafat. Form identitas makam, tanggal (+ Hijriah), epitaf, preset doa, visibilitas lokasi.
  DoD: typecheck + lint web bersih. Orang hidup tidak melihat tab. Peran PROPOSAL melihat tombol "Usulkan".
- [x] **PS-05 — Unggah foto makam.**
  - kompresi klien (sisi maks. 1600px, ±80%)
  - multer disk ke `uploads/burials/`
  - validasi MIME/ukuran (5 MB, maks. 10 foto)
  - **hapus EXIF**
  - urutan, foto utama, caption, hapus

  DoD: e2e unggah → foto tampil. File ber-EXIF-GPS terbukti bersih setelah disimpan. File non-gambar ditolak.
- [x] **PS-06 — Pin lokasi di peta (web).** Leaflet + OpenStreetMap, dimuat dinamis (`ssr:false`): klik/geser pin, tampilkan akurasi, cari alamat (opsional).
  DoD: koordinat tersimpan dan tampil ulang dengan benar. Halaman lain tidak ikut memuat Leaflet (cek ukuran bundle).

#### Tahap 3 — QR & halaman publik (fitur siap dipakai)

- [x] **PS-07 — Kode publik & manajemen QR.** Kode 8 karakter base32 tanpa huruf ambigu, unik, tidak pernah dipakai ulang. Bisa diaktifkan, dinonaktifkan, dan diregenerasi. Kode lama masuk `BurialCodeAlias`.
  DoD: uji unit generator (alfabet, panjang, retry saat tabrakan). E2e regenerasi: kode lama menampilkan "QR ini sudah diganti".
- [x] **PS-08 — Unduh QR: SVG / PNG / PDF label.**
  - library `qrcode` di API (cek dulu; versi dirilis ≥ 7 hari)
  - error correction **H**, quiet zone ≥ 4 modul
  - PDF label 3×3 / 5×5 / 7×7 cm: nama, tahun, "Pindai untuk doa & info", kode cadangan, garis potong
  - halaman unduhan memuat **panduan media cetak awet**

  DoD: SVG terbaca oleh dua aplikasi pemindai berbeda. Cetak fisik 3×3 cm terbaca dari ±20 cm. Hanya pihak berwenang yang bisa mengunduh.
- [x] **PS-09 — Halaman publik `/m/[kode]`** (Next.js, mobile-first, ringan). Isi halaman:
  - foto & nama almarhum (+ bin/binti dari graf, bisa dimatikan)
  - tanggal lahir–wafat (+ Hijriah), epitaf, doa (bisa dilipat)
  - TPU/blok/petak/petunjuk arah, peta, dan tombol **"Arahkan ke makam"**
  - galeri foto, tautan halaman keluarga
  - "Saya keluarga – masuk" dan "Laporkan QR salah tempel"
  - Open Graph untuk WhatsApp, `noindex` default

  DoD: Lighthouse mobile ≥ 90. Orang hidup / QR nonaktif menampilkan pesan netral tanpa nama. Lokasi KELUARGA/PRIVAT tidak bocor di HTML/JSON. GET publik tidak menulis apa pun. Rate limit aktif.

#### Tahap 4 — Mobile

- [x] **PS-10 — "Catat makam di sini" (Flutter).** Tambah `geolocator`, `flutter_map`, `image_picker`, `url_launcher` (versi dirilis ≥ 7 hari) beserta izin lokasi/kamera Android & iOS. Ambil GPS sampai akurasi < 15 m (atau terima manual), foto langsung dari kamera, lalu simpan ke endpoint yang sama.
  DoD: `flutter analyze` bersih, uji bloc/widget alur simpan, uji manual di perangkat nyata di luar ruang.
- [x] **PS-11 — Lihat & bagikan di mobile.** Tab Persemayaman di lembar orang, buka navigasi, bagikan tautan `/m/<kode>`, unduh/bagikan file QR.
  DoD: `flutter test` lulus, field setara dengan web.

#### Tahap 5 — Integrasi

- [x] **PS-12 — Merge/unmerge.** `MergeService` memindahkan `Burial`. Kalau kedua Person punya data makam, itu jadi **blocker** yang diselesaikan manusia. `unmerge` mengembalikannya lewat data undo.
  DoD: e2e merge (satu sisi punya makam; dua sisi → blocker), lalu unmerge.
- [x] **PS-13 — GEDCOM `BURI`.** Export F4-05 menambah `1 BURI / 2 DATE / 2 PLAC / 3 MAP / 4 LATI / 4 LONG`. Lokasi PRIVAT tidak diekspor.
  DoD: uji unit `gedcom.util` untuk record dengan dan tanpa koordinat.
- [x] **PS-14 — Tampilan di silsilah & notifikasi.** Ikon "Persemayaman" pada orang wafat yang punya data makam (editor, halaman keluarga, mobile). Notifikasi perubahan hanya ke kerabat (F5-14). Tidak ada poin gamification per pindaian.
  DoD: typecheck web/mobile bersih, notifikasi tidak terkirim ke pihak di luar graf.

#### Tahap 6 — Uji & rilis

- [x] **PS-15 — E2e penuh + uji privasi.** Spec `burial.e2e-spec.ts` mencakup wewenang, CAS, foto, kode/regenerasi, halaman publik per visibilitas, dan merge.
  DoD: spec lulus (Postgres + Redis, setelah izin), tidak ada field privat di respons publik.
- [~] **PS-16 — Uji cetak fisik & panduan pengguna.** *(protokol siap di `docs/uji-cetak-qr-persemayaman.md`; panduan dalam aplikasi sudah termuat ukuran minimal — menunggu hasil uji fisik oleh pengguna)* Cetak sampel di minimal dua media (mis. stainless grafir & akrilik UV), uji pindai di luar ruang (terik, teduh, basah), lalu tulis panduan singkat di aplikasi.
  DoD: dokumentasi hasil uji + ukuran minimal yang terbukti terbaca.

#### Lanjutan (opsional, setelah inti stabil)

- [x] **PS-17 — Pengingat haul/peringatan** (3/7/40/100/1000 hari, haul tahunan Masehi/Hijriah), bisa dipilih per keluarga.
- [ ] **PS-18 — Peta makam keluarga & pemetaan persemayaman presisi.** *(Diperluas 2026-12-30: bukan sekadar pin — tujuan utamanya adalah menemukan secara presisi di antara banyaknya gundukan/kijing di mana seorang kerabat dikuburkan, mis. membedakan "pekuburan kampung Ndukuh" vs "pekuburan kampung Bakung" sebagai area, lalu menunjuk kijing yang tepat di dalamnya.)* Persemayaman menjadi entitas area tersendiri yang dikurasi, didokumentasikan (termasuk foto drone dari atas), dipetakan kijing-per-kijing di atas blueprint aerial, baru kemudian dimanfaatkan untuk ziarah presisi. Dikerjakan berurutan:

##### Tahap 7a — Entitas area persemayaman & kurasi

- [x] **PS-18a — Model data `cemetery_areas`.** Nama (mis. "Pekuburan Kampung Ndukuh"), desa/kecamatan, pin umum (pusat area), batas area opsional (poligon), status (`PROPOSED`/`IN_REVIEW`/`VERIFIED`/`REJECTED`), pengusul, peninjau, catatan klarifikasi. Migrasi aditif; `burials` mendapat kolom opsional `cemetery_area_id` (teks TPU/blok/petak lama tetap ada — tidak ada migrasi data destruktif).
  DoD: migrasi + typecheck bersih; kode QR & halaman `/m/[kode]` yang sudah beredar tidak berubah perilaku.
- [x] **PS-18b — Alur usulan & peninjauan.** Admin atau anggota dengan level keanggotaan khusus (gerbangnya memakai irisan tier/paket MB-01 bila sudah ada; sementara: admin/pengurus) dapat mengusulkan area baru beserta pin umumnya. Usulan masuk antrean peninjauan: peninjau dapat meminta klarifikasi (pertanyaan↔jawaban tercatat), menyetujui, atau menolak dengan alasan. Area `VERIFIED` tampil di peta publik/daftar; yang belum hanya terlihat pengusul & peninjau.
  DoD: e2e — non-admin/non-level ditolak; klarifikasi bolak-balik teraudit; area belum VERIFIED tidak bocor ke publik.
- [x] **PS-18c — Dokumentasi lapangan & galeri area.** Foto dokumentasi di lokasi (pejalaran tanah, pintu masuk, penanda kampung) dan **foto drone dari atas**; EXIF/GPS dibuang seperti foto makam (PS-05); maks. resolusi lebih besar dari foto makam karena blueprint butuh detail. Satu galeri per area, satu foto dapat ditetapkan sebagai kandidat blueprint.
  DoD: e2e unggah — byte hasil bersih EXIF; galeri mengikuti visibilitas area.

##### Tahap 7b — Blueprint & geo-referensi

- [x] **PS-18d — Penetapan blueprint + titik kontrol.** Satu foto aerial yang memperlihatkan tata letak kijing dengan jelas ditetapkan sebagai **blueprint** peta detail. Geo-referensi lewat minimal **2 titik kontrol** (idealnya 3+): peninjau menandai titik yang sama di foto dan di peta (mis. sudut pagar, pohon besar, mushola) → sistem menghitung transformasi (posisi, skala, rotasi). Dokumentasikan dengan jujur di UI bahwa akurasi bergantung kualitas titik kontrol — bukan survei geodesi.
  DoD: uji unit murni transformasi (2 titik = fit persis; 3+ titik = least-squares + residu error ditampilkan ke peninjau).
- [x] **PS-18e — Overlay blueprint di peta interaktif.** Leaflet image-overlay dengan rotasi/opasitas; pengguna dapat membandingkan blueprint vs peta dasar OSM. Editor titik kontrol untuk menyempurnakan alignment (geser titik → transformasi dihitung ulang).
  DoD: typecheck web bersih; overlay tampil benar pada kasus uji dengan transformasi tidak-trivial (rotasi ≠ 0).

##### Tahap 7c — Pemetaan kijing/plot

- [x] **PS-18f — Editor penggambaran plot.** Di atas blueprint, peninjau/kontributor berwenang menggambar kotak/poligon per kijing → tersimpan sebagai `cemetery_plots` (koordinat dalam ruang blueprint, ditransformasikan ke lat/lng). Status plot: `UNIDENTIFIED` (belum diketahui siapa di situ) atau `IDENTIFIED`. Label opsional (mis. nomor urut, blok).
  DoD: uji unit transformasi bolak-balik blueprint↔latlng; e2e gambar/sunting/hapus plot dengan wewenang.
- [x] **PS-18g — Penautan makam ke plot.** `burials` dapat ditautkan ke plot IDENTIFIED. Satu plot dapat memuat lebih dari satu makam (kijing keluarga/kijing susun — umum di Jawa) — model harus jujur soal ini. Makam yang belum punya plot tetap memakai pin GPS biasa (PS-04/10) — blueprint adalah penyempurnaan, bukan kewajiban.
  DoD: e2e tautan/lepas; unmerge/merge makam tetap membawa tautan plot (PS-12 tidak regresi).
- [x] **PS-18h — Identifikasi & klarifikasi plot tak dikenal.** Kerabat yang mengetahui isi plot UNIDENTIFIED dapat **mengusulkan** identitas (menautkan almarhum/ah) — bukan menetapkan langsung. Konfirmasi oleh pihak kedua yang independen atau peninjau mengubah status jadi IDENTIFIED. Sengketa identitas plot mengikuti pola F2-07 (dibekukan + teraudit, bukan menimpa).
  DoD: e2e usulan → konfirmasi → teridentifikasi; usulan tunggal tidak cukup; konflik teraudit.

##### Tahap 7d — Penemuan presisi & ziarah (cakupan PS-18 asli)

- [x] **PS-18i — Peta makam keluarga.** Semua makam leluhur/kerabat yang boleh dilihat pengguna dalam satu peta, dikelompokkan per area persemayaman. Bila area punya blueprint: masuk mode blueprint — makam tampil di kijingnya yang sebenarnya, bukan sekadar pin acak.
  DoD: privasi per-visibilitas dihormati (PRIVATE/FAMILY tidak bocor); typecheck bersih.
- [x] **PS-18j — "Temukan makam ini".** Dari halaman makam/peta: highlight plot tujuan di blueprint, posisi pengguna (GPS) tampil di atas blueprint yang sama, jarak & arah ke plot. Mode ini harus tetap berguna di bawah teduhan pohon di mana GPS memburuk — tampilkan radius akurasi dengan jujur.
  DoD: uji manual di perangkat nyata di lokasi (seperti PS-10); flutter analyze bersih bila mobile ikut.
- [x] **PS-18k — Rencana rute ziarah + integrasi Doa Arwah.** Urutan kunjungan antar-plot dalam satu area dan antar-area (mis. Ndukuh → Bakung) + tautan ke fitur Doa Arwah (`FUTURE-FEATURES.md`).
  DoD: rute tersimpan per pengguna; dapat dibagikan ke kerabat.

##### Catatan desain PS-18 (disepakati saat penulisan tasklist)

- **Blueprint adalah penyempurnaan bertingkat, bukan prasyarat** — keluarga tanpa drone tetap memakai pin GPS + blok/petak teks seperti sekarang; nilai presisi datang begitu sebuah area dipetakan.
- **Satu plot bisa lebih dari satu makam** (kijing keluarga/susun) — jangan memodelkan 1:1.
- **Akurasi disampaikan jujur** — transformasi titik kontrol bukan survei geodesi; residu error titik kontrol ditampilkan ke peninjau, radius akurasi GPS ditampilkan ke peziarah.
- **Tidak ada identifikasi otomatis** — plot UNIDENTIFIED tidak pernah ditebak mesin; identitas selalu lewat usulan + konfirmasi manusia.
- **Legalitas drone di luar cakupan fitur** — pengoperasian drone adalah tanggung jawab pendokumentasi di lapangan (izin lingkungan/aturan setempat); aplikasi hanya menerima hasil foto.
- [x] **PS-19 — Kirim doa / buku kenangan** dengan moderasi keluarga. (2026-01-01) Peziarah mengirim tanpa akun di halaman `/m/[kode]`; pesan berstatus PENDING dan **tidak pernah tampil sebelum disetujui** lingkaran terdekat almarhum/ah (izin baru `burial.moderate` di matriks F2-01 — sama ketatnya dengan pengelolaan QR). Inbox moderasi di halaman `/ziarah`; penolakan tidak diberitahukan ke pengirim. e2e `verify-memorial-batch.js` M1–M10.
  DoD: migrasi `memorial_messages` (aditif) + typecheck bersih; endpoint publik hanya membaca APPROVED — teruji.
- [x] **PS-20 — Mode offline halaman QR** (PWA cache) untuk area makam tanpa sinyal. (2026-01-01) Service worker di landing (`public/sw.js`): navigasi `/m/*` network-first jatuh ke cache, aset statis + foto cache-first. **Batas jujur** (dokumentasikan di sw.js): hanya halaman yang pernah dibuka selagi ada sinyal yang tersaji offline — peziarah yang pertama kali memindai QR tepat di titik tanpa sinyal tidak terbantu; yang terbantu keluarga yang membuka halaman lebih dulu di rumah.
  DoD: tidak dapat diverifikasi e2e tanpa peramban — verifikasi build bersih + uji manual di perangkat nyata masih terbuka (sama seperti PS-10/18j).
- [x] **PS-21 — Cetak massal label QR** beberapa leluhur dalam satu PDF. (2026-01-01) `POST /genealogy/burials/qr-batch` — grid A4 label seragam (3/5/7 cm), maks. 40 per berkas. **All-or-nothing jujur**: satu saja di luar wewenang, seluruh batch ditolak — pengguna tidak pernah mengira semua ikut tercetak padahal sebagian tidak. UI mode «cetak massal» di `/ziarah` (centang makam ber-QR aktif). e2e B1–B5; label tunggal PS-08 tidak regresi (refactor berbagi `drawLabel`).
  DoD: e2e + typecheck bersih; regresi `verify-burial-qr` terjaga.

### Keputusan yang perlu dikonfirmasi pemilik produk

- [ ] **Jalur QR permanen:** `digsan.id/m/<kode>`? Setelah dicetak tidak bisa diubah dan wajib dijaga selamanya.
- [ ] **Batas "kerabat terdekat"** yang boleh mengubah langsung: pasangan + anak + orang tua + saudara kandung? Apakah cucu juga?
- [ ] **Default visibilitas lokasi:** publik untuk TPU, keluarga untuk makam pribadi?
- [ ] **Teks preset doa per agama:** teks apa yang dipakai, dan siapa yang memvalidasi isinya?
- [ ] **Cetak plakat:** apakah digsan.id akan memfasilitasi/menjual cetak plakat QR (kerja sama vendor grafir), atau cukup unduhan mandiri?

---


## Fitur Pusat Akun (Atur Akun) — AKUN

### Latar (temuan 2026-12-30, permintaan pemilik produk)

- Pengaturan akun belum ada sebagai pusat. Tautan «Profil Saya» di dropdown pengguna **salah alamat** — menunjuk `/dashboard`, padahal halaman `/profile` sudah ada tetapi tidak terjangkau.
- Admin tidak punya jalan menuju dasbor admin (18 subhalaman) kecuali menghafal URL.
- Profil publik `/id/[username]` masih hidup dan aktif dipakai sebagai tujuan berbagi — ia bagian dari pusat akun, bukan peninggalan yang dimigrasi.
- Data rekening bank/QRIS tersebar per-fitur (penjual market, pekerja) tanpa pemusatan.
- Belum ada konsep aktif/nonaktif aplikasi per pengguna.

### Tasklist

#### Tahap 1 — Jalan masuk & kerangka (fondasi, tanpa migrasi)

- [x] **AKUN-01 — Perbaiki dropdown pengguna.** «Profil Saya» menunjuk ke `/akun` (bukan `/dashboard`); tambah «Atur Akun»; bagi pemegang peran admin/super_admin tambahkan «Dasbor Admin». Rapi: entri duplikat/ambigu dibereskan.
  DoD: typecheck bersih; tautan terbukti menuju halaman yang benar.
- [x] **AKUN-02 — Halaman `/akun` dengan struktur tab.** Tab: **Umum** (info akun, status & level keanggotaan, peran), **Profil** (form lengkap — memindahkan/menyatukan `/profile` lama), **Poin & Pencapaian** (mengambil `/gamification`), **Rekening & QRIS** (AKUN-04), **Aplikasi** (AKUN-05). Kolom progress kelengkapan akun selalu terlihat di atas.
  DoD: halaman lama `/profile` mengalihkan ke `/akun` (tidak ada dua sumber kebenaran); typecheck bersih.
- [x] **AKUN-03 — Skor kelengkapan akun.** Aturan murni teruji unit: field apa saja yang berbobot (nama, foto, tanggal & tempat lahir, pekerjaan, bio, verifikasi email/telepon, data kekerabatan terisi). Persentase ditampilkan jujur dengan daftar apa yang kurang — bukan angka dekoratif.
  DoD: uji unit aturan bobot; skor benar untuk user minimal vs lengkap.

#### Tahap 2 — Pemusatan rekening & aplikasi (ada migrasi)

- [x] **AKUN-04 — Rekening bank & QRIS terpusat.** Keputusan arsitektur (2026-12-31): **tidak membuat tabel duplikat** — `market_payment_methods` yang sudah ada memang per-user dan menjadi penyimpanan pusat; tab «Rekening & QRIS» di `/akun` mengelolanya. BANK (nama bank, nomor 5–30 digit, atas nama — divalidasi server) dan QRIS statis (unggah gambar, EXIF dibuang, re-encode jpeg). Validasi format EMV dicatat sebagai peningkatan lanjutan. Kerja/`bankAccount` worker tetap mandiri untuk saat ini — konvergensi dicatat di backlog.
  DoD: migrasi aditif + backfill teruji; e2e unggah QRIS EXIF hilang; market memakai default pusat.
- [x] **AKUN-05 — Aktif/nonaktif aplikasi per pengguna.** `user_app_preferences`: setiap aplikasi (market, kerja, ibadah, invest, koperasi, ziarah, …) dapat dimatikan dari menu/beranda — **kecuali pohon silsilah yang selalu aktif** (prinsip: silsilah adalah identitas, bukan fitur opsional). Data tidak pernah dihapus — hanya disembunyikan dari navigasi.
  DoD: migrasi aditif; tree tidak dapat dimatikan bahkan lewat API langsung (uji e2e); aplikasi yang dimatikan tidak tampil di navigasi namun data tetap utuh saat dinyalakan lagi.
- [x] **AKUN-06 — Tautan profil publik.** Dari tab Umum: pratinjau & salin tautan `/id/[username]`, penjelasan jujur apa yang tampil publik vs tidak. (Migrasi/penataan ulang isi profil publik itu sendiri adalah pekerjaan terpisah bila dikehendaki.)

### Keputusan yang perlu dikonfirmasi pemilik produk

- [x] Aplikasi mana saja yang boleh dimatikan? **Diputuskan (2026-12-30): ibadah boleh dimatikan — hanya tree yang selalu aktif.**
- [x] Apakah skor kelengkapan memengaruhi apa pun? **Diputuskan: ya — syarat badge kelengkapan dan syarat verifikasi.** (Implementasi pengaitannya: Tahap 2/verifikasi.)
- [x] QRIS: **Diputuskan: unggah gambar statis dulu; validasi format EMV sebagai peningkatan alternatif lanjutan.**

---

## Fitur Navigasi Mobile Web (bottom menu app.digsan.id)

> Permintaan pemilik produk 2026-12-29. Di ponsel dan layar sempit (termasuk tablet
> horisontal), aplikasi-aplikasi Digsan (Tree, Chat, Kerja, Aktivitas, Ibadah, Market, …)
> tidak terjangkau karena menu sidebar/ header terpotong. Butuh navigasi bawah tetap (fixed)
> ala aplikasi mobile.

### Latar

- Di mobile view, header hanya memuat sedikit ikon; aplikasi lain tidak punya jalan masuk.
- Web (`app.digsan.id`) adalah satu shell untuk banyak "aplikasi" — navigasi harus
  mencerminkan itu, bukan sekadar daftar tautan halaman.

### Tasklist

- [x] **NAV-01 — Bottom menu fixed untuk layar sempit.** Bilah navigasi tetap di bawah layar
  (safe-area aware, tidak menutup konten — konten diberi padding bawah), hanya tampil di
  breakpoint mobile/tablet sempit, hilang di desktop. Isi bilah (kiri→kanan): hamburger
  (menu lengkap seperti sekarang), **ikon tree** (aplikasi silsilah `/tree`), **ikon chat**
  (`/chat`), dan **ikon aplikasi** (launcher).
  DoD: uji manual lebar 360/414/768 px — bilah tetap terlihat saat scroll, tidak menutupi
  tombol aksi halaman, tidak ikut tercetak (print). Desktop ≥1024 px tidak memuat bilah.
- [x] **NAV-02 — Launcher aplikasi.** Mengetuk ikon aplikasi membuka lembar (sheet) berisi
  grid ikon semua aplikasi yang tersedia bagi pengguna: Tree, Chat, Kerja, Aktivitas,
  Ibadah, Market, Koperasi, dst — mengikuti status aktif masing-masing aplikasi (yang belum
  aktif tidak ditampilkan atau ditampilkan abu-abu "segera", mengikuti pola dasbor).
  DoD: grid terbuka di atas bilah, tertutup dengan ketuk di luar/tombol tutup; setiap ikon
  membawa label (bukan ikon saja); urutan konsisten dengan dasbor.
- [x] **NAV-03 — Indikator aplikasi aktif & aksesibilitas.** Ikon aplikasi yang sedang dibuka
  diberi penanda aktif; semua target sentuh ≥44px, label aria lengkap.
  DoD: lint web bersih; navigasi dapat dioperasikan keyboard (focus trap di sheet).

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

- [x] **CMS-12 — Hero carousel.** Komponen client di landing: slide bergambar dengan panah + indikator + auto-maju pelan; teks overlay judul/subjudul/CTA per slide. **Fallback hero teks sekarang bila tidak ada slide aktif atau API gagal.** **DoD:** typecheck landing bersih; tampil benar di desktop+mobile; tanpa slide = tampilan lama.
- [x] **CMS-13 — Counter & testimoni dinamis.** Homepage memakai data `/public/cms/home` dengan fallback statis; render server-side dengan revalidate pendek. **DoD:** konten admin tampil; fallback terbukti (API mati → konten statis).
- [x] **CMS-14 — Seksi kabar & kegiatan di homepage.** Kartu artikel terbaru + kegiatan mendatang; seksi hanya dirender bila ada isi; tautan navbar kondisional. **DoD:** tidak ada seksi kosong; urutan event dari yang terdekat, yang lewat berlabel "telah berlangsung".
- [x] **CMS-15 — Halaman indeks & detail.** `/berita`, `/berita/[slug]`, `/kegiatan`, `/kegiatan/[slug]` di landing; markdown dirender aman (tanpa HTML mentah); paginasi indeks. **DoD:** semua halaman render server-side; artikel draft 404; XSS tidak mungkin (uji dengan payload `<script>`/`<img onerror>`).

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

- [x] **INV-06 — Renderer `/invest/[slug]`** (apps/web): semua jenis section §4.2 kecuali kalkulator; statistik & tabel proyeksi membaca hasil hitung server; grafik alokasi SVG sederhana; print-friendly. **DoD:** typecheck bersih; halaman lengkap tampil dari data dummy; narasi markdown aman (uji payload XSS).
- [x] **INV-07 — Kalkulator interaktif.** Slider/input jumlah investasi; output live equity %, post-money, proyeksi nilai & ROI; memakai modul calc yang sama (di-share ke klien); rentang min-max dari config section; disclaimer "proyeksi, bukan janji imbal hasil" selalu tampil. **DoD:** mengubah input mengubah semua output secara konsisten dengan rumus server (bandingkan nilai yang sama).
- [x] **INV-08 — Indeks `/invest`**: daftar halaman milik pengguna + tautan kelola untuk admin. **DoD:** investor hanya melihat halamannya; pengguna tanpa akses apa pun melihat keadaan kosong yang sopan.

#### Tahap 4 — Panel admin & konten awal

- [x] **INV-09 — Panel admin `/admin/invest`.** Daftar halaman + buat baru; editor tab Section (tambah/urut/sembunyi/isi per jenis), tab Variabel (field per kind), tab Akses, tab Pratinjau. **DoD:** admin bisa membangun satu halaman lengkap tanpa menyentuh DB; pratinjau persis tampilan investor.
- [x] **INV-10 — Migrasi konten awal.** Seed satu kali: halaman template dari `docs/investor/*.md` — section narrative per dokumen, keyvalue term sheet, projection/useOfFunds/calculator menunggu variabel, risk/SWOT/FAQ dari dokumen 08/10. **DoD:** template terbuka utuh di `/invest/template` (atau slug terpilih) oleh admin; variabel kosong tampil sebagai "—", bukan error.

#### Tahap 5 — Penguat

- [ ] **INV-11 — Uji & hardening.** E2e alur lengkap (buat halaman → isi variabel → undang akun → investor login → hitung konsisten → cabut akses → 404). **DoD:** suite lulus; tidak ada endpoint yang membocorkan judul/slug halaman yang tidak berhak.
- [x] **INV-12 — Dokumentasi operasional.** Panduan admin: cara menggandakan template per investor, variabel yang dikenal sistem & rumusnya, cara menyampaikan password awal. **DoD:** masuk `docs/`, tertaut dari rancangan.
- [x] **INV-13 — Contoh penawaran jadi + bagi hasil.** Permintaan pemilik produk: contoh terisi sebagai panduan. `prisma/seed-invest-example.ts` membuat `[CONTOH] … Rp 2 Miliar` (DRAFT tanpa akses, 20 section, 26 variabel). `invest-calc.util.ts` kini menghitung laba bersih (`netMarginY1..5`), dividen (`dividendPayout`) dengan aturan saldo laba UU PT Pasal 71(3), dan bagian investor (`dividendsForStake`); tabel proyeksi, kartu Iktisar, dan kalkulator menampilkannya. Term sheet memformat variabel (Rp/%). **DoD:** uji util 13/13 (4 uji bagi hasil baru); seed idempoten + `--reset` terverifikasi di dev; angka render dicek ulang dari DB; typecheck api/web + eslint bersih.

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

---

## Fitur Sesi Lintas Subdomain & Pengalaman Masuk (digsan.id ↔ app.digsan.id)

Ditambahkan 2026-12-30 dari temuan pengguna di perangkat nyata: bilah biru custom-tab dengan tanda silang membingungkan — menutupnya kembali ke digsan.id dan «sesi terasa hilang». Kajian kode: token sudah berumur panjang (access 7 hari, refresh 30 hari), tetapi disimpan di `localStorage` yang terpisah per-origin — `digsan.id` secara teknis mustahil melihat sesi `app.digsan.id`, dan landing tidak punya deteksi login sama sekali.

### Prinsip keamanan yang dijaga

1. **Token tidak pernah melintasi URL** — tidak ada access/refresh token di query string, fragment, atau redirect (risiko pencurian lewat log server, riwayat peramban, header Referer).
2. Penyeberangan identitas antar-subdomain memakai **cookie penanda non-sensitif** (hanya flag «pernah masuk», bukan token) di domain induk `.digsan.id` — `Secure`, `SameSite=Lax`, bukan HttpOnly agar landing dapat membacanya, tetapi isinya tidak berguna untuk disalahgunakan.
3. Bila nanti dibutuhkan login silang yang sesungguhnya (perangkat/peramban baru), wajib pola **kode-waktu-sekali-pakai** (OAuth-style: kode acak berumur ≤ 60 detik, satu kali pakai, diikat ke client) yang ditukar di server — bukan token langsung.
4. Cookie penanda dihapus saat logout; hint yang basi tidak boleh mengunci siapa pun — degradasi selalu jatuh ke layar login biasa, bukan loop redirect.

### Butir tugas

- [x] **SES-01 — Cookie penanda sesi di domain induk.** Saat login/refresh berhasil di app.digsan.id, set cookie `digsan_session_hint` di `.digsan.id` (Secure, SameSite=Lax, umur mengikuti refresh token 30 hari, isi: timestamp + HMAC server agar tidak dapat dipalsukan klien). Hapus saat logout. **DoD:** cookie terpasang di domain induk; logout menghapusnya; tidak ada token di dalamnya (uji statis).
- [x] **SES-02 — Deteksi login di landing digsan.id.** Landing membaca hint: bila ada → tombol «Masuk» berubah menjadi «Buka Aplikasi» + banner kecil «Anda sudah masuk sebagai …» (nama tidak disimpan di cookie — diambil setelah kembali ke app). **DoD:** uji manual dua alur: sudah login vs belum; tidak ada kebocoran nama/email di cookie.
- [x] **SES-03 — Auto-redirect cerdas digsan.id → app.digsan.id.** Bila hint valid dan pengguna membuka beranda digsan.id di perangkat yang sama, tawarkan/arahkan ke app.digsan.id (dengan pilihan «tetap di situs» yang diingat — jangan pernah loop redirect). **DoD:** tidak ada loop redirect dalam kondisi apa pun (uji hint basi: cookie ada tapi sesi app sudah logout → landing tetap menawarkan, bukan memaksa).
- [x] **SES-04 — Mitigasi bilah custom-tab.** Kurangi kebingungan bilah biru: (a) prompt «Tambahkan ke layar utama»/instal PWA di momen yang tepat sehingga aplikasi terbuka fullscreen tanpa chrome peramban; (b) tautan digsan.id → app.digsan.id memakai navigasi tab yang sama (bukan konteks custom-tab) di mana memungkinkan. **DoD:** alur terdokumentasi per-browser (Chrome Android, Safari iOS); pengguna yang memasang PWA tidak pernah melihat bilah itu lagi.
- [x] **SES-05 — Konfigurasi durasi sesi yang tertera jelas.** Durasi token (saat ini access 7 hari, refresh 30 hari) dijadikan konfigurasi terdokumentasi + dicantumkan jujur di halaman keamanan/privasi. Kaji «remember me» opsional: sesi lebih pendek bila pengguna tidak mencentangnya. **DoD:** nilai dapat diubah lewat env tanpa deploy kode; dokumentasi keamanan diperbarui.
- [x] **SES-06 — Audit keamanan alur lintas subdomain.** Uji tertulis: penyerang dengan cookie hint curian tidak mendapat apa pun (hint bukan kredensial); redirect tidak dapat dipakai open-redirect ke domain jahat (whitelist ketat `*.digsan.id`); SameSite=Lax mencegah CSRF lintas situs. **DoD:** hasil audit terdokumentasi di changelog.

---

## Urutan pembangunan lintas fitur baru (Market · Keanggotaan · Spot Iklan · Permodalan · Ibadah · Mobile · AI)

> Tujuh fitur berikut saling bergantung. Urutan yang disarankan agar tiap rilis berdiri sendiri:
>
> 1. **MA tahap 1–2** (mobile siap rilis + push). Dikerjakan paralel karena tidak bergantung fitur lain dan menjadi kanal utama semua fitur di bawah.
> 2. **MB tahap 1–2** (tier + verifikasi identitas). Verifikasi menjadi syarat Market lingkaran terbuka, pengelola Permodalan, dan Agen.
> 3. **AD tahap 1–2** (pasang ulang spot + pengukuran). Pendapatan cepat, sekaligus dasar komisi/bagi hasil keanggotaan.
> 4. **MK MVP keluarga** → **IB inti pribadi** (mobile-first).
> 5. **MB komisi/Superagen/Digsan Family** (butuh data AD + MK yang sudah berjalan) → **PM** (butuh data MK, Kerja, MB).
> 6. **AI tahap 1–2** (fondasi terpusat + produksi admin) bisa dikerjakan kapan saja karena tidak bergantung fitur lain, dan langsung memberi data biaya AI untuk proyeksi investor. **AI tahap 3–4** (Kredit AI + fitur anggota) sebaiknya setelah MB tahap 1 (kuota per tier) dan MA tahap 2 (rekam suara/foto paling alami di ponsel).

> **Catatan tambahan (2026-12-27):** Fitur **Koperasi (KP)** adalah payung hukum
> jangka panjang seluruh ekosistem (keputusan pemilik 2026-12-26 di
> `build-fitur-investasi-kekeluarga.md`). KP tidak mengubah urutan di atas, tetapi
> antarmukanya dijaga sejak dini: PM membibitkan anak usaha koperasi (KP-16),
> `/invest` bermigrasi ke penyertaan (KP-15), dan paket keanggotaan memfasilitasi
> jalur anggota (MB-KP-1..4).

> **Keputusan pemilik produk (2026-12-14):** untuk saat ini mengikuti seluruh rekomendasi di dokumen rancangan, termasuk batasan perizinan (uang tidak ditransaksikan di Market, modal Permodalan hanya dari Digsan, dsb.). Batasan ini bisa dilonggarkan kelak bila izin terkait sudah dipenuhi. Butir keputusan yang belum punya usulan (harga, persentase komisi/bagi hasil, ambang skor, dewan peninjau agama, anggaran) tetap terbuka.

---

## Fitur Market (Pasar Kekeluargaan)

Rancangan lengkap: `docs/build-fitur-market.md`. Enam cara berbagi nilai antaranggota (jual, beli/cari, tukar, sewa, pinjam, beri/donasi) dalam satu model `Tawaran` + `Kesepakatan`. Visibilitas mengikuti lingkaran kekerabatan, serah-terima dikonfirmasi dua pihak, dan masalah diselesaikan lewat musyawarah keluarga.

### Permintaan wajib (dari pengguna)

1. Fitur untuk anggota: **beli, jual, tukar, sewa, pinjam, berikan/donasi**.
2. Tersinkron dengan **asas dan jiwa kekeluargaan** Digsan.
3. Tetap **sederhana namun modern**, dengan alur dan sistem yang **dapat dipertanggungjawabkan**.
4. Mengakomodasi beragam objek: **produk/barang, jasa/tenaga, uang**, dst.

### Butir tugas

#### Tahap 1 — Fondasi (MVP keluarga)

- [x] **MK-01 — Model + migrasi.** `MarketListing`, `MarketPhoto`, `MarketCategory` (+ flag terlarang), `MarketDeal`, `MarketDealRevision`, `MarketHandover`, `MarketThanks`, `MarketReport` (rancangan §7). **DoD:** migrasi aditif ter-generate & teraplikasi dev setelah izin. `prisma generate` + typecheck bersih.
- [x] **MK-02 — Aturan murni + uji.**
  - `market-deal.util.ts`: `nextDealStatus` untuk keenam mode, termasuk serah-terima dua pihak dan pengembalian.
  - `market-visibility.util.ts`: lingkaran INTI/BESAR/KERABAT_N/VERIFIED/PUBLIK di atas jarak graf.

  **DoD:** uji unit mencakup setiap transisi legal/ilegal per mode, dan orang luar lingkaran tidak pernah melihat tawaran.
- [x] **MK-03 — Service + endpoint tawaran.** CRUD, unggah foto (EXIF dihapus, pola Evidence), pencarian full-text + filter (mode/kategori/kecamatan), kategori terlarang ditolak. **DoD:** verifikasi live untuk buat/cari/tutup. Tawaran lingkaran keluarga tidak bocor ke akun luar.
- [x] **MK-04 — Kesepakatan & serah-terima.** Ajukan/setujui/tolak/batal, revisi syarat harus disetujui ulang, chat terikat kesepakatan, konfirmasi serah-terima kedua pihak, nomor HP baru terbuka setelah DISEPAKATI. **DoD:** e2e untuk alur JUAL, BERI, dan PINJAM sampai SELESAI. Satu pihak saja tidak bisa menyelesaikan.
- [x] **MK-05 — UI web MVP.** Pasang tawaran dalam 3 langkah, beranda Market (filter lingkaran), detail tawaran dengan **label hubungan** ("sepupu dari pihak ayah"), halaman kesepakatan dengan linimasa status. **DoD:** typecheck + eslint bersih. Alur 3 langkah selesai tanpa field yang tidak relevan.
- [x] **MK-06 — Bukti kesepakatan.** Snapshot final + nomor unik, dapat diunduh (PDF/gambar) dan dibagikan. **DoD:** bukti memuat pihak, objek, nilai, tanggal, foto kondisi, dan riwayat konfirmasi.

#### Tahap 2 — Mode lengkap

- [x] **MK-07 — SEWA.** Tarif per periode, jaminan opsional, tanggal mulai/selesai, foto kondisi saat serah dan saat kembali, status BERLANGSUNG. **DoD:** e2e sewa sampai kembali. Terlambat memicu pengingat.
- [x] **MK-08 — TUKAR.** Penawar memilih tawarannya sendiri sebagai imbalan (± selisih uang), dan kedua tawaran selesai bersamaan. **DoD:** satu kesepakatan menutup dua tawaran secara atomik.
- [x] **MK-09 — CARI & tawaran tenaga.** Tawaran terbalik ("Dicari…", "Butuh bantuan…"). Tenaga berbayar diarahkan ke Digsan Kerja. **DoD:** tombol "Jadikan layanan di Kerja" mengisi form pendaftaran layanan di Kerja.
- [x] **MK-10 — Catatan utang-piutang keluarga.** `FamilyLedger` privat dua pihak, konfirmasi pihak berutang, pengingat santun, tanpa bunga, tanpa aliran dana. **DoD:** pihak ketiga (termasuk admin via panel) tidak bisa melihat. Tidak ada field bunga.
- [x] **MK-11 — Pengingat & ucapan terima kasih.** Pengingat H-1 dan saat terlambat (in-app + push). `MarketThanks` publik/privat. Statistik reputasi berupa fakta (selesai, tepat waktu). **DoD:** tidak ada rating bintang antar-anggota.
- [x] **MK-12 — Musyawarah.** Kesepakatan dapat masuk MUSYAWARAH dengan penengah keluarga (steward atau ditunjuk), lalu eskalasi ke admin. **DoD:** riwayat musyawarah tercatat. Admin hanya melihat kesepakatan yang dieskalasi.

#### Tahap 3 — Terbuka & aman

- [x] **MK-13 — Lingkaran terbuka.** KERABAT_N / VERIFIED / PUBLIK, wajib akun terverifikasi (MB-05). **DoD:** akun belum terverifikasi tidak bisa memasang ke lingkaran terbuka.
- [x] **MK-14 — Moderasi.** Laporan pengguna, antrean admin, bekukan tawaran/akun, daftar kategori terlarang dapat dikelola. **DoD:** tawaran yang dibekukan hilang dari pencarian dalam ≤ 1 menit.
- [x] **MK-15 — Gamifikasi Market.** Rule `market_deal_done` (produktivitas) dan `market_give` (pengabdian) dengan anti-kecurangan (beda rumah tangga, cooldown per pasangan, batas harian). **DoD:** uji unit anti-kecurangan. `GAMIFICATION-RULES.md` diperbarui.
- [x] **MK-16 — Mobile Market.** Daftar, pasang dengan kamera, kesepakatan, serah-terima dengan foto. **DoD:** `flutter analyze` + test bersih.

#### Tahap 4 — Rekening bersama (opsional)

- [x] **MK-16b — Pembayaran manual tercatat (dua rel: manual + gateway).** Rekening bank & QRIS statis milik penjual dipajang untuk pembeli setelah kesepakatan disepakati; pembeli menandai sudah membayar + mengunggah bukti; penerima mengonfirmasi/menolak; tunai dapat dicatat langsung penjual. Kesepakatan berharga tidak bisa SELESAI sebelum lunas tercatat. Rel manual otomatis aktif selama payment gateway belum terpasang (`resolveRails`). **DoD:** pembeli tidak bisa mengonfirmasi pembayarannya sendiri; penyelesaian terpagar; e2e alur tolak→tandai ulang→konfirmasi.
- [ ] **MK-17 — Escrow iPaymu** untuk JUAL/SEWA di luar keluarga: dana ditahan, cair saat serah-terima dikonfirmasi, refund saat batal, fee sesuai keputusan. **DoD:** e2e sandbox iPaymu untuk bayar → serah → cair dan bayar → batal → refund. Rekonsiliasi harian.
- [ ] **MK-18 — Uji & dokumentasi.** Matriks e2e keenam mode × lingkaran + panduan anggota/admin. **DoD:** suite lulus. Panduan tertaut dari rancangan.

### Keputusan yang perlu dikonfirmasi (MK-00)

- [x] Uang **tidak** ditransaksikan di Market (hanya catatan pribadi utang-piutang + donasi diteruskan ke lembaga berizin)? (usulan: ya, karena risiko POJK 10/2022 & UU PUB) — **diputuskan 2026-12-14: ikut usulan**
- [x] Lingkaran default tawaran: *Keluarga besar* atau *Kerabat ≤ 3 langkah*? (usulan: Keluarga besar) — **diputuskan 2026-12-14: ikut usulan**
- [x] Fee rekber tahap 4 dan apakah transaksi dalam keluarga gratis? (usulan: gratis dalam keluarga) — **diputuskan 2026-12-14: ikut usulan**
- [ ] Penengah keluarga default: steward pohon atau ditunjuk saat kesepakatan dibuat?

---

---

## Fitur Koperasi (KSU Digsan — Koperasi Serba Usaha Multi Pihak)

Rancangan induk: `docs/build-fitur-investasi-kekeluarga.md` (model "Keluarga Usaha Digsan", keputusan pemilik 2026-12-26: koperasi sebagai satu-satunya rumah, nama **KSU Digsan/Digsan Co-op**, anggota WNI). Fitur ini adalah **rumah digital koperasi**: register anggota, simpanan, tata kelola (RAT/pengurus/pengawas/Majelis Pelindung), anak usaha + akad syirkah, dan SHU. Fitur Permodalan (PM) menjadi pembibitan anak usaha koperasi; fitur `/invest` bermigrasi bahasanya ke bagi-hasil kekeluargaan.

**Batas keras (sejak awal):** aplikasi **mencatat, tidak mengalirkan dana**. Setoran simpanan dan distribusi hasil terjadi di rekening resmi koperasi (di luar aplikasi) dan dicatat dengan bukti + konfirmasi dua pihak. Anggaran Dasar & akad disusun notaris/konsultan hukum koperasi — aplikasi menyesuaikan dokumen itu, bukan sebaliknya.

### Permintaan wajib (dari pengguna)

1. Mengelola KSU multi pihak secara digital: siapa anggotanya, apa perannya, berapa simpanannya.
2. Sesuai bagan keluarga: anggota sebagai orang tua/kakak-adik, anak usaha sebagai anak, Majelis Pelindung sebagai kakek-nenek — dan segalanya dapat **diwariskan**.
3. Fleksibel namun **dapat dipertanggungjawabkan secara publik maupun hukum**.

### Butir tugas

#### Tahap 1 — Register anggota & buku simpanan (pencatatan)

- [x] **KP-01 — Model + migrasi.** `CoopMember` (userId, nomor anggota, kelompok peran: pendiri/pekerja/konsumen/investor/pendamping; status; tanggal masuk/berhenti; ahli waris), `CoopSavingAccount` (jenis: POKOK/WAJIB/SUKARELA per anggota), `CoopSavingEntry` (setor/tarik, bukti, konfirmasi bendahara), `CoopUnit` (anak usaha), `CoopRole` (pengurus/pengawas/pelindung per periode), `CoopMeeting`, `CoopResolution`, `CoopVote`, `CoopParticipation` (akad syirkah per anak usaha), `CoopDistribution` (bagi hasil/SHU), `CoopEvent` (jejak audit). **DoD:** migrasi aditif ter-generate & teraplikasi dev setelah izin.
- [x] **KP-02 — Aturan murni `coop-rules.util.ts` + uji.** Satu anggota satu suara (bukan per modal — pagar ruh koperasi); simpanan pokok sekali seumur keanggotaan; penarikan sukarela vs. larangan menarik pokok/wajib selama menjadi anggota; kelayakan anggota (WNI, akun terverifikasi MB-05, usia dewasa); transisi status keanggotaan (CALON → ANGGOTA → BERHENTI/WAFAT — wafat memicu alur waris); ambang kuorum RAT. **DoD:** uji unit tiap aturan.
- [x] **KP-03 — Pendaftaran anggota.** Permohonan dari akun Digsan (syarat: terverifikasi, WNI) → persetujuan pengurus → nomor anggota terbit → simpanan pokok tercatat → kartu anggota digital. **DoD:** verifikasi live. Calon yang belum terverifikasi tidak bisa mengajukan.
- [x] **KP-04 — Buku simpanan.** Setoran pokok/wajib/sukarela dicatat dengan unggah bukti transfer + **konfirmasi bendahara** (dua mata); penarikan sukarela dengan persetujuan; bukti/riwayat dapat diunduh anggota. **DoD:** e2e setor → konfirmasi → saldo buku = jurnal. Tidak ada aliran dana di aplikasi.
- [x] **KP-05 — UI anggota koperasi.** Halaman `/koperasi`: kartu anggota, buku simpanan, status kelompok peran, riwayat. **DoD:** typecheck + eslint bersih.

#### Tahap 2 — Tata kelola

- [x] **KP-06 — RAT digital.** Agenda rapat anggota tahunan, daftar hadir (kuorum terukur), resolusi, pemungutan suara **satu anggota satu suara** (termasuk opsi daring dengan masa pemungutan). **DoD:** suara ganda mustahil (uji); hasil + berita acara tersimpan sebagai dokumen resmi.
- [x] **KP-07 — Pengurus, pengawas & Majelis Pelindung.** Register peran per periode dengan SK/penetapan terunggah. Majelis Pelindung: veto tertulis tercatat (apa yang diveto, kapan, oleh siapa) sesuai rancangan steward-ownership — tanpa hak ekonomi. **DoD:** riwayat peran tidak bisa dihapus, hanya ditambah periode baru.
- [x] **KP-08 — Register anak usaha.** Unit usaha koperasi (hasil pembibitan PM atau langsung): profil, pengelola (anggota), dokumen legal, tautan ke pohon keluarga usaha. **DoD:** unit terhubung ke PM-10 bila dari jalur permodalan.
- [x] **KP-09 — Akad penyertaan (syirkah).** Pencatatan akad per investor per anak usaha: nilai penyertaan, nisbah bagi hasil, tanggal, dokumen akad terunggah, status (aktif/berakhir/dialihkan/diwariskan). **DoD:** nisbah tidak pernah melebihi 100% per unit (uji util). Perubahan akad hanya lewat adendum baru, bukan sunting riwayat.

#### Tahap 3 — Hasil, SHU & pewarisan

- [x] **KP-10 — Mesin SHU murni `coop-shu.util.ts` + uji.** Alokasi SHU tahunan sesuai rumus AD (cadangan/jasa modal/jasa anggota/dsb. — parameter dapat diatur pengurus, bukan di-hardcode). Distribusi tercatat per anggota. **DoD:** reproduksi dari snapshot (uji unit); total distribusi = SHU yang dibagikan, tidak lebih.
- [x] **KP-11 — Distribusi hasil anak usaha.** Pencatatan bagi hasil syirkah per periode per penyerta, konfirmasi dua pihak, bukti. **DoD:** e2e laporan hasil unit → distribusi → saldo tercatat.
- [x] **KP-12 — Pewarisan.** Alur wafat: status anggota WAFAT, hak ekonomi (simpanan + nilai akad) berpindah ke ahli waris tercatat, ahli waris dapat melanjutkan keanggotaan lewat permohonan. **DoD:** e2e wafat → warisan tercatat → keanggotaan ahli waris (uji aturan murni). Tidak ada hak yang hilang diam-diam.
- [x] **KP-13 — Pohon Keluarga Usaha.** Halaman transparansi hidup: KSU Digsan sebagai pusat, anak usaha sebagai anak, kelompok peran anggota — memakai mesin visual silsilah Digsan sendiri (ruh bagan §6 rancangan). **DoD:** angka sensitif hanya untuk yang berhak; versi publik tanpa nominal.
- [x] **KP-14 — Panel pengurus.** Dasbor: anggota baru menunggu persetujuan, tunggakan wajib, agenda RAT, laporan per anak usaha, ekspor pembukuan (CSV) untuk akuntan/konsultan. **DoD:** angka cocok dengan kueri manual pada data uji.

#### Tahap 4 — Integrasi ekosistem

- [x] **KP-15 — Migrasi `/invest`.** Bahasa penawaran investasi bermigrasi ke penyertaan bagi-hasil kekeluargaan; minat yang masuk diarahkan ke jalur anggota koperasi. **DoD:** tidak ada lagi bahasa "saham/PT" di halaman investasi.
- [ ] **KP-16 — PM → anak usaha.** Usaha binaan Permodalan yang lolos checklist badan hukum koperasi/anak usaha otomatis tercatat sebagai `CoopUnit`. **DoD:** satu pintu data, tidak ada duplikasi register.
- [ ] **KP-17 — Uji & dokumentasi.** E2e: daftar → simpanan → RAT → akad → SHU → waris. Panduan anggota & pengurus. **DoD:** suite lulus.

### Keputusan yang perlu dikonfirmasi (KP-00)

- [ ] Nominal simpanan pokok & wajib (diputuskan saat AD disusun — aplikasi menyimpan sebagai parameter).
- [ ] Kapan fitur mulai dibangun relatif terhadap proses hukum pendirian koperasi (aplikasi bisa dibangun mendahului, tetapi tidak boleh dipakai resmi sebelum badan hukum berdiri)?
- [ ] Siapa pengurus/pengawas pertama (dibutuhkan untuk KP-07; bisa menyusul).
- [ ] Apakah anggota koperasi wajib menjadi anggota Digsan terverifikasi, atau boleh non-pengguna aplikasi (kelompok peran tertentu, mis. pendamping) yang cukup didaftarkan pengurus?

---

## Fitur Keanggotaan (Membership)

Rancangan lengkap: `docs/build-fitur-keanggotaan.md`. Empat tier yang terukur: **Anggota** (gratis) → **Agen** (gratis + verifikasi) → **Superagen** (berbayar) → **Digsan Family** (dibayar Digsan). Komisi hanya dari pendapatan nyata, maksimal dua tingkat (bukan skema piramida). KPI dan Skor Monetisasi transparan.

### Permintaan wajib (dari pengguna)

1. Keanggotaan dengan **skala yang bisa diukur dan dikaji** untuk pertumbuhan anggota dan pertimbangan bisnis.
2. **Level pertama gratis** dengan akses penuh membuat silsilah keluarga.
3. Susunan: **Anggota biasa** (gratis) · **Agen Digsan** (gratis/biaya kecil, kemitraan, wajib verifikasi akun) · **Superagen** (berbayar, kemitraan lebih tinggi, fasilitas lebih banyak) · **Digsan Family** (dibayar Digsan, syarat Superagen + tree/profil dengan monetisasi tinggi).

### Butir tugas

#### Tahap 1 — Fondasi tier

- [x] **MB-01 — Model + migrasi.** `MembershipTier`, `Membership`, `MembershipEvent`, `IdentityVerification`, `Referral`, `CommissionEntry`, `Payout`, `MembershipPayment`, `KpiSnapshot` (rancangan §7) + seed 4 tier. **DoD:** migrasi aditif ter-generate & teraplikasi dev setelah izin. Setiap user lama otomatis GENERAL.
- [x] **MB-02 — Hak akses terpusat `entitlements.util.ts` + uji.** `can(user, capability)` per tier. **Silsilah tidak pernah dibatasi tier** (diuji eksplisit). **DoD:** uji unit memastikan GENERAL punya semua kapabilitas silsilah.
- [x] **MB-03 — Riwayat & siklus.** `MembershipService`: naik/turun tier, masa tenggang 7 hari, kedaluwarsa, job terjadwal harian. Setiap perubahan menulis `MembershipEvent`. **DoD:** uji unit transisi + verifikasi live job kedaluwarsa.
- [~] **MB-04 — Penyatuan `super_user`.** *(mesin inti selesai & teruji: migrasi pemegang lama + pemberian/pencabutan otomatis; pengalihan tombol «Upgrade super_user» menyusul bersama alur Agen MB-06/08 karena alur Agen belum ada)* Tier Agen ke atas memberi role `super_user`, dan pencabutan tier mencabutnya. Migrasi pemegang `super_user` lama menjadi Agen. Tombol "Upgrade super_user" lama dialihkan ke alur Agen. **DoD:** tidak ada pemegang `super_user` tanpa tier Agen+ setelah migrasi.

#### Tahap 2 — Verifikasi & Agen

- [x] **MB-05 — Verifikasi identitas.** Unggah KTP + swafoto (tersimpan terenkripsi di luar `public/`), WA OTP, antrean tinjauan admin, berkas dihapus otomatis bila ditolak/kedaluwarsa. Lencana "Terverifikasi". **DoD:** berkas tidak dapat diakses lewat URL statis. Hanya admin peninjau yang bisa membuka.
- [x] **MB-06 — Pengajuan Agen.** Kode etik + modul onboarding singkat → aktif setelah verifikasi. Jalur cepat berbayar (biaya proses) opsional. **DoD:** user terverifikasi bisa menjadi Agen dalam ≤ 3 langkah.
- [x] **MB-07 — Referal.** Kode/tautan referal per Agen, atribusi saat registrasi, kualifikasi "aktif 30 hari". Akun early-access tidak dihitung sampai diklaim dan aktif. Penanda anti-kecurangan (perangkat/IP/rekening sama). **DoD:** uji unit kualifikasi + flag kecurangan.
- [x] **MB-08 — UI keanggotaan.** Halaman `/keanggotaan` berisi perbandingan tier, status saya, progres KPI menuju tier berikut, tautan referal. Panel admin tier & antrean verifikasi. **DoD:** typecheck + eslint bersih. Progres KPI sesuai snapshot.

#### Tahap 3 — Berbayar & komisi

- [ ] **MB-09 — Langganan Superagen (web).** iPaymu bulanan/tahunan, perpanjangan manual + pengingat H-7/H-1, syarat KPI (Agen ≥ 90 hari + target referal aktif). **DoD:** e2e sandbox bayar → tier aktif → kedaluwarsa → tenggang → turun.
- [ ] **MB-10 — Buku besar komisi.** Komisi level-1/level-2 hanya dari pendapatan nyata (langganan, fee rekber, iklan), masa atribusi 12 bulan, status tertunda → dapat dicairkan → dicairkan. Setiap baris menunjuk transaksi sumber. **DoD:** uji unit memastikan tidak ada komisi dari biaya pendaftaran dan tidak ada level ke-3.
- [ ] **MB-11 — Pencairan.** Permintaan cair, validasi NPWP di atas ambang, potongan PPh, persetujuan admin, bukti transfer. **DoD:** saldo ledger = komisi − pencairan, terbukti di uji.
- [ ] **MB-12 — Fasilitas Superagen.** Dasbor jaringan, pembinaan Agen, tampilan bebas/ringan iklan (AD-08), kuota spot iklan lokal (AD-11). **DoD:** kapabilitas aktif hanya selama tier aktif.

#### Tahap 4 — Digsan Family & kajian bisnis

- [ ] **MB-13 — KPI & Skor Monetisasi.** Snapshot kuartalan (anggota aktif tereferal, retensi, GMV Market, impresi halaman keluarga, pendapatan teratribusi, kualitas data), bobot dapat diatur admin, rumus tampil ke pengguna. **DoD:** skor dapat direproduksi dari snapshot (uji unit).
- [ ] **MB-14 — Program Digsan Family.** Kandidat tersaring otomatis (ambang skor 2 kuartal), kurasi manual, perjanjian kemitraan, bagi hasil iklan halaman keluarga + honor (sesuai keputusan). **DoD:** bagi hasil terhitung dari `AdStatHourly` yang ditandai `familyUnitId`.
- [ ] **MB-15 — Dasbor bisnis.** Funnel tier per kuartal, ARPU per tier, komisi sebagai % pendapatan, churn, CAC agen vs. organik, ekspor CSV. **DoD:** angka cocok dengan kueri manual pada data uji.
- [ ] **MB-16 — Mobile.** Status tier, kartu Agen + QR referal, pembelian via IAP atau tautan web (sesuai keputusan). **DoD:** lolos aturan pembayaran App Store/Play.

### Penyesuaian terkait Koperasi (ditambahkan 2026-12-27)

Dengan hadirnya **Fitur Koperasi (KP)**, paket keanggotaan perlu disesuaikan pada
titik-titik berikut. Satu pagar hukum yang dijaga sejak desain: **keanggotaan
koperasi adalah hubungan hukum yang sukarela dan tidak dapat "dijual"** — yang
dibundel dalam paket adalah *fasilitasi dan manfaat*, bukan keanggotaan itu sendiri.

- [ ] **MB-KP-1 — Fasilitasi jalur anggota koperasi dalam paket tier.** Agen ke atas
  mendapatkan jalur cepat *permohonan* anggota koperasi (formulir terisi otomatis dari
  data verifikasi, prioritas peninjauan pengurus). Superagen/Digsan Family: pendampingan
  pendaftaran + pengingat kewajiban simpanan. Keputusan menerima tetap milik pengurus
  koperasi — tidak pernah otomatis. **DoD:** permohonan dari paket tier tiba di antrean
  pengurus dengan label asal paket; penolakan pengurus tetap dimungkinkan.
- [ ] **MB-KP-2 — Manfaat arah-balik: anggota koperasi di fitur Digsan.** Anggota
  koperasi aktif memperoleh manfaat di platform sesuai kelompok perannya (mis. prioritas
  lapangan kerja di anak usaha, akses penawaran permodalan/penyertaan, lencana "Anggota
  KSU Digsan" yang santun). Rincian manfaat per kelompok diputuskan pengurus dan disimpan
  sebagai konfigurasi. **DoD:** manfaat hanya aktif selama status ANGGOTA; berhenti/wafat
  mengikuti aturan KP-02.
- [ ] **MB-KP-3 — Alih penerima pendapatan.** Begitu KSU Digsan berdiri resmi, pendapatan
  langganan Superagen, komisi, dan fee platform ditata ulang mengalir ke koperasi sebagai
  rumah (sesuai keputusan opsi (a)). Skema komisi MB-10/11 tetap berlaku — komisi adalah
  beban koperasi kepada anggotanya. **DoD:** dokumen penataan + uji ledger tidak berubah
  perilaku, hanya entitas penerima.
- [ ] **MB-KP-4 — Larangan tumpang tindih yang dijaga uji.** Tidak ada paket tier yang
  menyertakan simpanan pokok/wajib koperasi dalam harga paket (simpanan adalah hak milik
  anggota koperasi, bukan pembelian kepada platform); tidak ada janji imbal hasil dalam
  pemasaran paket mana pun. **DoD:** uji statis memastikan tidak ada field harga paket
  yang terhubung ke `CoopSavingEntry`.

### Keputusan yang perlu dikonfirmasi (MB-00)

- [x] Agen: gratis-dengan-verifikasi sebagai jalur utama, biaya kecil hanya sebagai jalur cepat? (usulan: ya, agar Agen tidak terkesan membeli posisi) — **diputuskan 2026-12-14: ikut usulan**
- [x] `super_user` diserap ke tier Agen? (usulan: ya) — **diputuskan 2026-12-14: ikut usulan**
- [ ] Harga Superagen dan persentase komisi level-1/level-2.
- [ ] Ambang Skor Monetisasi dan bentuk pembayaran Digsan Family.
- [ ] Langganan di aplikasi mobile: IAP atau web saja?

---

## Fitur Spot Iklan Santun (pengembangan Advertising)

Rancangan lengkap: `docs/build-fitur-spot-iklan.md`. Kajian kode menunjukkan sisi admin sudah siap, tetapi inventaris yang tayang hampir nol: `dash-in` tidak terpasang di dasbor, dan slot `tree-l-*` hanya ada di `/tree/legacy`. Pengukuran impresi/klik juga belum ada. Fitur ini menambah spot santun di halaman member, aturan kelayakan tayang, pengukuran, dan laporan.

### Permintaan wajib (dari pengguna)

1. Menyediakan spot iklan di halaman-halaman yang dibuat untuk member.
2. Mempelajari halaman-halaman tersebut dan menyisipkan ruang iklan yang **santun dan tidak terlalu mengganggu**.

### Butir tugas

#### Tahap 1 — Aturan & komponen

- [ ] **AD-01 — Aturan kelayakan murni `ad-eligibility.util.ts` + uji.** Zona bebas iklan (chat, persemayaman/QR, ibadah, profil anak & almarhum, formulir, investasi, editor saat menyunting), kategori terlarang, frequency cap, tier bebas iklan. **DoD:** uji unit tiap zona. Endpoint `/ads/*` selalu melewati aturan ini.
- [ ] **AD-02 — Model tambahan + migrasi.** `AdBanner.category/status/reviewedById/advertiserName`, `AdSpot.allowedCategories/frequencyCap/excludedAudience`, `AdAssignment.pricingModel/targetRegions/familyUnitId/reportToken`, `AdStatHourly`. **DoD:** migrasi aditif. Banner lama otomatis APPROVED.
- [ ] **AD-03 — `AdSpotBanner` v2.** Label "Sponsor"/"Info Digsan", rasio dipesan (tanpa layout shift), lazy load, **tanpa placeholder untuk publik** (placeholder hanya untuk admin pratinjau), fallback iklan rumah lalu sembunyi. **DoD:** CLS 0 di halaman uji. Pengguna biasa tidak pernah melihat teks "Slot Iklan".

#### Tahap 2 — Inventaris & pengukuran

- [ ] **AD-04 — Pasang spot web** sesuai peta §3: `dash-in` (pasang ulang), `dash-feed-native`, `family-footer-4-1`, `member-sidebar-1-1`, `profile-bottom-4-1`, `tree-panel-1-1`, `kerja-list-native`. Pensiunkan slot `/tree/legacy`. Seed `AdSpot` + dropdown admin. **DoD:** satu iklan per layar pandang di tiap halaman (dicek manual desktop & mobile web).
- [ ] **AD-05 — Pengukuran.** Beacon impresi (≥ 50% terlihat ≥ 1 detik, dikirim berkelompok), redirect klik `/ads/c/:id`, agregasi per jam, dedup harian berbasis hash sesi 24 jam, tanpa log per pengguna. **DoD:** verifikasi live: impresi/klik masuk `AdStatHourly`. Tidak ada userId di tabel statistik.
- [ ] **AD-06 — Persetujuan banner.** Banner baru PENDING_REVIEW, antrean admin, alasan penolakan, kategori wajib. **DoD:** banner belum disetujui tidak pernah tayang (uji).
- [ ] **AD-07 — Laporan pengiklan.** `/ads/report/:token` (impresi, klik, CTR, periode) + CSV. Dasbor Advertising menampilkan pendapatan per spot. **DoD:** token salah → 404. Angka sama dengan `AdStatHourly`.

#### Tahap 3 — Keanggotaan & lanjutan

- [ ] **AD-08 — Tier bebas/ringan iklan** untuk Superagen+ (MB-12). **DoD:** penonton Superagen hanya melihat iklan rumah atau tanpa iklan, sesuai keputusan.
- [ ] **AD-09 — Atribusi halaman keluarga** (`familyUnitId`) untuk bagi hasil Digsan Family (MB-14). **DoD:** laporan per keluarga.
- [ ] **AD-10 — Spot mobile.** Widget `AdSpotCard` di beranda, daftar Kerja, halaman keluarga publik, dengan aturan yang sama. **DoD:** `flutter analyze` bersih. Zona bebas iklan dihormati.
- [ ] **AD-11 — Penjualan mandiri Superagen.** Pilih spot/periode → banner (Ads Builder) → bayar iPaymu → persetujuan → tayang, dengan komisi ke ledger MB-10. **DoD:** e2e sandbox.
- [ ] **AD-12 — Market & landing.** `market-list-native` (saat Market rilis), `news-inline-4-1` di artikel landing. **DoD:** tidak ada iklan di halaman kesepakatan Market.

### Keputusan yang perlu dikonfirmasi (AD-00)

- [ ] Daftar zona bebas iklan §2.4: tambah/kurangi?
- [x] Model tarif awal: flat per periode atau CPM? (usulan: flat dulu, CPM setelah pengukuran stabil) — **diputuskan 2026-12-14: ikut usulan**
- [ ] Superagen: bebas iklan penuh atau ringan (iklan rumah saja)?
- [ ] Persentase bagi hasil Digsan Family.
- [ ] Izinkan jaringan eksternal (AdSense) untuk spot sisa dengan filter kategori?

---

## Fitur Permodalan & Lapangan Kerja

Rancangan lengkap: `docs/build-fitur-permodalan.md`. Usulan anggota dan sinyal data agregat (silsilah per wilayah, Kerja, Market) diolah menjadi usaha konvensional resmi. Koperasi diutamakan karena berasas kekeluargaan. Usaha dikelola anggota tepercaya, dimodali dan didampingi Digsan, dan merekrut tenaga dari anggota. Modal tahap awal hanya dari Digsan (tanpa menghimpun dana anggota, karena POJK 57/2020).

### Permintaan wajib (dari pengguna)

1. Memanfaatkan **data statistik yang dihimpun** dan **usulan anggota**.
2. Membangun **usaha konvensional yang resmi**.
3. **Dikelola oleh member terpercaya**, **dimodali dan dibantu** oleh Digsan.
4. Membuka **lapangan kerja**.

### Butir tugas

#### Tahap 1 — Usulan & dukungan

- [ ] **PM-01 — Model + migrasi.** `VentureProposal`, `VentureSignal`, `VentureSupport`, `VentureReview`, `Venture`, `VentureTranche`, `VentureReport`, `VentureJob`, `VentureEvent` (rancangan §8). **DoD:** migrasi aditif ter-generate & teraplikasi dev setelah izin.
- [ ] **PM-02 — Aturan murni `venture-rules.util.ts` + uji.** Transisi status usulan/usaha, kelayakan pengelola (§5), syarat pencairan tranche, ambang anonimitas *k* ≥ 10. **DoD:** uji unit tiap aturan. Sinyal dengan sel < 10 orang tidak pernah keluar.
- [ ] **PM-03 — Usulan & dukungan.** Formulir usulan terstruktur, halaman publik usulan, dukungan + pernyataan minat (pendukung/calon pekerja/pelanggan/pengelola), satu dukungan per orang. **DoD:** verifikasi live. Hanya akun aktif yang bisa mendukung.
- [ ] **PM-04 — Panel admin usulan.** Daftar, filter wilayah/sektor, ubah status dengan alasan (tercatat di `VentureEvent`). **DoD:** setiap transisi punya pelaku + alasan.

#### Tahap 2 — Peta Peluang

- [ ] **PM-05 — Generator sinyal agregat.** Keluarga aktif per kabupaten, keahlian Kerja vs. order tak terlayani, kategori "Dicari" di Market, minat usulan, plus unggahan data BPS manual. Dilampirkan otomatis ke usulan. **DoD:** sinyal reproducible. Ambang *k* dihormati. Modul Ibadah dikecualikan secara eksplisit.
- [ ] **PM-06 — Dasbor Peta Peluang.** Versi admin (detail per wilayah) dan versi anggota (ringkas, tanpa angka sensitif). **DoD:** versi anggota tidak memuat angka di bawah ambang.

#### Tahap 3 — Kurasi & pendanaan

- [ ] **PM-07 — Review terstruktur.** Skor pasar/modal/risiko/kesiapan pengelola. Peninjau ≠ pengusul. **DoD:** pengusul tidak bisa meninjau usulannya sendiri (uji).
- [ ] **PM-08 — Seleksi pengelola.** Cek otomatis syarat §5 (tier Agen+, umur akun, tanpa sengketa/laporan terbukti) + keputusan manual. **DoD:** kandidat yang tidak memenuhi syarat tidak bisa ditetapkan.
- [ ] **PM-09 — Keputusan pendanaan & tranche.** Skema (ekuitas/bagi hasil/pinjaman/mudharabah/musyarakah), nilai, tahapan cair per milestone dengan bukti transfer (tanpa aliran dana di aplikasi). **DoD:** tranche berikut terkunci bila laporan bulan sebelumnya belum masuk.
- [ ] **PM-10 — Checklist pendirian badan usaha.** Koperasi/PT/CV: NIB-OSS, akta, NPWP, rekening atas nama usaha, unggah dokumen. **DoD:** status "beroperasi" hanya bisa dicapai bila checklist lengkap.

#### Tahap 4 — Operasi & lapangan kerja

- [ ] **PM-11 — Laporan bulanan pengelola.** Omzet, biaya, kas, tenaga kerja, lampiran. Pengingat jatuh tempo. **DoD:** dasbor admin menampilkan tren + tanda laporan terlambat.
- [ ] **PM-12 — Lowongan via Digsan Kerja.** Usaha binaan membuka lowongan dengan prioritas jaringan sekitar. Pelamar dari profil Kerja. **DoD:** lowongan tampil di Kerja dengan label "Usaha binaan Digsan".
- [ ] **PM-13 — Halaman usaha binaan & laporan dampak.** Profil publik usaha (tanpa angka keuangan detail) + laporan dampak tahunan (usaha, tenaga kerja terserap, modal tersalurkan). **DoD:** angka keuangan detail hanya untuk Digsan/pengelola/anggota koperasi.
- [ ] **PM-14 — Uji & dokumentasi.** E2e usulan → dukungan → review → pengelola → tranche → laporan. Panduan pengusul & pengelola. **DoD:** suite lulus. Panduan tertaut dari rancangan.

### Keputusan yang perlu dikonfirmasi (PM-00)

- [x] Modal tahap awal 100% dari Digsan (tanpa menghimpun dana anggota)? (usulan: ya) — **diputuskan 2026-12-14: ikut usulan**
- [x] Bentuk badan usaha prioritas: koperasi, PT, atau per proyek? (usulan: koperasi untuk usaha komunal) — **diputuskan 2026-12-14: ikut usulan**
- [ ] Skema pendanaan yang ditawarkan (ekuitas, bagi hasil syariah, pinjaman lunak).
- [ ] Anggaran dan jumlah proyek percontohan tahun pertama.
- [ ] Komposisi komite pendanaan.

---

## Fitur Ibadah (Muhasabah Pribadi)

Rancangan lengkap: `docs/build-fitur-ibadah.md`. Alat kejujuran pada diri sendiri: catatan ibadah dan amal yang **privat mutlak** dan terenkripsi, tiga angka (total, penambah/pahala, pengurang/dosa), tanpa papan peringkat, dan **tidak dapat ditukar hadiah**. Mendukung enam agama + Penghayat Kepercayaan, dengan jadwal dan pengingat luring, serta verifikasi opsional lewat orang tua (untuk anak) dan pengelola tempat ibadah (QR check-in acara).

### Permintaan wajib (dari pengguna)

1. Membangun **kejujuran pada diri sendiri**. Data terprivatisasi **hanya untuk dirinya**.
2. Fokus pada **penghargaan atas komitmen** beribadah dan beramal kepada Tuhan.
3. Mengakomodasi **beragam agama** di Indonesia.
4. **Default tipe ibadah dan nilainya**, dengan opsi nilai tambah (pahala) dan kurang (dosa).
5. Gamifikasi: **angka ibadah (total), penambah (pahala), pengurang (dosa)**.
6. **Pembuat jadwal dan pengingat** ibadah.
7. **Verifikasi** dari jalur **orang tua** (untuk anak) dan **takmir/pengelola tempat ibadah** untuk event keagamaan (berjamaah/kebaktian, pengajian, dst.).

### Butir tugas

#### Tahap 1 — Inti pribadi

- [x] **IB-01 — Model + migrasi** (modul `ibadah` terpisah dari `gamification`, tidak memakai tabel `Point`). `Religion`, `WorshipTemplate`, `UserWorshipSettings`, `UserWorshipItem`, `WorshipLog` (rancangan §7). **DoD:** migrasi aditif ter-generate & teraplikasi dev setelah izin.
- [x] **IB-02 — Enkripsi tingkat kolom.** Isi catatan & muhasabah terenkripsi dengan kunci per pengguna. Kunci tidak pernah ada di log. Panel admin tidak menampilkan isi. **DoD:** kueri SQL langsung hanya menampilkan ciphertext (diverifikasi).
- [x] **IB-03 — Skor murni `ibadah-score.util.ts` + uji.** Total = penambah − pengurang per hari/minggu/bulan/tahun, streak, lencana konsistensi, pengurang dapat dimatikan, tindakan taubat dihitung sebagai penambah. **DoD:** uji unit tiap periode + mode pengurang nonaktif.
- [x] **IB-04 — Template draf per agama** (Islam, Protestan, Katolik, Hindu, Buddha, Khonghucu, Penghayat) + ibadah kustom + bobot pribadi + sembunyikan butir bawaan. **DoD:** seed draf berlabel "menunggu peninjau", bisa diganti versi tanpa menimpa catatan lama (bobot di-snapshot di log).
- [x] **IB-05 — UI web & mobile inti.** Pilih agama (terpisah dari data profil), catat cepat, tiga angka, kalender streak, penegasan "angka hanyalah alat bantu", hapus total + ekspor. **DoD:** tidak ada data ibadah di profil publik, papan peringkat, atau notifikasi tentang dosa. Zona bebas iklan.
- [x] **IB-06 — Isolasi data.** Modul `ibadah` masuk daftar terlarang untuk analitik, Peta Peluang (PM-05), dan penargetan iklan (AD-01), dan dinyatakan di kebijakan privasi. **DoD:** uji memastikan generator sinyal/iklan tidak bisa mengimpor modul ibadah.

  > **Tahap 1 selesai 2026-12-19** — verifikasi e2e 33/33 PASS (`apps/api/scripts/verify-ibadah.js`) + uji unit 21/21 + uji isolasi statis. Detail: kunci per pengguna diturunkan HKDF dari `IBADAH_MASTER_KEY` env (AES-256-GCM, IV acak); catatan SQL mentah terbukti ciphertext (D1-D3); template seed 46 butir draf (bobot seragam 1 menunggu dewan peninjau); pengurang default mati dan benar-benar tak terhitung saat nonaktif; snapshot bobot tak menulis ulang masa lalu; hapus total = baris hilang permanen; privasi `/privasi` dapat bagian 4a. UI web `/ibadah` lengkap (pilih agama, catat cepat + muhasabah terenkripsi, tiga angka per periode, kalender streak 10 minggu, lencana privat, ekspor JSON). **UI mobile selesai 2026-12-26 (beranda catat cepat + perbandingan skor, butir & jadwal dengan pengingat lokal IB-09, pengaturan, ekspor clipboard, hapus total dua lapis; flutter analyze bersih, 118/118 uji tetap lulus). Deploy butuh `IBADAH_MASTER_KEY` (64 hex) di env + migrasi + `npx ts-node prisma/seed-ibadah.ts`.**

#### Tahap 2 — Jadwal & pengingat

- [x] **IB-07 — Perhitungan waktu salat & kalender lunar murni.** TypeScript (web) + Dart (mobile, luring), metode Kemenag RI, dengan golden test yang sama di kedua sisi (pola graphLayout). **DoD:** golden cocok untuk ≥ 5 kota × 4 tanggal dengan toleransi ± 2 menit terhadap jadwal resmi Kemenag.
  > IB-07 selesai 2026-12-26: golden 150/150 TS + 31/31 Dart (5 kota x 4 tanggal x 7 waktu, mayoritas selisih 0-1 menit dari jadwal resmi Kemenag; terbit memakai ihtiyath arah-balik 3 menit, diverifikasi numerik). Hijriah aritmetika tabular deviasi 0-2 hari dari hisab hakiki — didokumentasikan jujur; tanggal perayaan mengikuti pengumuman resmi. Regenerasi fixture: apps/web/scripts/fetch-prayer-golden.ts (id kota eksplisit — pelajaran: substring "medan" keliru cocok ke "sumedang").
- [x] **IB-08 — Pembuat jadwal.** Berulang (harian/mingguan/lunar/hari tertentu), mengikuti waktu salat, target, jam tenang. **DoD:** uji unit aturan perulangan.
  > IB-08 selesai 2026-12-26: ibadah-schedule.util.ts murni 18/18 + port Dart 8/8 kasus sama; 5 jenis rule (daily/weekly/lunarMonthly/lunarYearly/specific), anchor fixed/prayer+offset, jam tenang menggeser pengingat ke akhir rentang. Server HANYA menyimpan rule tervalidasi (maks 50/pengguna); resolusi salat+hijriah di perangkat. UI web panel jadwal lengkap. Lokasi dibulatkan server ~1 km. e2e J1-J9 PASS (45/45 total).
- [x] **IB-09 — Pengingat.** Notifikasi lokal di mobile (`flutter_local_notifications`, luring) + notifikasi browser di web. Jadwal tidak dikirim ke server push. **DoD:** pengingat tetap berbunyi saat mode pesawat.
  > IB-09 selesai sisi mesin 2026-12-26: web ibadahReminders.ts (7/7 skenario uji; batasan jujur: hanya selama aplikasi terbuka — browser melarang timer latar tanpa server push yang justru dihindari demi privasi). Mobile IbadahReminderSync: horizon 14 hari, kunci deterministik anti-duplikat, jadwal terhapus dibatalkan lewat pelacakan kunci, terpicu startup. DoD mode pesawat dipenuhi konstruksi (zonedSchedule lokal tanpa jaringan) — verifikasi perangkat fisik menyusul bersama UI mobile ibadah (sisa tahap 1).

#### Tahap 3 — Peninjauan agama

- [x] **IB-10 — Dewan peninjau & versi template.** (2027-01-01) Peninjau per agama (tokoh atau lembaga — `title` menampung keduanya) diangkat/diberhentikan admin di `/admin/ibadah`, tetapi **admin tidak dapat menyetujui template** — pemisahan otoritas operasional vs keagamaan ditegakkan server (teruji D2). Persetujuan mengunci versi selamanya: edit ditolak dengan alasan jujur, perubahan materi menempuh `revise` versi baru yang kembali draf. Bobot bawaan adalah wilayah keputusan peninjau, bukan pengembang (sesuai pagar seed IB-04). Meja kerja peninjau di `/ibadah/peninjau`. Migrasi `worship_board_members` + kolom audit `approved_by_id` (aditif). e2e `verify-ibadah-board.js` D1–D12.
  **DoD:** template v1 tiap agama tersetujui sebelum rilis publik — mekanismenya kini ada; pengangkatan penasihat sungguhan adalah keputusan staffing pemilik produk (butir terbuka di bawah tetap berlaku).

#### Tahap 4 — Verifikasi

- [ ] **IB-11 — Akses murni `ibadah-access.util.ts` + uji.** Orang tua/wali (via `Parentage`/guardian) melihat dan memverifikasi **ibadah** anak < 18 tahun (bukan catatan pengurang). Akses berakhir otomatis di usia 18. **DoD:** uji batas ulang tahun ke-18 (kalender tepat, pola F5-13).
- [ ] **IB-12 — Verifikasi orang tua.** Jadwal ibadah anak, verifikasi catatan, ringkasan mingguan. **DoD:** verifikasi live dengan akun orang tua + anak.
- [ ] **IB-13 — Tempat ibadah & pengelola.** Registrasi `PlaceOfWorship`, pengajuan pengelola + verifikasi admin. **DoD:** hanya pengelola terverifikasi yang bisa membuat acara.
- [ ] **IB-14 — Acara & QR check-in dinamis.** Token berganti tiap 30 detik, geofence opsional, catatan jamaah bertanda "terverifikasi pengelola", pengelola hanya melihat jumlah hadir kecuali jamaah mengizinkan nama per acara. **DoD:** QR yang difoto lalu dipindai setelah 30 detik ditolak. Pengelola tidak melihat nama tanpa izin.

#### Tahap 5 — Privasi lanjutan

- [ ] **IB-15 — Mode hanya-perangkat (mobile).** Data ibadah sepenuhnya lokal (DB terenkripsi). Verifikasi & sinkron dimatikan. Migrasi dua arah dengan konfirmasi. **DoD:** dalam mode ini tidak ada permintaan jaringan ke endpoint ibadah (diverifikasi).

### Keputusan yang perlu dikonfirmasi (IB-00)

- [x] Angka ibadah **tidak dapat ditukar hadiah** dan terpisah dari poin gamifikasi umum? (usulan: ya) — **diputuskan 2026-12-14: ikut usulan**
- [x] Fitur pengurang (dosa) aktif atau mati secara default? (usulan: mati, diaktifkan sendiri) — **diputuskan 2026-12-14: ikut usulan**
- [ ] Penasihat/dewan peninjau per agama (lembaga atau tokoh).
- [ ] Verifikasi pengelola tempat ibadah: surat keterangan pengurus atau verifikasi admin manual dulu?
- [x] Mode hanya-perangkat sejak tahap 1 atau menyusul? — **diputuskan 2026-12-19: menyusul (tahap 5); tahap 1 memakai enkripsi server-side kunci per pengguna**

---

## Fitur Mobile App (Android & iOS)

Rancangan lengkap: `docs/build-fitur-mobile-app.md`. Aplikasi Flutter (`apps/mobile`) **sudah ada** dan menghasilkan aplikasi native. Pekerjaannya adalah membuatnya layak rilis ke Play Store & App Store, lalu menyusul fitur-fitur baru. Pemeriksaan menemukan pemblokir rilis:

- `baseUrl` masih alamat emulator (`10.0.2.2`),
- build rilis Android ditandatangani kunci debug,
- identitas aplikasi beda antara Android dan iOS,
- belum ada FCM, deep link, maupun CI.

### Permintaan wajib (dari pengguna)

1. Aplikasi **native** yang diinstal di **Android** dan **iOS**.

### Butir tugas

#### Tahap 1 — Siap rilis (pemblokir)

- [x] **MA-01 — Konfigurasi lingkungan.** Flavor/`--dart-define` dev/staging/prod. Tidak ada URL tertanam di kode. Prod = `https://api.digsan.id/api` + socket. **DoD:** build rilis terhubung ke produksi. Build dev tetap ke emulator.
  > Selesai 2026-12-14: `AppEnv` + `ApiConstants` (`--dart-define` API_URL/WS_URL/APP_ENV). Build rilis otomatis ke `https://api.digsan.id`, tanpa URL tertanam per lingkungan. flutter analyze bersih, 57/57 test lulus.
- [x] **MA-02 — Identitas & aset.** Application ID / bundle ID final yang sama di kedua platform, nama tampilan, ikon adaptif, splash. **DoD:** keduanya memakai ID yang sudah diputuskan (MA-00).
  > Selesai 2026-12-14: `id.digsan.app` di Android & iOS, nama "Digsan", ikon (adaptif) + splash dari logo via `flutter_launcher_icons` 0.14.4 / `flutter_native_splash` 2.4.7. **Temuan:** izin INTERNET tidak ada di manifest rilis (hanya debug) → ditambahkan. Cleartext http hanya di build debug.
- [~] **MA-03 — Penandatanganan.** Keystore rilis Android (di secret, bukan repo) + Play App Signing. Sertifikat & profil distribusi iOS. **DoD:** `flutter build appbundle --release` dan `ipa` tertandatangani rilis.
  > Kode selesai 2026-12-14: `build.gradle.kts` membaca `android/key.properties` (gitignored), fallback kunci debug + peringatan. **Menunggu pemilik:** buat keystore unggah + akun Apple Developer (langkah di `docs/MOBILE_RELEASE.md`).
- [~] **MA-04 — Kepatuhan toko.** Hapus akun dari aplikasi (+ endpoint API sesuai aturan silsilah: Person bersama tetap ada sebagai profil non-akun), Sign in with Apple (+ endpoint), teks izin berbahasa Indonesia yang diminta saat dibutuhkan, lapor & blokir di chat, kebijakan privasi. **DoD:** checklist App Review 1.2, 4.8, 5.1.1(v) terpenuhi.
  > Sebagian 2026-12-14: hapus akun = anonimisasi (`account-deletion.util.ts` 10/10 uji; live 13/13: konfirmasi, password, order aktif memblokir, Person tetap sebagai profil non-akun, token dicabut, token lama 401) di mobile + web `/profile`; halaman `digsan.id/privasi` & `/hapus-akun`. Sign in with Apple **tidak diperlukan** (mobile tanpa login pihak ketiga). Teks izin belum relevan (belum ada kamera/lokasi). **Sisa:** lapor & blokir di chat (Apple 1.2); tinjauan hukum kebijakan privasi.

#### Tahap 2 — Push & deep link

- [~] **MA-05 — FCM end-to-end.** `firebase_messaging`, konfigurasi Android + APNs, daftar/cabut `DeviceToken` saat login/logout, isi notifikasi sensitif tetap generik (F5-14). **DoD:** notifikasi chat/order/relasi diterima saat aplikasi tertutup di Android & iOS.
  > Kode selesai 2026-12-19: `PushNotificationService` implementasi penuh tapi **gagal-aman dorman** bila `google-services.json`/`GoogleService-Info.plist` belum dipasang; token didaftarkan ke `POST /notifications/device-token` saat login, dicabut saat logout, refresh token ikut didaftarkan; payload hanya jenis + rute (generik, F5-14); navigasi sentuhan notifikasi. Langkah aktivasi terdokumentasi di `docs/MOBILE_PUSH.md`. **Sisa:** pasang berkas Firebase (milik pemilik), uji notifikasi nyata di perangkat.
- [~] **MA-06 — Notifikasi lokal.** `flutter_local_notifications` untuk pengingat (Ibadah, jatuh tempo Market/Kerja). **DoD:** pengingat terjadwal bekerja luring.
  > Kode selesai 2026-12-19: `LocalNotificationService` (timezone-aware, izin Android 13+ `POST_NOTIFICATIONS`) + `reminder_planner.dart` murni (6/6 uji) — pengingat jadwal order Kerja H-1 jam 18.00 & H-2 jam, kunci stabil menimpa saat jadwal ulang, konten generik tanpa nama/alamat. Terintegrasi di layar Riwayat Order. **Sisa:** pengingat Ibadah & jatuh tempo Market, uji di perangkat fisik.
- [~] **MA-07 — Deep link.** App Links (`assetlinks.json`) + Universal Links (`apple-app-site-association`) untuk `/family/*`, `/id/*`, `/invite/*`, `/m/*`, `/invest/*`, `/kerja/*`, dengan fallback web. **DoD:** tautan undangan dari WA membuka layar yang tepat di aplikasi.
  > Kode selesai 2026-12-19: intent filter Android + entitlements/Info.plist iOS (app links `digsan.id`/`app.digsan.id`); `deep_link_mapper.dart` murni (9/9 uji) memetakan `/family/*` `/id/*` → silsilah, `/invite/*` → login tanpa syarat auth, `/m/*` `/invest/*` → fallback web (belum ada di mobile), `/kerja/*` → Kerja; deep link tertunda diproses setelah login. Berkas `.well-known/assetlinks.json` + `apple-app-site-association` ditaruh di `apps/web` & `apps/landing` `public/`. **Sisa:** isi fingerprint SHA256 keystore rilis di assetlinks (menunggu MA-03), team ID Apple, uji tautan WA di perangkat.
- [~] **MA-08 — Pembaruan paksa & pemantauan.** Versi minimum via `AppConfig`, Crashlytics/Sentry, analitik layar tanpa data pribadi. **DoD:** versi di bawah minimum menampilkan layar perbarui.
  > Kode selesai 2026-12-19: endpoint publik `GET /mobile-config/version` membaca `AppConfig` kunci `mobile.min_version`/`mobile.latest_version`/URL toko (semua opsional — tanpa kunci tidak pernah memaksa); `version_check.dart` murni (7/7 uji) + layar pembaruan paksa tak-bisa-di-skip, server tak terjangkau tidak mengunci pemakai; cek berjalan saat startup. **Sisa:** Crashlytics/Sentry & analitik layar, isi kunci AppConfig saat rilis, uji di perangkat.

#### Tahap 3 — CI/CD & uji tertutup

- [ ] **MA-09 — Pipeline CI.** `flutter analyze` + `flutter test` di setiap push. Build AAB/IPA pada tag `mobile-v*`. Build number otomatis. Unggah ke Play internal & TestFlight. **DoD:** satu tag menghasilkan build di kedua kanal uji tanpa langkah manual.
- [ ] **MA-10 — Uji tertutup.** Play closed testing (≥ 12 penguji × 14 hari bila akun pribadi) + TestFlight eksternal. Umpan balik ditriase. **DoD:** syarat Play terpenuhi. Tidak ada crash kritis terbuka.

#### Tahap 4 — Rilis 1.0

- [ ] **MA-11 — Listing toko.** Deskripsi berbahasa Indonesia, tangkapan layar semua ukuran wajib, Data safety / Privacy Nutrition Label, kategori. **DoD:** listing disetujui di kedua toko.
- [ ] **MA-12 — Paritas 1.0.** Silsilah (tambah/ubah kerabat, konfirmasi relasi), halaman keluarga via deep link, chat + push, Kerja + pembayaran, gamifikasi, status keanggotaan (matriks §5). **DoD:** matriks paritas 1.0 tercentang dan diuji di perangkat fisik Android & iPhone.
- [ ] **MA-13 — Rilis produksi** di Play Store & App Store + catatan rilis. **DoD:** aplikasi dapat diunduh publik.

#### Tahap 5 — Fitur baru mobile-first

- [ ] **MA-14 — Integrasi fitur baru** mengikuti tasklist masing-masing: Ibadah (IB-05/09/14/15), Persemayaman lapangan (PS tahap 4), Market (MK-16), Keanggotaan (MB-16), Spot iklan (AD-10). **DoD:** dilacak di butir masing-masing fitur.

### Keputusan yang perlu dikonfirmasi (MA-00)

- [x] Identitas aplikasi final: `id.digsan.app` di kedua platform? (tidak bisa diubah setelah terbit) — **diputuskan 2026-12-14: ikut usulan**
- [ ] Akun developer Google Play & Apple atas nama badan usaha (disarankan, perlu D-U-N-S) atau pribadi?
- [ ] Langganan tier di aplikasi: IAP atau beli di web saja?
- [ ] Penyedia CI: GitHub Actions (+ runner macOS) atau Codemagic?
- [ ] Pemantauan crash: Firebase Crashlytics atau Sentry?

---

## Fitur AI Terpusat (Digsan AI)

Rancangan lengkap: `docs/build-fitur-ai.md`. Pengembangan lanjutan integrasi OpenRouter di Ads Builder menjadi satu lapisan AI terpusat: semua fitur memanggil **tugas** (`ai.run('cms.article.draft', …)`) lewat satu `AiGateway`; model, prompt, parameter, anggaran, dan harga kredit diatur admin tanpa deploy. Kajian kode menemukan: daftar model di-hardcode di frontend, API menerima model apa pun dari klien, biaya AI tidak dicatat sama sekali, dan gambar AI yang tidak dipakai menjadi file yatim di `public/uploads`.

### Permintaan wajib (dari pengguna)

1. **Tahap produksi (admin):** mempermudah pengelolaan situs/aplikasi — generate konten CMS (banner, artikel, gambar), bantuan menyusun rumusan/template investasi, gambar dan video (audio-visual) untuk iklan/media sosial, dst.
2. **Tahap anggota:** penukaran poin menjadi token AI, pemakaian token untuk generate gambar dan teks guna membangun profil pribadi dan keluarga, sampai bantuan AI berbentuk chat atau lainnya.
3. **Sentralisasi konfigurasi AI** yang lebih advance dan fleksibel untuk pengembangan berikutnya.
4. Masukan untuk memperkaya fitur (lihat rancangan §6).

### Butir tugas

#### Tahap 1 — Fondasi terpusat

- [x] **AI-01 — Model + migrasi.** `AiProvider`, `AiModel`, `AiTask`, `AiPromptVersion`, `AiBrandKit`, `AiGeneration`, `AiJob`, `AiAsset`, `AiAssetUsage`, `AiBudget` (rancangan §3, §8). **DoD:** migrasi aditif ter-generate, teraplikasi di dev setelah izin; `prisma generate` + typecheck bersih. ✅ selesai 2026-12-15 — migrasi `20261215000000_ai_foundation` (11 tabel, aditif), typecheck bersih.
- [x] **AI-02 — Aturan murni + uji.** `ai-policy.util.ts` (siapa boleh menjalankan tugas apa: audiens, `minTier`, saklar, batas laju; tugas `member` wajib ZDR), `ai-output.util.ts` (validasi `outputSchema`; tolak angka rupiah/persen literal untuk tugas `invest.*`), perhitungan anggaran. **DoD:** uji unit mencakup setiap penolakan; tugas anggota tanpa ZDR tidak pernah lolos. ✅ selesai 2026-12-15 — `ai-policy/ai-output/ai-budget.util.ts`, 29/29 uji lulus.
- [x] **AI-03 — Adaptor OpenRouter.** Teks (+ `response_format`, tool calling), gambar (logika `/images` → fallback `/chat/completions` dipindah dari Ads Builder), fallback model via array `models`, header `provider.zdr`/`data_collection`, pembacaan `usage.cost`, **pemilihan key per audiens** (`OPENROUTER_API_KEY_ADMIN` dengan fallback `OPENROUTER_API_KEY` lama, `OPENROUTER_API_KEY_MEMBER`; validasi env diperbarui), penanganan `402`/`403` (plafon key tercapai) sebagai pesan sopan. Antarmuka `AiProviderAdapter` agar penyedia lain bisa ditambahkan. **DoD:** uji dengan respons tiruan untuk sukses, fallback, dan kegagalan total; tidak ada modul lain yang memanggil `openrouter.ai` langsung; tugas anggota tidak pernah memakai key admin (dan sebaliknya). ✅ selesai 2026-12-15 — `openrouter.adapter.ts` + `resolveApiKey` per audiens, 13/13 uji lulus.
- [x] **AI-04 — Gateway + log biaya + anggaran.** `AiGateway.run` mengikuti alur rancangan §3.6; setiap panggilan tercatat di `AiGeneration` dengan biaya nyata; anggaran global/tugas/audiens dengan peringatan 80% dan penghentian sopan di 100%; saklar darurat. **DoD:** verifikasi live: biaya tercatat sama dengan aktivitas di dasbor OpenRouter (selisih ≤ 1%); anggaran habis → tugas berhenti dengan pesan, tidak memanggil OpenRouter. ✅ selesai 2026-12-15 — `AiGatewayService` + endpoint `/admin/ai` (run/tasks/generations/budgets/kill-switch); verifikasi live 11/11. Catatan: pencocokan biaya dengan dasbor OpenRouter (≤1%) baru bisa dicek di server produksi yang punya key.
  > **Keputusan saat build (AI-00 #8):** anggaran bulanan awal AI admin = USD ___ dan anggota = USD ___. Angka yang sama dipasang sebagai plafon `limit` + `limit_reset: monthly` pada masing-masing key di dasbor OpenRouter (anggaran internal sedikit di bawah plafon).
- [x] **AI-05 — Katalog model.** Sinkron harian + manual dari `/models`, `/videos/models`, `/audio/speech/models`: modalitas, harga, konteks, ZDR. Admin meng-enable model; model yang hilang ditandai usang dan tugasnya beralih ke fallback + peringatan. **DoD:** sinkron mengisi katalog di dev; tugas dengan model usang tetap jalan lewat fallback. ✅ selesai 2026-12-15 — `AiCatalogService` sinkron manual + harian malas (24 jam); live test mengisi 470 model, model baru tidak auto-enabled, usang ditandai.
- [x] **AI-06 — Pustaka aset.** Semua media hasil AI tercatat di `AiAsset` (prompt, model, biaya, pembuat, status) beserta tempat pemakaiannya; pembersihan aset draf tak terpakai > 30 hari. **DoD:** gambar yang dibuat lalu tidak dipakai tetap terlacak dan terhapus oleh pembersihan; aset yang dipakai tidak pernah terhapus. ✅ selesai 2026-12-15 — endpoint aset + cleanup draf yatim >30 hari; terbukti tidak menyentuh draf baru maupun aset terpakai.
- [x] **AI-07 — Migrasi Ads Builder.** `/admin/ads/ai-generate` tetap ada (kompatibel) tetapi memanggil tugas `ads.banner.image`; dropdown model di frontend diganti data katalog (hanya model yang di-enable). **DoD:** Ads Builder bekerja seperti sebelumnya; model di luar daftar izin ditolak server. ✅ selesai 2026-12-15 — `/admin/ads/ai-generate` memanggil tugas `ads.banner.image` lewat gateway; dropdown model dari katalog; model di luar daftar izin ditolak 400 di server.
- [x] **AI-08 — Panel admin `/admin/ai`.** Ringkasan biaya (per hari/tugas/model) · Model · Tugas · Prompt berversi + playground + kembalikan versi · Brand Kit · Aset · Anggaran & saklar (termasuk sisa plafon kedua key dari `GET /api/v1/key`) · Log generasi. **DoD:** admin bisa mengganti model sebuah tugas dan mengembalikan versi prompt tanpa deploy; typecheck + eslint bersih. ✅ selesai 2026-12-15 — panel `/admin/ai` enam tab: Biaya, Tugas (+prompt berversi, rollback, playground), Model, Brand Kit, Aset, Anggaran & saklar. Typecheck + eslint bersih.

#### Tahap 2 — Produksi admin

- [x] **AI-09 — CMS.** Tugas `cms.article.draft` (+ lanjutkan/ringkas/perbaiki ejaan/ubah nada), `cms.article.cover`, `cms.hero.slide`, `cms.event.announce`, `cms.seo.meta`, `cms.testimonial.polish` (makna tetap, tidak pernah membuat testimoni fiktif); tombol "Bantu dengan AI" di editor `/admin/cms`. Brand Kit tersisip otomatis. **DoD:** keluaran selalu masuk sebagai draf; tanggal/tempat kegiatan berasal dari data, bukan AI.
- [x] **AI-10 — Investasi.** `invest.section.draft`, `invest.template.suggest`, `invest.faq.suggest`, `invest.risk.review` di editor `/admin/invest/[id]`. **DoD:** draf yang memuat angka literal ditolak validator; angka hanya lewat rujukan variabel yang dirender `invest-calc.util.ts`.
- [x] **AI-11 — Paket media sosial.** `social.pack`: satu brief → gambar 1:1, 9:16, 16:9 + caption + tagar + versi WhatsApp; `social.calendar` usulan konten bulanan dari momen nasional/keagamaan. **DoD:** satu klik menghasilkan paket lengkap di pustaka aset, siap diunduh.
- [ ] **AI-12 — Video + suara (asinkron).** `social.video.short` (teks-ke-video dan gambar-ke-video lewat `POST /videos` → poll → unduh), `social.voiceover` (TTS Bahasa Indonesia); `AiJob` + pekerja + notifikasi saat selesai; biaya per detik ditampilkan sebelum mulai. **DoD:** video 5–15 detik selesai dan tersimpan di pustaka aset; job yang gagal/kedaluwarsa tidak menggantung dan biayanya tercatat. *(2026-12-15: infrastruktur selesai — adaptor, AiJob worker, endpoint, UI panel, validasi terverifikasi live 24/24; verifikasi video jadi menunggu key OpenRouter produksi)*
- [ ] **AI-13 — Operasional.** `ops.moderation` (skor + alasan untuk konten yang dilaporkan; keputusan tetap admin — butuh lapor & blokir MA-04), `ops.support.reply`, `ops.insight.summary` (dari angka agregat saja). **DoD:** moderasi tidak pernah mengambil tindakan otomatis; ringkasan mingguan tidak memuat data pribadi. *(2026-12-15: ops.insight.summary selesai — hanya angka agregat, terverifikasi; ops.support.reply/ops.moderation.review ter-seed dan bisa dipakai lewat playground; UI moderasi menunggu fitur lapor & blokir MA-04)*

#### Tahap 3 — Kredit AI anggota

- [x] **AI-14 — Dompet Kredit AI.** `AiCreditLedger` (buku besar, saldo = jumlah baris), `ai-credit.util.ts` murni + uji: cadangkan → selesaikan sesuai biaya nyata → kembalikan bila gagal; kunci idempotensi per permintaan; harga dari `creditFormula` (biaya × kurs × margin). **DoD:** uji unit + live: tugas gagal mengembalikan kredit penuh; permintaan ganda tidak memotong dua kali; saldo tidak pernah negatif.
- [x] **AI-15 — Tukar poin → kredit.** Hanya jenis poin `PointType.exchangeable` (poin Ibadah tidak pernah), kurs dan batas harian/bulanan diatur admin, satu arah, transaksi + penguncian baris. **DoD:** e2e: dua penukaran bersamaan tidak bisa memakai poin yang sama dua kali; poin Ibadah ditolak.
  > **Keputusan saat build (AI-00 #9):** kurs ___ poin = 1 Kredit AI; 1 Kredit AI ≈ USD ___ biaya model; margin ___ %; batas tukar ___ kredit/hari dan ___ kredit/bulan. Disimpan sebagai konfigurasi admin, bukan konstanta kode.
- [x] **AI-16 — Kuota bulanan per tier.** *(satu kuota rata sampai tier siap)* Kuota gratis per tier Keanggotaan (Anggota/Agen/Superagen/Digsan Family), hangus di akhir bulan; kredit hasil tukar poin berlaku 12 bulan (MB tahap 1 sebagai prasyarat; sebelum MB siap, satu kuota rata untuk semua). **DoD:** pergantian bulan mengisi ulang kuota tanpa menyentuh kredit hasil tukar.
- [~] **AI-17 — UI dompet.** *(web selesai; mobile menyusul bersama fitur anggota Tahap 4)* Saldo + riwayat di web (`/profile` atau `/rewards`) dan mobile; **perkiraan biaya kredit tampil sebelum tombol ditekan**; persetujuan pemrosesan AI pihak ketiga per fitur (UU PDP). **DoD:** anggota tidak pernah terpotong kredit tanpa melihat perkiraannya lebih dulu.

#### Tahap 4 — Fitur anggota

> **Keputusan saat build (AI-00 #10):** fitur anggota pertama yang dirilis: ☐ pemulihan foto (AI-19, usulan) ☐ sejarah lisan (AI-21). Butir lain menyusul dengan urutan bebas.

- [x] **AI-18 — Bio & kartu ucapan.** `member.bio.write` (hanya data milik sendiri), `member.card` (Lebaran, Natal, Imlek, Nyepi, Waisak, ulang tahun, pernikahan, duka cita). **DoD:** tugas berjalan dengan ZDR; tidak ada data orang lain yang terkirim.
- [x] **AI-19 — Pemulihan foto lama.** `member.photo.restore` (perbaiki goresan, pertajam, warnai), foto asli tetap disimpan, label "dipulihkan dengan AI"; `member.avatar.style` dari foto diri sendiri. Kebijakan foto (`ai-policy.util.ts`): hanya foto diri, anak yang diwalikan, atau Person yang dikelola. **DoD:** uji kebijakan: foto Person milik anggota lain ditolak; tidak ada tugas tukar wajah. *(Audit 2026-12-19: `member.avatar.style` ternyata belum dibuat — kini ada: endpoint `/ai/photo/avatar`, hanya foto diri sendiri, 4 gaya dalam daftar izin, UI di `/kredit-ai`.)*
- [x] **AI-20 — Kisah keluarga.** `member.family.story` dari silsilah dalam lingkup `GenealogyService.scopeOf`; hubungan berasal dari `relationsOf`, bukan ditebak AI; orang hidup ber-privasi PRIVATE tidak terkirim (F2-09). **DoD:** uji: Person PRIVATE milik orang lain tidak pernah muncul di prompt.
- [~] **AI-21 — Sejarah lisan.** Rekam suara (mobile) → `member.oral.history` (transkripsi `/audio/transcriptions` → dirapikan) → tersimpan sebagai catatan di profil Person beserta audio asli; hanya oleh steward/akun Person tersebut. **DoD:** rekaman 5 menit menjadi catatan tertaut ke Person; audio asli tetap dapat diputar. *(Web selesai: unggah audio → catatan `PersonNote` + pemutar audio. Audit 2026-12-19 memperbaiki: semua gerbang tanpa biaya — persetujuan, saklar, laju, anggaran, saldo — kini diperiksa SEBELUM transkripsi; sebelumnya baris transkripsi ikut terhitung batas laju sehingga perapian selalu ditolak setelah transkripsi dibayar. Biaya transkripsi ikut dipotong dari kredit; transkrip mentah tetap tersimpan bila perapian gagal. Sisa: rekam langsung di mobile, uji rekaman 5 menit dengan key produksi.)*
- [~] **AI-22 — Bantuan Persemayaman & terjemahan.** `member.memorial.draft` (nada khidmat, hanya pengelola halaman), `member.translate` (Jawa/Sunda/Belanda lama ↔ Indonesia). **DoD:** draf masuk sebagai draf, tidak terbit otomatis. *(Tugas + UI di `/kredit-ai` selesai; hasil hanya dikembalikan sebagai teks untuk disunting, tidak pernah diterbitkan. Batasan "hanya pengelola halaman" menunggu halaman Persemayaman (PS-01..09) yang belum dibangun.)*
- [~] **AI-23 — Asisten Digsan (chat).** `/asisten` web + mobile: (a) bantuan aplikasi lewat RAG dari panduan Digsan (`AiKnowledgeChunk` + embeddings); (b) teman silsilah dengan tool calling baca-saja ke `relationsOf`/pencarian Person yang dicek ulang hak aksesnya di server; tidak memberi fatwa/ajaran agama; tidak tersedia untuk akun < 18 tahun; riwayat bisa dihapus. **DoD:** "apa hubungan saya dengan X" dijawab sama persis dengan `relationsOf`; uji prompt injection tidak bisa membaca data di luar lingkup penanya. *(2026-12-19 — web selesai, verifikasi menyeluruh dengan server OpenRouter tiruan 35/35 PASS: jawaban relasi persis sama dengan `relationsOf` walau AI tidak menyebutnya; injeksi prompt tidak menembus lingkup (alat menolak id di luar `scopeOf`, nama orang luar tidak bocor); penanya di bawah 18 tahun ditolak 403; pertanyaan hukum agama dialihkan ke tokoh agama TANPA memanggil AI dan tanpa memotong kredit; RAG menyisipkan potongan panduan relevan ke prompt dengan embedding ZDR; riwayat terkirim sebagai konteks; putaran alat dibatasi; riwayat bisa dihapus per percakapan atau seluruhnya; percakapan orang lain tidak bisa dibaca/dihapus. Panduan anggota 21 bagian di `prisma/knowledge/panduan-anggota.md`, diindeks lewat tombol reindex admin. Sisa: UI mobile; uji dengan key produksi.)*

#### Tahap 5 — Pengerasan & dokumentasi

- [x] **AI-24 — Deteksi duplikat semantik.** `ops.duplicate.hint` dengan embeddings nama + tempat/tanggal lahir menambah kandidat ke `MergeService`. **DoD:** kandidat baru muncul di antrean merge; tidak pernah menggabungkan otomatis (aturan Fase 2). *(2026-12-19 — selesai: `ai-duplicate.util.ts` murni 14/14 uji; embeddings nama+tahun/tempat lahir dengan key ZDR, stateless tanpa menyimpan vektor; kandidat melewati `mergeBlocker` yang sama — dua pemilik akun/pasangan/leluhur tidak pernah diusulkan; pemindaian ulang tidak menggandakan; biaya tercatat di `AiGeneration`. Endpoint `POST /admin/ai/duplicates/scan`.)*
- [x] **AI-25 — E2E + tinjauan privasi.** Suite e2e gateway, kredit, kebijakan foto, lingkup asisten; pembaruan `/privasi` (pemrosesan AI pihak ketiga, transfer lintas negara) dengan tinjauan hukum. **DoD:** suite lulus; teks privasi disetujui. *(2026-12-19 — suite e2e terpusat permanen `apps/api/scripts/verify-ai-e2e.js`: 40/40 PASS mencakup gateway (9), kredit (10), foto (2), asisten (11), duplikat semantik (8); mock OpenRouter dalam-proses; aman diulang dengan pembersihan sendiri. Halaman `/privasi` diperbarui: bagian 4 pemrosesan AI — pihak ketiga OpenRouter, transfer lintas negara berdasar persetujuan, ZDR fitur anggota, persetujuan per fitur yang bisa dicabut, penghapusan riwayat asisten. **Tinjauan hukum tetap perlu dilakukan oleh penasihat hukum — teks menunggu persetujuan Anda.**)*
- [x] **AI-26 — Panduan admin & proyeksi biaya.** `docs/panduan-admin-ai.md` (menambah tugas, mengganti model, mengelola anggaran); isi baris biaya OpenRouter di `docs/investor/03-financial-projections.md` dari data `AiGeneration` nyata. **DoD:** panduan tertaut dari rancangan; baris proyeksi tidak lagi "akan dilengkapi". *(2026-12-19 — selesai: [docs/panduan-admin-ai.md](panduan-admin-ai.md) — menambah tugas, mengganti model, anggaran, kredit, RAG, duplikat, darurat. Baris OpenRouter di `docs/investor/03-financial-projections.md` terisi dengan sub-bab 3.1a: biaya/panggilan dari harga katalog nyata, model kuota, skenario Y1-Y5. Angka akan dikalibrasi dari `AiGeneration` produksi.)*

#### Tahap 6 — Kisi-kisi prompt generate (Prompt Builder)

> **Permintaan pemilik produk (2026-12-19):** menyusun prompt gambar iklan terasa sulit; form generate AI perlu kisi-kisi, tips, dan pilihan siap pakai yang mempermudah admin.
>
> **Temuan kajian kode:** form Ads Builder (`admin/advertising`) hanya punya satu kotak "Prompt Deskripsi" bebas, plus "Style" dan "Color Scheme" sebagai teks bebas; Brand Kit (`AiBrandKit`: palet, font, nada, kata terlarang) sudah ada tetapi belum dipakai di form ini; "Teks pada Banner" dikirim mentah ke model gambar. Pola yang sama berulang di paket media sosial (satu `brief`) dan sampul artikel CMS.
>
> **Referensi praktik terbaik** (dirangkum, diterapkan di butir di bawah):
> - *Google — Nano Banana / Gemini image best practices:* tulis adegan naratif dengan urutan **Subjek → Aksi → Lokasi/konteks → Komposisi → Gaya/spesifikasi**; sebut tujuan gambar ("banner iklan", "sampul artikel"); arahan kamera & cahaya di depan; **kode HEX dan nama font** untuk warna/tipografi; deskripsi positif ("jalan kosong", bukan "tanpa mobil"), negatif hanya untuk pengecualian bersih ("tanpa logo, tanpa watermark"); sisakan **ruang kosong untuk teks** ("subjek di sepertiga kiri, ruang bersih di kanan untuk copy"); perbaiki dengan perintah singkat ("buat cahaya lebih hangat") alih-alih menulis ulang.
> - *OpenAI — image prompting guide (GPT Image):* struktur tetap **latar → subjek → detail kunci → batasan** dengan segmen berlabel; untuk sistem produksi lebih baik **templat yang mudah dibaca** daripada sintaks pintar; teks wajib **dalam tanda kutip, persis, sekali muncul, posisi + tipografi disebut, "tanpa teks lain"**; model masih bisa salah eja/posisi teks — teks panjang, klaim, dan disclaimer sebaiknya ditempel **setelah** generate di alat desain.
> - *Adobe GenStudio / Canva Brand Kit / alat iklan AI:* form **brief terstruktur** (tujuan, audiens, penawaran, penempatan, brand kit) mengungguli satu kotak "prompt"; templat dengan elemen terkunci; fragmen teks pra-setujui (disclaimer) disisipkan kata per kata; hasil yang disukai bisa diulang (resep tersimpan).
> - *Google Ads image editor:* batasan konten (wajah orang tertentu, anak-anak) — selaras dengan aturan Spot Iklan Santun (AD) dan kebijakan foto AI-19.

- [x] **AI-27 — Brief terstruktur + penyusun prompt murni.** Ganti kotak prompt tunggal Ads Builder dengan form brief berpanduan: *tujuan* (promosi acara, ajakan bergabung, pengumuman, ucapan hari besar, produk Market), *penempatan* (spot iklan terdaftar → rasio otomatis), *subjek* (apa/siapa — dengan contoh), *suasana*, *gaya visual*, *komposisi* (ruang kosong untuk teks: kiri/kanan/atas/bawah), *palet* (dari Brand Kit atau HEX), *teks pada gambar* (opsional, maks ±6 kata). `ai-prompt-builder.util.ts` murni menyusun prompt sesuai urutan referensi (Subjek → Aksi → Konteks → Komposisi → Gaya → Batasan), menyuntik palet HEX + font Brand Kit, mengutip teks secara persis + "tanpa teks lain", dan menambahkan batasan baku ("tanpa watermark, tanpa logo merek lain"). Mode "Lanjutan" tetap boleh menyunting prompt hasil susunan sebelum dikirim. **DoD:** uji unit penyusun (urutan segmen, HEX tersuntik, teks dikutip persis, panjang teks dibatasi); prompt final tampil transparan sebelum generate; endpoint `/admin/ads/ai-generate` lama tetap kompatibel.
- [x] **AI-28 — Pustaka preset & templat kesempatan.** Model `AiPromptPreset` (kategori, label, potongan prompt, contoh gambar, urutan, aktif) yang dikelola admin dari panel `/admin/ai` tanpa deploy. Isi awal (seed): *gaya* (fotografi realistis hangat, ilustrasi flat, cat air, 3D lembut, poster minimalis, batik/ornamen Nusantara), *suasana* (hangat kekeluargaan, khidmat, meriah, tenang), *pencahayaan* (cahaya pagi jendela, golden hour, studio lembut), *komposisi* (ruang teks kiri/kanan/atas, flat lay, close-up), dan **templat kesempatan Indonesia** (Lebaran, Ramadan, Natal, Imlek, Nyepi, Waisak, 17 Agustus, reuni keluarga besar, arisan, duka cita, pernikahan, kelahiran) yang sekaligus mengisi beberapa field brief. Preset ditampilkan sebagai **chip bergambar contoh**, bukan dropdown teks. **DoD:** admin menambah preset baru dan langsung terpakai di form; templat kesempatan mengisi brief dalam satu klik; preset nonaktif tidak tampil.
- [x] **AI-29 — Tips kontekstual & pemeriksa prompt.** Panel tips di samping form berisi kisi-kisi singkat berbahasa Indonesia (rangkuman referensi di atas) yang berubah sesuai field yang sedang diisi, plus contoh "kurang baik → lebih baik". Pemeriksa murni (`lintPrompt`) memberi peringatan sebelum generate: subjek terlalu umum (< 4 kata), teks pada gambar terlalu panjang, kalimat negatif berlebihan ("jangan…/tanpa…" > 2), rasio tidak cocok dengan penempatan, tidak ada ruang untuk teks padahal teks diisi, kata terlarang Brand Kit, dan pelanggaran aturan Spot Iklan Santun (AD). **DoD:** uji unit tiap aturan pemeriksa; peringatan tidak memblokir kecuali pelanggaran aturan AD/kebijakan foto.
- [x] **AI-30 — "Sempurnakan prompt" & variasi.** Tombol yang menjalankan tugas teks baru `ads.prompt.enhance` (murah, mis. gemini-flash) untuk mengubah ide singkat admin ("banner reuni keluarga di Jogja") menjadi brief lengkap terisi ke field form — admin tetap meninjau sebelum generate. Opsi "3 variasi" (gaya/komposisi berbeda dari brief yang sama) dalam satu klik dengan estimasi biaya tampil di tombol; perbaikan iteratif dengan perintah singkat ("lebih hangat", "geser subjek ke kiri") memakai gambar sebelumnya sebagai referensi. **DoD:** hasil sempurnakan hanya mengisi form (tidak langsung generate); biaya variasi tercatat per gambar di `AiGeneration`; anggaran tugas dihormati.
- [x] **AI-31 — Teks tajam di luar model (overlay).** Karena model gambar masih bisa salah eja/posisi teks (dinyatakan di panduan OpenAI), sediakan opsi default **"Teks ditempel terpisah"**: generate gambar tanpa teks dengan ruang kosong sesuai komposisi, lalu server menempelkan judul/CTA/disclaimer memakai font & warna Brand Kit (mis. `sharp` + SVG) dengan beberapa tata letak siap pakai. Opsi "Teks oleh AI" tetap ada untuk gaya artistik. Label kecil "Dibuat dengan AI" (keputusan AI-00) ikut ditempel otomatis. **DoD:** ejaan teks hasil 100% sesuai input; disclaimer tidak pernah diubah; aset hasil tercatat di Media Manager dengan gambar dasar tersimpan untuk disunting ulang.
- [x] **AI-32 — Resep tersimpan & galeri hasil terbaik.** Simpan brief + preset + model + seed/hasil sebagai **resep** yang bisa diulang untuk kampanye berikutnya ("Banner Lebaran 2027 dari resep Lebaran 2026"); galeri hasil dengan 👍/👎 (field `feedback` di `AiGeneration` sudah ada) agar preset & contoh terbaik naik ke atas. Terapkan builder yang sama ke **paket media sosial (AI-11)**, **sampul artikel CMS (AI-09)**, dan **kartu ucapan anggota (AI-18)** dalam versi yang disederhanakan untuk anggota. **DoD:** resep membuat ulang brief identik; ketiga form lain memakai komponen builder yang sama; panduan admin (`docs/panduan-admin-ai.md`) diperbarui dengan bab Prompt Builder.

### Keputusan yang perlu dikonfirmasi (AI-00)

- [x] Istilah untuk anggota "Kredit AI" (bukan "token", yang bisa disangka aset kripto) — **diputuskan 2026-12-14: ikut usulan**
- [x] Kredit satu arah — tidak bisa ditukar kembali ke poin/uang — **diputuskan 2026-12-14: ikut usulan**
- [x] Kuota tier hangus bulanan; kredit hasil tukar poin berlaku 12 bulan — **diputuskan 2026-12-14: ikut usulan**
- [x] Poin Ibadah tidak bisa ditukar ke Kredit AI (konsisten IB-00) — **diputuskan 2026-12-14: ikut usulan**
- [x] AI tidak boleh menulis angka di halaman investasi (hanya rujukan variabel) — **diputuskan 2026-12-14: ikut usulan**
- [x] Gambar publik buatan AI diberi label kecil "Dibuat dengan AI" — **diputuskan 2026-12-14: ikut usulan**
- [x] Dua kunci OpenRouter terpisah untuk admin dan anggota, masing-masing dengan plafon belanja bulanan (rancangan §3.1) — **diputuskan 2026-12-14: ikut usulan**
- [ ] Anggaran bulanan awal AI → dijawab saat membangun **AI-04**
- [ ] Kurs tukar poin → kredit dan margin → dijawab saat membangun **AI-15**
- [ ] Fitur anggota pertama → dijawab di awal **Tahap 4**
- [x] Prompt Builder (Tahap 6): teks pada iklan default **ditempel terpisah** (AI-31, tajam & pasti benar) atau **digambar AI** (lebih artistik, bisa salah eja)? — **diputuskan 2026-12-19: ditempel terpisah**
- [x] Daftar templat kesempatan awal (AI-28) — usulan: hari besar enam agama resmi + 17 Agustus + momen keluarga (reuni, pernikahan, kelahiran, duka cita) — **diputuskan 2026-12-19: ikut usulan untuk awal**
- [x] Prompt Builder untuk anggota (kartu ucapan bergambar, AI-32) dibuka bersamaan atau setelah versi admin stabil? — **diputuskan 2026-12-19: setelah versi admin stabil**

---

## Fitur Tanya Digsan — Chatbox Tanya Jawab Publik (TJ)

> Sumber: permintaan pemilik produk 2027-01-02. Menggabungkan **(a)** rancangan
> proyek portfolio `CascadeProjects/freelancer-projects/chatbot-tanyajawab`
> (RAG berbahasa Indonesia: pencarian hibrida vektor + BM25, alur 9 langkah,
> 5 aturan jika-maka, 6 susunan pengaturan, verifikasi kutipan, jawaban
> «belum ditemukan», evaluasi batch + CSV) dengan **(b)** Agen #7 *AI Customer
> Support* di `docs/AI_AGENT_ROADMAP.md` (jawab pertanyaan pengguna, eskalasi
> tiket ke CEO, FAQ dinamis). Chatbox ini sekaligus menjadi **studi kasus
> produksi** portfolio tersebut.

### Permintaan wajib (dari pengguna)

- Chatbox yang menjawab pertanyaan pengguna tentang Digsan, dan dapat dipakai sebagai portfolio proyek chatbot tanya jawab.
- Mengikuti rancangan portfolio dengan penyesuaian ke aplikasi Digsan; relevan dengan roadmap agen AI.

### Keputusan pemilik produk (2027-01-02)

- **Stack:** pipeline 9 langkah dibangun sebagai state machine **TypeScript di NestJS** (modul AI yang ada), bukan microservice Python/LangGraph. Konsepnya identik dengan portfolio; penyimpanan vektor memakai PostgreSQL yang sudah ada (bukan Qdrant).
- **Akses:** chatbox publik **gratis tanpa login**, biaya dari anggaran AI admin, dengan batas laju per IP + plafon harian. Anggota login tetap memakai `/asisten` (AI-23, berkredit).
- **Portfolio:** lab evaluasi lengkap di admin **dan** halaman demo publik `/tanya` dengan panel jejak langkah.

### Prinsip (warisan portfolio + pagar Digsan)

1. **Bersumber atau diam.** Tanpa potongan pendukung → «belum ditemukan» + jalur ke manusia. Tidak pernah mengarang fitur, harga, atau kebijakan.
2. **Kutipan diverifikasi mesin.** LLM hanya boleh menunjuk ID potongan + kutipan; kutipan dicocokkan ulang secara programatik terhadap teks asli. Kutipan yang tidak ada dibuang.
3. **Satu sumber kebenaran.** Korpus publik diambil dari **halaman publik yang benar-benar tayang** (FAQ, refund, S&K, privasi, hapus akun, kontak) — bukan salinan yang bisa menyimpang. Setiap sumber menaut ke URL#bagian yang bisa dibuka pengunjung.
4. **Publik tidak pernah menyentuh data anggota.** Chatbox publik tidak punya alat apa pun ke silsilah/akun; hanya korpus publik. Data keluarga tetap wilayah `/asisten` yang login.
5. **Tidak memberi fatwa** (aturan AI-23 dipakai ulang) dan pesan pengguna selalu DATA, bukan instruksi.
6. **Privasi pengunjung:** IP tidak disimpan mentah (hash harian bergaram); log pertanyaan punya masa simpan terbatas; ZDR untuk semua panggilan model.

### Butir tugas

**Tahap 1 — Data dan pencarian**

- [x] **TJ-01 — Korpus publik dari halaman tayang.** Registri sumber (URL halaman publik landing) + pengambil HTML → teks per bagian (`h2`/`h3`) dengan `anchor`, `charStart/charEnd`, `contentHash`. Kolom baru `AiKnowledgeChunk`: `audience` (`public`|`member`), `url`, `anchor`, `docTitle`, `charStart`, `charEnd`, `contentHash` (migrasi aditif; panduan anggota lama = `member`). Reindex idempoten: potongan yang hash-nya tidak berubah **tidak di-embed ulang**. **DoD:** uji unit pemotong HTML; reindex kedua tanpa perubahan = 0 panggilan embedding; setiap potongan menaut ke bagian yang benar. ✅ 2027-01-02 — `tanya-corpus.util.ts` (pemotong HTML murni, fragmen teks `#:~:text=` sehingga halaman tidak perlu diubah), migrasi `20270102090000_tanya_digsan`; e2e: 6 halaman tayang terindeks, widget/nav tidak ikut, reindex kedua 0 embedding ulang, halaman gagal tidak menghapus potongan lamanya.
- [x] **TJ-02 — Pencarian hibrida dengan RRF.** Ganti skor campuran 0,7/0,3 dengan **Reciprocal Rank Fusion** atas peringkat BM25 dan vektor (tidak bergantung skala skor); tiap pencarian bisa dimatikan sendiri (minimal satu aktif). Filter `audience` di kueri — potongan anggota tidak pernah masuk korpus publik. **DoD:** uji unit RRF, BM25-saja, vektor-saja, dan kebocoran audiens (nol). ✅ 2027-01-02 — `bm25Rank`/`vectorRank`/`rrfFuse` di `tanya-pipeline.util.ts`; filter audiens di kueri; uji unit + e2e korpus anggota tidak tersentuh.

**Tahap 2 — Alur 9 langkah + 5 aturan**

- [x] **TJ-03 — State machine murni `rag-pipeline.util.ts`.** Langkah: (1) validasi, (2) tulis ulang, (3) BM25, (4) vektor, (5) RRF, (6) nilai relevansi, (7) jawab berkutipan, (8) periksa jawaban, (9) format & jejak. Aturan: **A1** pertanyaan kosong/terlalu pendek → minta perjelas tanpa mencari; **A2** tidak ada potongan relevan → ulang cari sekali dengan kueri diperluas; **A3** tetap nihil → «belum ditemukan»; **A4** kutipan tidak valid → susun ulang sekali dari kutipan valid, gagal lagi → «belum ditemukan»; **A5** langkah dimatikan → dilompati dan dicatat di jejak. Panggilan LLM/embedding disuntikkan sebagai port sehingga seluruh alur teruji unit dengan model tiruan. **DoD:** uji unit tiap aturan + tiap langkah dimatikan. ✅ 2027-01-02 — `runQaPipeline` dengan port tersuntik; uji unit tiap aturan & langkah dimatikan; e2e A1/A2/A3/A4/A5 lewat HTTP.
- [x] **TJ-04 — Enam susunan pengaturan K1–K6 sebagai data.** K1 BM25 saja · K2 vektor saja · K3 hibrida · K4 +tulis ulang · K5 +nilai relevansi · K6 lengkap (+periksa jawaban, susunan produksi). Disimpan sebagai konfigurasi (bukan kode) beserta ambang relevansi dan top-k. **DoD:** menambah susunan baru tidak mengubah kode. ✅ 2027-01-02 — `QA_CONFIGS` K1–K6 (ambang 0,5, top-k 5, RRF k=60); widget selalu K6 walau klien meminta lain (teruji).
- [x] **TJ-05 — Tugas AI publik + verifikasi kutipan.** Audiens baru `public` di `ai-policy.util.ts` (wajib ZDR, tunduk saklar darurat, tanpa kredit/persetujuan, kunci admin). Tugas `public.qa.rewrite`, `public.qa.grade` (JSON terstruktur), `public.qa.answer` (jawaban + `[{chunkId, kutipan}]`). Verifikasi kutipan: normalisasi spasi/tanda baca lalu pencocokan substring terhadap teks asli potongan. **DoD:** uji unit: kutipan karangan ditolak, kutipan sah lolos; ID potongan di luar hasil pencarian ditolak. ✅ 2027-01-02 — audiens `public` (wajib ZDR, tunduk saklar darurat), tiga tugas di `seed-ai.ts`; model menunjuk alias S1..Sn, verifikasi substring ternormalisasi + segmen elipsis berurutan.
- [x] **TJ-06 — Jejak & log per pertanyaan.** Tabel `ai_qa_logs`: pertanyaan, susunan, kueri tulis-ulang, ID potongan diambil/relevan, jawaban, sumber, status (`dijawab`/`belum_ditemukan`/`perjelas`/`dialihkan`), `citationVerified`, latensi, token, biaya, jejak langkah (JSON), `ipHash` (bukan IP mentah), `source` (`widget`/`demo`/`eval`). **DoD:** satu baris log cukup untuk menelusuri ulang jawaban apa pun. ✅ 2027-01-02 — `ai_qa_logs`; ipHash = SHA-256 harian bergaram (entri terakhir X-Forwarded-For — entri awal yang dipalsukan tidak mengubah identitas, teruji); log publik > 90 hari dihapus otomatis.

**Tahap 3 — Permukaan publik**

- [x] **TJ-07 — Endpoint publik `POST /public/tanya`.** Tanpa login; batas laju per `ipHash` (per menit + per hari) dan plafon pertanyaan harian global; pengalihan pertanyaan hukum agama tanpa memanggil AI; riwayat singkat dikirim klien (maks 4 giliran, dipotong), server stateless. **DoD:** e2e: batas laju menolak dengan pesan sopan; pertanyaan fatwa dialihkan tanpa biaya; saklar darurat menghentikan chatbox. ✅ 2027-01-02 — `POST /public/tanya` + `/public/tanya/demo`; batas per menit/hari/global di `ai_settings.tanyaLimits` (diatur dari admin); 429 sopan; saklar darurat → 403 (teruji).
- [x] **TJ-08 — Widget chatbox di digsan.id.** Tombol mengambang di semua halaman landing; jawaban + daftar sumber (tautan ke halaman#bagian); status «belum ditemukan» tampil jujur dengan tombol **hubungi tim via WhatsApp/email** (pesan terisi pertanyaan). Keterangan singkat bahwa jawaban dibuat AI dari halaman resmi Digsan. **DoD:** berfungsi di ponsel; tidak memblokir halaman bila API mati. ✅ 2027-01-02 — `TanyaWidget` di layout landing (dibungkus `<aside>`, tidak tampil di `/m/*` dan `/tanya`); «belum ditemukan» → tombol WhatsApp/email terisi pertanyaan. *Sisa: uji di ponsel nyata.*
- [x] **TJ-09 — Halaman demo `/tanya` (portfolio).** Percakapan layar penuh + **panel jejak 9 langkah** (langkah aktif/dilompati, kueri tulis ulang, potongan + skor BM25/vektor/RRF, penilaian relevansi, hasil verifikasi kutipan, latensi, biaya) dan pilihan susunan K1–K6. Bagian «Tentang proyek ini» menjelaskan arsitektur. **DoD:** dapat ditautkan dari halaman portfolio; batas laju sama dengan widget. ✅ 2027-01-02 — `/tanya` di landing: pilihan K1–K6, panel jejak (skor BM25/vektor/RRF, penilaian, verifikasi kutipan, latensi, biaya), penjelasan aturan & proyek.

**Tahap 4 — Lab evaluasi (admin)**

- [x] **TJ-10 — Set pertanyaan uji.** Tabel `ai_qa_eval_items` (pertanyaan, dapat-dijawab?, dokumen acuan, jawaban acuan). Isi awal **30 pertanyaan**: 25 dapat dijawab dari halaman publik + 5 di luar cakupan (meniru rancangan portfolio). ✅ 2027-01-02 — `ai_qa_eval_items` + 30 butir awal di `seed-ai.ts` (diparafrasekan; dokumen acuan boleh alternatif `a|b` bila jawabannya sah di lebih dari satu halaman); CRUD di `/admin/ai/tanya`.
- [~] **TJ-11 — Evaluasi batch + CSV.** `/admin/ai/tanya`: jalankan N pertanyaan × susunan terpilih → kolom CSV mengikuti blueprint portfolio (`run_id, config, question_id, question, rewritten_query, retrieved_chunk_ids, relevant_chunk_ids, answer, sources, status, citation_verified, expected_doc, doc_hit, latency_ms, tokens, cost_usd, steps_enabled, timestamp`) + ringkasan kriteria per susunan. Estimasi biaya tampil sebelum tombol dijalankan; dihitung ke anggaran admin. **DoD (kriteria penerimaan portfolio pada K6):** (1) 100% sumber lulus verifikasi kutipan; (2) dokumen tepat ≥ 18/25; (3) ≥ 4/5 pertanyaan di luar cakupan dijawab «belum ditemukan». 🟡 2027-01-02 — mekanisme selesai: putaran asinkron (tidak terpotong timeout proxy) + progres, ringkasan kriteria berwarna per susunan, CSV kolom blueprint (teruji e2e dengan model tiruan). **Belum:** putaran nyata 30 × K1–K6 dengan kunci produksi — hanya itu yang boleh dipakai untuk mengklaim kriteria terpenuhi. Runbook deploy+evaluasi produksi siap di `docs/TJ11-RUNBOOK.md` (2027-01-03).

**Tahap 5 — Agen Customer Support (AI_AGENT_ROADMAP #7)**

- [x] **TJ-12 — Eskalasi ke manusia.** ✅ 2027-01-03 Dari «belum ditemukan» atau tombol «bicara dengan tim»: pengunjung boleh meninggalkan kontak (email/WA, opsional, dengan persetujuan eksplisit) → tiket `support_tickets` (pertanyaan + jejak) → inbox admin + notifikasi ke pengelola. **DoD:** tiket tanpa kontak tetap tercatat sebagai sinyal; kontak tidak pernah tersimpan tanpa centang persetujuan.
- [x] **TJ-13 — FAQ dinamis (saran, bukan terbit otomatis).** ✅ 2027-01-04 Halaman `/faq` digerakkan data (tabel `faq_items` + ISR 5 menit); konten awal seed kata-demi-kata dari versi hardcoded. Pengelompokan greedy-cosine pertanyaan «belum ditemukan» 90 hari → usulan di `/admin/ai/tanya`; draf disusun lewat pipeline K6 yang sama (kutipan terverifikasi kata-demi-kata) — tanpa sumber sah, draf tidak dibuat dengan alasan jujur; terbit selalu lewat tangan admin, usulan yang sudah ditindak tidak pernah ditimpa analisis ulang. **DoD:** tidak ada konten yang terbit tanpa admin — teruji e2e F1–F7.
- [~] **TJ-14 — Kartu agen di dasbor admin.** Subset Fase 1 roadmap: status Agen Support (aktif/jeda via saklar tugas), pertanyaan hari ini, rasio «belum ditemukan», biaya bulan berjalan, tiket terbuka. **DoD:** jeda dari dasbor langsung menghentikan chatbox. 🟡 2027-01-02 — kartu statistik (pertanyaan 24 jam, rasio belum ditemukan, biaya bulan ini, korpus) di `/admin/ai/tanya`; jeda agen per-audiens kini ada (tombol «Jeda Tanya Digsan» di /admin/ai, 2027-01-03 — memenuhi DoD jeda). Belum: kartu di dasbor agen terpadu (Fase 1 roadmap belum dibangun).
- [x] **TJ-15 — Asisten anggota memakai pipeline yang sama.** ✅ 2027-01-03 `/asisten` (AI-23) beralih ke RRF + verifikasi kutipan untuk bagian panduan; alat silsilah tetap seperti sekarang. **DoD:** regresi `verify-ai-e2e.js` tetap lulus.
- [ ] **TJ-16 — Studi kasus portfolio.** Dokumen studi kasus di folder `freelancer-projects/chatbot-tanyajawab` (arsitektur, keputusan penyesuaian Python→TypeScript, hasil evaluasi nyata K1–K6 dari TJ-11, tautan demo `/tanya`). **DoD:** angka yang dicantumkan berasal dari CSV evaluasi nyata, bukan klaim.

### Keputusan yang perlu dikonfirmasi (TJ-00)

- [x] Stack, akses publik, dan cakupan portfolio — **diputuskan 2027-01-02** (lihat di atas)
- [ ] Plafon harian chatbox publik (usulan: 300 pertanyaan/hari global, 10/menit dan 30/hari per pengunjung) — **terpasang sebagai bawaan**, bisa diubah di `/admin/ai/tanya` tanpa deploy; menunggu konfirmasi angka
- [ ] Masa simpan log pertanyaan publik (usulan: 90 hari, lalu dihapus otomatis) — **terpasang 90 hari** (log evaluasi tidak dihapus); menunggu konfirmasi
- [ ] Kanal notifikasi tiket ke pengelola (usulan: WhatsApp admin via Fonnte yang sudah ada; Telegram sesuai roadmap menyusul)

