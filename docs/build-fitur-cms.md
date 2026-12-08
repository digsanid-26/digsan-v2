# Rancangan Fitur — CMS Landing Page (Homepage Dinamis)

Dokumen ini merancang sistem manajemen konten (CMS) agar admin dapat mengelola isi
halaman depan (`apps/landing`, `digsan.id`) yang saat ini **statis/hardcoded**
menjadi **dinamis** — tanpa perlu deploy ulang untuk setiap perubahan konten.

> Status: rancangan (belum dibangun). Tasklist pelaksanaan ada di
> `docs/tasklist-penambahan.md` bagian **Fitur CMS**.

---

## 1. Latar belakang & kondisi saat ini

`apps/landing/src/app/page.tsx` saat ini memuat konten hardcoded:

| Bagian | Kondisi sekarang | Rencana |
|---|---|---|
| Hero | Teks statis, tanpa gambar banner | **Baru** — gambar banner, bisa lebih dari satu dengan navigasi slide |
| Statistik ("stats") | 4 angka hardcoded (`10K+`, `50K+`, `5K+`, `99.9%`) | **Dinamis** — tiap angka opsi statis atau hidup (dari database) |
| Testimoni | 3 testimoni hardcoded | **Dinamis** — dikelola admin |
| Berita/pengumuman | tidak ada | **Baru** — artikel yang ditulis admin |
| Event/kegiatan | tidak ada | **Baru** — artikel tipe kegiatan untuk publik |
| Fitur, Cara kerja, CTA, footer | statis | tetap statis (di luar cakupan tahap ini) |

Infrastruktur yang sudah ada dan dipakai ulang:

- **Panel admin web** di `/(dashboard)/admin` (sudah ada: users, trees, jobs,
  advertising, gamification, dst.) — CMS menambah satu bagian baru di sini.
- **Guard otoritas** `@Roles('admin', 'super_admin')` di `apps/api/src/modules/admin`.
- **Pola upload gambar** multer → `public/uploads/…` disajikan di `/api/uploads/…`
  (persis pola `advertising-admin.controller.ts`), batas 5 MB, hanya image.
- **Data statistik hidup** tersedia di database: pengguna, person silsilah, pohon/
  family unit, ikatan pasangan, pekerja/jasa, dll.

---

## 2. Prinsip desain

1. **Landing tetap cepat.** Konten diambil lewat satu endpoint publik yang di-cache;
   homepage tidak pernah menunggu banyak query. Bila API down/lambat, landing tetap
   tampil dengan konten fallback statis (yang ada sekarang) — pengunjung tidak pernah
   melihat halaman kosong.
2. **Tidak ada perubahan yang langsung tayang tanpa disengaja.** Artikel punya status
   draft/terbit; hero, counter, dan testimoni punya saklar aktif/nonaktif.
3. **Konten adalah data, bukan kode.** Tidak ada HTML bebas dari admin (risiko XSS);
   isi artikel memakai subset markdown yang dirender aman.
4. **Dapat diurut.** Semua daftar (slide, counter, testimoni) punya `sortOrder`.

---

## 3. Bagian-bagian konten

### 3.1 Hero (baru)

Gambar banner besar di bagian atas homepage.

- Satu atau lebih slide gambar; bila lebih dari satu, pengunjung mendapat navigasi
  slide (panah + titik indikator, auto-maju pelan dengan jeda saat hover).
- Tiap slide: **gambar** (wajib, rasio lebar — rekomendasi minimal 1920×820),
  opsional judul, subjudul, label tombol + URL tujuan (mis. "Daftar Gratis" → app).
- Urutan slide diatur admin (`sortOrder`), tiap slide bisa dinonaktifkan tanpa
  menghapus.
- **Fallback:** bila tidak ada slide aktif, homepage menampilkan hero teks yang ada
  sekarang (tidak pernah kosong).

### 3.2 Grow Counter (statistik)

Barisan angka ringkas ("10K+ Keluarga Terdaftar" dst.).

Tiap butir counter punya **dua mode yang dipilih admin**:

| Mode | Perilaku |
|---|---|
| **Statis** | Admin mengetik nilai sendiri (mis. `10K+`, `99.9%`) — untuk klaim pemasaran atau metrik yang tidak ada di database |
| **Dinamis** | Nilai dihitung langsung dari database saat diminta, dengan pembulatan/format ramah (mis. 12.480 keluarga → `12K+`) |

Sumber dinamis yang direncanakan (bisa ditambah kemudian):

| Sumber | Penjelasan |
|---|---|
| `REGISTERED_USERS` | jumlah akun terdaftar (aktif) |
| `PERSONS` | jumlah orang dalam silsilah (bukan placeholder, bukan tombstone) |
| `FAMILY_UNITS` | jumlah halaman keluarga |
| `UNIONS` | jumlah ikatan pasangan terkonfirmasi |
| `TREES` | jumlah pohon keluarga |
| `WORKERS` | jumlah pekerja/jasa aktif (Digsan Kerja) |

Detail counter: label, mode, nilai statis, sumber dinamis, suffix opsional (`+`, `%`),
urutan, aktif/nonaktif. Format dinamis: ribuan disingkat `K` (12.480 → `12K`), suffix
ditambal kemudian (`12K+`).

### 3.3 Testimoni

- Nama, peran/asal (mis. "Ibu Rumah Tangga, Jakarta"), isi testimoni, rating 1–5,
  opsional foto.
- Urutan dan saklar aktif per testimoni; yang nonaktif tidak tampil.
- Tiga slot di grid homepage — menampilkan maksimal N teratas (default 3, konfigurabel).

### 3.4 News — berita, informasi, pengumuman (baru)

Artikel yang ditulis admin:

- **Jenis**: `NEWS` (berita), `INFO` (informasi), `ANNOUNCEMENT` (pengumuman) — label
  visual berbeda di homepage.
- Judul, slug (URL), ringkasan, isi (subset markdown: heading, tebal/miring, daftar,
  tautan, gambar), gambar sampul opsional.
- Status: **draft** → **terbit** (dengan tanggal terbit) → **arsip**.
- Homepage menampilkan beberapa artikel terbit terbaru; halaman indeks `/berita`
  memuat semuanya dengan paginasi; tiap artikel punya halaman detail `/berita/[slug]`.

### 3.5 Event — kegiatan publik (baru)

Artikel tipe kegiatan yang **diset untuk publik/umum**:

- Semua field artikel, ditambah: **waktu mulai & selesai kegiatan**, **lokasi**
  (teks bebas, mis. "Balai Kelurahan X / daring"), dan **URL pendaftaran** opsional.
- Homepage menampilkan kegiatan **yang akan datang** (diurut dari yang terdekat);
  kegiatan yang sudah lewat otomatis pindah ke arsip tampilan (masih bisa dibaca,
  berlabel "telah berlangsung").
- Halaman indeks `/kegiatan` + detail `/kegiatan/[slug]`.
- Cakupan tahap ini: hanya event publik. (Event internal komunitas/keluarga —
  bila kelak dibutuhkan — adalah pekerjaan terpisah dengan visibilitas per-kelompok.)

---

## 4. Model data (rencana Prisma)

