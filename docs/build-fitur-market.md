# Build Fitur — Digsan Market (Pasar Kekeluargaan)

> Status: **rancangan** · Tasklist: `docs/tasklist-penambahan.md` → *Fitur Market* (MK-xx)
> Terkait: `build-fitur-keanggotaan.md` (verifikasi & tier), modul Kerja (`apps/api/src/modules/job`), gamifikasi (`GAMIFICATION-RULES.md`).

## 1. Ringkasan

Market memberi anggota enam cara berbagi nilai: **jual, beli, tukar, sewa, pinjam, dan beri/donasi**. Semuanya ditata dengan semangat yang sudah dibangun Digsan: *kekeluargaan, kepercayaan, dan santun*.

Market **bukan** marketplace umum seperti Tokopedia atau OLX. Pembedanya ada pada hal yang hanya dimiliki Digsan: **graf kekerabatan**. Setiap tawaran dan transaksi tahu hubungan kedua pihak ("sepupu dari pihak ayah", "kerabat 3 langkah"). Hubungan ini dipakai untuk tiga hal:

- menentukan siapa yang boleh melihat tawaran,
- membangun rasa percaya,
- menyelesaikan masalah lewat musyawarah keluarga.

## 2. Prinsip desain (jawaban atas "sederhana namun modern dan bisa dipertanggungjawabkan")

| # | Prinsip | Wujud konkret |
|---|---|---|
| P1 | **Satu pintu, satu model** | Keenam mode memakai satu entitas `Tawaran` dan satu entitas `Kesepakatan` dengan satu mesin status. Bedanya hanya *field* yang aktif per mode. Pengguna belajar satu alur, tim mengelola satu kode. |
| P2 | **Tiga langkah memasang** | (1) *Apa?* foto + judul, (2) *Mau diapakan?* pilih mode, (3) *Untuk siapa?* pilih lingkaran. Field lanjutan (harga, durasi sewa, jaminan) muncul hanya bila relevan. |
| P3 | **Lingkaran kepercayaan, bukan pasar terbuka** | Visibilitas bertingkat: *Keluarga inti → Keluarga besar → Jaringan kerabat (≤ n langkah) → Anggota terverifikasi → Publik*. Default-nya **Keluarga besar**. |
| P4 | **Serah-terima selalu dicatat dua pihak** | Setiap perpindahan barang/uang dikonfirmasi kedua belah pihak, ditambah foto kondisi untuk sewa/pinjam. Inilah dasar pertanggungjawaban. Digsan mencatat **apa yang disepakati dan kapan diserahkan**. |
| P5 | **Digsan mencatat, belum memegang uang** | Pada tahap awal pembayaran berlangsung langsung antarpihak (transfer/COD), dan Digsan menyimpan bukti kesepakatan. Rekening bersama (escrow, via iPaymu yang sudah dipakai modul Kerja) baru dibuka bertahap untuk transaksi di luar lingkaran keluarga. |
| P6 | **Musyawarah sebelum sengketa** | Bila ada masalah: (1) pesan langsung → (2) mediasi oleh **penengah keluarga** (steward/tetua yang disepakati) → (3) baru ke admin Digsan. |
| P7 | **Reputasi yang santun** | Tidak ada bintang 1–5 antarsaudara karena canggung dan memicu konflik. Yang ada: **ucapan terima kasih** (publik, opsional) + **catatan pribadi** ke admin. Angka yang ditampilkan berupa fakta: *jumlah kesepakatan selesai*, *ketepatan mengembalikan*. |
| P8 | **Tegas pada yang berisiko hukum** | Lihat §6. Market tidak boleh menjadi pinjol, penghimpunan dana ilegal, atau lapak barang terlarang. |

## 3. Enam mode dan cara menyatukannya

Setiap `Tawaran` punya **arah** dan **objek**:

- **Arah** (mode): `JUAL`, `CARI` (beli/permintaan), `TUKAR`, `SEWA`, `PINJAM`, `BERI`
- **Objek**: `BARANG`, `TENAGA`, `UANG`

