# Build Fitur — Bisnis: Permodalan dan Lapangan Kerja

> Status: **rancangan** · Tasklist: `docs/tasklist-penambahan.md` → *Fitur Permodalan & Lapangan Kerja* (PM-xx)
> Terkait: `build-fitur-keanggotaan.md` (verifikasi, Superagen/Digsan Family sebagai pengelola), Digsan Kerja (profil pekerja → rekrutmen), Market (sinyal permintaan), halaman Investasi (pola halaman privat + kalkulator).

## 1. Ringkasan

Digsan menghimpun data yang jarang dimiliki platform lain: sebaran keluarga per wilayah, pekerjaan dan keahlian (profil Kerja), permintaan nyata (tawaran "Dicari" di Market, order Kerja yang tidak terlayani), serta usulan langsung dari anggota. Fitur ini mengubah data tersebut menjadi **usaha konvensional yang resmi**. Usaha itu:

- dikelola oleh **anggota tepercaya**,
- **dimodali dan didampingi Digsan**,
- menyerap **tenaga kerja dari anggota sendiri**.

## 2. Saran bentuk badan usaha: utamakan Koperasi

UU 25/1992 menyatakan koperasi **berlandaskan asas kekeluargaan**. Ini selaras dengan jiwa Digsan. Opsi yang disarankan, dengan pilihan per proyek:

| Bentuk | Cocok untuk | Catatan |
|---|---|---|
| **Koperasi (produsen/jasa/konsumen)** | Usaha komunal: toko kelontong keluarga besar, pengolahan hasil tani, jasa katering | Anggota koperasi adalah pemilik. Digsan bisa menjadi mitra pemodal/pembina. Pendirian minimal 9 orang (UU Cipta Kerja). |
| **PT Perorangan / PT** | Usaha yang dipimpin satu pengelola dengan Digsan sebagai pemegang saham | Kepemilikan dan bagi hasil jelas. Cocok untuk skema ekuitas. |
| **CV** | Usaha kecil cepat jalan | Tanggung jawab sekutu aktif tidak terbatas, jadi kurang disarankan. |

## 3. Batasan hukum yang membentuk desain

| Hal | Aturan | Konsekuensi desain |
|---|---|---|
| Menghimpun dana dari banyak anggota untuk modal usaha | POJK 57/2020 (Securities Crowdfunding) mewajibkan izin penyelenggara | **Tahap awal: modal hanya dari Digsan** (dana perusahaan sendiri). Bila kelak anggota ikut menanam modal, **bermitra dengan penyelenggara SCF berizin** atau lewat **simpanan anggota koperasi**. Digsan tidak menghimpun sendiri. |
| Data pribadi untuk analisis | UU PDP 27/2022 | Analisis memakai **agregat anonim** (minimal *k* = 10 orang per sel). Pemakaian data untuk peluang usaha dinyatakan di kebijakan privasi, dengan **opt-out**. |
| Akad syariah (opsional) | Fatwa DSN-MUI mudharabah/musyarakah | Sediakan pilihan skema bagi hasil (mudharabah/musyarakah) selain ekuitas/pinjaman konvensional, karena banyak anggota mempertimbangkannya. |
| Kontrak kerja pegawai usaha | UU Ketenagakerjaan / Cipta Kerja | Rekrutmen lewat Kerja hanya menjadi saluran. Kontrak dibuat oleh badan usaha, bukan Digsan. |

## 4. Alur dari usulan sampai beroperasi

```
1. USULAN        anggota mengajukan ide (formulir terstruktur) ─┐
2. SINYAL DATA   sistem melampirkan bukti agregat otomatis ─────┤
3. DUKUNGAN      anggota terverifikasi memberi dukungan + menyatakan minat (calon pekerja/pelanggan/pengelola)
4. KURASI        tim Digsan menilai: pasar, modal, risiko, kesiapan pengelola → skor kelayakan
5. PENGELOLA     seleksi dari anggota tepercaya (lihat §5) + wawancara
6. PENDANAAN     keputusan komite Digsan: nilai, skema (ekuitas/bagi hasil/pinjaman), tahapan cair per milestone
7. PENDIRIAN     badan usaha resmi (NIB/OSS, akta, NPWP, rekening atas nama usaha)
8. REKRUTMEN     lowongan dibuka ke anggota lewat Digsan Kerja, prioritas jaringan sekitar
9. OPERASI       laporan bulanan wajib di dasbor (omzet, biaya, kas, tenaga kerja)
10. EVALUASI     review kuartalan → lanjut / tambah modal / restrukturisasi / tutup
```

Setiap transisi status tercatat beserta pelaku dan alasannya. Itulah jejak pertanggungjawaban.

## 5. Siapa "anggota tepercaya" (pengelola)

Syarat minimal, dicek otomatis lalu diputuskan manual:

- identitas terverifikasi (tier **Agen** ke atas), lebih disukai Superagen/Digsan Family,
- akun ≥ 12 bulan tanpa sengketa terbuka, tanpa laporan Market/Kerja yang terbukti,
- rekam jejak yang dapat diperiksa: kesepakatan Market selesai, rating Kerja, aktivitas komunitas,
- bersedia diaudit dan menandatangani perjanjian pengelolaan (konflik kepentingan, larangan memakai dana untuk keperluan pribadi),
- **bukan** pengusul tunggal yang menilai usulannya sendiri. Pengusul dan pengelola boleh orang yang sama, tetapi kurasi dilakukan pihak lain.

## 6. Sinyal data (yang dipakai, semua agregat)

| Sumber | Sinyal |
|---|---|
| Profil & silsilah | jumlah keluarga aktif per kabupaten, sebaran usia produktif |
| Digsan Kerja | keahlian yang banyak tersedia vs. order yang tidak terlayani per wilayah |
| Market | kategori "Dicari" yang sering muncul, tawaran sewa yang laris |
| Usulan & dukungan | jumlah dukungan, minat calon pekerja/pelanggan per usulan |
| Tren eksternal (manual) | data BPS/UMKM yang diunggah tim |

Dasbor **Peta Peluang** (admin) menampilkan sinyal ini per wilayah. Versi ringkas yang publik untuk anggota (tanpa angka sensitif) mendorong lahirnya usulan baru.

## 7. Transparansi kepada anggota

- Halaman usaha binaan publik: profil usaha, pengelola, wilayah, lowongan, status ("sedang didirikan", "beroperasi").
- Angka keuangan detail hanya untuk Digsan, pengelola, dan (pada koperasi) anggota koperasi.
- Laporan dampak tahunan: jumlah usaha, tenaga kerja terserap, modal tersalurkan, tingkat keberhasilan.

## 8. Rancangan teknis (ringkas)

Modul baru `apps/api/src/modules/venture/`:

```
VentureProposal   id, proposerId, title, sector, region, problem, solution, capitalEstimate,
                  revenueModel, status, createdAt
VentureSignal     proposalId, kind, payload(Json agregat), generatedAt
VentureSupport    proposalId, userId, role(SUPPORTER|WORKER|CUSTOMER|MANAGER), note   (unik per user+proposal)
VentureReview     proposalId, reviewerId, scores(Json), recommendation, note
Venture           id, proposalId, legalForm, legalName, nib?, npwp?, managerIds[], status,
                  fundingScheme(EQUITY|PROFIT_SHARE|LOAN|MUDHARABAH|MUSYARAKAH), approvedCapital
VentureTranche    ventureId, amount, milestone, status, disbursedAt?, evidenceUrl?
VentureReport     ventureId, period(YYYY-MM), revenue, cost, cash, headcount, note, attachments, submittedAt
VentureJob        ventureId → tautan ke lowongan di modul Kerja
VentureEvent      ventureId|proposalId, fromStatus, toStatus, actorId, reason, createdAt
```

- Aturan murni `venture-rules.util.ts`: kelayakan pengelola, transisi status, syarat pencairan tahap (laporan bulan sebelumnya wajib masuk), dan ambang anonimitas *k* ≥ 10 untuk sinyal. Semua teruji unit.
- **Tidak ada aliran dana di aplikasi.** Pencairan dicatat dengan bukti transfer. Rekening dikelola di luar sistem.

## 9. Tahapan yang disarankan

1. **Usulan & dukungan**: formulir usulan, dukungan/minat, halaman publik usulan, dasbor admin. Belum ada pendanaan. *Ukuran: jumlah usulan berkualitas per kuartal.*
2. **Peta Peluang**: sinyal agregat otomatis dilampirkan ke usulan, plus dasbor wilayah.
3. **Kurasi & pendanaan**: review terstruktur, keputusan komite, tranche per milestone, pendirian badan usaha (checklist).
4. **Operasi & lapangan kerja**: laporan bulanan, lowongan ke Kerja, halaman usaha binaan, laporan dampak.
5. **(Lanjutan)** penyertaan modal anggota via mitra SCF berizin atau simpanan koperasi.

## 10. Keputusan yang perlu dikonfirmasi

1. Setuju **modal tahap awal 100% dari Digsan** (tanpa menghimpun dana anggota)?
2. Bentuk badan usaha prioritas: koperasi, PT, atau ditentukan per proyek?
3. Skema pendanaan yang ditawarkan: ekuitas, bagi hasil syariah, pinjaman lunak, atau semuanya?
4. Anggaran dan jumlah proyek percontohan tahun pertama.
5. Siapa komite pendanaan: internal Digsan saja, atau melibatkan Digsan Family/penasihat eksternal?
