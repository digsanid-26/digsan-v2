# Build Fitur — AI Terpusat (Digsan AI)

Pengembangan lanjutan dari integrasi OpenRouter di Ads Builder (`/admin/advertising`). Tujuannya: satu lapisan AI terpusat yang melayani dua tahap:

1. **Produksi (admin)** — mempermudah pengelolaan situs/aplikasi: konten CMS (banner, artikel, gambar), rumusan template investasi, materi audio-visual untuk iklan dan media sosial.
2. **Anggota** — penukaran poin menjadi kredit AI, pemakaian kredit untuk membangun profil pribadi dan keluarga (teks dan gambar), sampai asisten AI berbentuk chat.

Keduanya berdiri di atas **konfigurasi AI terpusat** yang cukup fleksibel untuk pengembangan berikutnya tanpa mengubah kode tiap kali ada model atau kebutuhan baru.

---

## 1. Kondisi saat ini (hasil kajian kode)

| Aspek | Temuan | Dampak |
|---|---|---|
| Lokasi | `generateAiImage` di `advertising-admin.service.ts`, endpoint `POST /admin/ads/ai-generate` (guard `admin`/`super_admin`) | AI terkunci di satu modul; fitur lain harus menyalin kode |
| Kunci API | `OPENROUTER_API_KEY` dari env | Sudah benar (tidak di DB/klien) |
| Daftar model | **Di-hardcode di frontend** (`admin/advertising/page.tsx`, ±15 model Gemini/FLUX) | Model baru/mati butuh deploy; harga tidak terlihat |
| Pilihan model | API menerima string `model` apa pun dari klien | Admin bisa (tanpa sengaja) memilih model mahal; tidak ada daftar izin |
| Biaya | **Tidak dicatat sama sekali** | Tidak bisa menjawab "berapa biaya AI bulan ini"; baris OpenRouter di `docs/investor/03-financial-projections.md` masih "akan dilengkapi" |
| Hasil gambar | Disimpan ke `public/uploads` dengan nama acak; tercatat hanya bila admin lanjut membuat `AdBanner` (`isAiGenerated`, `aiPrompt`) | Gambar yang tidak dipakai menjadi file yatim tanpa jejak asal-usul |
| Pola panggilan | Coba `/images`, fallback ke `/chat/completions`, ambil `message.images` | Logika bagus — layak dipindah ke lapisan bersama |
| Modalitas lain | Belum ada teks, video, suara, embeddings | — |

Kemampuan OpenRouter yang relevan (terverifikasi di dokumentasi resminya):

| Modalitas | Endpoint | Catatan |
|---|---|---|
| Teks/chat, input gambar/audio/video | `POST /api/v1/chat/completions` | dukung `response_format` (JSON schema) dan tool calling |
| Gambar | `/chat/completions` (output image) dan `/images` | sudah dipakai Ads Builder |
| Video | `POST /api/v1/videos` → poll `GET /videos/{id}` → unduh `/content` | **asinkron**, 30 detik s.d. beberapa menit; katalog `GET /videos/models` |
| Suara (TTS) | `POST /api/v1/audio/speech` | voice-over iklan, membacakan cerita |
| Transkripsi (STT) | `POST /api/v1/audio/transcriptions` | rekaman cerita orang tua → teks |
| Embeddings | `POST /api/v1/embeddings` | pencarian semantik, RAG, deteksi duplikat |
| Privasi | `provider.zdr: true`, `provider.data_collection: "deny"` | wajib untuk data anggota |
| Biaya | `usage` di respons memuat `cost` | dasar pencatatan biaya per-permintaan |
| Katalog | `GET /api/v1/models` (+ katalog video/suara) | memuat modalitas dan harga — pengganti daftar hardcode |

---

## 2. Prinsip

