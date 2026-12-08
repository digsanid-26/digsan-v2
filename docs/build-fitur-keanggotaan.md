# Build Fitur — Keanggotaan (Membership)

> Status: **rancangan** · Tasklist: `docs/tasklist-penambahan.md` → *Fitur Keanggotaan* (MB-xx)
> Terkait: role `super_user` yang sudah ada, gamifikasi, `build-fitur-market.md`, `build-fitur-spot-iklan.md`, `build-fitur-mobile-app.md` (aturan pembayaran app store).

## 1. Ringkasan dan janji dasar

Keanggotaan bertingkat dipakai untuk tiga tujuan: **mengukur pertumbuhan anggota**, **memberi jalur kemitraan**, dan **membuka pendapatan berulang**. Satu janji tidak boleh berubah:

> **Level pertama gratis selamanya, dengan akses penuh membangun silsilah keluarga.** Tidak ada batas jumlah node, generasi, atau anggota yang diundang di silsilah. Tier berbayar hanya menambah *alat kemitraan dan fasilitas*, tidak pernah mengurung data keluarga.

## 2. Susunan tier (usulan disempurnakan)

| Tier | Biaya | Syarat masuk | Inti manfaat | Peran bisnis |
|---|---|---|---|---|
| **1. Anggota (General)** | Gratis | Akun aktif (email/WA terverifikasi) | Semua fitur dasar: silsilah penuh, chat, Market dalam keluarga, Kerja sebagai pelanggan, gamifikasi | Basis pertumbuhan |
| **2. Agen Digsan** | Gratis **dengan verifikasi**, atau biaya kecil sekali bayar untuk jalur cepat | Verifikasi identitas (KTP + swafoto + HP), setuju kode etik, lulus modul onboarding singkat | Tautan referal, alat membantu keluarga lain membangun silsilah (**menggantikan/menyerap `super_user`**: early access, lingkaran tak terbatas), komisi level-1 dari pendapatan nyata, Market lingkaran *Terverifikasi* | Mesin akuisisi & onboarding |
| **3. Superagen Digsan** | Berbayar (bulanan/tahunan) | Agen ≥ 90 hari + target KPI (mis. 25 anggota aktif tereferal) | Komisi lebih tinggi, dasbor jaringan, membina Agen, kuota iklan lokal untuk dijual ke UMKM sekitar, tampilan bebas/ringan iklan, prioritas dukungan, lencana | Pengelola wilayah/komunitas |
| **4. Digsan Family** | **Dibayar Digsan** | Superagen aktif + **Skor Monetisasi** di atas ambang selama 2 kuartal + perjanjian kemitraan tertulis | Bagi hasil iklan di halaman keluarganya, honor kemitraan, akses program Permodalan sebagai calon pengelola, undangan acara | Mitra strategis & duta |

**Saran 1 — satukan dengan `super_user`.** Kemampuan `super_user` saat ini (early access, lingkaran unlimited, login early access) adalah alat seorang *agen*. Tier Agen sebaiknya **memberi** role `super_user` secara otomatis, dan pencabutan tier mencabut role tersebut. Dengan begitu ada satu jalur resmi, bukan dua permintaan upgrade yang terpisah.

**Saran 2 — "gratis atau biaya kecil" untuk Agen.** Gratis dengan verifikasi adalah jalur utama. Biaya kecil sebaiknya menjadi **pengganti verifikasi manual yang lebih cepat** (biaya proses), bukan syarat. Jika Agen dibuat berbayar, kesannya "membeli posisi" dan mendekati pola skema piramida (lihat §4).

## 3. Skala yang bisa diukur dan dikaji

Setiap tier punya **metrik masuk**, **metrik bertahan** (ditinjau tiap kuartal), dan **metrik bisnis** untuk manajemen.

### 3.1 Metrik anggota (dihitung otomatis, dasbor admin + dasbor pribadi)

| Metrik | Definisi | Dipakai untuk |
|---|---|---|
| Anggota aktif tereferal | akun lewat referal yang terverifikasi **dan** aktif ≥ 1× dalam 30 hari | syarat Superagen, komisi |
| Kedalaman silsilah dibantu | person/node yang dibuat di pohon yang dibantu agen, lalu diklaim pemiliknya | kualitas onboarding |
| Retensi 30/90 hari jaringan | % referal yang masih aktif | anti "akun bodong" |
| GMV Market jaringan | nilai kesepakatan selesai di jaringan referal | Superagen/Family |
| Impresi halaman keluarga | tayangan halaman `/family/[slug]` milik keluarganya | Skor Monetisasi |
| Pendapatan teratribusi | langganan + fee + iklan yang bisa diatribusikan ke jaringannya | komisi, Digsan Family |

### 3.2 Skor Monetisasi (untuk Digsan Family)

Skor gabungan 0–100 yang transparan dan rumusnya terlihat oleh calon:

```
skor = 35% impresi halaman keluarga (persentil)
     + 25% pendapatan iklan teratribusi
     + 20% anggota aktif jaringan
     + 10% GMV Market jaringan
     + 10% kualitas data silsilah (kelengkapan, bukti, tanpa sengketa terbuka)
```

Bobot disimpan di konfigurasi admin sehingga bisa dikaji ulang tanpa deploy. Masuk ke Digsan Family tetap **kurasi manual** (skor hanya menyaring kandidat), karena Digsan yang membayar.

### 3.3 Metrik bisnis (dasbor manajemen)

