# Model Usulan: Investasi Kekeluargaan Digsan ("Keluarga Usaha")

Dokumen konsep: menggantikan model investasi perseroan-terbatas/saham dengan model
yang mencerminkan filsafah kekeluargaan digsan.id — terbuka bagi siapa pun untuk
menjadi pembangun, dapat diwariskan, fleksibel, namun tetap profesional dan dapat
dipertanggungjawabkan secara publik maupun hukum.

Status: **konsep — belum ada keputusan**. Dokumen ini belum mengubah apa pun yang
sudah berjalan (halaman `/invest` dan fitur INV-01..13 tetap apa adanya).

---

## 1. Masalah dengan model saat ini

Model yang dipakai materi investor sekarang (`docs/investor/`, fitur `/invest`)
adalah model perseroan terbatas klasik: valuasi pre/post-money, persen equity,
dividen per UU PT. Masalahnya bukan teknis — fiturnya bekerja — melainkan
**filsafatnya bertentangan dengan apa yang digsan.id bangun**:

| Model saham PT | Filsafat digsan |
|---|---|
| Investor *memiliki* sebagian perusahaan | Keluarga tidak dimiliki siapa pun — ia dihidupi bersama |
| Kekuasaan sebanding besar modal (saham = suara) | Dalam keluarga, yang besar tidak menindih yang kecil |
| Hubungan transaksional: masuk demi keluar (exit) | Hubungan generasional: masuk untuk mewariskan |
| Investor di luar, pekerja di dalam — dua kelas | Semua pembangun adalah satu keluarga |
| Fleksibilitas terkunci anggaran dasar + notaris | Keluarga tumbuh dan berubah bentuk secara alami |

## 2. Visi dalam bahasa bagan keluarga

Pemilik produk menginginkan struktur yang bisa digambar **sebagai silsilah**:

```
                 KAKEK-NENEK
        (pelindung, penasihat, kuasa hukum)
                       │ menjaga, tidak ikut campur sehari-hari
        ┌──────────────┴──────────────┐
   AYAH-IBU & KAKAK-ADIK          (investor — menyokong, tidak memiliki)
                       │
              ┌───────┴───────┐
              │    DIGSAN     │═══════════ PEKERJA / PEMBANGUN
              │ (pusat/diri)  │  pasangan  (manusia, AI, mitra sumber daya)
              └───────┬───────┘
                      │ melahirkan & membesarkan
        ┌─────────────┼─────────────┐
     ANAK-1        ANAK-2        ANAK-3     ← unit-unit usaha
   (lahir kecil, dibesarkan, dewasa, mandiri — bisa "menikah"/bermitra,
    bahkan memisahkan diri menjadi keluarga sendiri tanpa memutus silsilah)
```

Dan seperti keluarga sungguhan:
- **segala sesuatu dapat diwariskan** — hak ekonomi berpindah ke ahli waris, bukan hangus;
- **fleksibel, tidak kaku** — peran bisa berubah, anak bisa mandiri, anggota baru bisa masuk;
- **tetap profesional & dapat dipertanggungjawabkan** — publik maupun hukum.

Pertanyaannya: apakah ada model hukum-ekonomi nyata yang seperti ini? **Ada — dan
ia justru lahir di Indonesia.**

## 3. Temuan kunci: asas kekeluargaan adalah konsep konstitusional Indonesia

> **UUD 1945 Pasal 33 ayat 1:** *"Perekonomian disusun sebagai usaha bersama
> berdasar atas asas kekeluargaan."*

Pasal ini bukan hiasan — ia adalah satu-satunya tempat di konstitusi mana pun di
dunia yang menyebut **kekeluargaan** sebagai asas ekonomi. Dan badan usaha yang
secara eksplisit diwujudkan untuk pasal itu adalah **koperasi**:

> **UU 25/1992 tentang Perkoperasian:** koperasi adalah *"badan usaha yang
> beranggotakan orang-seorang atau badan hukum koperasi dengan melandaskan
> kegiatannya berdasarkan prinsip koperasi sekaligus sebagai gerakan ekonomi
> rakyat yang **berdasar atas asas kekeluargaan**."*

