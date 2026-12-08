# Build Fitur: Halaman Investasi (`/invest/[slug]`)

Dokumen rancangan fitur halaman investasi: visualisasi materi investor (`docs/investor/`)
menjadi halaman web dinamis yang hanya bisa diakses investor yang diundang admin,
dengan nilai-nilai investasi yang dapat diedit per halaman, kalkulator interaktif,
dan statistik yang dihitung otomatis dari nilai input.

---

## 1. Latar belakang & masalah

**Kondisi saat ini:**
- Materi investor ada sebagai 10 dokumen markdown statis di `docs/investor/` — hanya bisa dibaca di repository, tidak presentable.
- Hampir semua angka masih `_(akan dilengkapi)_` — dan yang lebih penting: angka untuk **satu investor bisa berbeda dengan investor lain** (besar investasi, valuasi, equity, skema). Dokumen statis tidak bisa melayani itu.
- Membagikan materi berarti mengirim file — tidak ada kontrol akses, tidak ada cara tahu apakah investor benar-benar membukanya, dan tidak ada cara memperbarui tanpa mengirim ulang.

**Yang diinginkan:**
1. Admin membuat **satu atau lebih halaman investasi** di `/invest/nama-halaman` — tiap halaman bisa menyesuaikan investor tertentu (nilai investasi, plan, proyeksi, risiko berbeda per halaman).
2. Halaman **hanya bisa diakses pengguna yang login dengan akun yang dibuatkan/diundang admin** — bukan publik, bukan sembarang pengguna terdaftar.
3. Nilai-nilai kunci (besar investasi, valuasi, harga premium, konversi, dst.) diisi lewat **field terstruktur**, bukan ditulis ulang di teks — dan bagian yang membutuhkan (tabel proyeksi, alokasi dana, ringkasan) **dihitung otomatis** dari nilai itu.
4. **Kalkulator interaktif** di halaman: investor bisa menggerakkan input (mis. jumlah investasi) dan langsung melihat equity, proyeksi nilai, dan return-nya.

## 2. Prinsip desain

1. **Satu sumber angka.** Setiap angka hanya diisi sekali sebagai *variabel*; semua tampilan (tabel, statistik, kalkulator) membaca dari variabel itu. Mengubah valuasi di satu field mengubah semua yang bergantung padanya.
2. **Terpisah dari CMS konten publik, berbagi infrastruktur.** CMS (build-fitur-cms.md) adalah konten *publik* untuk homepage; halaman investasi adalah konten *rahasia* ber-allowlist. Keduanya berbagi: pola panel admin, renderer markdown subset yang aman, penyimpanan upload gambar, dan pola slug. Model datanya berbeda (lihat §6).
3. **Struktur tetap, isi fleksibel.** Halaman dibangun dari *section* berjenis (ringkasan, narasi, tabel proyeksi, alokasi dana, kalkulator, risiko, FAQ, kontak). Admin menyusun, mengisi, dan menyembunyikan section — tidak menulis HTML.
4. **Hitungan di server bisa diaudit, kalkulator di klien untuk interaksi.** Statistik yang tampil apa adanya dihitung dari variabel dengan rumus yang sama di mana pun (satu modul murni teruji); kalkulator interaktif memakai modul yang sama di browser.
5. **Akses per-halaman, bukan global.** Investor A tidak otomatis bisa membuka halaman untuk investor B. Admin melihat semua.
6. **Tidak ada kebocoran metadata.** Halaman yang tidak boleh diakses menjawab 404 (bukan 403) — keberadaan halaman itu sendiri tidak diakui.

## 3. Aktor & kontrol akses

| Aktor | Kemampuan |
|---|---|
| Admin (`admin`/`super_admin`) | CRUD halaman, section, variabel; mengelola allowlist; melihat semua halaman |
| Investor terundang | Membuka hanya halaman yang mencantumkan akunnya; memakai kalkulator; tidak melihat daftar halaman lain |
| Pengguna terdaftar lain / anonim | 404 — seolah halaman tidak ada |

