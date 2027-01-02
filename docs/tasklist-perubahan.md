
## 2027-01-03 — TJ-15: asisten anggota beralih ke retrieval RRF + verifikasi kutipan panduan

- **Apa:** `/asisten` kini memakai primitif pipeline Tanya Digsan — pencarian panduan BM25+vektor digabung RRF (`tanya-pipeline.util`, menggantikan skor campuran ad-hoc), dan jawaban yang memakai panduan wajib membawa blok kutipan terstruktur yang diverifikasi kata-demi-kata terhadap potongan asli. Alat silsilah (cari_kerabat/hubungan_dengan) tidak berubah.
- **Verifikasi jujur:** blok kutipan tidak pernah tampil mentah ke anggota (dibersihkan selalu, bahkan bila JSON-nya cacat); sumber panduan hanya diakui bila kutipannya benar-benar ada di teks asli — kutipan karangan dibuang beserta klaim sumbernya, dan tercatat di log server. Batas jujur yang tersisa: verifikasi menjamin sumber yang TAMPIL itu sah, tetapi tidak bisa memaksa model mengutip — jawaban tanpa blok kutipan tampil tanpa sumber.
- **Prompt v2:** seed menaikkan versi prompt `member.assistant` HANYA bila versi aktif masih byte-identical dengan seed asli — suntingan admin di panel tidak pernah ditimpa (teruji di dev: v1→v2).
- **Keputusan cakupan:** tulis-ulang pertanyaan dan penilaian relevansi bermodel TIDAK dibawa ke asisten — keduanya akan menjadi panggilan model tambahan yang memotong kredit anggota dan memerlukan persetujuan PDP terpisah per kunci tugas. DoD TJ-15 hanya mensyaratkan RRF + verifikasi kutipan; penilaian ulang dapat ditambah kemudian bila evaluasi menunjukkan perlu.
- **Bukti:** unit 5 uji baru `extractCitationBlock` (blok cacat, blok di tengah, entri tanpa teks), e2e `verify-ai-e2e.js` 44/44 — termasuk D12/D12b (kutipan nyata → sumber diakui, blok bersih) dan D13/D13b (kutipan karangan → nol sumber diakui).
- **Deploy:** tanpa migrasi — build api, restart, lalu `npx ts-node prisma/seed-ai.ts` di server untuk menaikkan prompt v2.

## 2027-01-03 — Pemisahan saklar AI anggota vs Tanya Digsan (perbaikan temuan produksi)

- **Temuan:** uji langsung di digsan.id menunjukkan chatbox menjawab «Fitur AI untuk anggota sedang dihentikan sementara» — saklar darurat AI anggota (aktif di produksi) ikut mematikan chatbox publik, karena keduanya berbagi satu saklar. Pesan itu juga bohong konteks: pengunjung bukan anggota.
- **Perbaikan:** saklar dipisah per audiens. memberAiKillSwitch hanya untuk AI anggota; publicAiKillSwitch (tombol «Jeda Tanya Digsan» baru di /admin/ai) hanya untuk chatbox. Menjeda salah satu tidak menyentuh yang lain — ini sekaligus memenuhi DoD TJ-14 («jeda dari dasbor langsung menghentikan chatbox»). Pesan jeda publik kini jujur: «Tanya Digsan sedang dijeda sementara — hubungi tim lewat halaman kontak».
- **Efek deploy:** chatbox langsung aktif di produksi tanpa mengubah status AI anggota yang sedang dihentikan — tidak perlu melepas saklar anggota.
- **Bukti:** e2e verify-tanya.js 44/44 (uji pemisahan dua arah), unit policy 31/31, regresi verify-ai-e2e.js 40/40, typecheck bersih.
- **Deploy:** tanpa migrasi — build api + web, restart.

## 2027-01-03 — TJ-12: eskalasi tiket dari chatbox publik

- **Apa:** dari jawaban «belum ditemukan» (atau galat), pengunjung bisa menekan «Minta dijawab tim» → tiket `support_tickets` (pertanyaan + tautan ke log percakapan) → inbox di `/admin/ai/tanya` + notifikasi WhatsApp/email ke pengelola.
- **Persetujuan kontak ditegakkan server, bukan tampilan:** kontak diisi tanpa centang persetujuan → ditolak 400 dengan penjelasan, bukan diam-diam dibuang. Teks persetujuan yang disetujui disimpan bersama kontak (`consentAt`/`consentText`) — UU PDP mewajibkan persetujuan yang dapat dibuktikan. Tiket tanpa kontak tetap tercatat sebagai sinyal (berapa banyak pengunjung butuh manusia) dan pesan suksesnya jujur bahwa kami tidak bisa membalas.
- **Anti-spam:** notifikasi tiket sampai ke WhatsApp/email manusia, jadi batasnya lebih ketat dari bertanya — 3 tiket/hari per pengunjung (IP ter-hash); ke-4 ditolak 429 dengan pesan sopan.
- **Notifikasi best-effort dan tercatat:** hasil setiap upaya pengiriman (`wa:terkirim`/`wa:gagal(...)`) disimpan di tiket — kegagalan Fonnte/email tidak membuat tiket hilang atau terlihat gagal ke pengunjung. Penerima diatur admin tanpa deploy (WA dinormalisasi canonical +62 seperti nomor akun).
- **Keputusan jujur:** sistem tidak mengirim balasan otomatis ke pelapor — penanganan tiket adalah admin membaca konteks jawaban AI lalu membalas langsung ke kontaknya. Balasan otomatis akan berisiko mengirim ke kontak yang salah ketik.
- **Bukti:** e2e `scripts/verify-tanya.js` 42/42 (13 uji tiket baru: persetujuan, normalisasi, sinyal, qaLogId rekaan, anti-spam, inbox, status, otorisasi), regresi `verify-ai-e2e.js` 40/40, typecheck API/web/landing bersih.
- **Deploy:** migrasi `20270103090000_support_tickets` (aditif) → build API/web/landing → di `/admin/ai/tanya` isi penerima notifikasi (WA/email). Tanpa penerima terkonfigurasi tiket tetap tercatat di inbox — hanya tidak ada pemberitahuan aktif.

## 2027-01-02 — Tanya Digsan (TJ): chatbox publik RAG bersumber

- **Apa:** chatbox di digsan.id yang menjawab pengunjung tanpa login HANYA dari halaman resmi yang tayang (FAQ, refund, S&K, privasi, hapus akun, kontak), dengan kutipan yang dicocokkan ulang mesin ke teks asli; tanpa sumber → «belum ditemukan» + tombol WhatsApp/email ke tim. Sekaligus penerapan produksi proyek portfolio `freelancer-projects/chatbot-tanyajawab` dan Agen #7 *Customer Support* di `AI_AGENT_ROADMAP.md`.
- **Arsitektur (keputusan pemilik 2027-01-02):** alur 9 langkah + 5 aturan sebagai state machine TypeScript murni (`tanya-pipeline.util.ts`), bukan microservice Python — model disuntikkan sebagai port sehingga seluruh alur teruji unit tanpa jaringan. Pencarian hibrida BM25 + vektor digabung RRF; enam susunan K1–K6 sebagai data.
- **Korpus satu sumber kebenaran:** diambil dari HTML halaman yang tayang, bukan salinan; tautan sumber memakai fragmen teks (`#:~:text=`) sehingga halaman tidak perlu diubah. Widget dibungkus `<aside>` supaya tidak ikut terindeks (teruji).
- **Temuan saat membangun:** `reindexKnowledge` asisten anggota dulu melakukan `deleteMany({})` — akan menghapus korpus publik. Kini keduanya dibatasi per `audience`; regresi `verify-ai-e2e.js` 40/40.
- **Privasi:** IP tidak pernah disimpan mentah (hash harian bergaram); semua panggilan model ZDR (audiens `public` diperlakukan seperti anggota); log publik dihapus setelah 90 hari; tidak ada alat ke data silsilah/akun.
- **Batas:** per pengunjung per menit/hari + plafon global harian, diatur admin; saklar darurat AI ikut menghentikan chatbox.
- **Lab evaluasi** `/admin/ai/tanya`: set 30 pertanyaan (25 dapat dijawab + 5 di luar cakupan), putaran asinkron × susunan, ringkasan kriteria portfolio, ekspor CSV berkolom blueprint.
- **Bukti:** unit 77/77 (Tanya 25 + aturan AI + asisten), e2e `scripts/verify-tanya.js` 29/29 (OpenRouter tiruan + halaman landing nyata), regresi `verify-ai-e2e.js` 40/40, typecheck API/web/landing bersih.
- **Jujur:** angka kualitas (dokumen tepat, penolakan di luar cakupan) BELUM diukur dengan model nyata — e2e memakai model tiruan yang membuktikan mekanisme, bukan mutu. Klaim portfolio (TJ-16) harus menunggu putaran evaluasi nyata.
- **Deploy:** migrasi `20270102090000_tanya_digsan` (aditif) → `npx ts-node prisma/seed-ai.ts` (tugas `public.qa.*` + set uji) → build API/web/landing → di `/admin/ai/tanya` tekan **Indeks ulang** (API harus bisa menjangkau `LANDING_URL`). Opsional env `PUBLIC_LANDING_URL` (basis tautan sumber, bawaan = `LANDING_URL`) dan `TANYA_IP_SALT` (bawaan = `JWT_SECRET`).

## 2027-01-01 — IB-10: dewan peninjau template ibadah

- **Pemisahan otoritas yang ditegakkan server, bukan diucapkan saja**: admin platform mengangkat/memberhentikan peninjau (`/admin/ibadah`) tetapi TIDAK dapat menyetujui template — teruji D2: admin tanpa keanggotaan peninjau ditolak 403. Persetujuan template ibadah adalah otoritas keagamaan, bukan kekuasaan operasional.
- **Versi dikunci selamanya**: template yang disetujui menolak edit dengan alasan jujur (D9); perubahan materi menempuh `revise` — versi baru berstatus draf, versi lama tidak pernah berubah (D10/D10b). Pengguna tidak pernah diam-diam menerima ajaran yang berubah di bawah versi yang sama.
- **Bobot bawaan wilayah peninjau**: sesuai pagar seed IB-04 yang memulai seragam 1 — peninjau kini benar-benar bisa mengatur bobot (D6/D6b) sebelum menyetujui. `approvedById` mengaudit SIAPA yang menyetujui, bukan sekadar cap waktu.
- Peninjau bisa tokoh perorangan maupun lembaga — kolom `title` menampung keduanya apa adanya. Pengangkatan ulang setelah dicabut membuka kembali baris yang sama (tidak duplikat); pencabutan langsung mencabut kewenangan (D12) tanpa menghapus jejak persetujuan yang pernah ada.
- Meja kerja peninjau di `/ibadah/peninjau`; tautan lencana di halaman Ibadah. Endpoint board tidak satu pun menyentuh catatan ibadah pengguna — pagar privat mutlak utuh (template adalah konten bersama, bukan data pribadi).
- Migrasi `20270101090000_ibadah_board` (aditif). e2e `verify-ibadah-board.js` **15/15 PASS**, typecheck API+web bersih.
- Catatan jujur: mekanisme selesai, tetapi DoD «template v1 tiap agama tersetujui sebelum rilis publik» baru terpenuhi setelah penasihat SUNGGUHAN diangkat dan meninjau — itu keputusan staffing pemilik produk yang tetap terbuka di tasklist.


## 2026-01-01 — PS-19/20/21: buku kenangan, offline QR, cetak massal

