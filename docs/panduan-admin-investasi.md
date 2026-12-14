# Panduan Admin — Halaman Investasi (INV-12)

Cara mengoperasikan penawaran investasi privat di `/admin/invest`. Rancangan lengkap: `docs/build-fitur-investasi.md`.

## Contoh penawaran yang sudah jadi (mulai dari sini)

Bila belum tahu harus mengisi apa, buka contohnya dulu. Jalankan sekali dari `apps/api` di server:

```bash
npx ts-node prisma/seed-invest-example.ts
```

Ini membuat halaman **[CONTOH] Penawaran Investasi Digsan — Rp 2 Miliar** (`contoh-penawaran-2m`): 20 section dan 26 variabel terisi data fiktif — ringkasan, masalah dan solusi, peta fitur yang didanai, pasar, model bisnis, term sheet, proyeksi 5 tahun lengkap dengan laba dan dividen, mekanisme bagi hasil, penggunaan dana, tonggak, kalkulator, risiko, SWOT, tim, FAQ, kontak. Halaman berstatus **DRAFT tanpa akses**, jadi tidak pernah terlihat investor.

Angka contoh (semua bisa diubah di tab Variabel):

| | Nilai contoh |
|---|---|
| Investasi / pre-money / post-money | Rp 2 M / Rp 8 M / Rp 10 M → **equity 20%** |
| Penggunaan dana | Produk 45% · Pemasaran 30% · Operasional 15% · Cadangan 10% |
| Pengguna Y1→Y5 | 20 rb → 60 rb → 150 rb → 300 rb → 500 rb |
| Pendapatan Y1→Y5 | Rp 396 jt → 1,19 M → 2,97 M → 5,94 M → 9,9 M |
| Laba bersih Y1→Y5 | −990 jt → −713 jt → +297 jt → +1,19 M → +2,48 M |
| Dividen (40% laba) | baru tahun ke-5, karena laba Y3–Y4 habis untuk menutup rugi Y1–Y2 |
| Bagian investor 20% | dividen ±Rp 181 jt + nilai saham Rp 8 M pada valuasi Y5 Rp 40 M (4×) |

Cara memakainya: **Halaman Baru → Gandakan dari [CONTOH]** → ganti variabel dan teks bertanda `[isi]` → hapus section "Tentang contoh ini" → terbitkan → beri akses. Contoh aslinya tetap utuh sebagai rujukan. Untuk mengembalikan contoh ke kondisi awal: `npx ts-node prisma/seed-invest-example.ts --reset` (ditolak bila halaman itu sudah punya akses investor).

## Alur kerja yang disarankan

1. **Siapkan template sekali** — jalankan `npx ts-node prisma/seed-invest-template.ts` dari `apps/api` di server. Ini membuat halaman `/invest/template` berisi seluruh narasi `docs/investor/` plus section terhitung. Idempoten — aman dijalankan berulang.
2. **Isi variabel template** — buka `/admin/invest` → Kelola → tab **Variabel**. Angka diisi tanpa pemisah (mis. `2000000000` untuk 2 miliar). Tab **Pratinjau** menunjukkan persis tampilan investor termasuk semua hitungan.
3. **Per investor: gandakan** — di daftar halaman, "Halaman Baru" → pilih *Gandakan dari* template. Sesuaikan variabel yang berbeda untuk investor itu (besar investasi, valuasi, dst).
4. **Terbitkan** — tombol Terbitkan di halaman editor. Draft tidak bisa dibuka siapa pun selain admin.
5. **Beri akses** — tab **Akses** → masukkan email investor.
   - Email sudah punya akun → langsung bisa login dan membuka `/invest/<slug>`.
   - Email belum punya akun → akun investor dibuat; **password awal tampil sekali** — salin dan sampaikan lewat kanal aman (WhatsApp/telepon, bukan email yang sama bila memungkinkan). Bisa juga Anda mengetik password sendiri di field opsional.
6. **Cabut akses** — tombol Cabut; halaman langsung tertutup (404) untuk orang itu.

## Prinsip keamanan

- Yang tidak tercantum mendapat **404, bukan 403** — keberadaan halaman tidak diakui. Aman memakai slug sederhana.
- Hanya halaman berstatus **PUBLISHED** yang bisa dibuka investor. Menarik ke draft/arsip langsung menutup akses tanpa menghapus apa pun.
- Satu halaman per investor (bukan satu halaman untuk banyak investor) bila isinya berbeda — gunakan gandakan.

## Variabel yang dikenal sistem & rumusnya

| Key | Jenis | Dipakai untuk |
|---|---|---|
| `investmentAmount` | money | Besar investasi; dasar equity & alokasi dana |
| `preMoneyValuation` | money | Post-money = pre-money + investasi; **equity = investasi / post-money** |
| `futureValuationY5` | money | Kalkulator: nilai equity tahun ke-5 & kelipatan |
| `usersY1`…`usersY5` | number | Proyeksi jumlah pengguna per tahun |
| `conversionRate` | percent | Premium users = users × conversionRate |
| `premiumPrice` | money | Harga premium/bulan — pendapatan = users premium × harga × 12 |
| `clanShare` | percent | Porsi premium bertipe clan (dihargai `clanPrice`) |
| `clanPrice` | money | Harga clan/bulan |
| `adImpressionsPerUser` | number | Pendapatan iklan = users × impresi × CPM/1000 × 12 |
| `cpmRate` | money | CPM iklan |
| `netMarginY1`…`netMarginY5` | percent | Laba bersih = pendapatan × margin (negatif = rugi) |
| `dividendPayout` | percent | Dividen = laba yang boleh dibagi × payout. **Laba yang boleh dibagi hanya ada setelah akumulasi rugi tertutup** (UU 40/2007 Pasal 71 ayat 3). Bagian investor = equity × dividen; tampil di kalkulator dan kartu Iktisar |
| `useOfFunds.product` / `.marketing` / `.operations` / `.reserve` | percent | Bar alokasi dana (idealnya berjumlah 100) |

Variabel bertipe text/date (mis. `companyName`, `offerDeadline` di contoh) berguna untuk dirujuk dari term sheet. Uang tampil sebagai Rp dan persen dengan %. Key lain boleh ditambah bebas (mis. untuk merujuk dari baris term sheet lewat kolom "Key variabel") — yang di atas saja yang masuk hitungan otomatis. Nilai kosong tampil sebagai "—", bukan error.

## Section & tips

- **Narasi** memakai markdown sederhana: `## subjudul`, `**tebal**`, `*miring*`, `- daftar`, `[tautan](https://…)`. HTML mentah tidak pernah dirender (keamanan).
- Tabel tidak didukung renderer — seed template sudah mengonversi tabel dokumen menjadi bullet; bila menulis baru, susun sebagai daftar.
- Section **stats/projection/useOfFunds/calculator** tidak punya isi manual — semua dihitung dari variabel. Cukup atur judulnya.
- Sembunyikan section sementara dengan ikon mata tanpa menghapusnya.

## Disclaimer hukum

Kalkulator menampilkan catatan "proyeksi ilustratif, bukan janji imbal hasil" secara otomatis. Jangan menghapus makna itu di section lain — proyeksi keuangan kepada investor punya implikasi hukum.