| Mode | Barang | Tenaga/Jasa | Uang | Catatan |
|---|---|---|---|---|
| Jual | ✅ | ➜ arahkan ke **Digsan Kerja** | — | Jasa profesional berbayar sudah punya rumah sendiri (Kerja: order, jadwal, pembayaran, review). Market tidak menduplikasinya. |
| Cari/Beli | ✅ "Dicari: …" | ✅ "Butuh bantuan pindahan" | — | Tawaran terbalik. Penjual/penolong yang menanggapi. |
| Tukar | ✅ barter (± selisih uang) | ✅ tukar tenaga (gotong royong) | — | Penawar memilih tawarannya sendiri sebagai imbalan. |
| Sewa | ✅ + tarif/periode + jaminan opsional | — | — | Wajib tanggal mulai/selesai + foto kondisi saat serah-terima dan pengembalian. |
| Pinjam | ✅ tanpa biaya | ✅ "pinjam tenaga" (bantu sukarela) | ⚠️ **hanya catatan pribadi** | Lihat §6 tentang uang. |
| Beri/Donasi | ✅ hibah barang | ✅ relawan | ⚠️ **terbatas** | Lihat §6. Prioritas utama untuk lingkaran keluarga ("lungsuran" baju anak, perabot). |

**Saran objek "uang":** jangan buka transaksi uang di tahap awal. Yang aman dan tetap bermanfaat:

1. **Catatan utang-piutang keluarga** (pribadi, tanpa aliran dana lewat Digsan). Keduanya mengonfirmasi, ada pengingat jatuh tempo yang santun, dan **tanpa bunga**. Ini mendokumentasikan, bukan memfasilitasi pinjaman, sejalan dengan anjuran mencatat utang.
2. **Iuran/arisan keluarga** sebagai fitur pencatatan *(lanjutan)*.
3. **Donasi uang** hanya diteruskan ke lembaga berizin (BAZNAS/LAZ untuk zakat, platform donasi berizin), bukan dihimpun Digsan.

## 4. Alur dan mesin status

```
Tawaran:   DRAF → AKTIF → (DIPESAN) → SELESAI | DITUTUP | DIBEKUKAN(admin)

Kesepakatan (satu per pasangan pihak per tawaran):
DIAJUKAN ──setuju pemilik──▶ DISEPAKATI ──serah-terima dikonfirmasi 2 pihak──▶ BERLANGSUNG*
   │                             │                                                  │
   └─tolak/batal─▶ BATAL         └─batal sebelum serah─▶ BATAL      kembali/lunas ──▶ SELESAI
                                                                    masalah ───────▶ MUSYAWARAH ─▶ SELESAI | DIADMIN
* BERLANGSUNG hanya untuk SEWA/PINJAM (ada pengembalian). JUAL/BERI/TUKAR langsung SELESAI saat serah-terima.
```

- **Negosiasi** berlangsung di chat yang sudah ada, dengan *ruang chat terikat kesepakatan*. Perubahan harga/tanggal disimpan sebagai **revisi kesepakatan** yang harus disetujui ulang, bukan hanya teks chat.
- **Bukti kesepakatan** dibuat dari snapshot kesepakatan final dan bisa diunduh/dibagikan: nomor unik, pihak, objek, nilai, tanggal, foto kondisi, riwayat konfirmasi.
- **Pengingat** dikirim H-1 jatuh tempo kembali dan saat terlambat. Nadanya santun, tanpa denda otomatis.

## 5. Keterkaitan dengan fitur lain

- **Keanggotaan**: memasang ke lingkaran *Anggota terverifikasi/Publik* mensyaratkan akun terverifikasi (KTP + nomor HP), sama dengan syarat Agen. Di dalam keluarga cukup akun aktif.
- **Gamifikasi**: kesepakatan selesai memberi poin `produktivitas`, dan `BERI` memberi poin `pengabdian`. Batas harian mencegah transaksi fiktif demi poin (poin hanya bila nilai > 0 atau kedua pihak berbeda rumah tangga, dengan cooldown per pasangan).
- **Kerja**: tawaran tenaga berbayar diarahkan ("Jadikan layanan di Digsan Kerja").
- **Permodalan**: data tawaran CARI yang sering muncul menjadi sinyal kebutuhan pasar (agregat, anonim).
- **Spot iklan**: halaman Market boleh memuat iklan santun (lihat `build-fitur-spot-iklan.md`), dan **tidak** di halaman kesepakatan.

## 6. Batasan hukum dan kebijakan (wajib)