**Akun investor:** admin membuat akun baru (nama + email + password awal) atau mencantumkan akun yang sudah ada, lewat panel admin. Akun investor adalah akun biasa (bisa memakai aplikasi), hanya saja tercatat di allowlist halaman. Saat membuat akun, admin mendapat password awal sekali-tampil untuk disampaikan manual ke investor.

## 4. Model konten halaman

### 4.1 Variabel (kunci nilai)

Setiap halaman punya kumpulan **variabel** — pasangan kunci/nilai terstruktur:

| Kunci (contoh) | Jenis | Dipakai oleh |
|---|---|---|
| `investmentAmount` | uang (Rp) | ringkasan, alokasi dana, kalkulator |
| `preMoneyValuation` | uang | equity %, kalkulator |
| `equityOffered` | persen | ringkasan, kalkulator |
| `premiumPrice` / `clanPrice` | uang/bulan | proyeksi revenue |
| `conversionRate` | persen | proyeksi revenue |
| `churnRate` | persen/bulan | proyeksi |
| `usersY1` … `usersY5` | jumlah | proyeksi, statistik |
| `cpmRate` | uang | proyeksi iklan |
| `useOfFunds.product` / `.marketing` / `.operations` / `.reserve` | persen | alokasi dana |
| `runwayMonths` | jumlah | ringkasan |
| `targetClose` | teks/tanggal | ringkasan |

Jenis nilai: `money`, `percent`, `number`, `text`, `date`. Kunci bebas (admin bisa menambah variabel sendiri) — yang dikenal sistem punya rumus; yang tidak dikenal tetap bisa ditampilkan lewat section tabel/ringkasan.

### 4.2 Jenis section

| Jenis | Isi | Sumber data |
|---|---|---|
| `hero` | judul, tagline, ringkasan investasi (besar, valuasi, equity) | variabel |
| `narrative` | teks markdown subset (seperti CMS) — masalah, solusi, pasar, tim | tulisan admin |
| `keyvalue` | tabel istilah bebas (term sheet: stage, skema, target close) | variabel + teks |
| `stats` | kartu statistik otomatis (equity value, runway, dana per kategori) | dihitung dari variabel |
| `projection` | tabel proyeksi Y1–Y5: pengguna, revenue per stream, total, biaya, net — **seluruhnya dihitung** dari variabel asumsi | rumus |
| `useOfFunds` | alokasi dana: persen × `investmentAmount`, grafik batang/pie + tabel rincian | variabel + rincian teks |
| `calculator` | kalkulator interaktif (lihat §5) | variabel |
| `risk` | daftar risiko + mitigasi (dua kolom) | tulisan admin |
| `swot` | matriks SWOT 2×2 | tulisan admin |
| `faq` | tanya-jawab accordion | tulisan admin |
| `contact` | ajakan lanjut + kontak/ tombol email | tulisan admin |

Section bisa diurut, disembunyikan, dan (untuk `narrative`, `faq`, `risk`) digandakan.

## 5. Kalkulator & statistik otomatis

### 5.1 Statistik otomatis (selalu menyesuaikan input)

Satu modul murni `invest-calc.util.ts` (teruji unit) di API — dipakai server untuk statistik dan dibundel ke klien untuk kalkulator. Contoh turunan:

- `equityValue = investmentAmount / (preMoneyValuation + investmentAmount)` — equity aktual untuk nominal apa pun
- `postMoneyValuation = preMoneyValuation + investmentAmount`
- `fundsFor(category) = investmentAmount × useOfFunds[category]`
- `runwayEndDate` dari `runwayMonths`
- Proyeksi per tahun: `premiumUsers(y) = users(y) × conversionRate`, `subscriptionRevenue(y) = premiumUsers × premiumPrice × 12 + clanUsers × clanPrice × 12`, dst. — tabel proyeksi tidak pernah diketik manual.