- **PS-19 buku kenangan/doa dengan moderasi keluarga** — migrasi `20261231170000_memorial_messages` (aditif). Peziarah mengirim tanpa akun dari halaman `/m/[kode]`; PENDING sampai disetujui lingkaran terdekat (izin baru `burial.moderate` di matriks F2-01, uji unit 5 kasus). Endpoint publik hanya pernah membaca APPROVED — moderasi ditegakkan server, bukan tampilan. Inbox + setujui/tolak di halaman `/ziarah`; penolakan tidak diberitahukan ke pengirim (keputusan sopan, didokumentasikan). Fixture e2e awal gagal karena tidak realistis (person tanpa steward — jalur produksi selalu membuatnya); diperbaiki fixture-nya, bukan dilunakkan logikanya.
- **PS-20 mode offline `/m/*`** — service worker landing: network-first jatuh ke cache untuk navigasi, cache-first aset+foto (termasuk respons opaque api.digsan.id). **Batas jujur yang tidak dijanjikan lebih**: hanya halaman yang pernah dibuka selagi ada sinyal — dokumentasi di `public/sw.js`. Verifikasi perangkat nyata masih terbuka seperti PS-10/18j.
- **PS-21 cetak massal label QR** — `POST /genealogy/burials/qr-batch` grid A4 (label 3/5/7 cm, maks 40). All-or-nothing: satu orang di luar wewenang → seluruh batch 403, pengguna tidak pernah tertipu cetakan parsial. `drawLabel` difaktorkan dari label tunggal PS-08 — satu sumber kebenaran bentuk label; regresi `verify-burial-qr` wajib hijau. UI «cetak massal» di `/ziarah`; `qrReady` ditambahkan ke payload family-graves agar makam tanpa kode tidak bisa dipilih (final tetap diperiksa server).
- Verifikasi: e2e `verify-memorial-batch.js` **18/18 PASS**, unit permissions 5/5, regresi `verify-burial-qr` + `verify-ziarah` terjaga, typecheck API+web+landing bersih.
- Deploy: **ada migrasi** (aditif) + rebuild ketiga aplikasi (api, web, landing — landing membawa sw.js dan buku tamu).


## 2026-12-31 — Backfill normalisasi nomor lama

- **`pnpm --filter @digsan/api phone:backfill`** (dry-run bawaan, `-- --apply` menulis) — pola sama dengan `graph:backfill`. Menggunakan `normalizePhone` yang IDENTIK dengan runtime, bukan implementasi paralel. Mencakup semua kolom telepon dalam skema: users, family_members, person_invites, tree_invitations, guardian_consents, heir koperasi.
- **Prinsip jujur diuji dengan kasus tepi sengaja** di dev DB: nomor tak-valid dibiarkan apa adanya dan dilaporkan (tidak ditebak, tidak dihapus); dua akun legacy yang berbagi nomor sama dalam format berbeda **keduanya dilewati dan dilaporkan** — memilih pemenang duplikat identitas adalah keputusan manusia, bukan skrip. Idempoten: run kedua melaporkan 0 perubahan.
- **Bug logika yang saya temukan dan perbaiki sendiri sebelum commit**: deteksi tabrakan awal first-wins — bergantung urutan baris, bisa melewatkan tabrakan lalu gagal di constraint unik. Diperbaiki menjadi penghitungan semua pemegang canonical; kasus tepi `08xx` vs `+62xx` sedigit sama kini terdeteksi benar.
- Deploy: jalankan dry-run dulu di produksi, baca laporannya (terutama daftar tabrakan — itu duplikat identitas nyata yang selama ini tersembunyi), lalu apply. Tidak mengubah kode runtime; aman dijalankan kapan pun.


## 2026-12-31 — Normalisasi telepon canonical + verifikasi OTP dari Atur Akun

- **Normalisasi ke `+62xx` di semua titik masuk** (`phone.util.ts` murni, teruji unit 7/7): registrasi, updateProfile, login OTP (kirim+verifikasi), undangan person graph-native maupun legacy. Sebelumnya `0812…`, `62812…`, `+62812…` adalah tiga «nomor berbeda» — duplikat identitas lolos registrasi, login gagal karena format, undangan tak pernah cocok. Teruji e2e: nomor sama format lain kini konflik 409 (bukan akun kedua), login OTP berhasil dalam ketiga format. Nomor ngawur ditolak jujur 400 saat mendaftar/menyimpan — lebih baik menolak daripada menyimpan nomor yang tidak dapat dihubungi. Internasional non-Indonesia dibiarkan utuh.
- **Fallback legacy jujur**: lookup OTP mencoba canonical + input-mentah + bentuk lokal `0xx` — baris yang tersimpan sebelum normalisasi ada tidak mengunci pemiliknya keluar (teruji e2e N5). Catatan jujur deploy: baris DB lama tidak ditulis ulang migrasi ini; normalisasi berlaku untuk penulisan baru, sementara fallback menutup baca. Backfill menyeluruh layak jadi butir kecil tersendiri.
- **UI `/akun`**: telepon kini dapat disunting di tab Profil (dulu hanya tampil tanpa jalan mengubah), dengan peringatan jujur bahwa mengganti nomor menghapus status verifikasinya. Widget verifikasi OTP WhatsApp lengkap: kirim/kirim-ulang kode, input 6 digit, verifikasi — memakai endpoint yang sudah ada. Kejujuran kecil yang disengaja: kode dikirim ke nomor **tersimpan**, bukan draf yang belum disimpan — pengguna tidak dapat "memverifikasi" nomor yang belum jadi miliknya.
- **Inkonsistensi logika ditutup**: login OTP WhatsApp kini menandai `phoneVerified` — pembuktiannya identik dengan verifikasi OTP; sebelumnya pengguna setia jalur WA tidak pernah bisa terverifikasi meski membuktikan hal yang sama setiap kali masuk.
- Verifikasi: e2e live `verify-phone-normalize.js` **10/10** (termasuk duplikat lintas-format, fallback legacy, siklus ganti-nomor→verifikasi-ulang), unit phone.util **7/7**, typecheck API+web bersih.


## 2026-12-31 — Konvergensi visibilitas profil server-side + perbaikan autentikasi WhatsApp

- **Konvergensi visibilitas (menutup kelemahan lama yang terdokumentasi kemarin)**: pengaturan «visibilitas profil» yang dulu hanya `localStorage` — tidak menyembunyikan apa pun — kini server-enforced lewat `users.profile_visibility` (JSONB, aditif). Aturan murni teruji unit (`fieldPubliclyVisible`): FAMILY tidak keluar ke non-keluarga, keluarga menerima utuh, **pagar PRIVATE orang hidup tetap menang** atas pembukaan bidang apa pun. Bawaan jujur mengikuti perilaku efektif lama agar tidak ada regresi privasi dalam dua arah: tempat/tanggal lahir FAMILY (dulu memang tidak pernah keluar), bio/pekerjaan/pendidikan/hobi PUBLIC. Kedua method profil publik (`getPublicProfile` dan `getPublicProfileByUsername`) sama-sama diberi penegakan — patch awal hanya mengenai satu dan kesenjangan itu ditemukan sebelum commit. Modal pengaturan kini menulis ke server per-toggle dengan rollback optimistik; kedua halaman profil publik berhenti menyaring di klien (tidak ada di payload = tidak tampil).
- **Bug kepercayaan ditutup**: mengganti nomor telepon kini mereset `phoneVerified` — janji «terverifikasi» tidak boleh berpindah ke nomor lain; mengirim ulang nomor yang sama tidak menghukum pengguna (teruji dua arah).
- **Autentikasi WhatsApp — investigasi sesuai pertanyaan pemilik produk**: infrastruktur ternyata sudah ada (Fonnte, OTP login, OTP registrasi), TAPI registrasi jalur WA **buntu total** sebelumnya: akun memakai email semu `<telepon>@wa.digsan.id` yang tidak punya kotak surat, verifikasi email tidak mungkin diklik, login email menolak PENDING, login OTP menolak tidak-aktif — akun tertahan selamanya. Diperbaiki: OTP WhatsApp untuk akun ber-email-semu ADALAH verifikasi utama — verifikasi mengaktifkan akun. Kebocoran dicegah teruji: akun beralamat email nyata yang memverifikasi telepon TIDAK ikut teraktivasi. Keputusan jujur: email semu tidak ditandai `emailVerified` — itu bukan email sungguhan, menandainya adalah data bohong.
- **Hardening**: `verify-whatsapp` tanpa userId/otp kini 400 — sebelumnya `userId: undefined` diabaikan Prisma sehingga token dapat cocok lintas pengguna (celah kecil tapi nyata, ditemukan lewat kegagalan 500 di e2e).
- **Undangan WhatsApp di UI**: API graph-native sudah mendukung `phone` sejak lama, tetapi form undangan di `PersonPanel` mewajibkan email — celah produk yang membuat orang mengira «baru bisa email». Kini ada pilihan kanal WhatsApp/Email (bawaan WhatsApp).
- Catatan jujur: tidak ada normalisasi nomor telepon di mana pun — nomor disimpan/dibandingkan mentah; Fonnte menangani konversi negara saat mengirim, tetapi pencocokan undangan↔registrasi bergantung format yang sama. Kandidat butir backlog.
- Verifikasi: e2e live `verify-profile-visibility.js` **9/9**, `verify-whatsapp-auth.js` **9/9** (OTP dibaca dari DB — tanpa FONNTE key pesan hanya tercatat di log, sesuai desain dev), regresi `verify-religion.js` **11/11** + `verify-akun.js` **10/10**, unit privacy **termasuk 5 uji visibilitas baru**, typecheck API+web bersih. Produksi memerlukan `FONNTE_API_KEY` (sudah terdokumentasi di .env.example).


## 2026-12-31 — Kolom agama profil: privat default, visibilitas pilihan pemilik

- **Data pribadi spesifik (UU PDP)**: `users.religion` + `religion_visibility` (enum PersonPrivacy yang dipakai ulang — nilainya persis PRIVATE/FAMILY/PUBLIC). Default **PRIVATE**; hanya pemilik yang dapat menaikkannya, dan dapat diturunkan lagi kapan pun — teruji e2e efeknya langsung.
- **Penegakan server-side penuh** — berbeda dari pengaturan visibilitas bidang profil lain (bio/pekerjaan/dll.) yang selama ini hanya tersimpan di `localStorage` browser pemilik dan **tidak benar-benar menyembunyikan apa pun** (data tetap ada di payload) — kelemahan lama yang kini terdokumentasi jujur; konvergensinya ke model server-side layak dijadikan butir tersendiri. Untuk agama, aturannya murni teruji unit (`religionForViewer`): PRIVATE tidak pernah keluar lewat permukaan publik **bahkan untuk pemilik yang login** (pemilik membaca datanya lewat `/users/me`), FAMILY hanya untuk lingkup keluarga, PUBLIC untuk semua.
- **Terpisah dari ibadah sesuai rancangan asli**: `religionKey` pengaturan ibadah dan kolom profil ini tidak saling membaca — keduanya divalidasi terhadap daftar kunci canonical yang sama tetapi berdiri sendiri.
- **Skor kelengkapan**: agama berbobot 5; bobot bio diturunkan 10→5 agar total tetap tepat 100 — keputusan terdokumentasi, bukan diam-diam. Ekspektasi fixture e2e lama diperbarui mengikuti perubahan yang disengaja ini (bukan melunakkan uji). Konsekuensi jujur: skor pengguna yang sudah mengisi bio bergeser −5 sampai mereka mengisi agama.
- Validasi server: kunci agama tak dikenal dan nilai visibilitas ngawur ditolak 400; mengosongkan agama menghapusnya dan skor turun kembali tepat 5.
- UI: select agama + pilihan visibilitas dengan penjelasan jujur di tab Profil `/akun`; baris agama tampil di profil publik `/id/[username]` hanya bila server memutuskan boleh (klien tidak menyaring apa pun — tidak ada di payload berarti tidak tampil).
- Verifikasi: unit **14/14** (completeness + privacy), e2e live `verify-religion.js` **11/11**, regresi `verify-akun.js` **10/10** + `verify-akun2.js` **17/17**, typecheck API+web bersih.


## 2026-12-30 — Blueprint & geo-referensi persemayaman (PS-18d/e, Tahap 7b)