Empat sifat koperasi yang persis menjawab keinginan di §2:

1. **Keanggotaan sukarela dan terbuka** — siapa pun (termasuk keluarga di dalam
   digsan) bisa menjadi bagian. "Investor" bukan kelas di luar; ia menjadi
   **anggota keluarga** terlebih dahulu, baru menyokong.
2. **Pengelolaan demokratis** — satu anggota satu suara di Rapat Anggota, bukan
   satu rupiah satu suara. Modal tidak membeli kekuasaan.
3. **Pembagian sisa hasil usaha (SHU)** menurut **jasa modal dan jasa usaha**
   masing-masing anggota — pekerja yang menghidupkan usaha ikut menikmati hasil,
   bukan hanya pemodal.
4. **Rapat Anggota Tahunan adalah pemegang kekuasaan tertinggi** — secara harfiah
   *reuni keluarga tahunan* tempat segala hal dimusyawarahkan.

## 4. Survei model kandidat (jujur, dengan kelemahannya)

### 4.1 Koperasi Multi Pihak — kandidat utama

**Permenkop UKM No. 8 Tahun 2021 tentang Koperasi dengan Model Multi Pihak**
mengakui koperasi yang anggotanya dikelompokkan menurut **peran** dalam lingkup
usaha — eksplisit menyebut kelompok *pekerja, produsen, konsumen, **pendiri**,
dan **investor***. Rapat Anggota berjenjang antar-kelompok diatur dalam Anggaran
Dasar. Ini persis bagan keluarga di §2: setiap peran keluarga adalah satu kelompok
pihak yang sah di mata hukum.

**Kelebihan:** asas kekeluargaan ada di definisi hukumnya; demokratis; SHU adil
lintas peran; anggota terbuka bagi siapa pun; sudah punya jalur registrasi, audit,
dan pengawasan negara (Dinas Koperasi) — memenuhi syarat "dipertanggungjawabkan
publik maupun hukum".

**Keterbatasan yang harus diakui:**
- Anggota koperasi primer harus **orang perseorangan WNI**. Investor asing/badan
  hukum non-koperasi tidak bisa menjadi anggota langsung (hanya lewat koperasi
  sekunder atau akad kontraktual di luar koperasi).
- Koperasi hanya boleh menghimpun simpanan/modal **dari anggotanya** — penawaran
  terbuka ke publik luas tetap ranah OJK. Dalam model ini itu justru fitur:
  bergabung dulu sebagai keluarga, baru menyokong.
- Keanggotaan koperasi bersifat personal dan tidak dapat dipindahtangankan begitu
  saja — tetapi **hak ekonomi (SHU, simpanan) berpindah ke ahli waris**, dan
  anggota yang meninggal dapat digantikan ahli warisnya sesuai Anggaran Dasar.
  Mekanisme waris harus ditulis eksplisit di AD/ART.
- Tidak cocok untuk model "rocket-ship VC" — investor yang mencari exit 10× dalam
  5 tahun tidak akan tertarik. (Bagi filsafat ini, itu saringan yang diinginkan.)

### 4.2 Akad syirkah/musyarakah — lapisan kontraktual bagi hasil

Syirkah (musyarakah/mudharabah) adalah kemitraan bagi hasil: modal disertakan
untuk **bagian dari hasil nyata**, bukan bunga tetap dan bukan kepemilikan saham.
Kelebihannya: sangat fleksibel (murni kontrak), bisa dipakai lintas bentuk badan
hukum, akrab bagi investor Muslim maupun non-Muslim (bagi hasil bukan konsep
eksklusif agama), dan waris haknya natural. Kelemahan: tidak ada badan hukum
tersendiri — ia lapisan kontrak, bukan rumah. Cocok **dipadukan** dengan 4.1:
koperasi sebagai rumah, akad syirkah sebagai bentuk penyertaan modal tiap anak
usaha.

### 4.3 Steward ownership / golden share — gembok misi para "kakek-nenek"

