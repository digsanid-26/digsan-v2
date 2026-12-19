# Panduan Admin AI Digsan

Panduan operasional untuk mengelola seluruh infrastruktur AI terpusat (AI-01..24). Panel utama: **`/admin/ai`** di web admin. Semua endpoint berada di bawah `/api/admin/ai` (peran `admin`/`super_admin`) dan `/api/ai` (anggota).

## Daftar isi

1. [Konsep dasar](#1-konsep-dasar)
2. [Mengelola tugas AI](#2-mengelola-tugas-ai)
3. [Menambah tugas baru](#3-menambah-tugas-baru)
4. [Mengganti model](#4-mengganti-model)
5. [Mengelola anggaran & saklar darurat](#5-mengelola-anggaran--saklar-darurat)
6. [Kredit AI anggota](#6-kredit-ai-anggota)
7. [Asisten Digsan & panduan RAG](#7-asisten-digsan--panduan-rag)
8. [Deteksi duplikat semantik](#8-deteksi-duplikat-semantik)
9. [Memantau biaya](#9-memantau-biaya)
10. [Keadaan darurat](#10-keadaan-darurat)

## 1. Konsep dasar

- **Satu pintu**: semua panggilan AI melewati `AiGateway.run` dengan nama *tugas* — bukan nama model. Tugas mendefinisikan model utama, fallback, prompt berversi, batas laju, privasi, dan harga kredit.
- **Dua kunci OpenRouter**: `OPENROUTER_API_KEY_ADMIN` untuk fitur pengelola, `OPENROUTER_API_KEY_MEMBER` (wajib ZDR/zero data retention) untuk fitur anggota. Keduanya harus punya **plafon bulanan** di dasbor OpenRouter.
- **Semua biaya tercatat** di tabel `AiGeneration` dengan biaya nyata dari penyedia — bukan tebakan.
- **Logika penting adalah aturan murni teruji** (bukan prompt): penolakan fatwa agama, kebijakan foto, penyaringan privasi, penolakan angka investasi.

## 2. Mengelola tugas AI

Tab **Tugas** di `/admin/ai` menampilkan semua tugas. Untuk setiap tugas Anda bisa:

- mengganti **model utama** dan **fallback** (hanya model yang di-*enable* di tab Model),
- mengubah **anggaran bulanan** tugas (`budgetMonthlyUsd`) — kosong berarti tanpa batas tugas,
- mengedit **prompt** — setiap edit membuat versi baru; versi lama bisa dipulihkan satu klik (rollback),
- mencoba prompt di **playground** sebelum mengaktifkannya,
- menonaktifkan tugas.

Catatan penting: **seed tidak pernah menimpa prompt** yang sudah ada. Perubahan prompt di `prisma/seed-ai.ts` hanya berlaku untuk instalasi baru. Untuk instalasi yang sudah berjalan, perbarui prompt lewat panel (atau buat versi baru manual).

## 3. Menambah tugas baru

1. Tambahkan definisi di `apps/api/prisma/seed-ai.ts` mengikuti pola `upsertTask` yang ada: `key` unik (`domain.fitur.aksi`), `label` berbahasa Indonesia, `modality` (text/image), `audience` (`admin`/`member`), model utama + fallback, `privacy: 'zdr'` **wajib untuk audience member**, `creditCost` untuk tugas anggota, dan prompt awal.
2. Untuk tugas anggota, aturan tambahan: endpoint harus memeriksa persetujuan PDP (otomatis lewat gateway), estimasi kredit tampil sebelum tombol (pakai `MemberAiButton`/pola `AiAssist`), dan input anggota dibatasi panjangnya.
3. Jalankan `npx ts-node prisma/seed-ai.ts` di server — idempoten, aman diulang.
4. Enable modelnya di tab Model bila belum.
5. Tambahkan uji di `apps/api/scripts/verify-ai-e2e.js` bila tugas memperkenalkan perilaku baru.

## 4. Mengganti model

1. Tab **Model** → **Sinkron dari OpenRouter** — memperbarui katalog (±470 model) berikut harga dan modalitasnya.
2. **Model baru tidak pernah otomatis aktif** — Anda yang memutuskan dengan tombol enable.
3. Pilih model di pengaturan tugas. Urutan fallback dicoba otomatis bila model utama gagal; kehabisan plafon key tidak memicu fallback (percuma, key-nya sama).
4. Panduan memilih: untuk teks anggota utamakan model murah-cepat (gemini-flash, gpt-4o-mini); untuk gambar sesuaikan modalitas `image` di katalog; pastikan `supportsZdr` untuk tugas anggota.

## 5. Mengelola anggaran & saklar darurat

Tab **Anggaran**:

- **Batas bulanan internal** — bila tercapai, semua tugas berhenti sopan (bukan error 500) dan penyedia tidak dipanggil sama sekali.
- **Saklar darurat** mematikan AI anggota seketika tanpa menyentuh AI admin.
- Anggaran per tugas menimpa prioritas — tugas mahal (video) sebaiknya selalu beranggaran ketat.

## 6. Kredit AI anggota

Konfigurasi di endpoint `POST /admin/ai/credit-config` (belum ada UI-nya, gunakan API/Insomnia):

```json
{
  "credit": { "usdPerCredit": 0.01, "margin": 1.3 },
  "exchange": { "pointsPerCredit": 20, "dailyLimit": 50, "monthlyLimit": 200 },
  "quota": { "monthlyCredits": 30 }
}
```

- `usdPerCredit` — nilai 1 kredit dalam dolar biaya. `margin` — markup atas biaya nyata.
- `pointsPerCredit: 0` (bawaan) berarti **penukaran tertutup** — isi angkanya untuk membuka.
- Jenis poin yang boleh ditukar diatur lewat `POST /admin/ai/exchangeable-types/:name` — **Poin Ibadah selalu ditolak server** (keputusan AI-00).
- Kuota bulanan terisi malas saat anggota membuka dompet, hangus akhir bulan; kredit hasil tukar berlaku 12 bulan. Kegagalan tugas mengembalikan kredit penuh secara otomatis; saldo tidak pernah negatif (selisih ditanggung Digsan).

## 7. Asisten Digsan & panduan RAG

- Sumber pengetahuan: `apps/api/prisma/knowledge/panduan-anggota.md` (21 bagian, tulisan tangan dari UI nyata). Setelah mengubah file ini dan menjalankan seed, buka `GET /admin/ai/knowledge` lalu tekan reindex (`POST /admin/ai/knowledge/reindex`) — embedding diisi memakai **key ZDR**.
- Asisten **tidak menjawab fatwa/agama** — pengalihan dilakukan aturan murni sebelum AI dipanggil, tanpa memotong kredit.
- Akun di bawah 18 tahun otomatis ditolak.
- Tool calling ke silsilah bersifat baca-saja dan setiap id dicek ulang di server terhadap lingkup penanya — injeksi prompt tidak bisa membaca data orang lain (teruji di suite e2e).

## 8. Deteksi duplikat semantik

`POST /admin/ai/duplicates/scan` memindai seluruh Person non-tombstone:

- Teks yang di-embed minimal: nama ternormalisasi + tahun lahir + tempat lahir + jenis kelamin. **Tidak ada tanggal lengkap**, embedding memakai key ZDR, dan vektor tidak disimpan (stateless) — data pribadi tidak meninggalkan jejak vektor di basis data.
- Pasangan dengan kemiripan ≥ 0,88 diusulkan sebagai kandidat merge ber-alasan `SEMANTIC`. Semua penolak keras Fase 2 berlaku sama: dua pemilik akun, pasangan, leluhur-keturunan, dan jenis kelamin berbeda **tidak pernah** diusulkan.
- **Tidak pernah menggabung otomatis** — kandidat menunggu persetujuan semua pengelola seperti biasa. Pemindaian ulang tidak menggandakan kandidat dan tidak mengusulkan ulang yang sudah ditolak.
- Biaya: satu batch embedding per ±100 orang, dicatat di `AiGeneration` dengan taskKey `ops.duplicate.hint`. Pada skala ribuan orang biayanya di bawah satu sen dolar per pemindaian.

## 9. Memantau biaya

- Tab **Biaya** di panel: total per tugas/model/periode dari `AiGeneration` (biaya nyata `usage.cost` penyedia).
- Cocokkan bulanan dengan dasbor OpenRouter — selisih seharusnya ≤ 1% (keduanya membaca angka yang sama).
- Suite regresi menyeluruh: `cd apps/api && node scripts/verify-ai-e2e.js` (membutuhkan API dev dengan `OPENROUTER_BASE_URL` ke mock — lihat header berkas).

## 10. Keadaan darurat

| Situasi | Tindakan |
|---|---|
| Biaya melonjak tak wajar | Saklar darurat OFF (tab Anggaran) → selidiki tab Biaya → per ketat anggaran tugas penyebab |
| Key OpenRouter bocor | Cabut key di dasbor OpenRouter, ganti di `.env` server, `pm2 restart digsan-api` |
| Penyedia down | Tidak perlu tindakan — tugas gagal sopan, kredit anggota otomatis kembali penuh |
| Penyalahgunaan fitur anggota | Batas laju per tugas sudah aktif; cabut persetujuan tidak bisa dipaksa admin — nonaktifkan tugas sebagai gantinya |
| Prompt berubah jelek setelah edit | Tab Tugas → riwayat versi → rollback satu klik |

## 10. Prompt Builder (Tahap 6)

Form "Berpanduan" di Ads Builder (`/admin/advertising` → tab Ads Builder) menyusun prompt gambar iklan dari brief terstruktur, mengikuti panduan resmi Google/OpenAI: Subjek → Aksi → Latar → Komposisi → Gaya → Batasan.

- **Yang dipratinjau = yang dikirim.** Prompt disusun server (`ai-prompt-builder.util.ts`), panel "Prompt yang akan dikirim" menampilkan persis teks yang pergi ke model.
- **Pemeriksa (lint).** Peringatan kuning/merah muncul sebelum generate: subjek terlalu umum, teks AI terlalu panjang, kalimat larangan berlebihan, rasio tidak cocok dengan spot. Pelanggaran aturan Spot Iklan Santun (judi, pinjol, rokok, dst.) dan kata terlarang Brand Kit **memblokir** generate.
- **Teks ditempel terpisah (default).** Gambar dibuat tanpa teks, lalu server menempelkan judul/subjudul/tombol/disclaimer dengan font & warna Brand Kit (sharp + SVG) — ejaan dijamin sesuai ketikan. Label kecil "Dibuat dengan AI" ikut ditempel otomatis. Tombol **"Terapkan ulang teks"** menempel ulang di atas gambar dasar yang sama **tanpa memanggil AI dan tanpa biaya** — manfaatkan untuk memperbaiki ketikan.
- **Isi otomatis & perbaikan singkat.** Kotak ungu di atas form mengubah ide satu kalimat ("banner reuni di Jogja") menjadi isian form lengkap (tugas `ads.prompt.enhance`, murah). Hasilnya selalu bisa disunting sebelum generate — AI tidak pernah langsung generate. Kolom "Perbaiki" menerima perintah singkat seperti "buat lebih hangat" atau "suasananya malam".
- **3 Variasi.** Menghasilkan tiga gambar dari brief yang sama dengan suasana cahaya berbeda; tiap variasi memotong biaya AI masing-masing dan tercatat terpisah di `AiGeneration`.
- **Preset.** Tab "Preset Prompt" di halaman Advertising mengelola pilihan gaya/suasana/cahaya dan templat kesempatan (Lebaran, Natal, 17 Agustus, dst.) tanpa deploy. Menonaktifkan preset menyembunyikannya dari form tanpa menghapus.
- **Resep.** Setelah hasil bagus, beri nama dan tekan "Simpan resep" — brief + gambar contoh tersimpan dan muncul sebagai chip hijau di atas form. Tahun depan cukup klik resep "Lebaran 2026" lalu sesuaikan tanggalnya.
- **Feedback 👍/👎** pada tiap hasil tercatat di `AiGeneration.feedback` untuk evaluasi kualitas model/preset.
- **Builder yang sama** dipakai di paket media sosial (`/admin/ai` → Media Sosial, centang "Mode berpanduan") dan sampul artikel CMS (centang "Mode berpanduan" di bagian gambar sampul). Caption tetap ditulis dari brief bebas; prompt tersusun hanya untuk gambar.
- Jalur lama tetap ada: tombol "Prompt bebas" di atas form untuk yang sudah terbiasa menulis prompt sendiri.

Verifikasi e2e: `cd apps/api && node scripts/verify-ai-tahap6.js` (memerlukan API dev dengan `OPENROUTER_BASE_URL=http://localhost:4998`, 44 pemeriksaan).