1. **Satu pintu.** Tidak ada modul yang memanggil OpenRouter langsung. Semua lewat `AiGateway` — di situ dipasang pencatatan biaya, anggaran, privasi, batas laju, dan fallback. Ads Builder pun dipindah ke sana.
2. **Fitur memanggil "tugas", bukan "model".** Kode fitur memanggil `ai.run('cms.article.draft', input)`. Model, prompt, parameter, dan biaya kredit milik konfigurasi tugas yang diatur admin. Ganti model = ubah konfigurasi, bukan deploy.
3. **AI menyusun draf, manusia memutuskan.** Tidak ada keluaran AI yang langsung terbit. Artikel, banner, halaman investasi, dan profil anggota selalu masuk sebagai draf yang ditinjau.
4. **AI tidak mengarang fakta yang sudah dimiliki sistem.** Angka investasi berasal dari `invest-calc.util.ts`; hubungan kekerabatan berasal dari `relationOf`; AI hanya merangkai kata di sekitarnya (lihat §6.2 dan §7.4).
5. **Data anggota adalah titipan.** Tugas yang menyentuh data anggota wajib `zdr: true` + `data_collection: "deny"`, hanya mengirim data minimum, dan tidak pernah mengirim data orang hidup ber-privasi PRIVATE milik orang lain (aturan F2-09).
6. **Biaya selalu terlihat dan terbatas.** Setiap panggilan tercatat biayanya; ada anggaran global, per tugas, dan per pengguna, plus saklar darurat.
7. **Transparan.** Konten publik buatan AI diberi penanda (metadata dan, untuk gambar publik, label kecil "Dibuat dengan AI"). Sejalan dengan Surat Edaran Menkominfo 9/2023 tentang Etika Kecerdasan Artifisial.

---

## 3. Konfigurasi AI terpusat — inti rancangan

Empat lapis konfigurasi, dari yang paling jarang berubah ke yang paling sering:

```
Penyedia (AiProvider)        OpenRouter hari ini; kelak bisa penyedia lain / model lokal
  └─ Katalog model (AiModel)  disinkron dari API katalog: modalitas, harga, konteks, kebijakan data
       └─ Tugas (AiTask)      "cms.article.draft", "member.photo.restore", ... — memilih model + fallback
            └─ Templat prompt (AiPromptVersion)  berversi, bisa dikembalikan
```

### 3.1 Penyedia — `AiProvider`
`key` (`openrouter`), `baseUrl`, nama variabel env untuk kunci (kunci **tidak** disimpan di DB), aktif/nonaktif. Dibuat sebagai antarmuka (`AiProviderAdapter`) agar penyedia lain bisa ditambahkan tanpa mengubah fitur. **Kunci per audiens (diputuskan 2026-12-14).** Kredit admin dan anggota dipisahkan dengan dua API key OpenRouter:

| Env | Dipakai tugas | Batas di OpenRouter |
|---|---|---|
| `OPENROUTER_API_KEY_ADMIN` | `audience=admin` (fallback ke `OPENROUTER_API_KEY` lama agar Ads Builder tidak putus) | `limit` USD + `limit_reset: monthly` |
| `OPENROUTER_API_KEY_MEMBER` | `audience=member` | `limit` USD + `limit_reset: monthly` |

Yang perlu dipahami tentang mekanisme OpenRouter:
- Setiap key bisa diberi **batas belanja (USD) yang otomatis direset harian/mingguan/bulanan** (tengah malam UTC). Bila batas tercapai, OpenRouter menolak permintaan key itu (`402`/`403`) — key lainnya tetap jalan. Jadi lonjakan pemakaian anggota **tidak pernah** menghabiskan jatah produksi admin, dan sebaliknya.
- Kedua key **tetap menarik saldo dari satu akun OpenRouter yang sama**. Batas per key adalah *plafon belanja*, bukan dompet terpisah. Bila kelak butuh tagihan benar-benar terpisah (mis. pembukuan berbeda), gunakan dua *workspace* dalam organisasi OpenRouter, masing-masing dengan workspace budget — rancangan ini tidak perlu diubah, cukup ganti key.
- Sisa batas setiap key bisa dibaca lewat `GET /api/v1/key` (`limit_remaining`, `usage_monthly`). Panel `/admin/ai` menampilkan keduanya berdampingan dengan anggaran internal Digsan.
- Pembuatan/rotasi key tetap manual di dasbor OpenRouter. *Management key* (yang bisa membuat key baru lewat API) **tidak** disimpan di server Digsan — kebocorannya terlalu berbahaya.

Dua lapis pengaman: plafon key di OpenRouter (batas keras, berlaku walau kode Digsan salah) dan anggaran internal `AiBudget` (batas lunak yang lebih rinci per tugas/pengguna, berhenti dengan pesan sopan sebelum menyentuh plafon).