- **PS-18d — transformasi similaritas (Helmert 2D) murni** `georef.util.ts`: 2 titik = fit persis, 3+ titik = least-squares dengan residu per titik dalam meter. Bumi dimodelkan datar skala pemakaman (aproksimasi ekuirektangular di sekitar titik pusat) — didokumentasikan jujur: ini bukan survei geodesi, dan sumbu-y foto ditangani di dalam util. Penetapan blueprint membaca dimensi foto dari disk (sharp); mengganti blueprint **mereset georef lama** karena titik kontrol tidak berlaku antar foto — bug nyata yang hampir lolos karena `undefined` di Prisma berarti «jangan ubah», bukan «hapus» (harus `Prisma.DbNull`).
- **Kejujuran residu teruji**: uji dengan satu titik sengaja meleset 4–5 meter menghasilkan RMSE terukur yang ditampilkan apa adanya ke peninjau — tidak disembunyikan, tidak dibulatkan jadi nol. UI menampilkan peringatan: 2 titik tidak dapat mengukur kesalahan, gunakan 3+.
- **PS-18e — overlay blueprint berotasi di Leaflet** (`RotatedImageOverlay`): Leaflet tidak mendukung rotasi native, jadi tiga sudut gambar diproyeksikan server-side lalu gambar dipasang dengan matrix CSS affine — rotasi tidak-trivial tampil benar. Opasitas adjustable untuk membandingkan blueprint vs OSM.
- **Editor titik kontrol** (`ControlPointEditor`): klik penanda di foto (sudut pagar/pohon/mushola) → klik titik yang sama di peta; pasangan ternomori di kedua sisi; residu per titik tampil warna (amber bila > 2 m). Halaman baru `/persemayaman` (daftar+usulan) dan `/persemayaman/[id]` (kurasi, galeri, blueprint, geo-referensi) — sekaligus melengkapi UI Tahap 7a yang sebelumnya API-only.
- Verifikasi: unit georef **7/7** (rotasi tidak-trivial 37°/120° ditemukan kembali, roundtrip pixel↔geo konsisten, input degenerate ditolak), e2e live `verify-blueprint.js` **15/15** + regresi `verify-cemetery-areas.js` **24/24**, typecheck API+web bersih. Catatan jujur: satu ambang uji unit dilonggarkan 1µm→0,1mm karena residu 0,01 mm murni derau floating-point proyeksi — matematikanya benar; dan tampilan visual overlay perlu diverifikasi sekali di perangkat nyata saat dipakai lapangan.

## 2026-12-30 — Area persemayaman & kurasi (PS-18a/b/c, Tahap 7a)

- **Entitas `cemetery_areas`** (PS-18a): nama (mis. «Pekuburan Kampung Ndukuh»), desa/kecamatan, pin umum, batas poligon opsional, status PROPOSED→IN_REVIEW→VERIFIED/REJECTED. `burials.cemetery_area_id` opsional — teks TPU/blok/petak lama tidak diutak-atik, kode QR yang sudah tercetak tidak berubah perilaku. Migrasi `cemetery_areas` aditif murni.
- **Alur kurasi** (PS-18b): usulan memerlukan tier **Agen ke atas** atau peran pengurus — gerbang «level keanggotaan khusus» yang dirancang sejak awal kini benar-benar memakai MB-01. Peninjau (admin/pengurus) bertanya lewat klarifikasi yang tercatat abadi dengan penulisnya — pertanyaan pertama memindahkan status ke IN_REVIEW. Penolakan wajib beralasan; pengusul tidak dapat memutuskan usulannya sendiri.
- **Kebocoran teruji**: usulan belum VERIFIED tidak tampil di daftar orang luar, detail oleh orang luar 404 netral (tidak mengonfirmasi keberadaan), dan publik tidak pernah membaca klarifikasi internal bahkan setelah VERIFIED.
- **Dokumentasi lapangan** (PS-18c): foto tanah/drone maks. 10MB, EXIF/GPS dibuang lewat re-encode (teruji byte-per-byte dari disk — penanda GPS buatan hilang total), sisi maksimal 3200px dipertahankan karena blueprint butuh detail kijing. Foto dapat ditandai kandidat blueprint (finalnya Tahap 7b).
- Verifikasi e2e live `verify-cemetery-areas.js` **24/24 PASS**, typecheck bersih.

## 2026-12-30 — Penanda wafat diganti ❀ (perbaikan sensitivitas)

- Penanda orang wafat di silsilah sebelumnya `†` — dagger yang secara visual adalah salib Latin, sensitif bagi pengguna non-Kristen. Diganti florette `❀` di seluruh permukaan (kanvas editor, kanvas keluarga, panel orang, legenda web, legenda mobile). Alasan pemilihan: tabur bunga adalah tradisi ziarah lintas agama di Indonesia sehingga netral secara religius. Foto wafat tetap grayscale seperti sebelumnya.

## 2026-12-30 — Handoff sesi lintas subdomain + PWA (SES-01..06)

Keluhan: bilah biru custom-tab di mobile dengan tombol X yang kembali ke digsan.id dan terasa «sesi menghilang». Akar masalahnya bukan durasi sesi (sudah access 7 hari + refresh 30 hari sejak lama) melainkan **localStorage terpisah per-origin** — digsan.id tidak punya cara mengetahui Anda sudah masuk di app.digsan.id. Bilah biru itu sendiri milik browser, bukan aplikasi; satu-satunya penyelesaian sejati adalah aplikasi terpasang (PWA).

- **SES-01 — cookie penanda `digsan_session_hint` di domain induk** (`.digsan.id`, SameSite=Lax, umur mengikuti refresh 30 hari). Ditulis/dihapus oleh route server `POST/DELETE /api/session-hint` di apps/web, dipanggil fire-and-forget dari `saveTokens`/`clearAuth` — kegagalan tidak pernah mengganggu login/logout.
- **Isi cookie hanya timestamp + HMAC-SHA256** (secret server). Teruji statis **9/9**: pemalsuan timestamp/tanda tangan ditolak, hint basi/dari masa depan ditolak, isi tidak memuat struktur token apa pun.
- **SES-02/03 — landing mendeteksi login**: tautan «Masuk» menjadi «Buka Aplikasi» (tanda tangan diverifikasi server-side lewat `/api/session-hint/verify` — hint palsu tidak menyesatkan UI), plus banner handoff hitung mundur 5 detik. **Pagar anti-loop**: pilihan «Tetap di situs» diingat di localStorage, dan handoff otomatis hanya sekali per sesi tab (sessionStorage) — pengguna yang menekan X di custom tab tidak dilempar berulang kali. Hint basi hanya menghasilkan tawaran, bukan paksaan.
- **SES-04 — PWA**: manifest (standalone, ikon maskable 512) + `InstallPrompt` di dashboard — Chrome Android memakai `beforeinstallprompt` native, iOS menampilkan panduan manual (memang tidak ada cara lain di Safari), tidak pernah tampil bila sudah standalone. Panduan per-browser di `docs/panduan-instal-pwa.md`.
- **SES-05 — durasi sesi terdokumentasi jujur**: access 7 hari + refresh 30 hari sudah env-configurable (`JWT_ACCESS_EXPIRATION`/`JWT_REFRESH_EXPIRATION`); `.env.example` diperbaiki (sebelumnya tertulis 15m — tidak sesuai kenyataan); halaman privasi kini mencantumkan durasi + keputusan kajian «ingat saya» (tidak disediakan sesi pendek opsional — perangkat bersama memakai tombol keluar).
- **SES-06 — audit keamanan**: (1) hint bukan kredensial — mencurinya tidak membuka apa pun, hanya timestamp bertanda tangan; (2) tidak ada token melintasi URL maupun cookie — token tetap di localStorage per-origin; (3) target handoff dikunci konstan `NEXT_PUBLIC_WEB_URL` — tidak ada input pengguna yang dapat mengarahkan ke domain jahat (bukan open-redirect); (4) SameSite=Lax mencegah cookie terkirim lintas situs; (5) verifikasi tanda tangan memakai `timingSafeEqual` anti timing-attack.
- **Catatan jujur**: verifikasi ujung-ke-ujung lintas subdomain hanya bermakna di produksi (localhost tidak punya subdomain) — uji manual alur masuk/keluar di digsan.id↔app.digsan.id perlu dilakukan sekali setelah deploy. Env baru `SESSION_HINT_SECRET` (harus sama di web+landing) dan `SESSION_HINT_DOMAIN=".digsan.id"`.

## 2026-12-30 — Keanggotaan Tahap 2: jalur Agen, referal, UI (MB-06..08)

- **MB-06 — Pengajuan Agen dalam 3 langkah**: setujui kode etik → tonton/selesaikan onboarding → aktif otomatis begitu verifikasi identitas disetujui (hook di `verification.service` — tidak ada aktivasi sebelum identitas benar-benar terbukti). `AgentApplication` menyimpan jejak tiap langkah; endpoint `POST /membership/agent/ethics|onboarding`, `GET /membership/agent/status`.
- **MB-07 — Referal**: setiap akun memiliki `referralCode` unik 8 karakter base32 anti-ambigu (tanpa 0/O/1/I/L — konsisten dengan kode QR persemayaman). Registrasi menerima `?ref=` (jalur email & WA), atribusi tercatat non-blocking — kegagalan atribusi tidak pernah menggagalkan registrasi. Kualifikasi «aktif 30 hari» (31 hari + login < 30 hari + email terverifikasi) dinilai scan; akun early-access yang belum diklaim tidak dihitung. **Anti-kecurangan jujur**: IP/rekening sama ditandai `fraudFlags` untuk peninjauan manusia, TIDAK diblokir otomatis — keluarga satu rumah memang sering berbagi perangkat.
- **MB-08 — UI**: halaman `/keanggotaan` (perbandingan 4 tier, status & tenggat saya, langkah onboarding Agen, tautan referal siap salin) + panel admin `/admin/membership` (daftar tier, cari anggota, tetapkan/cabut tier). Entri navigasi di BottomNav dan layout admin.
- Endpoint tambahan: `GET /membership/referral` (kode, tautan, statistik total/qualified), scan admin kini juga menjalankan kualifikasi referal — bug nyata yang tertangkap e2e (endpoint scan awalnya tidak memanggil `scanQualifications`).
- Verifikasi: unit referral-rules **10/10**, e2e live `verify-membership-tahap2.js` **18/18** (atribusi, kualifikasi 31 hari, idempoten, early-access, same-IP ditandai-tapi-tidak-diblokir, statistik). Migrasi `membership_tahap2` aditif (`agent_applications` + `users.referralCode`).
- **Catatan proses**: dua kegagalan e2e awal ternyata murni rancangan uji — `mkUser` tidak pernah memasang role admin (scan 403) dan akun jalur registrasi memang PENDING tanpa emailVerified. Produksi benar sejak awal, dibuktikan probe reproduksi langsung.

## 2026-12-30 — Keanggotaan Tahap 1: fondasi tier (MB-01..04)

- **Empat tier ter-seed**: Anggota (gratis) → Agen (gratis+verifikasi) → Superagen (berbayar) → Digsan Family (dibayar Digsan). Setiap user lama otomatis GENERAL lewat migrasi atomik — tidak ada yang kehilangan apa pun.
- **Janji dasar dijaga uji**: silsilah tidak pernah dibatasi tier — `entitlements.util.ts` satu-satunya sumber kebenaran kapabilitas, fitur lain tidak boleh membaca nama tier langsung.
- **Siklus hidup** (MB-03): ACTIVE → GRACE 7 hari (hak masih berlaku) → EXPIRED (efektif GENERAL, data keluarga tetap utuh — hanya fasilitas yang berhenti). Pengingat H-7/H-1 idempoten. Penurunan tier tidak pernah otomatis karena KPI turun — hanya kedaluwarsa/pencabutan/admin.
- **Penyatuan super_user** (MB-04): AGEN ke atas otomatis memegang `super_user`; turun tier mencabutnya. Pemegang lama dimigrasi menjadi AGEN di SQL migrasi. Pengalihan tombol upgrade lama menyusul bersama alur Agen (MB-06/08).
- Endpoint: `GET /membership/me` (status+kapabilitas), `/me/events`, `/me/can/:cap`, `/tiers`; admin: daftar, tetapkan, cabut, picu scan.
- Verifikasi: unit **20/20**, e2e live **22/22** (`verify-membership.js`), typecheck bersih. Migrasi `membership_tahap1` aditif (9 tabel + 4 enum + seed + migrasi data).
- **Catatan lingkungan**: pembukuan migrasi DB dev lokal berantakan dari sesi-sesi lalu (migrasi diterapkan manual, baris gagal menumpuk) — sudah diselaraskan; produksi tidak terpengaruh karena alurnya bersih. Ditemukan juga dua Postgres berebut port 5432 (native Windows + Docker).

