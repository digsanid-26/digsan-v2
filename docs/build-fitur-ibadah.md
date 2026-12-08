# Build Fitur — Ibadah (Muhasabah Pribadi)

> Status: **rancangan** · Tasklist: `docs/tasklist-penambahan.md` → *Fitur Ibadah* (IB-xx)
> Terkait: relasi orang tua–anak/wali di graf silsilah (`Parentage`, guardian early-access), notifikasi/FCM, `build-fitur-mobile-app.md` (pengingat lokal & mode luring).

## 1. Ringkasan dan ruh fitur

Fitur Ibadah adalah alat **kejujuran pada diri sendiri** (*muhasabah*). Anggota mencatat ibadah dan amalnya, juga kekurangannya, lalu melihat komitmennya tumbuh dari waktu ke waktu. Fokusnya adalah **penghargaan atas konsistensi**, bukan perbandingan dengan orang lain.

Empat pagar yang menjaga ruh ini:

1. **Privat mutlak.** Data hanya untuk pemiliknya. Tidak ada papan peringkat, tidak dibagikan ke keluarga, tidak tampil di profil, tidak dipakai iklan atau analitik bisnis. Ini juga menghindarkan pengguna dari riya'.
2. **Angka ibadah terpisah dari poin gamifikasi umum.** Angka ibadah **tidak bisa ditukar hadiah** dan tidak menambah poin aktivitas/pengabdian/produktivitas. Mengkomersialkan ibadah bertentangan dengan tujuannya. Yang boleh hanya *lencana konsistensi* pribadi (mis. "30 hari Subuh tepat waktu"), dan itu pun privat kecuali pemiliknya memilih menampilkan lencana saja, tanpa angka.
3. **Angka hanyalah alat bantu disiplin.** Di setiap layar ada penegasan yang santun: *"Nilai di sini adalah penanda pribadi untuk membantu Anda istiqamah, bukan ukuran pahala yang sesungguhnya. Hanya Tuhan yang Maha Mengetahui."*
4. **Bobot bawaan disusun bersama tokoh agama.** Tim pengembang tidak menetapkan "nilai pahala". Setiap agama punya **dewan peninjau** (penasihat dari tiap agama) yang menyetujui daftar ibadah bawaan dan bobot relatifnya sebelum dirilis.

## 2. Model angka: total, penambah, pengurang

Sesuai permintaan, gamifikasi ibadah punya tiga angka:

| Angka | Arti | Sumber |
|---|---|---|
| **Penambah (pahala)** | jumlah nilai amal/ibadah yang dicatat | catatan amal positif |
| **Pengurang (dosa)** | jumlah nilai kekurangan yang diakui sendiri | catatan muhasabah negatif |
| **Angka ibadah (total)** | penambah − pengurang, per periode (hari/minggu/bulan/tahun) | dihitung |

Saran agar fitur pengurang tetap sehat dan tidak menjadi beban:

- **Opsional**: pengurang bisa dimatikan sepenuhnya di pengaturan. Sebagian pengguna hanya ingin mencatat yang positif.
- **Ada jalan kembali**: tersedia tindakan *taubat/istighfar/pengakuan dosa/prayascitta* (sesuai agama) yang dicatat sebagai amal penambah. Pesannya adalah harapan, bukan hukuman.
- **Tidak ada notifikasi tentang dosa.** Pengingat hanya untuk jadwal ibadah.
- **Grafik mengutamakan tren dan konsistensi** (kalender rantai/streak), bukan angka minus besar yang membuat putus asa.

## 3. Ragam agama (default)

Mencakup enam agama yang diakui negara ditambah **Penghayat Kepercayaan** (Putusan MK 97/PUU-XIV/2016). Pengguna memilih agamanya sendiri, dan pilihan ini **terpisah** dari data agama di profil (tidak saling membaca).