### 3.2 Katalog model — `AiModel`
Sinkron berkala (harian + tombol manual) dari `GET /models`, `/videos/models`, `/audio/speech/models`. Kolom: slug, nama, modalitas masuk/keluar, harga (per token / per gambar / per detik video), panjang konteks, dukungan ZDR, dan **`isEnabled` yang diatur admin**. Hanya model yang di-enable yang bisa dipakai tugas. Model yang hilang dari katalog otomatis ditandai *usang* dan tugas yang memakainya beralih ke fallback + peringatan admin.

### 3.3 Tugas — `AiTask` (pusat fleksibilitas)

| Kolom | Contoh | Fungsi |
|---|---|---|
| `key` | `cms.article.draft` | dipanggil kode fitur |
| `modality` | `text` / `image` / `video` / `speech` / `transcribe` / `embed` | menentukan adaptor |
| `audience` | `admin` / `member` | menentukan kunci, anggaran, dan apakah memotong kredit |
| `primaryModel` + `fallbackModels[]` | `google/gemini-2.5-flash` → `…` | ketahanan; OpenRouter mendukung array `models` |
| `promptVersionId` | → `AiPromptVersion` | templat aktif |
| `params` (JSON) | `temperature`, `aspect_ratio`, `duration`, `voice` | default per tugas |
| `outputSchema` (JSON Schema) | struktur artikel: judul, ringkasan, isi, tag | keluaran terstruktur, mudah divalidasi |
| `privacy` | `standard` / `zdr` | `zdr` wajib untuk `audience=member` |
| `creditCost` / `creditFormula` | tetap, atau `ceil(biaya × kurs × margin)` | harga untuk anggota |
| `limits` | per-menit, per-hari per pengguna, maks keluaran | anti-penyalahgunaan |
| `budgetMonthlyUsd` | 20 | batas anggaran per tugas |
| `minTier` | `ANGGOTA` / `AGEN` / … | integrasi Keanggotaan (MB) |
| `isEnabled` | | saklar per tugas |

Tugas baru cukup ditambah sebagai baris (seed + panel admin). Fitur baru di masa depan — misalnya fitur Ibadah atau Market — tinggal mendefinisikan tugasnya sendiri.

### 3.4 Templat prompt berversi — `AiPromptVersion`
Teks sistem + templat pengguna dengan variabel (`{{judul}}`, `{{brand.tone}}`), catatan perubahan, siapa yang mengubah. Satu versi aktif per tugas; bisa **dikembalikan** ke versi lama satu klik. Uji coba langsung di panel ("Playground") sebelum diaktifkan.

### 3.5 Brand Kit — `AiBrandKit`
Satu set identitas yang otomatis disisipkan ke tugas produksi: logo, palet warna, font, **nada bahasa** ("hangat, kekeluargaan, sopan, Bahasa Indonesia baku tapi tidak kaku"), kata yang dihindari, contoh tagline. Hasilnya: banner, artikel, dan posting media sosial konsisten tanpa admin mengetik ulang aturan merek setiap kali.

### 3.6 Gateway — `AiGateway.run(taskKey, input, actor)`
Urutan tetap untuk setiap panggilan:

1. Ambil tugas → cek `isEnabled`, saklar global, `minTier`, batas laju.
2. Cek anggaran (global, tugas, pengguna). Untuk anggota: **cadangkan kredit** (lihat §7.1).
3. Render prompt (templat + Brand Kit + input) → terapkan aturan privasi (`zdr`, minimisasi data).
4. Panggil adaptor modalitas dengan fallback model.
5. Validasi keluaran (`outputSchema`, moderasi untuk tugas anggota).
6. Simpan media ke pustaka aset (§3.8), catat `AiGeneration` dengan biaya nyata dari `usage.cost`.
7. Selesaikan kredit (potong sesuai biaya nyata, atau kembalikan bila gagal).

Video bersifat asinkron: gateway membuat `AiJob`, pekerja memoll OpenRouter dan memberi tahu pengguna (notifikasi web/push) saat selesai.

### 3.7 Pencatatan dan anggaran — `AiGeneration`, `AiBudget`
`AiGeneration`: tugas, model yang benar-benar dipakai, aktor, status, token, **biaya USD**, durasi, id generasi OpenRouter, ringkasan masukan (bukan isi lengkap untuk tugas anggota), umpan balik 👍/👎.
`AiBudget`: batas bulanan global/per tugas/per audiens; peringatan 80% ke admin; di 100% tugas berhenti dengan pesan sopan. **Saklar darurat** mematikan semua AI anggota seketika.