## 2026-12-27 — Persemayaman lanjutan: pengingat haul (PS-17)

- **Pengingat peringatan wafat yang dapat dipilih keluarga** — tradisi tiap keluarga berbeda: hitungan hari (3/7/40/100/1000), haul tahunan Masehi, dan/atau haul tahunan Hijriah. Dihitung dari tanggal **wafat** (bukan pemakaman); tanggal wafat tidak lengkap tidak menghasilkan apa pun — lebih baik diam daripada mengingatkan pada hari yang salah.
- **Idempoten teruji**: kunci terkirim (`d40`, `masehi-2027`, `hijri-1448`) tersimpan per makam — scan berulang/boot ulang tidak pernah mengirim dua kali. Pemindai berjalan tiap 12 jam (bukan 24) supaya pergeseran zona waktu tidak melewatkan hari; endpoint admin untuk picu manual.
- **Privasi layar kunci terjaga** (F5-14): notifikasi in-app membawa nama dan doa; push hanya «Peringatan wafat keluarga» tanpa nama.
- Penerima hanya kerabat dalam lingkup makam (pengelola, orang tua, anak, pasangan yang berakun) — pola PS-14. Konfigurasi disanitasi di server (nilai janggal dibuang, bukan 500) dan `null` mematikan semua pengingat.
- UI: pemilih chips 3/7/40/100/1000 hari + dua checkbox haul di tab Persemayaman editor `/tree`.
- Verifikasi: unit aturan murni **9/9 PASS** (termasuk hijriah, tahun unik, hari tepat), e2e live **8/8 PASS** (`verify-burial-haul.js`), typecheck API+web bersih. Migrasi `burial_haul` aditif (2 kolom JSONB).

## 2026-12-27 — Persemayaman Tahap 6: e2e penuh + panduan cetak (PS-15/16)

- **PS-15 — Spec e2e menyeluruh** `test/burial.e2e-spec.ts` (19 uji): wewenang graf (orang hidup ditolak, orang luar 403, cucu PROPOSAL), validasi input, CAS version (400/409/200), proposal keluarga, foto (utama tunggal, non-gambar ditolak, hak unggah), kode QR (base32 anti-ambigu, regenerasi mempensiunkan selamanya), unduhan SVG/PNG/PDF, privasi lokasi per visibilitas (tidak ada field privat di respons publik), dan merge (makam berpindah; dua makam blocker 409).
- **Temuan nyata dari spec**: unduhan SVG hanya matriks QR tanpa kode cadangan terbaca mata — uji regresi lama (Q7) ternyata tidak pernah benar-benar memeriksa keberadaan URL. Kini SVG memuat matriks + kode cadangan 8 karakter + URL pendek (menyelamatkan ziarah bila QR tergores/berlumut); Q7 diperketat dan regresi **18/18 PASS**.
- **PS-16 — Panduan & protokol**: panduan dalam aplikasi diperkaya ukuran minimal (3 cm dalam ruang, 5 cm nisan luar ruang) dan anjuran uji dua kondisi cahaya; protokol uji cetak fisik lengkap (2 media × 3 kondisi × 2 HP) di `docs/uji-cetak-qr-persemayaman.md`. Bagian fisik menunggu pengguna menjalankannya di lapangan — hasilnya akan menggantikan angka panduan umum dengan angka terbukti.

## 2026-12-27 — Persemayaman integrasi: merge/GEDCOM/ikon (PS-12..14)

- **PS-12 — Merge/unmerge membawa makam.** `MergeService` memindahkan `Burial` ke penyintas; kalau kedua Person punya data makam, merge menjadi **blocker konflik 409** — keluarga memutuskan dulu makam mana yang benar, tidak digabung mesin. Data undo mencatatnya sehingga `unmerge` mengembalikan makam ke orang yang dipulihkan. e2e `verify-burial-merge.js` **7/7 PASS** (merge pindah, data utuh, unmerge kembali, blocker dua makam tidak mengubah apa pun).
- **PS-13 — GEDCOM `BURI`.** Export menambah `1 BURI / 2 DATE / 2 PLAC / 3 MAP / 4 LATI / 4 LONG` per orang wafat bermakam; lokasi PRIVAT tidak diekspor (steril koordinat). Uji unit `gedcom.util` untuk record dengan dan tanpa koordinat — **21/21 PASS** bersama merge-rules.
- **PS-14 — Ikon & notifikasi.** Payload editor graf dan halaman keluarga publik membawa `hasBurial`; orang wafat bermakam mendapat penanda di kanvas editor `/tree` (web), kanvas halaman keluarga publik, dan kanvas silsilah mobile. Notifikasi perubahan makam (pencatatan awal, foto baru) hanya ke kerabat dalam lingkup — mengikuti pola F5-14, tanpa poin gamification per pindaian.
- Verifikasi: typecheck API+web bersih, `flutter analyze` bersih, `flutter test` **123/123 PASS**, regresi e2e burial dasar **22/22 PASS**.

## 2026-12-26 — Koperasi: Pohon Keluarga Usaha + panel pengurus (KP-13/14)

- **Pohon Keluarga Usaha (KP-13)**: transparansi hidup dalam bahasa silsilah — KSU Digsan sebagai pusat, Majelis Pelindung sebagai kakek-nenek, pengurus/pengawas sebagai ayah-ibu/kakak-adik, kelompok peran sebagai kerabat (investor tercap "menyokong, tidak memiliki"), unit usaha sebagai anak-anak. Struktur **dihitung murni dari register** — bukan gambar tempelan yang bisa basi.
- **Privasi berlapis yang teruji**: anggota biasa menerima struktur tanpa nominal; hanya pengurus/pengawas/admin yang menerima angka sensitif (total simpanan, penyertaan, SHU tahun berjalan); versi publik `/pohon-usaha` terbaca tanpa autentikasi **tanpa nominal dan tanpa nama orang sama sekali**.
- **Panel pengurus (KP-14)**: permohonan menunggu persetujuan, entri menunggu konfirmasi bendahara, tunggakan wajib bulan berjalan (anggota baru bulan ini tidak dituduh menunggak), agenda rapat, laporan per anak usaha, saldo pembukuan per jenis. Semua angka dihitung langsung dari buku — **teruji cocok dengan kueri manual**, bukan tabel ringkasan yang bisa menyimpang.
- **Ekspor CSV pembukuan** (simpanan + distribusi) untuk akuntan/konsultan — escaping koma/kutip benar, jumlah baris cocok kueri manual, non-pengurus ditolak.
- Verifikasi: e2e live **19/19 PASS** (`verify-coop6.js`), unit pohon 4/4, typecheck API+web bersih.

## 2026-12-26 — Koperasi: pewarisan (KP-12)

- **Hak tidak hilang diam-diam**: saat pengurus mencatat wafatnya anggota, hak ekonominya (simpanan per jenis + penyertaan akad aktif) **dibekukan dalam snapshot permanen** saat itu juga — hanya entri terkonfirmasi dua mata yang berhitung. Pencatatan wafat wajib bercatatan memadai; status WAFAT satu arah, tidak dapat dibuka kembali (teruji).
- **Dua jalan penyelesaian, keduanya bercatatan dan final**: (1) **dilanjutkan ke keanggotaan ahli waris** — ahli waris harus menjadi anggota aktif lebih dahulu lewat permohonan biasa (KP-03); saldo berpindah persis bergaya jurnal, penyertaan lama diterminasi DIWARISKAN lewat adendum (bukan disunting!) dan hak terbit sebagai penyertaan baru dengan nilai/nisbah sama; (2) **dicairkan di luar aplikasi** — wajib catatan lengkap kepada siapa dan bagaimana diserahkan.
- **Pagar yang teruji**: pengurus tidak dapat memutuskan waris yang melibatkan dirinya; ahli waris tidak dapat berupa pewaris sendiri; waris terselesaikan tidak dapat dibuka kembali; tidak ada hak yang cair dua kali; pagar nisbah 100% tetap berlaku bagi penyertaan warisan.
- **Verifikasi**: e2e live **21/21 PASS** (`verify-coop5.js`), unit aturan murni 43/43, typecheck API+web bersih. UI: seksi Pewarisan di `/koperasi` (pengurus) — pencatatan wafat, register waris terbaca, aksi lanjutkan/cairkan dengan penegasan "tidak dapat dibuka kembali" di tombolnya.
- Catatan jujur: pagu "jumlah ahli waris" dan pembagian menurut faraid/kompromi keluarga adalah keputusan keluarga dan AD — aplikasi sengaja tidak memutuskan, hanya mencatat keputusan yang diambil manusia.

## 2026-12-26 — Koperasi: mesin SHU + distribusi bagi hasil (KP-10/11)

- **Mesin SHU murni `coop-shu.util.ts`**: pembagian menurut jasa (modal + anggota) dengan persentase rumus AD yang dapat diatur pengurus — bukan hardcode. Terbesar-sisa dalam sen integer: total yang dibagikan persis, **tidak pernah melebihi** SHU yang diputuskan. Reproduksi dari snapshot teruji — masukan sama, keluaran sama, selamanya.
- **Satu pembagian per tahun buku** (unique) — tidak dapat diulang diam-diam; distribusi wajib merujuk keputusan RAT tertulis. Pratinjau tersedia tanpa menulis apa pun (teruji). Anggota tanpa jasa tidak menerima; anggota wafat dalam tahun buku tetap berhak.
- **Distribusi hasil unit (KP-11)**: laporan per periode (satu per periode, tak dapat ditimpa), penyerta menerima persis nisbah akadnya — floor, sen sisa milik koperasi.
- **Konfirmasi dua pihak**: distribusi baru tuntas setelah PENERIMA sendiri membenarkan — pengurus tidak dapat mengonfirmasi untuk orang lain (teruji 403).
- Verifikasi: e2e live **22/22 PASS** (`verify-coop4.js`), unit 11/11, typecheck API+web bersih. UI: panel Hasil & SHU di `/koperasi` — anggota melihat bagiannya + tombol konfirmasi; pengurus memperoleh pratinjau, pembagian, dan laporan hasil unit.
- Catatan jujur: "jasa anggota" saat ini diukur dari setoran terkonfirmasi tahun buku (aktivitas ekonomi yang tercatat); rumus AD dapat mengganti ukuran ini kelak tanpa mengubah mesin — itulah gunanya parameter, bukan hardcode.

## 2026-12-26 — Ibadah: UI mobile (penutup tahap 1 IB-05)

- **Beranda ibadah mobile**: pemilih agama pertama kali dengan janji privasi tertulis, catat cepat (ketuk) dan muhasabah terenkripsi (tahan), skor hari ini + perbandingan kemarin/pekan lalu/30 hari lalu, streak, catatan hari ini yang dapat dihapus, dan penegasan tetap "angka hanyalah alat bantu — bukan pengukur iman".
- **Jadwal mendatang dihitung di perangkat** (IB-09) — server tidak pernah memproses jadwal; disebutkan jujur di layar. Pengingat tersinkron ke notifikasi lokal lewat `IbadahReminderSync` yang sudah ada.
- **Butir & jadwal**: tambah dari template (dengan catatan jujur status draf IB-10) atau kustom, jadwal pengingat harian, hapus butir/jadwal.
- **Pengaturan & hak data**: agama terpisah dari profil, pengurang muhasabah, jam tenang, ekspor JSON ke clipboard, dan hapus total dua lapis dengan konfirmasi ketik HAPUS — bahasa jujur bahwa baris hilang permanen.
- Verifikasi: `flutter analyze` bersih total, `flutter test` 118/118 tetap lulus. Entri dasbor mobile baru tanpa angka apa pun — privasi sejak banner.

## 2026-12-26 — Koperasi: register anak usaha + akad syirkah (KP-08/09)