Funnel General → Agen → Superagen → Family, konversi per kuartal, ARPU per tier, biaya komisi sebagai % pendapatan, churn langganan, CAC efektif lewat agen vs. organik. Inilah bahan kajian pertumbuhan dan pertimbangan bisnis yang diminta.

## 4. Komisi yang sehat dan legal

UU 7/2014 tentang Perdagangan Pasal 9 **melarang skema piramida**, yaitu imbalan yang terutama berasal dari perekrutan, bukan dari penjualan barang/jasa. Aturan komisi yang disarankan:

1. **Komisi hanya dari pendapatan nyata**: langganan Superagen, fee rekber Market, paket iklan, pembayaran layanan. **Tidak pernah dari "biaya mendaftar"** anggota yang direkrut.
2. **Maksimal dua tingkat**: Agen mendapat komisi dari referal langsungnya, Superagen mendapat *override* kecil dari Agen binaannya. Tidak ada tingkat ketiga dan seterusnya.
3. **Masa atribusi terbatas** (mis. 12 bulan sejak referal) agar beban komisi bisa diprediksi.
4. **Buku besar komisi** (*ledger*): setiap baris menunjuk ke transaksi sumber. Status: tertunda → dapat dicairkan (setelah masa refund) → dicairkan. Pencairan butuh NPWP bila melewati ambang dan dipotong PPh sesuai ketentuan.
5. **Anti-kecurangan**: referal dari perangkat/IP/rekening yang sama ditandai. Akun yang dibuat lewat early access **tidak** dihitung sebagai referal aktif sampai pemiliknya mengklaim dan aktif sendiri.

## 5. Pembayaran dan siklus langganan

- **Web**: iPaymu (sudah dipakai modul Kerja), langganan bulanan/tahunan dengan **perpanjangan manual + pengingat** H-7/H-1. Auto-debit menyusul bila gateway mendukung.
- **Aplikasi iOS/Android**: langganan *digital* yang dibuka di dalam aplikasi **wajib** lewat In-App Purchase Apple/Google (lihat `build-fitur-mobile-app.md`). Alternatif: aplikasi hanya menampilkan status, dan pembelian dilakukan di web.
- **Masa tenggang** 7 hari setelah habis, lalu turun tier. Data tidak pernah hilang. Yang berhenti hanya fasilitas tier.
- **Riwayat** setiap perubahan tier tercatat (`MembershipEvent`) dengan sumber: daftar, bayar, KPI, admin, kedaluwarsa, pencabutan.

## 6. Verifikasi identitas (syarat Agen ke atas)

- Unggah KTP + swafoto memegang KTP + verifikasi nomor HP (WA OTP yang sudah ada).
- Ditinjau manual oleh admin di antrean khusus. Integrasi e-KYC pihak ketiga (Dukcapil via mitra) bisa ditambahkan nanti.
- Berkas KTP disimpan **terenkripsi, di luar folder publik** (beda dengan `public/uploads`), hanya bisa dibuka admin peninjau, dan dihapus otomatis bila pengajuan ditolak atau setelah masa retensi (UU PDP).
- Hasil verifikasi memberi lencana "Terverifikasi" yang juga dipakai Market dan Permodalan.

## 7. Rancangan teknis (ringkas)

Modul baru `apps/api/src/modules/membership/`:

```
MembershipTier     key(GENERAL|AGEN|SUPERAGEN|FAMILY), name, priceMonthly?, priceYearly?,
                   benefits(Json), grantsRoles[], isPaidByDigsan, sortOrder
Membership         userId(unique), tierKey, status(ACTIVE|GRACE|EXPIRED|REVOKED),
                   startedAt, expiresAt?, source
MembershipEvent    userId, fromTier, toTier, reason, actorId?, metadata, createdAt
IdentityVerification userId, status(PENDING|APPROVED|REJECTED), ktpFile(enkripsi), selfieFile,
                   reviewerId?, reviewedAt?, rejectReason?
Referral           referrerId, referredUserId(unique), code, createdAt, qualifiedAt?
CommissionEntry    beneficiaryId, sourceKind, sourceId, level(1|2), amount, status,
                   availableAt, paidOutId?
Payout             userId, amount, method, status, taxWithheld, reference, createdAt
MembershipPayment  userId, tierKey, period, amount, gateway, gatewayRef, status, paidAt
KpiSnapshot        userId, period(YYYY-Qn), metrics(Json), monetizationScore
```

- **Pengecekan hak akses** lewat satu helper murni `entitlements.util.ts` (`can(user, 'market.publicCircle')`) yang teruji unit. Fitur lain tidak boleh membaca nama tier secara langsung.
- **Job terjadwal** harian: kedaluwarsa/tenggang, kualifikasi referal (aktif 30 hari), snapshot KPI kuartalan.
- Role `super_user` diberikan/dicabut oleh `MembershipService` saat tier berubah, termasuk migrasi pemegang `super_user` lama menjadi Agen.

## 8. Keputusan yang perlu dikonfirmasi

1. Agen: gratis-dengan-verifikasi sebagai jalur utama + biaya kecil sebagai jalur cepat. Setuju?
2. `super_user` diserap ke tier Agen (pemegang lama otomatis menjadi Agen). Setuju?
3. Besaran harga Superagen dan persentase komisi level-1/level-2.
4. Ambang Skor Monetisasi dan bentuk pembayaran Digsan Family (bagi hasil iklan saja, atau + honor tetap).
5. Langganan di aplikasi mobile: pakai IAP (potongan 15–30%) atau hanya beli lewat web?