### 3.8 Pustaka aset — `AiAsset`
Setiap gambar/video/audio hasil AI tercatat: berkas, jenis, ukuran, tugas, prompt, model, biaya, pembuat, status (draf/dipakai/arsip), dan **di mana dipakai** (banner, slide hero, artikel, posting). Mengatasi file yatim di `public/uploads`, memungkinkan pemakaian ulang lintas fitur, dan memudahkan pembersihan berkala aset draf yang tidak terpakai (> 30 hari). Penyimpanan tetap `public/uploads` untuk awal, dirancang agar bisa pindah ke object storage.

---

## 4. Tahap 1 — Produksi (admin)

Semua keluaran berupa draf di modul tujuan. Usulan tugas awal:

### 4.1 CMS
| Tugas | Isi |
|---|---|
| `cms.article.draft` | Dari judul/poin/kata kunci → artikel markdown (judul, ringkasan, isi, tag, saran slug). Bisa juga "lanjutkan", "ringkas", "perbaiki ejaan", "ubah nada". |
| `cms.article.cover` | Gambar sampul dari isi artikel (rasio 16:9). |
| `cms.hero.slide` | Gambar slide hero + saran judul/subjudul/CTA dalam satu langkah. |
| `cms.testimonial.polish` | Merapikan bahasa testimoni **tanpa mengubah makna**, dengan persetujuan pemberi testimoni. Tidak pernah membuat testimoni fiktif. |
| `cms.event.announce` | Teks pengumuman kegiatan dari data kegiatan (tanggal/tempat diambil dari data, bukan dikarang). |
| `cms.seo.meta` | Judul dan deskripsi meta untuk artikel/halaman publik. |

### 4.2 Investasi
| Tugas | Isi |
|---|---|
| `invest.section.draft` | Narasi section (latar, pasar, strategi) dari poin-poin admin. |
| `invest.template.suggest` | Usulan susunan section untuk jenis investor tertentu (angel, strategis, koperasi). |
| `invest.faq.suggest` | Usulan pertanyaan investor beserta jawaban draf. |
| `invest.risk.review` | Memeriksa narasi: klaim berlebihan, janji imbal hasil, angka yang tidak merujuk variabel. |

**Aturan keras:** AI **tidak boleh menulis angka**. Narasi menggunakan rujukan variabel (`{{valuasi_pre_money}}`), angka dirender oleh `invest-calc.util.ts`. Validator menolak draf yang memuat angka rupiah/persen literal. Ini menjaga prinsip "satu sumber angka" yang sudah dibangun di INV-02, dan menghindari risiko hukum dari angka karangan AI dalam dokumen penawaran.

### 4.3 Iklan dan media sosial (audio-visual)
| Tugas | Isi |
|---|---|
| `ads.banner.image` | Ads Builder yang sudah ada, dipindah ke gateway. |
| `social.pack` | **Satu brief → paket lengkap**: gambar 1:1 (feed), 9:16 (story/reels), 16:9 (YouTube/web), caption, tagar, versi singkat untuk WhatsApp. |
| `social.video.short` | Video pendek 5–15 detik (asinkron) dari brief atau dari gambar banner (image-to-video). |
| `social.voiceover` | Narasi suara Bahasa Indonesia untuk video (TTS). |
| `social.calendar` | Usulan kalender konten bulanan dari momen (Ramadan, Lebaran, Natal, Hari Keluarga Nasional 29 Juni, Hari Ibu, HUT RI). |

Penjadwalan dan publikasi otomatis ke Instagram/Facebook/TikTok **tidak** masuk tahap ini — butuh izin API platform masing-masing. Tahap ini cukup menghasilkan paket siap unggah.

### 4.4 Operasional (usulan tambahan)
| Tugas | Isi |
|---|---|
| `ops.moderation` | Memeriksa konten buatan anggota yang dilaporkan (chat — butuh MA-04 lapor & blokir, tawaran Market, foto profil) dan memberi skor + alasan. Keputusan tetap di admin. |
| `ops.support.reply` | Draf balasan untuk pesan dukungan/keluhan anggota. |
| `ops.insight.summary` | Ringkasan mingguan statistik platform dalam bahasa naratif untuk pemilik (dari angka agregat, bukan data pribadi). |
| `ops.duplicate.hint` | Embeddings nama + tempat/tanggal lahir untuk **menambah** kandidat duplikat Person ke `MergeService`. Tidak pernah menggabungkan otomatis (aturan Fase 2 tetap berlaku). |