Model yang dipakai Bosch, Zeiss, dan Patagonia: hak **suara** (voting) dipisah dari
hak **ekonomi**. Kunci kendali dipegang oleh orang/badan yang terikat misi dan
**tidak boleh mengambil laba untuk diri sendiri** — pemodal memegang hak ekonomi
tanpa bisa mengambil alih kemudi. Inilah padanan persis peran "kakek-nenek":
menjaga arah dan nilai keluarga, punya hak veto atas hal-hal yang merusak ruh
(mis. menjual data silsilah keluarga pengguna), tanpa ikut campur operasional dan
tanpa memperkaya diri. Di Indonesia dapat diimplementasikan lewat Anggaran Dasar
koperasi (hak veto pengawas/penasihat terbatas pada daftar hal yang ditulis
eksplisit) dan/atau struktur yayasan pendamping.

### 4.4 Model yang ditolak

| Model | Alasan menolak |
|---|---|
| CV / Firma / persekutuan perdata | Tanggung jawab pribadi tak terbatas sampai harta keluarga anggota — justru *berbahaya* bagi keluarga; tidak cocok menghimpun banyak penyokong |
| PT murni + shareholder agreement "dikawinkan" | Bisa ditambal (kelas saham, drag/tag), tetapi tulang-tulangnya tetap modal=kuasa dan exit-oriented; menambal UU PT jauh lebih kaku daripada memakai badan hukum yang memang dirancang untuk kekeluargaan |
| Yayasan sebagai pemilik usaha | Yayasan non-profit tidak boleh membagi hasil ke pendiri/anggota — kontradiksi dengan tujuan bagi hasil yang adil |
| Trust ala Amerika (PPT) | Hukum Indonesia tidak mengenal trust common law; hanya relevan sebagai inspirasi (lihat 4.3) |

## 5. Usulan: "Keluarga Usaha Digsan" — tiga lapis

```
┌───────────────────────────────────────────────────────────────┐
│ LAPIS 1 — RUMAH: Koperasi Serba Usaha Multi Pihak             │
│ "Koperasi Keluarga Digsan" (badan hukum, UU 25/1992 +         │
│  Permenkop 8/2021) — payung seluruh keluarga usaha            │
├───────────────────────────────────────────────────────────────┤
│ LAPIS 2 — PENYERTAAN: akad bagi hasil (syirkah) per anak      │
│ usaha — modal masuk ke unit tertentu, hasil dibagi menurut    │
│ akad, rugi ditanggung proporsional. Bukan saham, bukan utang. │
├───────────────────────────────────────────────────────────────┤
│ LAPIS 3 — GEMBOK MISI: Majelis Pelindung (kakek-nenek)        │
│ dengan hak veto tertulis atas hal-hal yang merusak ruh        │
│ keluarga — tanpa hak ekonomi, tanpa campur operasional        │
└───────────────────────────────────────────────────────────────┘
```

### 5.1 Pemetaan bagan keluarga ke organ hukum

| Peran keluarga | Siapa | Wujud hukum | Hak | Batas |
|---|---|---|---|---|
| **Diri/pusat** | Koperasi Keluarga Digsan | Badan hukum koperasi | Memayungi aset, merek, platform | Bertindak lewat pengurus yang dipilih RAT |
| **Pasangan** | Pembangun: karyawan, kontributor, mitra sumber daya (manusia). *Catatan jujur: AI dan sumber daya non-orang tidak bisa menjadi anggota (bukan subjek hukum) — mereka mitra kontraktual yang jasanya dihargai lewat biaya & skema bagi-hasil mitra* | Kelompok pihak anggota **pekerja/mitra** | Suara anggota, bagian SHU jasa usaha | Kode etik keluarga |
| **Anak** | Unit usaha: platform digsan.id, job marketplace, market, ibadah, dll. | Unit usaha koperasi; yang dewasa dapat dipisah menjadi badan hukum sendiri (anak koperasi/PT anak) **tanpa memutus silsilah** — induk tetap penyerta | Anggaran & mandat sendiri bertahap | Akuntabilitas ke induk sampai dewasa |
| **Ayah-ibu, kakak-adik** | Investor penyokong — siapa pun yang menyayangi, termasuk keluarga pengguna digsan | Kelompok pihak anggota **investor**; penyertaannya berbentuk simpanan pokok/wajib + akad syirkah per anak usaha | Bagian hasil sesuai akad, suara anggota, hak waris | Tidak memiliki anak/keluarga; tidak menjual keanggotaan sembarangan |
| **Kakek-nenek** | Pelindung, penasihat, kuasa hukum — tokoh yang dipercaya lintas generasi | Majelis Pelindung + Dewan Pengawas koperasi + kuasa hukum eksternal | Hak veto tertulis atas daftar hal perusak ruh; nasihat | Tanpa hak ekonomi pribadi; tanpa intervensi operasional |
| **Cicit & generasi berikut** | Ahli waris anggota | Penerus keanggotaan/hak ekonomi sesuai AD | Mewarisi hak ekonomi; dapat melanjutkan keanggotaan | Syarat AD/ART |