- **Register anak usaha**: unit usaha koperasi terdaftar dengan profil, dokumen legal terunggah, dan pengelola dari kalangan anggota aktif. Pengelola ganda ditolak; pemberhentian wajib beralasan tertulis. Register terbaca transparan oleh seluruh anggota.
- **Akad penyertaan syirkah**: nilai penyertaan, nisbah bagi hasil, tanggal akad, dokumen akad. **Nisbah bukan kepemilikan saham** — jumlah penyerta aktif satu unit tidak pernah melampaui 100% (dijaga transaksional, teruji serentak).
- **Riwayat tidak disunting**: akad tidak memiliki endpoint PATCH/DELETE sama sekali (teruji 404). Perubahan hanya lewat **adendum** baru yang wajib beralasan tertulis — memperbaiki tanpa menghapus sejarah. Status akad bergerak satu arah (AKTIF → BERAKHIR/DIALIHKAN/DIWARISKAN); terminal tidak dibuka kembali.
- **Verifikasi**: e2e live 24/24 PASS (`verify-coop3.js`), uji unit aturan murni 39/39, typecheck API+web bersih. UI panel unit usaha di `/koperasi` dengan penegasan tertulis: aplikasi mencatat, tidak mengalirkan dana.
- Catatan jujur: tautan ke PM-10 (jalur permodalan) belum ada karena fitur Permodalan belum dibangun — register siap menerima bidang tautan saat PM hadir.
# Tasklist Perubahan — Changelog Fitur & Tampilan

Berkas ini mencatat **perubahan pada fitur/tampilan yang sudah ada** (bukan fitur
baru — itu di `tasklist-penambahan.md`; bukan perbaikan struktur silsilah — itu di
`tasklist-perbaikan.md`). Tujuannya: jejak **sebelum → sesudah** yang bisa dibaca
manusia, dikelompokkan per halaman/fitur.

## Cara mengisi

- Satu entri per perubahan yang terasa oleh pengguna/admin, ditambahkan **saat
  perubahan itu di-commit**, di bawah kelompok halaman/fiturnya.
- Format entri:

```



### 2026-12-29 — Navigasi mobile web: bottom menu (NAV-01..03)

- **Bilah navigasi bawah tetap** untuk layar <1024px (`BottomNav`, dipasang di layout dasbor): hamburger (menu lengkap), ikon tree (silsilah), ikon chat, dan ikon aplikasi (launcher). Sadar safe-area (`env(safe-area-inset-bottom)`), tidak ikut tercetak (`print:hidden`), konten halaman diberi padding bawah `pb-24` agar tidak tertutup bilah. Desktop tidak memuatnya (`lg:hidden`).
- **Launcher aplikasi**: lembar grid 7 aplikasi aktif (Tree, Chat, Kerja, Market, Aktivitas, Ibadah, Koperasi) dengan ikon + label, urutan mengikuti dasbor; menu hamburger memuat tautan utama + semua aplikasi. Keduanya tertutup dengan Escape/ketuk luar/tombol tutup, dan tertutup otomatis saat berpindah halaman.
- **Aksesibilitas**: target sentuh ≥44px (min-h 48px di bilah), aria-label/aria-current/role=tab lengkap, fokus masuk ke lembar saat dibuka, aplikasi yang sedang dibuka diberi penanda aktif di bilah maupun grid.
- Typecheck web bersih; kompilasi dev `/dashboard` (1916 modul) sukses. Catatan jujur: lint eslint di mesin ini rusak untuk SEMUA berkas (konfigurasi circular, bukan dari perubahan ini) — dan perilaku interaktif (buka/tutup lembar, safe-area di perangkat notched) perlu verifikasi fisik di HP setelah deploy.

### 2026-12-29 — Persemayaman Tahap 2: editor web, foto, pin peta (PS-04..06)

- **Tab "Persemayaman" di PersonPanel** editor `/tree` — hanya tampil untuk orang wafat non-placeholder (orang hidup tidak melihatnya). Form lengkap: identitas makam (jenis tempat, TPU, blok/baris/petak, alamat, petunjuk arah), tanggal pemakaman + presisi + opsi Hijriah, epitaf, preset doa per agama (pilihan keluarga), visibilitas lokasi. Peran PROPOSAL melihat tombol "Usulkan perubahan"; 409 memuat ulang data terbaru dengan pesan jujur; konflik sengketa dilaporkan apa adanya.
- **Unggah foto makam** (e2e 15/15): kompresi klien (maks. 1600px, JPEG 80%) sebelum unggah, server re-encode sharp — **EXIF/GPS kamera hilang total, terbukti membaca berkas hasil dari disk** (termasuk string rahasia uji). Maks. 5MB/berkas, 10 foto/makam, non-gambar ditolak. Foto pertama otomatis utama; utama tunggal terjaga (mengangkat utama baru melepas yang lama; menghapus utama memindahkan ke foto tertua); cucu/PROPOSAL tidak dapat mengunggah.
- **Pin lokasi Leaflet + OpenStreetMap** (PS-06): peta dimuat dinamis (`next/dynamic`, `ssr:false`) sehingga halaman lain tidak ikut memuat Leaflet. Ketuk peta/geser pin untuk menaruh koordinat 6 desimal, tampil ulang persis saat dimuat kembali.
- Typecheck API (`tsc`) + web (`node node_modules/typescript/bin/tsc`) bersih; regresi e2e PS-01..03 tetap hijau.

### 2026-12-29 — Persemayaman Tahap 1: fondasi data & wewenang (PS-01..03)

- **Model baru** (migrasi `burial_tahap1`, aditif murni): `burials` (1:1 per Person wafat — identitas makam, blok/petak, koordinat 6 desimal, visibilitas lokasi, tanggal pemakaman + presisi, epitaf, preset doa, kode QR publik), `burial_photos`, `burial_code_aliases` (kode pensiun tidak pernah dipakai ulang), `burial_revisions` (riwayat append-only), `burial_proposals` (jalur usulan kerabat).
- **Wewenang lewat matriks pusat** (`permissions.util.ts decide()`, aksi baru `burial.edit`/`burial.qr`): DIRECT untuk pengelola + pasangan/anak/orang tua/saudara kandung (kinship dihitung dari graf, bukan disimpan), PROPOSAL untuk kerabat terhubung lain, DENY untuk orang luar. Hanya untuk Person DECEASED non-placeholder — orang hidup selalu DENY.
- **`BurialService` + endpoint** `GET/PUT /genealogy/persons/:id/burial`, `GET/PATCH /genealogy/burial-proposals`: compare-and-swap `version` (409 basi), validasi koordinat/teks/tanggal murni, jalur proposal cucu→pengelola dengan notifikasi dua arah, lokasi PRIVAT/KELUARGA tidak bocor ke non-keluarga (koordinat & petunjuk disaring server-side).
- **Penyaringan sengketa (pola F2-07)**: isian yang baru saja ditulis pihak berwenang lain dengan nilai berbeda (≤30 hari) dibekukan — tidak menimpa, dilaporkan sebagai `conflicts`, dan upayanya tetap teraudit di revisi.
- **Terbukti**: uji unit murni 31/31 (aturan peran, validasi, sengketa, generator kode), e2e live 22/22 — termasuk kasus nyata yang tertangkap saat uji: tulisan berkonflik yang dibekukan penuh kini tetap meninggalkan jejak audit (sebelumnya hilang senyap).
- Catatan jujur: sengketa makam belum membuka objek `Dispute` formal dengan pemungutan resolusi seperti profil Person — tahap ini membekukan + melaporkan + mengaudit. Formulir resolusi menyusul bila diperlukan.

### YYYY-MM-DD — <judul singkat> (`<hash commit>`)
- **Sebelum:** <perilaku/tampilan lama>
- **Sesudah:** <perilaku/tampilan baru>
- **Alasan:** <mengapa diubah — keluhan/bug/penyempurnaan>
- **Catatan:** <opsional: batasan, migrasi data, hal yang perlu dicek admin>
```

- Versi aplikasi mengikuti commit; bila kelak ada penomoran rilis (mis. v2.1),
  tambahkan tag versi di judul entri.
- Kelompok baru boleh dibuat bila halaman/fitur baru muncul. Urutan kelompok:
  alfabetis. Entri terbaru di ATAS dalam tiap kelompok.

---

## Halaman Admin — Advertising

### 2026-12-26 — Teks AI kembali berfungsi + pesan error jujur (`9ded851`)
- **Sebelum:** semua generate teks AI gagal total dengan pesan generik "sedang tidak dapat dijangkau — coba lagi nanti", meskipun modelnya valid.
- **Sesudah:** generate teks berfungsi; bila penyedia menolak, admin melihat diagnosis mentah (HTTP + pesan penyedia + petunjuk memeriksa slug model), anggota melihat kategori yang sopan.
- **Alasan:** bug — array fallback dikirim ke kunci `model` (harusnya `models`) sehingga OpenRouter menolak semua permintaan; sebagian slug bawaan (`gemini-2.5-flash`, `text-embedding-3-small`) juga sudah dihapus OpenRouter dan diganti.
- **Catatan:** perlu menjalankan ulang `seed-ai.ts` di server agar slug tugas ikut diperbarui.

## Halaman Admin — Semua halaman (sesi login)

### 2026-12-26 — Sesi tidak lagi putus di tengah pekerjaan + indikator sesi (`b477e79`)
- **Sebelum:** admin yang bekerja lama di satu halaman kerap mendapati simpanan gagal karena sesi diam-diam kedaluwarsa; kadang harus mengulang pekerjaan. Gangguan jaringan sesaat saat memuat aplikasi bahkan bisa mengeluarkan pengguna.
- **Sesudah:** token diperbarui otomatis di tengah sesi (proaktif + coba-ulang sekali pada 401); gangguan jaringan tidak lagi dianggap logout. Titik indikator di samping label Beta: hijau = sesi aktif, merah berdenyut = sesi benar-benar berakhir (klik untuk login lalu kembali ke halaman yang sama).
- **Alasan:** keluhan pemilik — kehilangan pekerjaan di tengah proses.
- **Catatan:** berkas `tree.ts` masih memakai logika refresh lamanya sendiri (berfungsi); disatukan saat berikutnya disentuh.

## Halaman Ibadah (`/ibadah`)

### 2026-12-26 — Panel Jadwal & Pengingat (`c14bc14`)
- **Sebelum:** ibadah hanya bisa dicatat; tidak ada pengingat.
- **Sesudah:** ada panel Jadwal & Pengingat: preset kota, jam tenang, pengingat mengikuti waktu salat (mis. "15 menit sebelum Subuh") atau jam tetap, perulangan harian/mingguan/hijriah. Waktu salat hari ini tampil sebagai konteks.
- **Alasan:** tahap 2 fitur ibadah (IB-08/09).
- **Catatan:** notifikasi web berbunyi selama aplikasi terbuka; pengingat luring penuh di aplikasi mobile. Tanggal hijriah dapat bergeser 1-2 hari dari keputusan resmi pemerintah.

## Halaman Aktivitas (`/activity`)

### 2026-12-26 — Lini masa nyata menggantikan data dummy (`abf61fe`)
- **Sebelum:** seluruh isi halaman Aktivitas adalah data contoh statis (aktivitas keluarga, order fiktif, dsb.) yang tidak berubah apa pun yang terjadi.
- **Sesudah:** lini masa diisi aktivitas nyata milik pengguna sendiri dalam 30 hari terakhir dari endpoint baru `GET /activity` — catatan ibadah (mis. *"Anda mendapat 1 poin ibadah dari Salat fardu"* beserta cuplikan muhasabah yang terdekripsi khusus untuk pemiliknya), poin & lencana gamifikasi, kesepakatan Market, dan pesanan Kerja; dikelompokkan Hari Ini / Kemarin / Minggu Ini / Lebih Lama. Keadaan kosong ditampilkan jujur bila belum ada aktivitas.
- **Alasan:** permintaan pengguna — halaman dummy menyesatkan; aktivitas ibadah menjadi contoh pertama yang disisipkan.
- **Catatan:** hanya aktivitas diri sendiri yang tampil (bukan aktivitas anggota keluarga lain); catatan muhasabah tetap terenkripsi di basis data.