---

## 5. Tahap 2 — Fitur anggota

### 5.1 Kredit AI (bukan "token")
Istilah untuk anggota: **Kredit AI**. "Token" adalah istilah teknis model bahasa yang membingungkan dan bisa disangka aset kripto.

- **Dompet terpisah dari poin.** `AiCreditLedger` (buku besar: setiap baris = tambah/kurang dengan alasan), saldo = jumlah baris, sama dengan pola `Point` yang sudah ada.
- **Sumber kredit:**
  1. **Kuota bulanan per tier** (integrasi Keanggotaan): Anggota sedikit, Agen lebih, Superagen banyak, Digsan Family paling banyak. Kuota bulanan hangus di akhir bulan agar biaya terprediksi.
  2. **Tukar poin → kredit** dengan kurs yang diatur admin dan **batas harian/bulanan**. Satu arah — kredit tidak bisa ditukar kembali ke poin atau uang.
  3. Kelak: beli kredit (setelah sistem pembayaran tier siap; di aplikasi iOS/Android mengikuti aturan IAP — lihat `build-fitur-mobile-app.md`).
- **Poin Ibadah tidak bisa ditukar** — konsisten dengan keputusan IB-00 (angka ibadah tidak dikomersialkan). Hanya jenis poin yang ditandai `exchangeable` oleh admin.
- **Cadangkan → selesaikan.** Saat tugas dimulai, kredit perkiraan dicadangkan; saat selesai dipotong sesuai biaya nyata; bila gagal dikembalikan penuh. Kunci idempotensi per permintaan agar tidak terpotong dua kali, dan penukaran poin memakai transaksi + penguncian baris agar saldo tidak bisa dipakai ganda.
- **Harga kredit diturunkan dari biaya nyata** (`creditFormula`), jadi bila harga model naik, harga kredit ikut tanpa Digsan merugi diam-diam. Perkiraan biaya ditampilkan **sebelum** anggota menekan tombol.

### 5.2 Fitur pembangun profil pribadi dan keluarga
| Tugas | Isi | Catatan |
|---|---|---|
| `member.bio.write` | Biografi singkat dari data profil + jawaban beberapa pertanyaan ringan | hanya data milik sendiri |
| `member.avatar.style` | Avatar/ilustrasi dari foto sendiri (gaya kartun, lukisan, batik) | hanya foto diri sendiri atau anak yang diwalikan |
| `member.photo.restore` | **Perbaiki foto lama keluarga**: hilangkan goresan, pertajam, warnai foto hitam-putih | label "dipulihkan dengan AI" + foto asli tetap disimpan |
| `member.family.story` | **Kisah keluarga** naratif dari silsilah yang boleh dilihat anggota tersebut | hubungan diambil dari `relationOf`, bukan ditebak AI |
| `member.oral.history` | **Rekam cerita orang tua/kakek-nenek** → transkripsi → dirapikan → disimpan sebagai catatan di profil Person | lihat §6.1 |
| `member.card` | Kartu ucapan keluarga (Lebaran, Natal, Imlek, ulang tahun, pernikahan, duka cita) dengan nama dan foto keluarga | template sopan per momen dan agama |
| `member.memorial.draft` | Draf riwayat hidup untuk halaman Persemayaman | nada khidmat; hanya oleh pengelola halaman |
| `member.translate` | Terjemahkan dokumen/cerita (Jawa, Sunda, Belanda lama untuk arsip keluarga) ↔ Bahasa Indonesia | berguna untuk arsip silsilah |

