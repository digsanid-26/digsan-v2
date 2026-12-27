# Protokol Uji Cetak Fisik QR Persemayaman (PS-16)

Uji ini hanya bisa dilakukan manusia di lapangan — hasilnya menutup DoD PS-16:
«dokumentasi hasil uji + ukuran minimal yang terbukti terbaca».

## Persiapan

1. Buat/aktifkan kode QR satu makam uji lewat editor `/tree` → tab Persemayaman → seksi QR nisan.
2. Unduh: **SVG** (untuk pembuat plakat), **PDF label 5 cm** (untuk cetak sendiri), dan **PNG** (cadangan).
3. Siapkan minimal dua media:
   - **Media A — stainless grafir**: bawa berkas SVG ke jasa grafir/plakat (minta gelap-di-atas-terang, jangan dibalik).
   - **Media B — akrilik UV print**: jasa UV print dari SVG/PNG, atau cetak PDF 5 cm di kertas foto lalu laminasi doff / tempel akrilik bening ≥ 2 mm.
4. Dua HP berbeda (idealnya satu Android satu iPhone; salah satunya HP kelas menengah-ke-bawah).

## Matriks uji pindai

Untuk setiap media × kondisi × HP, catat terbaca/tidak dan berapa detik sampai terkunci:

| Media | Kondisi | HP 1 | HP 2 |
|---|---|---|---|
| A (grafir) | Terik matahari langsung | | |
| A (grafir) | Teduh/berawan | | |
| A (grafir) | Basah (percikan air) | | |
| B (akrilik/UV) | Terik matahari langsung | | |
| B (akrilik/UV) | Teduh/berawan | | |
| B (akrilik/UV) | Basah (percikan air) | | |

Uji dari dua jarak: **±20 cm** (jongkok) dan **±50 cm** (berdiri membungkuk).

Yang dinilai:
- [ ] Pemindai bawaan kamera (bukan aplikasi khusus) mengenali QR dalam < 3 detik
- [ ] URL yang terbuka adalah `https://digsan.id/m/<kode>` yang benar
- [ ] Halaman ziarah termuat lengkap di HP dengan sinyal lemah (3G/1 bar)
- [ ] Kode cadangan 8 karakter di label terbaca mata dan bisa diketik manual bila QR rusak

## Yang dicatat sebagai ukuran minimal terbukti

Setelah uji, isi di bawah ini dan laporkan kembali:

```
Media A (grafir stainless), ukuran QR __ cm:
  terik: HP1 YA/TIDAK  HP2 YA/TIDAK
  teduh: HP1 YA/TIDAK  HP2 YA/TIDAK
  basah: HP1 YA/TIDAK  HP2 YA/TIDAK
Media B (akrilik/UV), ukuran QR __ cm:
  terik: HP1 YA/TIDAK  HP2 YA/TIDAK
  teduh: HP1 YA/TIDAK  HP2 YA/TIDAK
  basah: HP1 YA/TIDAK  HP2 YA/TIDAK
Ukuran minimal yang terbukti terbaca di semua kondisi: __ cm
Catatan media yang gagal/kendor (mis. stiker biasa memudar dalam __ minggu):
```

Hasil ini akan saya masukkan ke panduan dalam aplikasi (menggantikan angka panduan umum
3 cm/5 cm dengan angka yang terbukti di lapangan) dan menutup DoD PS-16.