### 5.2 Kalkulator interaktif

Section `calculator` menampilkan:
- **Slider/input jumlah investasi** (default `investmentAmount`, rentang min–max yang diatur admin)
- Output live: equity % yang didapat, nilai post-money, proyeksi nilai equity di Y3/Y5 (memakai proyeksi valuasi dari variabel `valuationY3`/`valuationY5` bila diisi), estimasi ROI berlipat
- Opsional (saklar admin): input bulan — proyeksi pengguna/pendapatan di bulan itu

Semua hitungan memakai modul yang sama dengan server — tidak ada rumus duplikat yang bisa berbeda.

## 6. Model data (rencana Prisma)

```prisma
model InvestPage {
  id          String   @id @default(cuid())
  slug        String   @unique              // /invest/[slug]
  title       String
  status      String   @default("DRAFT")    // DRAFT | PUBLISHED | ARCHIVED
  createdById String   @map("created_by_id")
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  sections    InvestSection[]
  variables   InvestVariable[]
  access      InvestAccess[]
}

model InvestSection {
  id        String  @id @default(cuid())
  pageId    String  @map("page_id")
  page      InvestPage @relation(fields: [pageId], references: [id], onDelete: Cascade)
  type      String  // hero | narrative | keyvalue | stats | projection | useOfFunds | calculator | risk | swot | faq | contact
  sortOrder Int     @default(0)
  hidden    Boolean @default(false)
  config    Json    // per-type content: teks, rincian, pengaturan kalkulator, dst.
  @@index([pageId, sortOrder])
}

model InvestVariable {
  id     String @id @default(cuid())
  pageId String @map("page_id")
  page   InvestPage @relation(fields: [pageId], references: [id], onDelete: Cascade)
  key    String
  kind   String          // money | percent | number | text | date
  value  String          // disimpan sebagai string; di-cast sesuai kind
  @@unique([pageId, key])
}

model InvestAccess {
  id        String   @id @default(cuid())
  pageId    String   @map("page_id")
  page      InvestPage @relation(fields: [pageId], references: [id], onDelete: Cascade)
  userId    String   @map("user_id")
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  createdAt DateTime @default(now())
  @@unique([pageId, userId])
}
```

Nilai variabel disimpan string + `kind` (bukan JSON bebas) agar validasi & format tampilan konsisten; casting dilakukan modul calc.

## 7. API

### 7.1 Investor (login wajib)

| Endpoint | Fungsi |
|---|---|
| `GET /invest/pages` | daftar halaman yang boleh dibuka pengguna ini (slug + judul saja) |
| `GET /invest/:slug` | halaman lengkap: sections + variabel + statistik terhitung — **404 bila tidak ada akses** |

### 7.2 Admin (`/admin/invest/…`, guard `@Roles('admin','super_admin')`)

| Endpoint | Fungsi |
|---|---|
| `GET /admin/invest/pages` | semua halaman + status + jumlah akses |
| `POST /admin/invest/pages` | buat halaman (slug unik, judul) |
| `PATCH /admin/invest/pages/:id` | ubah judul/status |
| `DELETE /admin/invest/pages/:id` | hapus (konfirmasi) |
| `PUT /admin/invest/pages/:id/sections` | susun ulang/replace seluruh section |
| `PUT /admin/invest/pages/:id/variables` | replace variabel (divalidasi per kind) |
| `GET /admin/invest/pages/:id/access` | daftar investor halaman |
| `POST /admin/invest/pages/:id/access` | tambah: `{ email }` akun ada, atau `{ name, email, password? }` membuat akun baru — mengembalikan password awal sekali-tampil |
| `DELETE /admin/invest/access/:id` | cabut akses |

## 8. Halaman web

