# Pembaruan Sortir Studio — Tahap 2–5

Tanggal pemeriksaan terakhir: 1 November 2026 (Asia/Jakarta).

## Status kelayakan

Implementasi lokal telah melewati pemeriksaan TypeScript dan 68 pengujian otomatis. Build web berhasil. Belum dinyatakan siap deploy produksi: pemeriksaan visual di browser/perangkat fisik, integrasi Firebase/Drive staging, dan pengamanan konfigurasi lama masih diperlukan. Tidak ada deploy dan tidak ada perubahan data produksi dalam pengerjaan ini.

## Perubahan yang tersedia

### Keandalan pilihan

- Draf disimpan langsung ke localStorage setiap perubahan, kemudian disinkronkan dengan jeda satu detik saat online.
- Draf dan pilihan resmi terpisah. Autosave tidak mengubah status menjadi terkirim.
- Salinan draf per tab tersedia untuk pemulihan setelah refresh. Kegagalan penyimpanan perangkat menampilkan peringatan dan unduhan cadangan JSON.
- Pembaruan chat/status tidak mengganti pilihan lokal. Draf antarperangkat memakai pemeriksaan revisi dalam transaksi Firestore.
- Konflik ditampilkan untuk diputuskan: gunakan draf tersinkron atau pertahankan draf perangkat ini. Tidak ada penggabungan diam-diam.
- Setelah dikirim, pilihan dan catatan terkunci. Admin membuka revisi dengan alasan sebelum klien mengirim versi baru.
- Setiap pengiriman baru mencatat snapshot di `sessions/{id}/selection_versions/{version}`. Versi terdahulu dapat diekspor dari tab Aktivitas. Sesi lama belum memiliki snapshot historis sebelum pembaruan ini.
- Undo/redo mencakup pilihan, rating, dan tanda lewati; tersedia hingga 40 langkah selama sesi halaman aktif.
- Offline: draf tetap tersimpan pada perangkat, kemudian sinkronisasi dilanjutkan setelah koneksi kembali. Transaksi pengiriman membutuhkan koneksi.

### UI/UX

- Identitas antarmuka disatukan menjadi Sortir Studio. Dashboard, akses klien, login, galeri, dialog, chat, dan sortir lokal disusun ulang.
- Warna netral dengan aksen hijau studio, tanpa latar dekoratif/animasi masuk berlebihan.
- Dashboard berorientasi tugas: perlu tindakan, sesi aktif, antrean editor, hasil tersedia, selesai, kedaluwarsa.
- Navigasi samping berubah menjadi menu pada layar kecil. Galeri menggunakan grid adaptif; perbandingan tersusun vertikal pada layar sempit.
- Panduan pertama kali singkat, dapat ditutup dan dibuka kembali. Label, bantuan tombol, status simpan, fokus keyboard, konfirmasi tindakan, dan dukungan reduced-motion tersedia.
- Modal menahan fokus keyboard, mengembalikan fokus saat ditutup, dan hanya modal teratas yang merespons Escape.
- Notifikasi pesan dapat diaktifkan secara eksplisit oleh pengguna.

### Produktivitas studio

- Ekspor daftar pilihan resmi CSV/TXT dan ringkasan sesi CSV; penanganan karakter khusus dan formula CSV disertakan.
- Preset bawaan dan preset studio bersama di koleksi `session_presets`.
- Penugasan nama editor sebagai catatan internal, tanpa mengirim undangan/pesan ke orang lain.
- 100 aktivitas operasional terakhir per sesi, serta snapshot versi pilihan terpisah.
- Folder hasil edit tersedia melalui alur kerja editor. ZIP asli dapat dibuat jika izin unduhan Drive mengizinkan akses browser. Jika terhalang, gunakan folder Drive/daftar tautan.
- ZIP di perangkat dibatasi 50 MB pada layar kecil dan 200 MB pada layar lain. Paket sebagian menyertakan daftar file yang belum berhasil diunduh; aplikasi tidak menyatakan semua file berhasil jika sebagian gagal.

