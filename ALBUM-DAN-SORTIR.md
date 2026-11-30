# Sortir lokal dan desainer album Filantropi Earth

Pembaruan lokal, 1 November 2026. Tidak ada deploy dan tidak ada installer baru yang diterbitkan.

## Menjalankan desktop

Tutup jendela desktop lama, lalu jalankan dari folder proyek:

```powershell
npm run dev:desktop
```

Perubahan protokol gambar dan main process Electron memerlukan restart desktop; HMR halaman saja tidak cukup. Peluncur membersihkan `ELECTRON_RUN_AS_NODE` pada proses anak agar Electron tidak berjalan sebagai Node.

## Sortir lokal

1. Masuk admin dan buka **Sortir lokal**.
2. Pilih folder sumber melalui dialog aplikasi.
3. Hanya `.jpg` dan `.jpeg` yang ditampilkan. RAW dan format lain tidak dibuat menjadi kartu preview.
4. Preview memakai URL internal bertoken `sortir-local://photo/...`, bukan akses `file://` dari halaman web. Token hanya diterbitkan untuk JPEG di folder yang dipilih; URL tidak membuka seluruh filesystem.
5. Klik **Analisis kemiripan & ketajaman**. Analisis menggunakan difference hash, variasi Laplacian, dan rerata pencahayaan JPEG. Seluruh JPEG dalam folder dapat dianalisis secara bertahap, dihentikan, dan dilanjutkan tanpa mengulang hasil yang sudah berhasil selama folder belum dimuat ulang.
6. Tinjau filter foto mirip, kurang tajam, terlalu gelap, dan rekomendasi. Ambang ketajaman dapat disesuaikan.
7. Klik **Tinjau seleksi otomatis**, lalu terapkan setelah memeriksa jumlah. Satu foto paling tajam per kelompok yang memenuhi ambang direkomendasikan. Pilihan foto yang belum dianalisis dipertahankan.
8. Pemindahan tetap membutuhkan konfirmasi terpisah. Pasangan RAW dengan nama dasar yang sama ikut dipindahkan ke `FILE_SORTED`; file tujuan tidak ditimpa.

Hasil analisis merupakan bantuan heuristik, bukan penilaian ekspresi atau jaminan blur. Tidak ada penghapusan/pemindahan yang dijalankan oleh analisis.

## Klien: membuat album

Buka galeri, lalu **Desain album saya**.

- Pilih foto dari galeri asli, pilihan retouch, atau hasil edit yang tersedia. Pilihan album terpisah dari pilihan retouch.
- Centang foto untuk daftar album. Klik foto lalu bingkai, atau seret foto ke bingkai pada desktop.
- Pilih salah satu template untuk halaman aktif. Pergantian ke template yang lebih sedikit bingkainya meminta konfirmasi; foto tetap berada di daftar album.
- Gunakan **Auto-layout** untuk menyusun foto sesuai urutan pilihan dan template aktif, lalu sesuaikan hasilnya.
- Atur zoom, posisi crop, rotasi, latar, teks, warna, ukuran huruf, dan posisi bingkai. Bingkai dapat digeser saat mode pengaturan posisi aktif.
- Tambah, duplikat, urutkan, atau hapus halaman. Undo/redo tersedia sampai 20 langkah selama halaman aktif.
- Di ponsel, gunakan navigasi bawah **Foto / Template / Halaman / Atur desain**.
- Draf tersimpan di perangkat dan disinkronkan saat online. Konflik antarperangkat memerlukan pilihan eksplisit; urutan field map dari Firestore tidak dianggap sebagai perubahan desain.
- Berkas desain JSON dapat dicadangkan dan dipulihkan. Impor memeriksa sumber foto, format, jumlah halaman, ukuran kertas, dan crop.

**Kirim ke studio** memeriksa seluruh bingkai dan teks, menyinkronkan draf, lalu membekukan kiriman album. Kiriman tidak mengubah status atau pilihan retouch. Admin perlu membuka revisi jika klien ingin mengubah kiriman.

## Admin: template, kertas, dan tinjauan