| Agama | Contoh ibadah bawaan (draf, menunggu peninjau) | Jadwal & pengingat |
|---|---|---|
| Islam | salat fardu 5 waktu (+ tepat waktu, + berjamaah), salat sunah, tilawah (halaman/juz), dzikir, puasa wajib/sunah, sedekah, zakat, kajian | **Waktu salat dihitung lokal** dari koordinat (metode Kemenag RI), imsak/berbuka saat Ramadan |
| Kristen Protestan | doa pagi/malam, saat teduh/baca Alkitab, ibadah Minggu, persekutuan doa, pelayanan, persembahan | Minggu, jadwal persekutuan |
| Katolik | doa harian, Rosario, Misa Minggu/harian, pengakuan dosa, adorasi, amal kasih | Minggu & hari raya wajib (kalender liturgi) |
| Hindu | Tri Sandhya (3×), sembahyang di pura, canang/banten, yoga/meditasi, punia | Tri Sandhya 06.00/12.00/18.00, Purnama/Tilem, Galungan/Kuningan |
| Buddha | puja bakti, meditasi, membaca paritta/sutra, dana, sila (Uposatha) | hari Uposatha (kalender lunar), Waisak |
| Khonghucu | sembahyang kepada Tian & leluhur, membaca Si Shu, kebaktian di litang | Ce It & Cap Go (tgl 1 & 15 lunar) |
| Penghayat Kepercayaan | daftar disusun bersama organisasi penghayat; default kosong + ibadah kustom | kustom |

Setiap pengguna bisa **menambah ibadah kustom**, mengatur bobot pribadinya, dan menyembunyikan butir bawaan. Bobot bawaan hanya titik awal.

## 4. Jadwal dan pengingat

- **Pembuat jadwal**: berulang (harian/mingguan/kalender lunar/hari tertentu), jam tetap atau mengikuti waktu salat, durasi, dan target (mis. 2 halaman tilawah/hari).
- **Pengingat** berjalan lewat **notifikasi lokal di perangkat** (bekerja luring, tepat waktu, dan tidak membocorkan jadwal ibadah ke server push). Web memakai notifikasi browser.
- Waktu salat dan kalender lunar **dihitung di perangkat** (pustaka perhitungan astronomis), tanpa panggilan API eksternal.
- Mode senyap otomatis: pengingat tidak berbunyi pada jam tidur yang diatur pengguna, kecuali untuk ibadah yang ditandai penting.

## 5. Verifikasi (opsional, untuk menambah keyakinan diri)

Verifikasi tidak mengubah nilai sebuah ibadah. Verifikasi hanya memberi **tanda tervalidasi** pada catatan, dan semua jalurnya **opt-in**.

### 5.1 Jalur orang tua → anak

- Berlaku untuk anak di bawah 18 tahun yang terhubung lewat `Parentage` atau wali (guardian early-access) di graf silsilah.
- Orang tua dapat **mengatur jadwal ibadah anak**, menerima ringkasan, dan **memverifikasi** catatan anak ("benar, anak salat Magrib berjamaah di rumah").
- Privasi anak tetap dijaga: orang tua melihat **ibadah**, bukan catatan pengurang (dosa) anak. Catatan pengurang tetap milik anak sendiri.
- Saat anak berusia 18 tahun, akses orang tua **berakhir otomatis** dan data sepenuhnya menjadi milik anak.

### 5.2 Jalur takmir / pengelola tempat ibadah

- Entitas **Tempat Ibadah** (masjid, musala, gereja, pura, vihara, klenteng/litang, sanggar) dengan **pengelola terverifikasi**: diajukan pengurus, dibuktikan dengan surat keterangan atau lewat verifikasi admin.
- Pengelola membuat **Acara Keagamaan** (salat berjamaah, kebaktian, misa, pengajian, puja bakti, persembahyangan) yang memiliki **QR check-in** dinamis. Token berganti tiap 30 detik di layar pengelola agar tidak bisa difoto lalu dibagikan.
- Jamaah memindai QR → catatan otomatis bertanda *terverifikasi pengelola*. Geofence radius opsional menjadi pengaman tambahan.
- Yang diterima pengelola **hanya jumlah hadir** (agregat). Nama jamaah tampil ke pengelola **hanya bila** jamaah mengizinkan per acara (mis. untuk absensi TPA anak).

## 6. Keamanan data