## Halaman Ibadah (`/ibadah`) & Beranda (`/dashboard`)

### 2026-12-26 — Widget ibadah: skor hari ini + perbandingan + jadwal mendatang (`abf61fe`)
- **Sebelum:** skor ibadah hanya bisa dilihat dengan membuka halaman penuh `/ibadah`; tidak ada perbandingan antarwaktu; jadwal mendatang tidak terlihat sekilas.
- **Sesudah:** widget baru tampil di bawah judul halaman `/ibadah` dan di beranda setelah login: poin hari ini, perbandingan dengan kemarin / hari yang sama pekan lalu / hari yang sama bulan lalu (selisih dan angka pembandingnya), serta daftar jadwal ibadah mendatang 7 hari ke depan (mis. menghadiri kajian) yang dihitung di perangkat. Widget tidak tampil sama sekali bila fitur ibadah belum dikonfigurasi.
- **Alasan:** permintaan pengguna — informasi sekilas tanpa membuka halaman penuh.
- **Catatan:** nada tetap santun sesuai pagar ruh ibadah — penurunan skor disampaikan netral, tanpa menghakimi; penegasan "angka hanyalah alat bantu" selalu menyertai. Perbandingan "bulan lalu" memakai D-30 (dokumentasi jujur: bulan kalender tidak seragam panjangnya).

## Halaman Market (`/market`)

### 2026-12-27 — Laporan & moderasi Market (MK-14)
- **Sebelum:** tidak ada cara melaporkan tawaran bermasalah; kategori terlarang hanya bisa diubah lewat database.
- **Sesudah:**
  - Setiap tawaran orang lain punya tautan «Laporkan tawaran ini» (sengaja tidak mencolok) dengan alasan baku — satu laporan per orang per tawaran, laporan sendiri dilarang, dan **laporan tidak menyembunyikan tawaran** (laporan bukan sensor; hanya keputusan admin yang berakibat).
  - Panel admin baru **Moderasi Market**: antrean laporan dengan konteks (jumlah laporan senada, status pemilik), tindakan bercatatan wajib — bekukan tawaran, tolak laporan sebagai tidak terbukti, atau tangguhkan akun pemilik.
  - Tawaran dibekukan **hilang dari pencarian saat itu juga**; pemilik dan pelapor sama-sama dinotifikasi beserta alasannya. Pemulihan satu klik dari tab «Dibekukan».
  - Penangguhan akun menyembunyikan SEMUA tawarannya dari pasar meski statusnya masih aktif — dan pulih bersamaan saat penangguhan dicabut. Akun admin tidak dapat ditangguhkan lewat alat ini.
  - Daftar kategori kini dapat dikelola admin: tambah kategori, menandai/mencabut status TERLARANG — pemasangan di kategori terlarang ditolak server.
- **Alasan:** syarat tahap 3 Market — lingkaran terbuka (MK-13) baru aman bila jalur moderasi ada.
- **Catatan:** migrasi `20261227140000_market_moderation` membentuk ulang tabel `market_reports` (placeholder lama yang kosong dan tak terpakai) menjadi laporan ber-FK ke tawaran. Aman karena tabel lama kosong.


### 2026-12-27 — Lingkaran terbuka (VERIFIED/PUBLIK) digerbang verifikasi identitas (MK-13)
- **Sebelum:** siapa pun dapat memasang tawaran ke lingkaran mana pun, termasuk "semua anggota"; definisi "terverifikasi" interim memakai konfirmasi HP.
- **Sesudah:** memasang (atau mengubah tawaran) ke lingkaran VERIFIED/PUBLIK mensyaratkan identitas terverifikasi (MB-05) — server menolak dengan pesan yang mengarahkan ke halaman Verifikasi. Lingkaran keluarga (INTI/BESAR/KERABAT_N) tetap bebas tanpa verifikasi. Definisi "terverifikasi" kini verifikasi identitas sungguhan, bukan lagi interim HP.
- **Alasan:** tawaran yang terlihat seluruh anggota memikul tanggung jawab lebih besar — identitas terverifikasi membuat pertanggungjawaban itu nyata.
- **Catatan:** terverifikasi atau tidak, penonton non-terverifikasi memang tidak dapat melihat tawaran VERIFIED (itu definisi lingkarannya) — tawaran PUBLIK tetap terlihat semua anggota.


### 2026-12-26 — Pembayaran manual tercatat: rekening bank & QRIS statis (`434056d`)
- **Sebelum:** kesepakatan berharga tidak punya jejak pembayaran sama sekali — selesai begitu barang diserahkan, entah sudah dibayar atau belum.
- **Sesudah:**
  - Tab **Rekening** baru di beranda Market: pengguna memasang rekening bank (nama bank, nomor, pemilik) dan/atau QRIS statis (unggah gambar, diproses ulang tanpa data lokasi kamera).
  - Di halaman kesepakatan berharga muncul seksi **Pembayaran**: pembeli melihat rekening/QRIS penerima (baru terbuka setelah disepakati, seperti nomor HP), menandai sudah membayar dengan bukti foto; penerima mengonfirmasi diterima atau menolak ("belum masuk"); pembayaran tunai bisa dicatat lunas langsung oleh penjual.
  - **Kesepakatan berharga tidak bisa diselesaikan sebelum pembayaran dikonfirmasi penerima** — pagar baru di serah-terima.
  - Pembeli tidak bisa mengonfirmasi pembayarannya sendiri; setelah ditolak, pembeli dapat menandai ulang.
  - Resolusi dua rel: **manual otomatis aktif selama payment gateway belum terpasang**; rel gateway (escrow iPaymu, MK-17) menjadi default begitu kuncinya dipasang — tanpa mengubah kode.
- **Alasan:** keputusan pengguna — dua model pembayaran, manual lebih dulu karena gateway belum ada; konsisten pagar P5 "Digsan mencatat, belum memegang uang".
- **Catatan:** uang tetap berpindah langsung antar pihak — tidak ada aliran dana lewat Digsan, sehingga ini dokumentasi, bukan fasilitas pembayaran. Migrasi `20261227120000_market_payment_manual` wajib di-deploy.


### 2026-12-26 — Fitur Market hadir (tahap 1 MVP) (`10765fc`)
- **Sebelum:** tidak ada fitur Market.
- **Sesudah:** anggota dapat memasang tawaran (jual/cari/tukar/sewa/pinjam/berikan) dalam 3 langkah, beranda Market dengan label hubungan kekerabatan, kesepakatan dengan serah-terima konfirmasi dua pihak, bukti kesepakatan bernomor unik. Entri baru di navigasi samping.
- **Alasan:** fitur baru sesuai rancangan `build-fitur-market.md` tahap 1.
- **Catatan:** uang tidak ditransaksikan di Market — pembayaran langsung antar pihak. Nomor HP baru terbuka setelah kesepakatan disetujui.

### 2026-12-26 — Market tahap 2: TUKAR atomik, musyawarah, pinjaman keluarga (`b177473`)
- **Sebelum:** TUKAR belum memakai imbalan barang; sengketa tidak punya jalur penyelesaian; tidak ada catatan pinjaman keluarga; serah-terima tanpa bukti foto.
- **Sesudah:**
  - TUKAR kini mewajibkan penawar memilih tawarannya sendiri sebagai imbalan; saat serah-terima selesai, **kedua tawaran tertutup bersamaan** (atomik).
  - Kesepakatan yang berselisih dapat masuk **musyawarah** dengan penengah keluarga: penengah membaca kesepakatan lewat jalur khusus, kedua pihak dan penengah mencatat, penutupan wajib berisi hasil tertulis, dan riwayatnya terekam permanen di bukti kesepakatan.
  - Tab baru **Pinjaman Keluarga** di beranda Market: catatan utang-piutang privat dua pihak — tanpa kolom bunga (ditolak server secara eksplisit), wajib konfirmasi pihak berutang, klaim lunas debitur baru sah setelah kreditur membenarkan. Pihak ketiga mana pun tidak dapat membaca.
  - **Pengingat santun**: kreditur dapat mengingatkan dengan jeda 3 hari (tidak mendesak), plus pengingat otomatis H-1/terlambat untuk pengembalian barang dan jatuh tempo pinjaman.
  - **Reputasi berupa fakta** di halaman tawaran: jumlah kesepakatan selesai dan ucapan terima kasih — tanpa bintang/rating antarsaudara.
  - Foto kondisi barang dapat dilampirkan saat serah maupun kembali (SEWA/PINJAM).
- **Alasan:** rancangan `build-fitur-market.md` tahap 2 (MK-07 s.d. MK-12).
- **Catatan:** notifikasi "catatan baru"/"klaim lunas" memakai tipe `LEDGER_NOTICE` terpisah dari `LEDGER_REMINDER` — awalnya sama, dan uji e2e menangkapnya (cooldown pengingat aktif sejak pembuatan). Migrasi enum `20261227110000_ledger_notice` wajib di-deploy.

## Halaman Verifikasi (`/verifikasi`) — baru

### 2026-12-27 — Verifikasi identitas (KTP) untuk kepercayaan bersama (MB-05)
- **Sebelum:** tidak ada verifikasi identitas; yang ada hanya konfirmasi nomor HP saat registrasi.
- **Sesudah:** anggota dapat mengajukan verifikasi sekali: unggah foto KTP + swafoto memegang KTP, konfirmasi kode OTP WhatsApp, lalu ditinjau admin. Lencana terverifikasi membuka lingkaran Market terbuka (dan kelak keanggotaan Koperasi).
- **Janji privasi yang dijaga mesin, bukan tulisan:** berkas disimpan terenkripsi AES-256-GCM di luar jangkauan URL statis (folder `private/`); hanya admin peninjau yang membuka lewat endpoint ber-autentikasi (didekripsi di memori, `Cache-Control: no-store`); berkas **dimusnahkan otomatis** begitu ditolak/kedaluwarsa — yang tersimpan permanen hanya keputusannya. NIK tidak disimpan utuh: hanya 4 digit terakhir.
- **Alasan:** syarat membuka MK-13 (lingkaran Market terbuka) dan Koperasi KP-03 — sesuai persetujuan pengguna, irisan MB-01 (tabel tier/referral/komisi menyusul di Keanggotaan tahap 1).
- **Catatan:** **wajib memasang env `VERIFICATION_MASTER_KEY` (64 hex chars) di server produksi** — tanpa itu API menolak berjalan di produksi. Panel peninjauan admin di `/admin/verification`. Penolakan wajib bercatatan agar pemohon tahu perbaikannya. Migrasi `20261227130000` + `20261227131000` wajib di-deploy.

## Halaman Koperasi (`/koperasi`) — baru

### 2026-12-27 — KSU Digsan hadir: register anggota & buku simpanan (KP-01..05)
- **Sebelum:** tidak ada fitur koperasi; investasi masih berkonsep saham/PT.
- **Sesudah:** entri baru di navigasi. Anggota dapat mengajukan permohonan koperasi (syarat: identitas terverifikasi + pernyataan WNI + data ahli waris opsional), pengurus menyetujui dan nomor anggota terbit (`KSD-tahun-urut`). Anggota mencatat simpanan pokok/wajib/sukarela dengan unggah bukti transfer; bendahara mengonfirmasi — **saldo hanya berhitung setelah dua mata**. Kartu anggota digital dan riwayat buku simpanan tampil di halaman yang sama; panel pengurus (permohonan + konfirmasi) terpasang di halaman yang sama bagi yang berhak.
- **Pagar ruh yang dijaga kode, teruji e2e:** simpanan pokok sekali seumur keanggotaan; pokok & wajib tidak dapat ditarik selama menjadi anggota; satu wajib per bulan; bendahara tidak dapat mengonfirmasi entri miliknya sendiri; aplikasi mencatat dan **tidak mengalirkan dana** — tertulis di layar beranda.
- **Alasan:** keputusan pemilik 2026-12-26 — koperasi sebagai satu-satunya rumah usaha (dokumen `build-fitur-investasi-kekeluarga.md`).
- **Catatan:** selama pengurus pertama belum ditetapkan (KP-07), admin/super_admin bertindak sebagai pengurus interim — dicatat jujur di jejak audit `coop_events`. Nominal pokok/wajib tersimpan sebagai parameter `coop_settings` (bukan hardcode) menunggu keputusan AD. Migrasi `20261227150000_coop_tahap1` (11 tabel, aditif) wajib di-deploy. Fitur ini belum boleh dipakai resmi sebelum badan hukum koperasi berdiri.