Buka **Pengaturan album** pada sidebar.

- 15 template dasar tersedia: foto penuh, bingkai klasik, dua sejajar, dua bertingkat, triptych, tiga cerita, fokus kiri, fokus kanan, empat momen, enam kenangan, mozaik, lembar kontak, panorama & cerita, sampul editorial, sepasang cerita.
- Admin dapat membuat/menyalin template, mengubah jumlah/posisi/ukuran bingkai, latar, area teks, ukuran huruf, warna, serta menyembunyikan template dari daftar klien.
- Atur ukuran kertas dalam mm, bleed, area aman, target DPI, ukuran awal, dan batas halaman. Batas standar 40 halaman; dapat diatur sampai 60. Ukuran fisik didukung 50–1.000 mm pada tiap sisi.
- Menghapus ukuran dari pilihan baru tidak mengubah dokumen yang sudah memakai ukuran tersebut.
- Tiap halaman menyimpan snapshot template. Perubahan perpustakaan tidak mengubah halaman klien yang sudah dibuat.

Kiriman album muncul dalam antrean **Perlu tindakan**. Buka sesi, tab **Album**, lalu **Buka desain album**. Admin dapat melihat kiriman terakhir atau draf terbaru, mengunduh hasil, serta membuka revisi dengan alasan. Kiriman lama dipertahankan saat revisi berlangsung.

## Unduhan dan batas cetak

- **PDF album**: halaman raster dalam dokumen PDF dengan ukuran mm yang sesuai kertas ditambah margin bleed.
- **JPEG per halaman (ZIP)**: gambar halaman, metadata DPI, catatan ekspor, dan berkas desain JSON.
- **JSON desain**: susunan editable, template snapshot, ukuran kertas, referensi ID foto, dan crop; bukan salinan byte foto.
- Gambar maksimal 12 megapiksel per halaman untuk membatasi memori. Jika target DPI perlu diturunkan karena ukuran besar, catatan ekspor menjelaskannya.
- Resolusi efektif foto dibandingkan dengan target setelah crop/zoom; hasil beresolusi rendah diberi catatan.
- Keluaran adalah proof visual **sRGB**. Margin bleed berwarna latar. Perlu pemeriksaan perluasan foto ke bleed, font, resolusi, profil warna/CMYK, dan spesifikasi percetakan sebelum produksi. Tidak ada ekspor PSD berlapis atau konversi ICC dalam pembaruan ini.
- Pengambilan foto untuk canvas/PDF bergantung pada koneksi dan izin/CORS Google Drive. Kegagalan gambar menghentikan ekspor dengan pesan yang jelas, tanpa sukses palsu. JSON tetap dapat disimpan.
- Batas paket 100 MB. Pembatalan ekspor tidak mengembalikan paket sukses.

## Model penyimpanan

| Lokasi | Isi |
|---|---|
| `album_settings/studio` | Daftar ukuran, batas halaman, ukuran awal, revisi pengaturan |
| `album_templates/{id}` | Template kustom/override template dasar, versi, status aktif |
| `sessions/{id}/albums/main` | Draf album, revisi CAS, status, kiriman terakhir |
| `sessions/{id}/albums/main/submissions/{revision}` | Snapshot dokumen setiap pengiriman |
| Field `album_status`, `album_title`, `album_updated_at` pada sesi | Ringkasan antrean admin |

Validasi transaksi tidak menggantikan aturan otorisasi. Firestore rules terbuka dari konfigurasi lama masih menjadi penghalang produksi; scope admin/klien dan subkoleksi album perlu dilindungi dan diuji sebelum deploy. Konfigurasi Electron pada pembaruan ini sudah memakai `webSecurity: true`, protokol preview terbatas, validasi jendela IPC, dan pembatasan navigasi.

## Verifikasi