- Catatan ibadah dan muhasabah **dienkripsi di tingkat kolom** dengan kunci per pengguna yang tidak pernah ada di log. Admin/DBA tidak bisa membaca isinya lewat panel atau kueri biasa.
- **Mode hanya-perangkat** (mobile): seluruh data ibadah disimpan lokal dan tidak dikirim ke server. Fitur verifikasi dan sinkron antarperangkat nonaktif dalam mode ini. Pilihan ini cocok bagi yang paling menjaga privasi.
- **Hapus total** kapan saja (bukan *soft delete*), plus ekspor data pribadi (UU PDP).
- Modul `ibadah` **tidak diekspos** ke analitik, Peta Peluang (Permodalan), maupun penargetan iklan. Larangan ini ditulis di kode (daftar modul terlarang) dan di kebijakan privasi.
- Halaman/layar Ibadah adalah **zona bebas iklan** (lihat `build-fitur-spot-iklan.md`).

## 7. Rancangan teknis (ringkas)

Modul baru `apps/api/src/modules/ibadah/`, terpisah dari `gamification` (tidak memakai tabel `Point`):

```
Religion            key(ISLAM|PROTESTAN|KATOLIK|HINDU|BUDDHA|KHONGHUCU|PENGHAYAT), name
WorshipTemplate     religionKey, key, name, kind(PLUS|MINUS|REPENT), defaultWeight, unit?,
                    scheduleHint(Json), approvedByBoardAt?, version
UserWorshipSettings userId, religionKey, minusEnabled, timezone, lat/lng (dibulatkan), quietHours,
                    deviceOnly(bool)
UserWorshipItem     userId, templateKey? | custom name, kind, weight, hidden, target?
WorshipSchedule     userId, itemId, rule(Json: RRULE/waktu-salat/lunar), reminder(bool)
WorshipLog          userId, itemId, at, quantity, weight(snapshot), note(enkripsi),
                    verifiedBy?(PARENT|PLACE), verifierRef?          ← semua kolom isi terenkripsi
PlaceOfWorship      id, religionKey, name, address, lat/lng, status
PlaceManager        placeId, userId, status, verifiedById
WorshipEvent        placeId, title, startsAt, endsAt, kind, qrSecret, geofenceM?
WorshipCheckin      eventId, userId, at, shareNameWithManager(bool)
ParentVerification  logId, parentUserId, at
```

- Aturan murni `ibadah-score.util.ts` (total/penambah/pengurang per periode, streak, lencana konsistensi) dan `ibadah-access.util.ts` (siapa boleh melihat/memverifikasi apa: anak < 18 + relasi orang tua/wali, pengelola hanya agregat). Keduanya teruji unit.
- Perhitungan waktu salat dan kalender lunar ditulis sebagai fungsi murni di **Dart** (mobile, luring) dan TypeScript (web), dengan golden test yang sama di kedua sisi (pola `graphLayout` web ↔ Dart).

## 8. Tahapan yang disarankan

1. **Inti pribadi**: pilih agama, butir bawaan (draf) + kustom, catat, tiga angka, kalender streak, enkripsi, hapus total. *Rilis tertutup ke penguji per agama.*
2. **Jadwal & pengingat**: pembuat jadwal, waktu salat, kalender lunar, notifikasi lokal mobile + browser.
3. **Peninjauan agama**: dewan peninjau menyetujui template v1 per agama, dan bobot bawaan dikunci versi.
4. **Verifikasi orang tua**: jadwal anak, verifikasi, ringkasan, akses berakhir di usia 18.
5. **Tempat ibadah**: registrasi + pengelola, acara, QR check-in dinamis, agregat kehadiran.
6. **Mode hanya-perangkat** dan ekspor data.

## 9. Keputusan yang perlu dikonfirmasi

1. Setuju angka ibadah **tidak dapat ditukar hadiah** dan terpisah dari poin gamifikasi umum?
2. Fitur pengurang (dosa): aktif secara default, atau mati secara default dan diaktifkan sendiri?
3. Siapa penasihat/dewan peninjau untuk tiap agama (lembaga atau tokoh)?
4. Pengelola tempat ibadah diverifikasi lewat surat keterangan pengurus, atau cukup verifikasi admin manual di tahap awal?
5. Mode hanya-perangkat: disediakan sejak tahap 1 atau menyusul?
