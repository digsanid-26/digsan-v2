# TJ-11 Runbook — Evaluasi Tanya Digsan dengan model nyata di produksi

Tujuan: angka kualitas NYATA (bukan mock) untuk kriteria penerimaan portfolio —
kutipan terverifikasi 100%, dokumen tepat ≥ 18/25, penolakan luar-cakupan ≥ 4/5 —
per susunan K1–K6. Semua perintah dijalankan di server produksi.

## 1. Deploy (TJ belum pernah dideploy — ada 2 migrasi aditif)

```bash
cd ~/digsan-v2 && git pull origin master && pnpm install --frozen-lockfile
cd apps/api
npx prisma migrate deploy --schema prisma/schema.prisma   # tanya_digsan + support_tickets
npx ts-node prisma/seed-ai.ts                             # tugas public.qa.* + 30 pertanyaan uji
```

## 2. Periksa env server (`apps/api/.env`) — SEBELUM reindex

```bash
grep -E "OPENROUTER|LANDING|TANYA" .env
```

Wajib ada/benar:

| Variabel | Nilai | Akibat bila salah |
|---|---|---|
| `OPENROUTER_API_KEY_ADMIN` (atau `OPENROUTER_API_KEY`) | `sk-or-...` berkredit | evaluasi gagal total |
| `PUBLIC_LANDING_URL` | `https://digsan.id` | **tautan sumber di jawaban pengunjung menjadi `http://localhost:...` yang rusak** — URL dipanggang ke potongan saat reindex; memperbaikinya nanti WAJIB reindex ulang |
| `LANDING_URL` | URL internal landing yang bisa dijangkau proses API, mis. `http://localhost:3001` (sesuaikan port pm2 landing) | reindex gagal mengambil halaman |
| `TANYA_IP_SALT` | (opsional; bawaan = JWT_SECRET) | — |

Uji jangkauan dari server:

```bash
curl -s -o /dev/null -w "%{http_code}\n" "$LANDING_URL/faq"   # harus 200 — ganti $LANDING_URL dengan nilainya
```

## 3. Build & restart ketiga aplikasi

```bash
cd ~/digsan-v2
NODE_OPTIONS="--max-old-space-size=3072" pnpm --filter @digsan/api build && pm2 restart digsan-api
NODE_OPTIONS="--max-old-space-size=3072" pnpm --filter @digsan/web build && pm2 restart digsan-web
NODE_OPTIONS="--max-old-space-size=3072" pnpm --filter @digsan/landing build && pm2 restart digsan-landing
```

## 4. Uji asap sebelum evaluasi (5 menit, hampir gratis)

1. Buka `https://digsan.id/faq` → widget chat muncul di kanan bawah.
2. Login admin → `/admin/ai/tanya` → **Indeks ulang**. Harus: 6 halaman, puluhan potongan, tanpa `GAGAL`.
3. Periksa kartu statistik: **Ber-vektor harus ≈ penuh** (mis. 57/57). Bila 0 — kunci OpenRouter tidak menjangkau embedding; jawaban tetap bisa berjalan (BM25 saja) tapi mutu turun, jangan lanjut evaluasi.
4. Tanya satu pertanyaan di widget: «Bagaimana cara menghapus akun?» — jawaban harus datang dengan sumber yang **menaut ke digsan.id** (bukan localhost).
5. Di lab, isi **penerima notifikasi tiket** (WA/email) bila belum.

## 5. Putaran evaluasi

Tahap hemat dulu — **centang hanya K6** → «Jalankan 30 × 1». ±10–25 menit (berurutan,
hemat kuota). Menutup halaman tidak membatalkan; buka lagi lewat «Putaran sebelumnya».

Baca ringkasan. Kriteria penerimaan K6 (dari blueprint):

- **Kutipan sah = 100%** (wajib; di bawah itu = cacat pipeline atau model tidak patuh)
- **Dokumen tepat ≥ 18/25** pertanyaan yang dapat dijawab
- **Luar cakupan ditolak ≥ 4/5**
- Galat = 0 (bila > 0: biasanya anggaran/kunci/model — baca kolom jawaban di CSV)

Unduh CSV — inilah berkas bukti untuk studi kasus portfolio (TJ-16).

Bila K6 lolos → jalankan **K1–K5** (centang semua kecuali K6 bila ingin CSV terpisah,
atau semua sekaligus). Perbandingan K1–K6 menunjukkan sumbangan tiap langkah —
itulah inti ablation study portfolio.

## 6. Anggaran & batas

- Biaya dibebankan ke **anggaran AI admin** (panel `/admin/ai`). Bila anggaran habis di tengah putaran: butir sisanya tercatat «galat», bukan crash — perhatikan kolom galat.
- Estimasi biaya: K6 (semua langkah) ≈ 30 × 3–4 panggilan gemini-3.8-flash + embedding — orde **di bawah USD 0,5**; keenam susunan total kumulatif **USD 1–3**.
- Putaran evaluasi tidak ikut masa-hapus log 90 hari (disengaja — bukti portfolio).
- Jangan jalankan dua putaran bersamaan (server menolak 409, memang disengaja).

## 7. Bila hasilnya jelek — diagnosis, bukan menyalahkan model

| Gejala | Kemungkinan akar | Perbaikan |
|---|---|---|
| Kutipan sah < 100% di K1/K2 | memang disengaja — langkah verifikasi dimatikan di susunan itu | bukan bug; justru membuktikan nilai langkah 9 |
| Dokumen tepat rendah di SEMUA susunan | korpus/embed bermasalah | cek «Ber-vektor»; reindex ulang |
| Luar-cakupan sering dijawab | penilai terlalu murah skor / ambang perlu naik | angka ambang di `tanya-pipeline.util.ts` — ubah, jalankan ulang K6 |
| Banyak «galat» | anggaran/kunci/rate limit OpenRouter | cek log server & panel `/admin/ai` |

## 8. Setelah angka ada

Kembali ke Devin dengan CSV/ringkasannya → TJ-16 (studi kasus portfolio) bisa ditulis
dengan angka nyata, bukan klaim.