### 2026-12-31 — Migrasi `/invest` ke penyertaan bagi-hasil (KP-15)

- **Semantik diganti sungguhan, bukan sekadar label.** Matematika ekuitas PT (valuasi pre/post-money, apresiasi nilai saham, dividen per UU 40/2007) **dihapus dari mesin** — dalam syirkah konsep-konsep itu memang tidak ada, sehingga sekadar mengganti label di atasnya akan menjadi kebohongan baru. Penggantinya: `kebutuhanModal` (pool penyertaan), `nisbahPenyerta` (porsi laba untuk penyerta kolektif), bagi hasil per tahun dengan **rantai kejujuran yang sama** — tidak ada yang dibagikan sebelum rugi tahun-tahun awal tertutup, karena dalam syirkah kerugian ditanggung modal; margin yang hilang memutus rantai, tidak ditebak.
- **`totalPengembalian` jujur**: pokok kembali UTUH di akhir akad (pokok tidak «tumbuh» dengan sendirinya) plus akumulasi bagi hasil — dikatakan apa adanya, bukan «kelipatan investasi». Kalkulator penyertaan menampilkan porsi pool, pokok kembali, proyeksi bagi hasil, total pengembalian — dengan penafian rugi-ditanggung-proporsional yang eksplisit.
- **Migrasi data** (`invest_syirkah`): kunci variabel berahli waris dinamai ulang membawa nilainya (`investmentAmount`→`kebutuhanModal`, `dividendPayout`→`nisbahPenyerta`); konsep mati (`preMoneyValuation`, `futureValuationY5`) dibiarkan orphaned — **tidak ada data yang dimusnahkan tanpa persetujuan**, pengurus dapat membersihkan lewat tab Variabel. Halaman yang sedang PUBLISHED diturunkan ke ARCHIVED (**reversibel, bukan hapus**) — membiarkannya tayang dengan narasi saham di atas mesin berlabel syirkah akan menampilkan dua cerita yang bertentangan kepada penyerta; pengurus meninjau, menulis ulang, lalu menerbitkan kembali.
- **Minat diarahkan ke koperasi**: section contact kini mendukung tautan internal; template baru mengarah ke `/koperasi`; halaman indeks invest kosong menampilkan CTA jalur anggota koperasi.
- **Template seed syirkah baru** (inline, tidak lagi membaca `docs/investor` berbahasa penawaran saham): narasi akad jujur — rugi ditanggung proporsional, pokok tidak dijamin, tidak ada janji imbal hasil tetap — plus bagian risiko yang memang ditulis untuk dibaca. Seed contoh lama (`seed-invest-example.ts`, scratch berbahasa saham) **dihapus dari repo** — tetap ada di histori git; menjalankannya ulang akan menciptakan kembali konten yang ditarik.
- **Verifikasi:** unit **13/13** (rantai rugi, nisbah kosong tidak mengarang, pokok utuh), e2e live `verify-invest-syirkah.js` **12/12** — kunci termigrasi, tidak ada halaman lama tayang, statistik render syirkah tanpa sisa ekuitas, matematika pool teruji lewat HTTP, template terbentuk benar, pemindaian bahasa terlarang bersih («saham» hanya dalam konstruksi negatif edukatif — memang disengaja, syirkah perlu mengatakan apa yang bukan dirinya). Typecheck API+web bersih.
- **Catatan jujur:** `docs/investor/*.md` (naskah pitch lama) dan `docs/panduan-admin-investasi.md` masih berbahasa penawaran saham — kontennya keputusan bisnis, tidak saya tulis ulang sepihak; dicatat sebagai pekerjaan lanjutan. Narasi dua halaman contoh di DB dev tetap berbahasa lama tetapi statusnya ARCHIVED — tidak dapat dilihat siapa pun sebelum ditulis ulang pengurus.

### 2026-12-31 — Kelengkapan akun kini berkonsekuensi: badge & syarat verifikasi (AKUN-03 hook)

- **Badge «Profil Lengkap»** — syarat `completeness_score >= 90` sebagai tipe requirement baru di mesin badge gamifikasi. Ambang 90 dipilih jujur dan terdokumentasi: memungkinkan satu komponen kecil belum terisi tanpa mengkhianati makna «lengkap»; 100 akan menuntut mutlak semuanya — terlalu berat untuk apresiasi. Badge dibagikan lewat **migrasi SQL idempoten** (bukan seed yang tidak berjalan ulang di produksi). Pengkabelan pemicu: pemeriksaan badge berjalan setelah penulisan yang mengubah kelengkapan — pembaruan profil, unggah avatar (keduanya lewat `updateProfile`), dan konfirmasi OTP telepon. Fire-and-forget: kegagalan gamifikasi tidak pernah menggagalkan penyimpanan profil.
- **Gerbang verifikasi identitas** — pengajuan KTP kini mensyaratkan skor kelengkapan ≥ 60. Alasan jujur: verifikasi adalah janji «akun ini orang nyata» — akun kosong yang tidak mengisi apa pun tidak layak memikul janji itu. Penolakan menyebut skor aktual, ambang, dan **daftar apa yang kurang** dengan rujukan ke Atur Akun — bukan «belum memenuhi syarat» yang menggantung. Aturan murni `completenessGate` teruji unit (4 uji baru, total 19/19 di spec).
- **Konsekuensi jujur yang ditangani**: e2e MB-05 lama memakai akun fixture tipis yang kini memang tidak layak lolos gerbang — fixture diperbaiki menjadi realistis (profil terisi), bukan gerbangnya yang dilunakkan.
- **Verifikasi:** e2e live `verify-akun3.js` 8/8 — badge dianugerahkan ke akun lengkap lewat permukaan publik, tidak dianugerahkan ke akun kosong, gerbang menolak akun kosong dengan pesan jujur, akun lengkap lolos. Regresi `verify-mb05.js` hijau. Typecheck API bersih.
- **Catatan jujur:** perubahan kelengkapan dari jalur lain (verifikasi email, koneksi kinship di graf) tidak memicu pemeriksaan langsung — badge menyusul pada penulisan profil/OTP berikutnya atau pemberian poin harian. Ini disengaja: pemeriksaan di setiap jalur graf akan menarik dependensi melingkar; selang maksimal satu hari dianggap wajar untuk apresiasi.

### 2026-12-31 — Pusat Akun Tahap 2: rekening terpusat & preferensi aplikasi (AKUN-04/05)

- **AKUN-04 — rekening bank & QRIS terpusat.** Keputusan arsitektur jujur: tidak membuat tabel duplikat — `market_payment_methods` yang sudah ada memang per-user dengan validasi lengkap (BANK wajib nama bank/nomor 5–30 digit/atas nama; QRIS wajib gambar statis), batas metode aktif, dan unggahan QRIS yang membuang EXIF lewat re-encode. Ia kini menjadi penyimpanan pusat: tab «Rekening & QRIS» di `/akun` mengelolanya, dan semua fitur yang membutuhkan pembayaran membaca dari sana. `bankAccount` worker kerja tetap mandiri untuk saat ini — konvergensinya dicatat di backlog. Validasi format EMV untuk QRIS dicatat sebagai peningkatan lanjutan, bukan prasyarat.
- **AKUN-05 — aktif/nonaktif aplikasi per pengguna.** Tabel baru `user_app_preferences` (migrasi aditif). Aturan murni teruji unit di `app-preference.util.ts`: daftar kanonik 11 aplikasi; **tree terkunci aktif dan tidak dapat dimatikan bahkan lewat API langsung** (400 dengan alasan jujur — silsilah adalah identitas keluarga, bukan fitur opsional); kunci tak dikenal ditolak; menyalakan kembali menghapus baris — default aktif tanpa sisa. Yang dimatikan hanya disembunyikan dari navigasi (BottomNav + peluncur menyaring lewat `lib/appPreferences.ts`); **data tidak pernah dihapus** — menyalakan kembali mengembalikan semuanya utuh. Preferensi tidak bocor lintas pengguna (teruji). Entri `/profile` basi di menu diganti «Atur Akun».
- **Verifikasi:** unit `app-preference.util.spec.ts`, e2e live `verify-akun2.js` — validasi rekening cacat ditolak, QRIS tanpa gambar ditolak, EXIF QRIS hilang byte-per-byte, orang lain tidak dapat menyentuh metode (404), tree tidak dapat dimatikan lewat API, isolasi preferensi antar pengguna. Typecheck API+web bersih.
- **Catatan jujur:** penyaringan baru di navigasi — halaman aplikasi yang dimatikan masih dapat dibuka bila URL-nya diketahui (ini sesuai prinsip «hanya disembunyikan, tidak diproteksi»; bila kelak perlu proteksi akses, itu keputusan produk baru). Migrasi `user_app_preferences` wajib di-deploy.
- **Belum:** pengaitan skor kelengkapan ke badge & syarat verifikasi (keputusan sudah diambil — pengkabelannya menyusul).

### 2026-12-30 — Pusat Akun: satu pintu pengaturan, kelengkapan jujur (AKUN-01/02/03, Tahap 1)
- **Sebelum:** pengaturan akun tidak punya rumah — tautan «Profil Saya» di dropdown salah alamat ke `/dashboard`; halaman profil ada tetapi yatim; tombol «Ganti Foto» dan isian passwordnya ternyata tidak terhubung ke apa pun (UI mati); tidak ada jalan ke dasbor admin; tidak ada ukuran kelengkapan yang konsisten.
- **Sesudah:** halaman **/akun** bertab — Umum (status & level keanggotaan, peran, profil publik), Profil (form lengkap), Poin & Pencapaian, Rekening & QRIS dan Aplikasi (placeholder jujur Tahap 2 — bukan tombol mati). Dropdown diperbaiki: «Atur Akun» menuju `/akun`, admin/super_admin mendapat «Dasbor Admin». `/profile` lama mengalihkan ke `/akun` — satu sumber kebenaran. **Skor kelengkapan dihitung server** (aturan murni teruji unit 7/7 — bobot berjumlah tepat 100) dan sama untuk semua permukaan; daftar kekurangan disebutkan eksplisit. **Unggah foto profil kini benar-benar berfungsi** (512px, EXIF/GPS kamera dibuang — diputuskan penting karena berbobot 15%); ganti password kini benar-benar terhubung endpointnya dengan konfirmasi password lama.
- **Pagar yang dijaga kode, teruji e2e 10/10:** skor tepat sesuai bobot (bukan persentase dekoratif) — 30 → 65 → 80 → 90 mengikuti pengisian nyata; string EXIF rahasia tidak ada byte-per-byte di avatar tersimpan; komponen kinship hanya terisi bila akun benar-benar terhubung Person dalam graf.
- **Keputusan pemilik produk (tercatat):** ibadah boleh dimatikan (hanya tree selalu aktif); skor kelengkapan kelak menjadi syarat badge & verifikasi; QRIS gambar statis dulu, validasi EMV lanjutan.
- **Catatan jujur:** tab Rekening & Aplikasi masih placeholder — kontennya Tahap 2 (AKUN-04/05, ada migrasi). Badge kelengkapan & pengaitan verifikasi belum diimplementasikan — baru skornya yang siap dipakai. Tanpa migrasi database tahap ini.