### 5.3 Asisten Digsan (chat AI)
- **Bantuan aplikasi**: "bagaimana cara menambahkan ibu tiri?" — dijawab dari dokumentasi/panduan Digsan lewat RAG (embeddings), bukan dari pengetahuan umum model. Mengurangi beban dukungan.
- **Teman silsilah**: "apa hubungan saya dengan Budi?" — AI **memanggil alat** (tool calling) yang menjalankan `relationOf`/`relationsOf`, lalu menjelaskan jalurnya dengan bahasa natural. AI tidak pernah menebak hubungan kekerabatan. Hanya data dalam lingkup yang boleh dilihat penanya (`GenealogyService.scopeOf`).
- **Riset**: saran langkah mencari leluhur, arti istilah Jawa (buyut, canggah, wareng — sudah ada di `ANCESTOR_TERMS`), cara membaca dokumen lama.
- Percakapan memotong kredit per pesan; riwayat percakapan milik anggota, bisa dihapus, tidak dipakai melatih model (ZDR).

---

## 6. Usulan tambahan yang paling bernilai untuk Digsan

1. **Rekam cerita orang tua (sejarah lisan).** Paling khas untuk platform silsilah: rekam suara simbah bercerita lewat aplikasi mobile, transkripsi otomatis, dirapikan AI, tersimpan di profil Person beserta audio aslinya. Cerita keluarga yang biasanya hilang bersama generasi tua menjadi terdokumentasi. Dapat menjadi fitur andalan pemasaran.
2. **Pemulihan foto lama.** Banyak keluarga hanya punya satu-dua foto leluhur yang rusak. Hasil dramatis, mudah dibagikan, memicu pertumbuhan alami (anggota membagikan ke grup keluarga).
3. **Paket media sosial satu klik** (§4.3) — menghemat waktu tim lebih besar daripada generator banner tunggal.
4. **Asisten yang memakai alat Digsan sendiri** (tool calling ke `relationOf`, pencarian Person, panduan) — jawaban akurat, bukan halusinasi. Pola ini bisa diperluas: "buatkan pengingat ibadah" memanggil API Ibadah, "carikan tawaran sewa tenda di keluarga" memanggil API Market.
5. **Moderasi berbantuan AI** — prasyarat sehat untuk Market dan chat yang berkembang; juga membantu memenuhi syarat Apple 1.2.
6. **Deteksi duplikat semantik** untuk silsilah (nama dieja berbeda: "Siti Kusriyah" vs "Sty Kusriah").
7. **Model gratis untuk tugas ringan.** OpenRouter menyediakan model berbiaya nol/rendah; tugas seperti perbaikan ejaan atau ringkasan bisa memakainya agar kuota gratis anggota tetap murah bagi Digsan.
8. **Penilaian kualitas per tugas** — umpan balik 👍/👎 dan jumlah "buat ulang" per model menunjukkan model mana yang layak dipertahankan; keputusan berbasis data, bukan selera.

---

## 7. Keamanan, privasi, dan etika

1. **UU PDP 27/2022.** Mengirim data pribadi ke pemroses di luar negeri adalah transfer data lintas negara. Mitigasi: minimisasi data, ZDR, persetujuan eksplisit per fitur anggota ("Foto ini akan diproses oleh layanan AI pihak ketiga"), dan pembaruan halaman `/privasi`. Perlu tinjauan hukum bersama tinjauan kebijakan privasi MA-04.
2. **Tidak ada deepfake.** Tugas gambar/video anggota hanya boleh memakai foto diri sendiri, anak yang diwalikan, atau Person yang dikelola (steward) — bukan foto anggota lain. Tidak ada tugas "ubah wajah"/"tukar wajah". Video anggota (bila kelak dibuka) tidak boleh dari foto orang hidup selain dirinya.
3. **Anak.** Akun di bawah 18 tahun: tidak ada chat AI terbuka; fitur kreatif dengan filter ketat. Foto anak hanya diproses oleh wali.
4. **Prompt injection.** Masukan anggota selalu diposisikan sebagai data, bukan instruksi; alat yang bisa dipanggil asisten hanya bersifat baca dan selalu dicek ulang hak aksesnya di server.
5. **Konten keagamaan.** Asisten tidak mengeluarkan fatwa/ajaran agama; untuk pertanyaan agama mengarahkan ke tokoh agama. Konsisten dengan prinsip fitur Ibadah.
6. **Penanda AI.** Konten publik buatan AI memiliki metadata `aiGenerated`; gambar publik diberi label kecil. Foto yang dipulihkan menyimpan versi asli.
7. **Kunci dan biaya.** Kunci hanya di env server, dua kunci terpisah (admin/anggota) dengan plafon belanja bulanan di OpenRouter (§3.1); anggaran internal + saklar darurat di Digsan. Management key tidak pernah disimpan di server.

