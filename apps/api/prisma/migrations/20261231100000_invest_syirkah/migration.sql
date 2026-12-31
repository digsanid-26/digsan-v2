-- KP-15 — migrasi bahasa & semantik /invest: penawaran saham PT → penyertaan
-- bagi-hasil kekeluargaan (syirkah). Tiga keputusan jujur:
--
-- 1. Kunci variabel yang punya ahli waris semantik DINamai ulang, nilainya
--    ikut — tidak ada angka yang hilang:
--      investmentAmount → kebutuhanModal   (besar pool yang dihimpun)
--      dividendPayout   → nisbahPenyerta   (porsi laba untuk penyerta kolektif)
--
-- 2. Konsep yang TIDAK punya padanan dalam syirkah (preMoneyValuation,
--    futureValuationY5 — valuasi & apresiasi saham tidak ada dalam syirkah)
--    dibiarkan orphaned di tabel, bukan dihapus: tidak ada data yang dimusnahkan
--    tanpa persetujuan. Ia tidak dirender oleh mesin baru; pengurus dapat
--    membersihkannya lewat tab Variabel.
--
-- 3. Halaman yang sedang PUBLISHED diturunkan ke ARCHIVED — reversibel, bukan
--    penghapusan. Alasan jujur: narasi halaman lama ditulis dalam bahasa
--    penawaran saham; membiarkannya tayang dengan mesin berlabel syirkah akan
--    menampilkan dua cerita yang bertentangan kepada penyerta. Pengurus
--    meninjau, menulis ulang narasi, lalu mempublikasikan kembali.

UPDATE invest_variables SET key = 'kebutuhanModal' WHERE key = 'investmentAmount';
UPDATE invest_variables SET key = 'nisbahPenyerta' WHERE key = 'dividendPayout';
UPDATE invest_pages SET status = 'ARCHIVED', updated_at = NOW() WHERE status = 'PUBLISHED';