### Alat seleksi lanjutan

- Bandingkan dua foto, rating 1–5, lewati, filter rating tinggi/belum ditinjau/dilewati.
- Pengelompokan mirip memakai difference hash preview dan pemeriksaan ketajaman memakai variasi Laplacian.
- Analisis dibatasi 300 foto pertama per sesi untuk menjaga penggunaan memori. Dapat dihentikan; hasil tidak memilih atau menghapus foto otomatis.
- Analisis adalah heuristik preview, bukan penilaian AI/RAW atau jaminan foto blur. Foto minim detail, kompresi preview, dan desain artistik dapat memengaruhi hasil. Tinjau visual sebelum mengambil keputusan.
- RAW lokal tidak ditampilkan dalam preview. JPG/JPEG pasangan digunakan untuk peninjauan; RAW ikut dicocokkan saat pemindahan.

### Pembersihan dan perbaikan terkait

- Menghapus galeri admin/chat lama yang tidak dirujuk, entry React duplikat, hook gambar/gesture tak terpakai, loader Drive ganda, backup kode, dan entry Electron `.js` yang bukan entry aktif.
- Menghapus ketergantungan framer-motion setelah animasi dekoratif tidak lagi digunakan.
- Pemeriksaan `noUnusedLocals` dan `noUnusedParameters` lulus.
- Sortir browser tidak lagi mensimulasikan sukses.
- Sortir desktop melakukan preflight nama file, pasangan JPG/RAW, konflik tujuan, dan nama yang hilang. Tidak menimpa file tujuan; satu proses aktif pada satu waktu. Kegagalan setelah sebagian pemindahan melaporkan jumlah file yang sudah dipindahkan.
- Pembuatan klien dan sesi disimpan sebagai satu batch agar kegagalan pembuatan sesi tidak menyisakan klien baru tanpa sesi.
- Penandaan pesan dibaca memakai transaksi sehingga pesan yang baru datang tidak tertimpa daftar pesan lama.
- Service worker hanya diregistrasikan pada build produksi; cache gambar dibatasi 120 entri dan kegagalan cache tidak menggagalkan respons jaringan.

## Verifikasi

| Pemeriksaan | Hasil |
|---|---|
| `npm run check` | Lulus; TypeScript serta deteksi variabel/parameter tidak terpakai |
| `npm test` | 68/68 lulus |
| `npm run build` | Lulus |
| ZIP dibuka ulang menggunakan Python zipfile | Lulus; isi file dan nama duplikat diverifikasi |
| Scan karakter pengganti Unicode pada source | Tidak ditemukan |
| Browser/UI nyata lintas perangkat | Belum dilakukan; inventory browser alat sesi ini kosong |
| Transaksi Firebase/Drive produksi | Tidak dijalankan |
| Installer Electron dan operasi pada folder foto pengguna | Tidak dijalankan; operasi file diuji pada folder sementara |

Pengujian mencakup pemulihan refresh, realtime chat, autosave, offline/reconnect, konflik draf, perubahan saat sinkronisasi berjalan, submit/lock, undo/redo, kuota, expiry, rating/reject, urutan status, snapshot versi, catatan terkunci, CSV, ZIP, algoritma gambar, dialog bertingkat, penyimpanan perangkat gagal, UI galeri/dashboard melalui DOM, dan pemindahan JPG/RAW. Pengujian Firebase menggunakan adapter in-memory; ini bukan pengganti uji Firestore emulator atau staging.

## Sebelum produksi