### 5.2 Mekanisme ekonomi

1. **Masuk:** siapa pun mendaftar menjadi anggota koperasi (keanggotaan terbuka —
   inilah pintu "mengikutsertakan siapa saja"). Simpanan pokok kecil & simpanan
   wajib berkala menjadikannya bagian keluarga dengan suara.
2. **Menyokong:** anggota yang ingin menyokong lebih besar memilih **anak usaha**
   yang ia sayangi dan menandatangani **akad syirkah** unit itu: besar penyertaan,
   porsi bagi hasil, masa tinjau, cara keluar. Tidak ada "persen kepemilikan
   perusahaan" — yang ada **bagian dari hasil nyata**.
3. **Bagi hasil tahunan:** SHU koperasi dibagi menurut AD — porsi jasa modal
   (penyokong), porsi jasa usaha (pekerja/mitra), dana cadangan, dana pendidikan,
   dana sosial keluarga. Akad syirkah per unit diselesaikan lebih dulu di level
   unit.
4. **Keluar:** anggota dapat mengundurkan diri; penyertaan syirkah dicairkan
   menurut akad (bertahap, dari hasil, atau dialihkan ke anggota keluarga lain
   lewat pasar internal). Tidak ada exit-extractive: keluarga tidak dijual.
5. **Warisan:** hak ekonomi (simpanan + nilai akad berjalan) berpindah ke ahli
   waris; ahli waris berhak melanjutkan keanggotaan. Anak usaha yang sudah mandiri
   mewariskan penyertaan induk sesuai akta pemisahannya.

### 5.3 Profesionalisme & akuntabilitas

Kekeluargaan bukan berarti longgar — justru keluarga yang baik paling rapi
pembukuannya:

- **Audit eksternal tahunan** oleh akuntan publik terdaftar (koperasi besar memang
  diwajibkan); laporan dibacakan di Rapat Anggota Tahunan dan ringkasannya
  dipublikasikan.
- **RAT = reuni keluarga tahunan**: musyawarah tertinggi, terbuka, berjenjang
  antar-kelompok pihak sesuai Permenkop 8/2021.
- **Dewan Pengawas + Majelis Pelindung** terpisah dari pengurus harian.
- **Gembok misi tertulis** di Anggaran Dasar: daftar hal yang memerlukan persetujuan
  Majelis Pelindung — mis. menjual/mengalihkan data silsilah pengguna, mengubah
  asas bagi hasil, mengubah sifat terbuka keanggotaan, membubarkan koperasi.
- **Akad tertulis & terdaftar** untuk setiap penyertaan — dapat diuji di pengadilan
  seperti kontrak mana pun. Tidak ada janji lisan.
- **Anti-penipuan bawaan:** tidak ada janji imbal hasil tetap, tidak ada penawaran
  ke publik non-anggota, selalu ada disclaimer — sejalan dengan aturan OJK dan
  menghindari karakteristik investasi bodong.

### 5.4 Menjawab keraguan yang wajar