| Risiko | Aturan | Sikap Market |
|---|---|---|
| Pinjaman uang antarpengguna sebagai layanan | POJK 10/2022 (LPBBTI/pinjol) mewajibkan izin OJK | **Tidak** memfasilitasi pinjaman uang. Hanya catatan pribadi utang-piutang, tanpa bunga, tanpa aliran dana. |
| Penghimpunan uang/barang dari publik | UU 9/1961 (PUB) perlu izin; zakat diatur UU 23/2011 | Donasi uang publik diteruskan ke lembaga berizin. Donasi barang antar-anggota boleh. |
| Barang terlarang | KUHP, UU Perlindungan Konsumen, aturan BPOM | Daftar kategori terlarang: senjata, obat keras/narkotika, satwa dilindungi, barang palsu, konten dewasa, rokok/alkohol, akun/data pribadi. Laporan pengguna + moderasi. |
| Data pribadi | UU PDP 27/2022 | Lokasi hanya tingkat kecamatan sampai kesepakatan. Nomor HP tidak tampil sebelum DISEPAKATI. |
| Pajak/PMSE | PMK terkait PMSE | Tahap awal tanpa fee (Digsan bukan pihak penjual). Begitu escrow/fee berjalan, konsultasikan kewajiban pemungutan. |

## 7. Rancangan teknis (ringkas)

Modul baru `apps/api/src/modules/market/`. Pola mengikuti CMS/Invest: aturan murni `*.util.ts` yang teruji unit, service, dan controller.

```
MarketListing   id, ownerId, mode, objectKind, title, description, categoryId,
                price?, priceUnit?(per hari/minggu), deposit?, condition?,
                quantity, circle(INTI|BESAR|KERABAT_N|VERIFIED|PUBLIK), circleDepth?,
                district, status, expiresAt, createdAt
MarketPhoto     listingId, url, sortOrder           (EXIF dihapus, pola Evidence)
MarketCategory  id, slug, name, parentId, forbidden(bool)
MarketDeal      id, listingId, requesterId, ownerId, status, agreedPrice?, startAt?, dueAt?,
                swapListingIds[], chatRoomId, revision, createdAt
MarketDealRevision  dealId, revision, terms(Json), proposedById, acceptedAt?
MarketHandover  dealId, kind(SERAH|KEMBALI), confirmedByOwnerAt?, confirmedByRequesterAt?, photos[], note
MarketThanks    dealId, fromId, toId, message, isPublic
MarketReport    targetKind, targetId, reporterId, reason, status
FamilyLedger    (catatan utang-piutang) creditorId, debtorId, amount, dueAt?, status,
                confirmedByDebtorAt?, settledAt?    — PRIVAT ke dua pihak
```

- **Visibilitas lingkaran** dihitung lewat `GraphRepository` yang sudah ada (jarak kekerabatan) plus label hubungan dari kinship calculator. Aturan murninya ada di `market-visibility.util.ts`.
- **Semua transisi status** lewat satu fungsi murni `nextDealStatus(deal, action, actor)` yang teruji unit untuk keenam mode. Controller tidak pernah mengubah status langsung.
- **Pencarian**: Postgres full-text + filter kategori/mode/kecamatan/lingkaran. Mesin pencari terpisah tidak diperlukan di tahap awal.

## 8. Tahapan yang disarankan

1. **MVP Keluarga**: objek BARANG, mode BERI/PINJAM/JUAL, lingkaran sampai *Keluarga besar*, tanpa uang lewat aplikasi, serah-terima dua pihak, bukti kesepakatan. *Ukuran sukses: kesepakatan selesai per keluarga aktif.*
2. **Lengkap**: SEWA, TUKAR, CARI, tawaran tenaga, catatan utang-piutang, pengingat, ucapan terima kasih, musyawarah.
3. **Terbuka**: lingkaran *Kerabat-n/Terverifikasi/Publik* (wajib verifikasi), laporan & moderasi, poin.
4. **Rekber**: escrow iPaymu opsional untuk JUAL/SEWA di luar keluarga, fee kecil, laporan keuangan.

## 9. Keputusan yang perlu dikonfirmasi

1. Setuju **uang tidak ditransaksikan** di Market (hanya catatan pribadi + donasi diteruskan ke lembaga)?
2. Lingkaran default: *Keluarga besar* atau *Kerabat ≤ 3 langkah*?
3. Fee rekber di tahap 4: berapa persen, dan apakah gratis untuk transaksi dalam keluarga?
4. Siapa **penengah keluarga** default: steward pohon, atau ditunjuk saat kesepakatan dibuat?