- `npm run check`: TypeScript dan pemeriksaan variabel/parameter tidak terpakai.
- `npm test`: **68 pengujian lulus**, termasuk template, auto-layout, crop/rotasi, pemisahan retouch/album, autosave, refresh, konflik, penguncian, revisi, settings CAS, metadata DPI, PDF/JPEG nyata, pembatalan, dan UI berbasis DOM.
- `npm run test:desktop`: runtime Electron benar-benar mengambil JPEG melalui protokol internal dan mendekodenya; RAW, folder tanpa izin, token palsu, serta nama dengan spasi/karakter khusus diperiksa.
- PDF hasil uji dibuka dengan PyMuPDF: 1 halaman, ukuran 206 x 206 mm untuk trim 200 x 200 mm dan bleed 3 mm. ZIP dibuka ulang dan isi JPEG/JSON diperiksa.
- Browser Chrome dengan fixture lokal: penempatan foto, 15 template, teks halaman, pengaturan kertas, dan proses ekspor PDF diperiksa. Layout diperiksa pada 375 px, 768 px, dan viewport desktop. Overflow input tersembunyi pada ponsel ditemukan dan diperbaiki.
- Uji Firebase menggunakan adapter in-memory; belum ada uji Firestore staging/emulator atau perubahan database produksi. Tidak ada installer baru atau deploy.

## Referensi dan batas kesamaan Pilihin