1. Aturan lokal Firestore masih `allow read, write: if true`. Validasi aplikasi/transaksi tidak menggantikan otorisasi di rules atau server. Perlu kebijakan admin dan akses sesi klien, termasuk preset dan snapshot versi, beserta pengujian rules.
2. Electron sudah memakai `webSecurity: true`, protokol preview JPEG bertoken, validasi jendela IPC, dan pembatasan navigasi pada pembaruan album. Pengujian installer serta pemeriksaan distribusi publik tetap diperlukan.
3. Audit saat pengerjaan menemukan 51 temuan total pada dependency tree, termasuk dev dependencies. Audit runtime (`--omit=dev`) mencatat 14 temuan: 10 moderate, 2 high, 2 critical. Belum dilakukan pembaruan mayor paksa karena memerlukan pengujian kompatibilitas Firebase/Electron tersendiri.
4. Verifikasi visual pada lebar 320, 375, 768, 1024, dan 1440 px; uji keyboard, sentuhan, foto portrait/landscape, modal panjang, dan ukuran teks sistem yang diperbesar.
5. Gunakan akun/data staging untuk dua perangkat bersamaan: offline, refresh, pengiriman, konfirmasi admin, revisi, kirim ulang, penugasan editor, hasil edit, serta expiry.
6. Uji izin Drive dan unduhan file asli di Chrome, Safari, dan aplikasi desktop. Jika CORS membatasi akses, alur folder Drive tetap menjadi jalur unduhan; tidak ada proxy file asli yang ditambahkan.
7. Metadata foto/chat masih tersimpan pada dokumen sesi. Untuk galeri sangat besar, perlu pemisahan metadata dan chat ke subkoleksi agar tidak mendekati batas ukuran dokumen.

## Menjalankan pemeriksaan dan pratinjau

```powershell
npm run check
npm test
npm run build
```

Pratinjau terisolasi dengan data contoh, tidak terhubung database produksi:

```powershell
npm run qa:ui
```

Buka `http://127.0.0.1:3010/tests/ui.html?view=client` atau ganti `view` menjadi `admin`, `access`, atau `login`. Data pada pratinjau ini adalah fixture pengujian; bukan data klien nyata.

Aplikasi lokal dengan konfigurasi `.env.local` yang ada: `npm run dev`. Jangan menjalankan skrip deploy sebelum seluruh gerbang produksi di atas ditinjau.


## Perbaikan 1 November 2026: Catatan, gestur, dan Filantropi Earth

- Admin memiliki tab Catatan untuk semua foto, termasuk yang belum dipilih. Catatan terbaru, catatan saat pengiriman terakhir, dan format nama file lama ditangani tanpa menyembunyikan draf di balik snapshot kosong. Catatan juga terlihat pada kartu pilihan dan preview admin.
- Preview klien mendukung pointer touch: geser kiri/kanan untuk berpindah dan geser turun untuk menutup. Gestur perpindahan dinonaktifkan saat zoom agar tidak bertabrakan dengan pan gambar. Gerakan kecil, batas foto, dan gestur yang dibatalkan tidak berpindah foto.
- Animasi slide mengikuti arah navigasi; thumbnail blur dan indikator memuat ditampilkan sampai gambar resolusi tinggi siap. Kegagalan gambar menyediakan tombol Coba lagi. Preferensi reduced-motion dihormati.
- Tombol halaman Sebelumnya/Berikutnya kembali ke awal area galeri.
- Palet diganti menjadi cokelat lembut Filantropi Earth, termasuk layar akses, dashboard, galeri, dan tema aplikasi.
- Karakter salah decoding UTF-8 pada source dibersihkan. Pengujian memeriksa validitas UTF-8 dan pola karakter rusak.
- Total 68 pengujian otomatis lulus. Pengujian gestur memakai event pointer pada DOM terisolasi; verifikasi sentuhan pada perangkat fisik tetap belum dilakukan. Tidak ada deploy atau pembuatan installer baru.


## Pembaruan album dan sortir lokal

Lihat [ALBUM-DAN-SORTIR.md](ALBUM-DAN-SORTIR.md) untuk alur album klien, 15 template, pengaturan kertas admin, ekspor PDF/JPEG/JSON, perbaikan preview JPEG Electron, dan bukti pemeriksaan terbaru. Pemeriksaan visual Chrome kini sudah dilakukan pada data contoh (375 px, 768 px, desktop); pernyataan belum tersedianya browser pada bagian historis di atas merujuk pemeriksaan terdahulu.