### 8.1 `/invest/[slug]` (apps/web — bukan landing, karena wajib login)
- Server-rendered shell + data dari `GET /invest/:slug`; tanpa login → redirect login; login tanpa akses → 404 polos.
- Layout presentable: hero besar, kartu statistik, tabel proyeksi, grafik alokasi (SVG sederhana — tidak menambah dependensi chart), accordion FAQ.
- Kalkulator interaktif client-side dari modul calc yang sama.
- Print-friendly (`print` CSS) — investor sering menyimpan PDF.

### 8.2 `/invest` (indeks)
- Daftar halaman yang boleh dibuka pengguna. Untuk admin juga tautan kelola.

### 8.3 Panel admin `/(dashboard)/admin/invest`
- Daftar halaman + buat baru.
- Editor per halaman: tab **Section** (tambah/urut/isi per jenis), tab **Variabel** (tabel field per kind dengan validasi), tab **Akses** (daftar investor, tambah akun, password sekali-tampil), tab **Pratinjau** (iframe halaman persis seperti yang dilihat investor).

## 9. Integrasi dengan CMS

Berbagi dengan fitur CMS (build-fitur-cms.md), tidak duplikasi:
- Renderer markdown subset yang sama untuk `narrative`/`faq`.
- Pola panel admin, komponen form, slug-unik-check.
- Upload gambar untuk section narrative (memakai pola multer yang sama).
- Urutan pengerjaan bisa bergantian (lihat tasklist) — tapi **tidak ada dependensi model data**: invest bisa dibangun sebelum, bersamaan, atau sesudah CMS. Modul bersama (markdown renderer) diekstrak saat salah satu dibangun lebih dulu.

## 10. Migrasi konten awal

Sekali jalan: script/admin action menyalin struktur `docs/investor/*.md` menjadi satu halaman investasi awal ("template utama") — narrative per dokumen, variabel kosong menunggu diisi. Selanjutnya halaman per investor digandakan dari template ini (`POST /admin/invest/pages` dengan `copyFrom`).

## 11. Keamanan

- Semua endpoint investor/admin diautentikasi; allowlist dicek server-side per request.
- 404 (bukan 403) untuk yang tidak berhak — keberadaan halaman tidak terkonfirmasi.
- Narasi dirender dari markdown subset aman (bukan HTML bebas) — mencegah XSS seperti CMS.
- Slug halaman sebaiknya tidak mudah ditebak untuk lapisan pertahanan tambahan, tapi **keamanan tidak bergantung pada kerahasiaan slug** — allowlist adalah penegaknya.
- Password akun investor baru: admin menentukan atau sistem mengacak; hanya ditampilkan sekali.

## 12. Keputusan yang perlu dikonfirmasi

1. **Satu halaman per investor vs satu halaman banyak investor?** Rancangan ini mendukung keduanya (allowlist per halaman). Default rekomendasi: satu template induk + salinan per investor bila penawaran berbeda.
2. Kalkulator menampilkan **proyeksi ROI** — ini sensitif secara hukum (janji imbal hasil). Perlu disclaimer tegas "proyeksi, bukan janji" di section kalkulator. Setuju?
3. Investor boleh **melihat halaman lain yang memang diizinkan** di `/invest` indeks, atau lebih baik akses hanya lewat tautan langsung (indeks disembunyikan untuk non-admin)?
4. Apakah akun investor otomatis menjadi pengguna aplikasi biasa (bisa membuat silsilah), atau dibatasi? Rekomendasi: akun biasa — tidak ada alasan membatasi.

## 13. Luar cakupan tahap pertama

- E-signature / kontrak investasi digital
- Data room dokumen legal (cukup section narrative dengan tautan unduh)
- Notifikasi view-tracking (admin melihat kapan investor membuka — bisa ditambah belakangan)
- Komentar/Q&A investor di halaman
- Multi-bahasa

> **Panduan operasional admin:** panduan-admin-investasi.md (INV-12).