| Keraguan | Jawaban |
|---|---|
| "Investor serius tidak mau tanpa equity" | Benar untuk investor exit-oriented — dan memang bukan mereka sasarannya. Sasaran: penyokong generasional (keluarga pengguna, komunitas, impact investor). Model bagi-hasil jangka panjang justru memberi arus hasil nyata, bukan kertas valuasi |
| "Satu orang satu suara membuat keputusan lambat" | RAT berjenjang + mandat harian ke pengurus; demokratis bukan berarti semua hal dirapatkan — sama seperti keluarga: hal besar dimusyawarahkan, hal kecil dipercayakan |
| "Bagaimana kalau butuh modal besar cepat?" | Syirkah per anak usaha bisa besar dan cepat; batasannya bukan model, melainkan kepercayaan — yang memang harus dibangun |
| "Koperasi citranya jadul" | Citra diubah oleh pelaksanaan, bukan nama. Koperasi modern (multi pihak) adalah jawaban konstitusional yang justru sedang dihidupkan kembali negara |

## 6. Kelebihan unik: bagannya bisa nyata di dalam produk sendiri

Digsan.id **adalah** mesin silsilah. Bagan keluarga usaha di §2 tidak perlu menjadi
lukisan PowerPoint — ia dapat **diimplementasikan sebagai silsilah organisasi nyata**
di platform itu sendiri: entitas induk sebagai pusat, peran-peran sebagai relasi,
riwayat penyertaan dan bagi hasil menempel pada "anggota keluarga", dan seluruh
anggota dapat melihat pohon keluarga usahanya sendiri — transparansi yang tidak
mungkin ditiru model saham. Halaman transparansi publik menjadi bukti hidup, bukan
brosur.

## 7. Migrasi dari kondisi sekarang

Halaman `/invest` yang ada **tidak perlu dibuang** — ia alat presentasi. Yang
berubah adalah *bahasa dan substansi penawarannya*:

1. **Tahap 0 (sekarang, tanpa mengubah hukum apa pun):** tulis ulang narasi &
   variabel halaman investasi ke model bagi hasil/penyertaan — tanpa equity,
   tanpa valuasi pre/post-money. Fitur `invest-calc.util` menambah mode hitung
   bagi-hasil di samping mode dividen.
2. **Tahap 1:** konsultasi notaris/konsultan koperasi — rancang Anggaran Dasar
   Koperasi Multi Pihak (kelompok pihak: pendiri, pekerja/mitra, investor,
   konsumen/pengguna) + draf akad syirkah baku + AD pasal waris & gembok misi.
   *Tahap ini wajib melibatkan profesional hukum — bukan dikerjakan AI.*
3. **Tahap 2:** pendirian koperasi, pendaftaran anggota pendiri, operasional
   paralel dengan entitas yang ada sekarang.
4. **Tahap 3:** fitur platform: keanggotaan keluarga usaha, akad digital, buku
   bagi hasil transparan, bagan silsilah organisasi, pasar internal pengalihan
   penyertaan, pusaka waris (integrasi dengan fitur ahli waris akun digsan).

## 8. Keputusan yang menunggu pemilik

1. **Arsitektur puncak:** (a) koperasi sebagai satu-satunya rumah; atau
   (b) hibrida — koperasi sebagai keluarga & PT lama tetap sebagai wajah hukum
   operasional yang sahamnya dimiliki koperasi. Usulan: **(b) hibrida** pada masa
   transisi, karena kontrak, karyawan, dan perizinan yang sudah berjalan tidak
   perlu diputus; koperasi memegang kendali PT, bukan sebaliknya.
2. **Nama & bentuk koperasi** (serba usaha vs. jasa; primer vs. sekunder nantinya).
3. **Siapa kakek-nenek pertama** — tokoh Majelis Pelindung harus orang nyata yang
   dipercaya lintas generasi; ini keputusan paling personal dalam model ini.
4. **Batas partisipasi asing**: tetap WNI saja sesuai hukum koperasi, atau sediakan
   jalur akad kontraktual di luar koperasi untuk penyokong non-WNI?
5. **Apakah investor yang sudah diapproach dengan materi PT lama** perlu dihubungi
   ulang dengan narasi baru, atau model baru hanya untuk penawaran berikutnya?

---

*Catatan penulisan: dokumen ini konsep arah, bukan nasihat hukum. Permenkop 8/2021
dan UU 25/1992 dirujuk sebagai dasar gagasan; implementasi Anggaran Dasar dan akad
wajib disusun bersama notaris/konsultan hukum koperasi sebelum tahap 1 dijalankan.*