```prisma
model CmsHeroSlide {
  id        String   @id @default(cuid())
  imageUrl  String   @map("image_url")
  title     String?
  subtitle  String?
  ctaLabel  String?  @map("cta_label")
  ctaUrl    String?  @map("cta_url")
  sortOrder Int      @default(0) @map("sort_order")
  isActive  Boolean  @default(true) @map("is_active")
  createdAt DateTime @default(now()) @map("created_at")
  updatedAt DateTime @updatedAt @map("updated_at")
}

model CmsCounter {
  id            String  @id @default(cuid())
  label         String  // "Keluarga Terdaftar"
  mode          String  // STATIC | DYNAMIC
  staticValue   String? @map("static_value")   // "10K" / "99.9"
  dynamicSource String? @map("dynamic_source") // REGISTERED_USERS | PERSONS | ...
  suffix        String? // "+" | "%" | null
  sortOrder     Int     @default(0) @map("sort_order")
  isActive      Boolean @default(true) @map("is_active")
  // createdAt/updatedAt seperti di atas
}

model CmsTestimonial {
  id        String  @id @default(cuid())
  name      String
  role      String? // "Ibu Rumah Tangga, Jakarta"
  text      String
  rating    Int     @default(5) // 1..5
  photoUrl  String? @map("photo_url")
  sortOrder Int     @default(0) @map("sort_order")
  isActive  Boolean @default(true) @map("is_active")
}

model CmsArticle {
  id          String    @id @default(cuid())
  type        String    // NEWS | INFO | ANNOUNCEMENT | EVENT
  title       String
  slug        String    @unique
  excerpt     String?
  body        String    // subset markdown
  coverUrl    String?   @map("cover_url")
  status      String    @default("DRAFT") // DRAFT | PUBLISHED | ARCHIVED
  publishedAt DateTime? @map("published_at")
  // khusus EVENT (null untuk jenis lain):
  eventStartAt DateTime? @map("event_start_at")
  eventEndAt   DateTime? @map("event_end_at")
  eventLocation String?  @map("event_location")
  eventUrl     String?   @map("event_url")
  authorId    String?   @map("author_id")
  createdAt   DateTime  @default(now()) @map("created_at")
  updatedAt   DateTime  @updatedAt @map("updated_at")
}
```

Catatan:

- Satu tabel artikel untuk news+event (dibedakan `type`) — struktur sama, query
  homepage cukup difilter. Tidak ada soft-delete: arsip memakai status.
- Slug wajib unik dan dibentuk dari judul (admin bisa menyuntingnya); perubahan slug
  setelah terbit dicatat sebagai alias agar tautan lama tidak mati — **cakupan tahap
  pertama: slug dikunci setelah terbit** (lebih sederhana, aman).

---

## 5. API

### 5.1 Endpoint publik (tanpa login, di-cache)

| Endpoint | Isi |
|---|---|
| `GET /public/cms/home` | satu bundel untuk homepage: slide hero aktif (urut), counter aktif **dengan nilai yang sudah di-resolve** (statis apa adanya, dinamis dihitung + diformat), testimoni aktif, N artikel terbit terbaru, N event publik terdekat |
| `GET /public/cms/articles?type=NEWS&page=` | indeks artikel terbit per jenis (NEWS/INFO/ANNOUNCEMENT digabung sebagai "berita" atau terpisah — lihat keputusan) |
| `GET /public/cms/events?when=upcoming\|past&page=` | indeks event publik |
| `GET /public/cms/articles/:slug` | detail satu artikel terbit (404 bila draft/arsip) |

- Response cache: in-memory pendek (mis. 60 detik) + header cache; invalidasi
  segera saat admin menyimpan (cukup reset cache modul — tidak perlu mekanisme rumit).
- Counter dinamis dihitung dengan query `count()` ringan, **bukan** scan.

### 5.2 Endpoint admin (`/admin/cms/…`, guard `@Roles('admin','super_admin')`)

CRUD penuh per entitas:

```
GET/POST/PATCH/DELETE /admin/cms/hero-slides[/:id]
GET/POST/PATCH/DELETE /admin/cms/counters[/:id]
GET/POST/PATCH/DELETE /admin/cms/testimonials[/:id]
GET/POST/PATCH/DELETE /admin/cms/articles[/:id]
POST /admin/cms/articles/:id/publish   /unpublish   /archive
POST /admin/cms/uploads                (gambar, pola multer seperti advertising)
```

- PATCH menerima perubahan parsial; `sortOrder` bebas integer (UI cukup naik/turun).
- Validasi: gambar wajib untuk slide; judul+slug+body wajib untuk artikel terbit;
  rating 1–5; counter DYNAMIC wajib memilih sumber yang dikenal.
- Semua penulisan teraudit minimal lewat `updatedAt` + authorId artikel. (Log
  perubahan editorial yang lebih rinci — siapa mengubah apa — adalah peningkatan
  lanjutan, bukan tahap pertama.)

---

## 6. Panel admin (web, `/(dashboard)/admin/cms`)

Satu bagian baru dengan sub-halaman:

| Sub-halaman | Isi |
|---|---|
| `hero` | daftar slide (thumbnail, status aktif, urutan naik/turun), tambah/edit (upload gambar + field teks), pratinjau tampilan |
| `counter` | daftar counter; editor per baris: label, **pilihan mode statis/dinamis**, nilai statis / sumber dinamis, suffix, urutan, aktif. Pratinjau nilai dinamis saat ini ("sekarang terhitung: 12.4K+") |
| `testimoni` | daftar + editor (nama, peran, isi, rating bintang, foto opsional) |
| `artikel` | tabel artikel (judul, jenis, status, tanggal terbit) dengan filter; editor artikel: judul, slug otomatis, jenis, ringkasan, isi markdown (textarea + pratinjau), sampul, khusus EVENT: tanggal/lokasi/URL; tombol terbitkan/tarik/arsipkan |

Pola UI mengikuti halaman admin yang sudah ada (users/jobs/advertising).

---

## 7. Perubahan landing page

`apps/landing` adalah Next.js terpisah — mengambil konten dari API publik saat render
(server-side) dengan **fallback ke konten statis yang ada sekarang** bila fetch gagal
atau data kosong:

1. **Hero**: bila ada slide aktif → carousel banner menggantikan/memayungi hero teks;
   bila tidak ada → hero teks sekarang (fallback). Teknis: komponen client kecil untuk
   navigasi slide; gambar pertama preload.
2. **Counter**: nilai dari API; format dinamis sudah diresolve server-side.
3. **Testimoni**: dari API; fallback 3 testimoni statis bila kosong.
4. **Seksi baru** "Kabar & Pengumuman" (kartu artikel terbaru) dan "Kegiatan
   Mendatang" — hanya dirender bila ada isinya (tidak ada seksi kosong).
5. **Halaman baru** `/berita`, `/berita/[slug]`, `/kegiatan`, `/kegiatan/[slug]`
   di `apps/landing` (bukan app utama — publik tidak perlu login).
6. Navbar mendapat tautan "Berita" dan "Kegiatan" bila kontennya ada.

Cache render: `revalidate` pendek (mis. 5 menit) pada fetch — konten baru tampil cepat
tanpa memukul API di setiap kunjungan.

---

## 8. Keamanan & privasi

- Endpoint publik **tidak pernah** membocorkan data mentah: counter hanya angka
  agregat; artikel hanya yang `PUBLISHED`.
- Isi artikel markdown dirender aman (tanpa HTML mentah — mencegah XSS dari akun
  admin yang disalahgunakan).
- Upload gambar: hanya mime image, ≤ 5 MB, nama file diacak (pola yang sudah ada).
- Slug disanitasi (huruf kecil, angka, strip).
- Hanya `admin`/`super_admin` yang bisa menulis — sama seperti modul admin lain.

---

## 9. Keputusan yang perlu dikonfirmasi

1. **Jenis artikel news**: tiga jenis (NEWS/INFO/ANNOUNCEMENT) hanya memengaruhi label
   visual, atau juga dipisah di indeks? (Usulan: label saja, satu indeks — lebih sederhana.)
2. **Posisi hero carousel**: menggantikan hero teks sepenuhnya, atau banner di atas
   hero teks yang tetap ada? (Usulan: bila ada slide aktif, slide menjadi hero utama
   dengan teks overlay; hero teks lama menjadi fallback saat tidak ada slide.)
3. **Format angka dinamis**: gaya Indonesia `12,4 rb+` atau gaya ringkas `12K+`?
   (Usulan: `K` seperti yang dipakai sekarang agar konsisten.)
4. **Komentar/reaksi di artikel**: tidak termasuk tahap pertama — hanya baca.
   Konfirmasi setuju.
5. **Testimoni**: apakah ada alur kurasi (pengguna mengirim, admin menyetujui) kelak,
   atau murni tulisan admin? (Tahap pertama: murni admin.)

---

## 10. Luar cakupan tahap pertama

- Komentar, like, atau share counter di artikel.
- Event internal/terbatas per-komunitas, RSVP/kehadiran.
- Editor WYSIWYG penuh (tahap pertama: markdown + pratinjau).
- Revisi/riwayat konten dan jadwal terbit (publish-at).
- Multi-bahasa.
- CMS untuk bagian lain homepage (fitur, cara kerja, footer) — bisa menyusul bila pola
  ini terbukti.