---

## 8. Rancangan teknis

- **Modul baru** `apps/api/src/modules/ai/`:
  - `ai-gateway.service.ts` — alur §3.6.
  - `adapters/openrouter.adapter.ts` — text, image (pindahan logika Ads Builder), video (async), speech, transcribe, embed.
  - `ai-catalog.service.ts` — sinkron katalog model.
  - `ai-credit.service.ts` — dompet, tukar poin, cadangan/penyelesaian.
  - `ai-job.worker.ts` — pemrosesan asinkron (video, batch). Awalnya tabel `AiJob` + pemolling berbasis interval (Redis sudah ada untuk kunci); antrean khusus (mis. BullMQ) hanya bila volume menuntut.
  - Aturan murni teruji: `ai-credit.util.ts` (rumus kredit, cadangan/penyelesaian), `ai-policy.util.ts` (siapa boleh menjalankan tugas apa, aturan privasi/foto), `ai-output.util.ts` (validasi skema, tolak angka literal untuk investasi).
- **Model Prisma baru:** `AiProvider`, `AiModel`, `AiTask`, `AiPromptVersion`, `AiBrandKit`, `AiGeneration`, `AiJob`, `AiAsset`, `AiAssetUsage`, `AiBudget`, `AiCreditLedger`, `AiChatThread`, `AiChatMessage`, `AiKnowledgeChunk` (embedding; vektor disimpan sebagai `float[]` dulu, pgvector bila dibutuhkan pencarian besar). Tambahan `PointType.exchangeable`.
- **Panel admin** `/admin/ai`: Ringkasan biaya · Model (katalog) · Tugas · Prompt (berversi + playground) · Brand Kit · Aset · Anggaran & saklar · Log generasi.
- **Web anggota**: dompet Kredit AI di `/profile` atau `/rewards`; tombol "Bantu dengan AI" di tempat yang relevan (bio, profil Person, Persemayaman); halaman `/asisten`.
- **Mobile**: rekam cerita (mikrofon) dan pemulihan foto (kamera/galeri) adalah fitur yang paling alami di ponsel — masuk ke MA-14.
- **Migrasi Ads Builder**: endpoint `/admin/ads/ai-generate` tetap ada demi kompatibilitas, isinya memanggil tugas `ads.banner.image`; daftar model di frontend diganti data dari katalog.

---

## 9. Urutan pembangunan

1. **Fondasi** (gateway, katalog, tugas, prompt, log biaya, anggaran, aset) + migrasi Ads Builder — semua fitur lain bergantung padanya, dan pencatatan biaya langsung memberi data untuk proyeksi keuangan investor.
2. **Produksi admin**: CMS → investasi → paket media sosial → video/suara → operasional.
3. **Kredit AI** (dompet, kuota tier, tukar poin) — butuh fondasi + idealnya tier Keanggotaan (MB tahap 1).
4. **Fitur anggota**: bio & kartu ucapan (murah, cepat) → pemulihan foto → kisah keluarga → sejarah lisan → asisten.
5. **Pengerasan**: e2e, tinjauan privasi/hukum, panduan admin.

---

## 10. Keputusan yang perlu dikonfirmasi

**Diputuskan 2026-12-14 (ikut usulan):**

1. Istilah untuk anggota "Kredit AI" (bukan "token").
2. Kredit satu arah — tidak bisa ditukar kembali ke poin/uang.
3. Kuota bulanan per tier hangus di akhir bulan; kredit hasil tukar poin berlaku 12 bulan.
4. Poin Ibadah tidak bisa ditukar ke Kredit AI (konsisten IB-00).
5. AI tidak boleh menulis angka di halaman investasi (hanya rujukan variabel).
6. Gambar publik buatan AI diberi label kecil "Dibuat dengan AI".
7. Dua kunci OpenRouter terpisah untuk admin dan anggota, masing-masing dengan plafon belanja bulanan (§3.1).

**Dijawab saat butir terkait dibangun** (disisipkan di tasklist pada butirnya):

8. Anggaran bulanan awal AI admin dan anggota → AI-04.
9. Kurs tukar poin → kredit dan margin harga kredit → AI-14/AI-15.
10. Fitur anggota pertama yang dirilis: pemulihan foto atau sejarah lisan → awal Tahap 4 (usulan: pemulihan foto).