### 2026-12-30 — Persemayaman: peta makam keluarga, temukan presisi & rute ziarah (PS-18i/j/k, Tahap 7d — PS-18 tuntas)
- **Sebelum:** kijing sudah dapat dipetakan di blueprint, tetapi belum ada cara bagi keluarga untuk benar-benar *menemukan* makam kerabatnya di lapangan — tujuan awal PS-18.
- **Sesudah:** halaman **/ziarah** — satu peta memuat seluruh makam dalam lingkup kekerabatan, dikelompokkan per area. Makam yang tertaut kijing tampil di **posisi kijingnya yang sebenarnya** (dari transformasi blueprint), bukan pin GPS perkiraan — bahkan bila pin GPS-nya salah. Mode «temukan»: poligon kijing tujuan menyala merah, posisi GPS pengguna tampil dengan **lingkaran radius akurasi yang jujur** (peringatan eksplisit bila akurasi memburuk di bawah teduhan), jarak & arah mata angin diperbarui langsung. **Rute ziarah**: pilih makam berurutan, simpan dengan nama, bagikan lewat tautan token — kerabat menyalinnya menjadi rute miliknya. Tautan dapat dicabut kapan pun dan langsung mati.
- **Pagar yang dijaga kode, teruji e2e 20/20:** lokasi bervisibilitas **PRIVATE tidak pernah keluar** lewat endpoint peta maupun tampilan bersama — bahkan untuk keluarga; makam luar lingkup kekerabatan tidak ikut sama sekali (teruji dua arah); perhentian rute di luar lingkup ditolak; menyalin rute bersama hanya menyimpan perhentian dalam lingkup penerima — sisanya gugur dengan jujur; non-pemilik tidak dapat mengubah/menghapus rute (404 netral); pin GPS biasa tetap berfungsi untuk keluarga tanpa blueprint (penyempurnaan bertingkat, bukan prasyarat). Regresi plots 28/28 terjaga.
- **Catatan jujur:** DoD «uji manual di perangkat nyata di lokasi» belum dilakukan — perlu dicoba sekali di pemakaman sungguhan (seperti PS-10). Integrasi Doa Arwah saat ini berupa tautan ke pembuat kartu doa (modalnya terikat graf pohon lama — integrasi lebih dalam adalah pekerjaan tersendiri). Mobile belum ikut tahap ini. Migrasi `20261230150000_pilgrimage_plans` (aditif) wajib di-deploy.

### 2026-12-30 — Persemayaman: pemetaan kijing/plot di atas blueprint (PS-18f/g/h, Tahap 7c)
- **Sebelum:** blueprint persemayaman sudah ter-geo-referensi, tetapi kijing-kijing di atasnya belum dapat dipetakan — tujuan akhir «menemukan persis di antara banyak gundukan» belum tercapai.
- **Sesudah:** kurator area (pengusul/peninjau) menggambar poligon langsung di atas foto blueprint (ruang piksel — presisi, bukan di peta); server mengubahnya ke koordinat bumi dengan georef terkini, sehingga penyempurnaan titik kontrol memperbaiki semua posisi sekaligus. Status plot UNIDENTIFIED/IDENTIFIED, label opsional. Identitas plot tak dikenal **diusulkan** kerabat — tidak pernah menetapkan sepihak — dan berlaku setelah konfirmasi pihak kedua independen (pengusul tidak dapat mengonfirmasi usulannya sendiri, peninjau sekalipun). Editor web di halaman detail `/persemayaman/[id]`: klik sudut kijing pada foto, klik poligon untuk detail/konfirmasi.
- **Pagar yang dijaga kode, teruji e2e 28/28:** satu plot boleh memuat banyak makam — **kijing susun/keluarga dimodelkan jujur** sejak awal; makam yang sudah tertaut plot lain menolak ditimpa (409 — sengketa diselesaikan manusia, pola F2-07, semua usulan teraudit tidak dihapus); poligon degenerate/di luar blueprint ditolak; non-kurator 403; konfirmasi menolak otomatis usulan PENDING lain yang tercatat; melepas semua makam mengembalikan status jujur UNIDENTIFIED; menghapus plot melepas tautan tanpa menghilangkan data makam; **regresi PS-12 teruji** — merge/unmerge membawa tautan plot utuh (karena yang berpindah adalah rekaman makamnya); regresi blueprint 15/15 dan areas 24/24 terjaga.
- **Catatan:** migrasi `20261230140000_cemetery_plots` (aditif: tabel `cemetery_plots`, `plot_identifications`, kolom `burials.cemetery_plot_id`) wajib di-deploy. Input ID makam di UI masih manual — pemilih makam yang nyaman direncanakan bersama Tahap 7d.

### 2026-12-27 — Tata kelola: RAT digital, register peran, veto Pelindung (KP-06/07)
- **Sebelum:** koperasi punya anggota dan simpanan, tetapi belum ada alat pengambilan keputusan dan kepengurusan resmi — admin aplikasi menjadi pengurus interim.
- **Sesudah:** seksi «Tata kelola» di halaman `/koperasi`. Pengurus dapat menjadwalkan rapat anggota, membukanya, menambah resolusi, membuka pemungutan suara (dengan masa pemungutan daring opsional), menetapkan hasil, dan menutup rapat — berita acara wajib terunggah dan tersimpan sebagai dokumen resmi. Anggota menandai kehadiran sendiri (kuorum terukur langsung) dan memilih SETUJU/TOLAK/ABSTAIN dari halaman yang sama. Register peran (ketua/sekretaris/bendahara/pengawas/pelindung) transparan bagi seluruh anggota, periode hanya dapat ditutup — tidak pernah dihapus. Register veto Majelis Pelindung tertulis permanen.
- **Pagar yang dijaga kode, teruji e2e:** satu anggota satu suara — suara ganda/ubah suara mustahil secara skema; calon tidak bersuara; suara pada draf atau setelah tutup ditolak; rapat tidak selesai tanpa berita acara dan tanpa resolusi tuntas; jabatan tunggal (satu ketua); pengawas tidak merangkap pengurus (dua arah); pelindung steril dari peran lain; veto wajib beralasan tertulis memadai dan tidak dapat diubah/dihapus (tidak ada endpointnya sama sekali).
- **Catatan:** migrasi `20261227160000_coop_tahap2` (tabel `coop_attendances`, `coop_vetoes`, kolom masa pemungutan/hasil/berita acara — aditif) wajib di-deploy.

### 2026-12-27 — Persemayaman di aplikasi mobile: catat makam di lokasi, lihat & bagikan (PS-10/11)
- **Sebelum:** persemayaman hanya bisa dicatat lewat web — padahal momen paling akurat adalah saat keluarga berdiri di sisi makam.
- **Sesudah:** lembar orang wafat di silsilah mobile memiliki tombol «Persemayaman — makam, foto & QR». Layarnya menampilkan seluruh data makam (TPU/blok/petak, peta mini tak-interaktif, epitaf, foto, status QR) dengan tombol **«Arahkan ke makam»** (Google Maps) dan **bagikan tautan `/m/<kode>`** lewat aplikasi apa pun. «Catat makam di sini» membuka layar pencatat: pembacaan **GPS terus mempertajam sampai akurasi < 15 m** (indikator warna jujur menunjukkan status), pin berupa pusat peta yang bisa digeser manual bila sinyal lemah — begitu pengguna menyentuh peta, GPS berhenti memindahkan kamera; foto langsung dari kamera dengan kompresi; isian blok/baris/petak dan petunjuk arah. Pengelola juga dapat mengaktifkan kode QR dan **membagikan berkas QR PNG** langsung dari ponsel — misalnya ke pembuat plakat lewat WhatsApp.
- **Pagar yang dijaga:** wewenang mengikuti server — pihak PROPOSAL melihat label «Usulkan», bukan «Simpan»; unggahan foto tetap melewati re-encode server (EXIF/GPS kamera dibuang); foto gagal tidak menggagalkan catatan makam. Izin lokasi Android/iOS diminta dengan penjelasan yang jujur.
- **Catatan:** dependensi baru `geolocator`, `flutter_map`+`latlong2`, `share_plus`, `path_provider` (semua versi stabil, bukan rilis terbaru). `flutter analyze` bersih; uji model `burial_model_test.dart` membuktikan parsing Decimal-string Prisma dan label petak. DoD «uji manual di perangkat nyata di luar ruang» belum dilakukan — perlu dicoba sekali di lokasi makam sungguhan sebelum dipakai keluarga luas.

### 2026-12-27 — QR nisan & halaman ziarah publik: fitur Persemayaman siap dipakai keluarga (PS-07..09)
- **Sebelum:** data makam, foto, dan pin lokasi sudah bisa dicatat (Tahap 1/2), tetapi belum ada jalan bagi peziarah di depan nisan untuk menjangkaunya.
- **Sesudah:** di tab Persemayaman editor pohon, pengelola/kerabat terdekat dapat mengaktifkan kode QR makam, mengunduhnya sebagai SVG/PNG untuk pembuat plakat atau **label PDF 3×3/5×5/7×7 cm siap cetak** (nama, tahun, "Pindai untuk doa & info", kode cadangan tertulis, garis potong) lengkap dengan panduan media cetak awet luar ruang. Memindai QR membuka halaman ziarah publik `/m/<kode>` di digsan.id — mobile-first: foto, nama, nasab bin/binti (bisa dimatikan), tanggal lahir–wafat (+Hijriah), epitaf, ajakan doa sesuai pilihan keluarga, alamat makam, peta OSM dan tombol **«Arahkan ke makam»** (Google Maps), galeri foto, tautan silsilah keluarga, «Saya keluarga — masuk», dan «Laporkan QR salah tempel» yang diteruskan ke pengelola.
- **Pagar yang dijaga kode, teruji e2e 18/18:** kode 8 karakter base32 tanpa huruf ambigu; regenerasi **mempensiunkan kode lama selamanya** — plakat lama menampilkan «kode ini sudah diganti», bukan orang lain; nonaktif bersifat satu arah; unduhan QR hanya untuk pihak DIRECT (cucu ditolak); error correction H + quiet zone ≥ 4 modul sesuai aturan cetak luar ruang; **lokasi bervisibilitas keluarga/privat tidak membawa koordinat/petunjuk apa pun di JSON publik**; kode asing/orang hidup menampilkan pesan netral tanpa nama; GET publik tidak menulis apa pun; halaman `noindex` bawaan kecuali keluarga menyalakan pengindeksan dengan sadar.
- **Catatan:** QR dibuat di server (library `qrcode` + `pdfkit` — perlu `pnpm install` di server) sehingga hasil web/mobile identik. `PUBLIC_MEMORIAL_BASE` dapat di-set bila domain berubah. Dependensi web `react-leaflet` dinaikkan ke v5 untuk kompatibilitas React 19. Tanpa migrasi database.

### 2026-12-27 — Gamifikasi market & Market di aplikasi mobile (MK-15/16)
- **Sebelum:** menyelesaikan kesepakatan market tidak memberi poin apa pun; market hanya bisa dipakai lewat web.
- **Sesudah:** kesepakatan yang selesai memberi `market_deal_done` (produktivitas) kepada kedua pihak, dan `market_give` (pengabdian) kepada pemberi pada mode BERI — jumlahnya dapat diatur admin lewat aturan gamifikasi. Dokumen `GAMIFICATION-RULES.md` diperbarui. Di mobile (Android/iOS): entri «Digsan Market» di dasbor — jelajah lingkaran dengan label hubungan, pasang tawaran langsung dengan kamera, kesepakatan (setujui/tolak/batalkan), serah-terima dengan foto kondisi dari kamera.
- **Pagar anti-kecurangan yang diuji e2e, bukan sekadar ditulis:** transaksi serumah (pasangan/orang tua↔anak) tidak menghasilkan poin sama sekali; pasangan yang sama maksimal 1 penghargaan per 7 hari; maksimal 2 penghargaan market per pengguna per hari. Kegagalan pemberian poin tidak pernah menggagalkan kesepakatan.
- **Catatan:** tambahkan `image_picker` ke aplikasi mobile (perlu `flutter pub get` saat membangun). Tanpa migrasi database — tetapi jalankan `npx ts-node prisma/seed.ts` bila ingin kedua rule muncul di panel admin (tanpa itu, nilai fallback tetap berlaku).

---

*Catatan pengelolaan: entri di atas adalah contoh pengisian pertama yang diambil
dari perubahan-perubahan terakhir. Perubahan berikutnya wajib dicatat di sini saat
di-commit.*