[Percakapan analisis yang diberikan pengguna](https://chatgpt.com/share/6ae638ac-306c-83ec-a49e-b8c9a160f508) berhasil dibaca sebagai referensi. Analisis tersebut menyatakan bahwa editor/dashboard privat Pilihin belum terverifikasi; sebagian rancangan merupakan usulan blueprint. Implementasi ini mengikuti alur Book pada blueprint: pilih foto, format fisik, template, auto-layout, edit halaman, preflight dan ekspor, dengan identitas dan kode Filantropi sendiri. Kesamaan pixel atau seluruh fitur editor privat Pilihin belum dapat diklaim.

## Pratinjau terisolasi

```powershell
npm run qa:ui
```

Buka `http://127.0.0.1:3010/tests/ui.html?view=client` untuk galeri contoh dan tombol album, atau `?view=admin` untuk menu Pengaturan album. Fixture tidak memakai database produksi. Pemeriksaan hasil ekspor otomatis berada di `.qa/`, termasuk tangkapan tampilan dan contoh render; folder ini tidak disertakan pada build produksi.

## Perbaikan preview sortir manual — 1 November 2026

- Preview mempunyai status memuat, pesan gagal, dan tombol coba lagi. Status terisolasi per foto agar kegagalan sebelumnya tidak terbawa ke foto berikutnya.
- Ukuran mengikuti ruang preview dan orientasi putar; mode sesuaikan layar menampilkan seluruh foto. Saat zoom, foto dapat digeser dengan mouse/touch untuk memeriksa bagian tepi.
- Grid menampilkan penanda memuat dan kegagalan JPEG. Query pencarian direset saat folder dimuat supaya foto tidak tersembunyi oleh pencarian lama.
- Vite memakai strictPort pada port 3000 supaya tidak diam-diam berpindah port sementara desktop mengarah ke server yang berbeda.
- Pengujian Electron sekarang benar-benar memuat elemen gambar dan fetch/canvas di Chromium dengan CSP aplikasi, melalui origin file (build desktop) dan HTTP (pengembangan), selain decode native dan pengecualian RAW. 69 tes aplikasi, pemeriksaan TypeScript, dan build lulus.

Tutup aplikasi desktop lama lalu jalankan `npm run dev:desktop` dari folder proyek. Jika port 3000 dipakai, hentikan server pengembangan proyek sebelumnya sebelum menjalankan kembali. Installer lama tidak otomatis diperbarui oleh perubahan sumber. Tidak ada deploy pada perbaikan ini.


## Sortir folder besar dan alat seleksi

Pembaruan 1 November 2026:
- Seluruh JPEG terbaca, termasuk folder lebih dari 1.000 file. Grid menampilkan 60 kartu per halaman, dengan navigasi halaman dan lompat nomor foto. Ini pembagian tampilan, bukan pembatasan jumlah file.
- Grid dan panel urutan memakai thumbnail 320 px; preview utama selalu memuat JPEG asli tanpa resize atau kompresi ulang. Gunakan **100% (1:1)** untuk pemeriksaan detail fokus. Thumbnail memakai API native Electron (Windows/macOS); RAW tetap tidak ditampilkan. JPEG asli tidak diubah.
- Pembuatan thumbnail maksimal dua pekerjaan bersamaan; cache dalam memori dibatasi 240 entri / 48 MiB data JPEG terkompresi. Browser juga dapat memakai cache respons. Batas ini bukan batas total RAM aplikasi.
- Metadata dibaca dengan maksimal delapan pekerjaan paralel. Urutan file tidak dihitung ulang setiap memilih foto. Pengelompokan hash memakai indeks jarak, tanpa perbandingan seluruh pasangan secara bawaan.
- Analisis memakai thumbnail, meninjau seluruh folder, dan memberi waktu ke UI setiap sepuluh foto. Hasil merupakan perkiraan kualitas; verifikasi momen, ekspresi, dan fokus dengan JPEG asli.
- Panel **Alat seleksi**: filter sudah/belum dipilih, urutan nama/tanggal modifikasi/ukuran, pilih halaman, batalkan atau balik pilihan hasil filter, undo 20 langkah, ekspor TXT/CSV, dan lompat foto. Panel dibuat dapat dilipat agar preview tetap dominan.
- Pilihan disimpan per folder di localStorage dan dipulihkan saat folder yang sama dipilih lagi. Jika penyimpanan gagal, aplikasi memberi peringatan. File yang sudah tidak ada tidak ikut dipulihkan.
- Aktifkan **Otomatis lanjut setelah memilih** bila diperlukan. Pintasan: panah kiri/kanan, Spasi untuk toggle, P pilih, X batalkan, G grid/preview, Ctrl+Z undo, Home/End awal/akhir. Kolom input tidak menerima pintasan sortir.

Verifikasi: 1.005 file pada daftar folder dan alur UI; maksimum 60 kartu aktif, foto ke-1.005 dapat dibuka; analisis memproses 1.005 thumbnail tanpa batas 300. Pengujian Electron memvalidasi thumbnail, preview, JPEG asli dan cache pada renderer dengan CSP aktif. Uji beban ini memakai fixture; waktu nyata tetap bergantung ukuran JPEG, disk, jaringan, dan spesifikasi komputer. Tidak ada deploy atau pembaruan installer otomatis.

Validasi akhir pembaruan folder besar: 74 tes lulus; TypeScript dan build lulus. Fixture Chrome memverifikasi halaman ke-17 dengan 45 foto tersisa sampai PHOTO_1005.JPG, tanpa overflow horizontal pada desktop maupun viewport 375 px, termasuk panel alat terbuka. Cache dan antrean thumbnail diuji untuk deduplikasi, maksimal dua decode, dan invalidasi saat file berubah.


## Panel urutan dan preview asli

Preview sortir manual memiliki panel thumbnail di samping kiri pada desktop dan di bawah preview pada layar kecil. Panel menampilkan nomor urut, nama file, foto aktif, dan tanda pilihan; klik thumbnail membuka foto, klik centang mengubah pilihan. Urutan mengikuti pencarian, filter, dan pengurutan. Daftar memakai virtualisasi baris, sehingga ribuan entri tidak membuat ribuan gambar aktif sekaligus. Saat berpindah dengan panah atau lompat nomor, panel mengikuti foto aktif.

Preview memuat satu JPEG asli pada satu waktu. **Sesuaikan layar** hanya mengubah ukuran tampilan; berkas sumber tetap utuh. **100% (1:1)** memakai satu piksel CSS per piksel gambar, lalu foto dapat digeser. Ini tidak identik dengan satu piksel fisik pada layar HiDPI. Ukuran piksel asli ditampilkan di sudut preview. Jalur preview 1.600 px yang tidak lagi dipakai telah dihapus; thumbnail tetap ringan.

Validasi: 74 tes, TypeScript/build, dan tes native Electron lulus; browser memverifikasi sumber asli 5.682 x 10.101 px pada mode 1:1, thumbnail aktif/centang, dan layout 375 px tanpa overflow. Tidak ada deploy.
