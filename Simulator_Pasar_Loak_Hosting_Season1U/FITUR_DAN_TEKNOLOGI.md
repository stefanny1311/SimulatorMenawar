# Dokumentasi Lengkap Fitur & Teknologi — Simulator Pasar Loak (Sidomulyo)

Dokumen ini merangkum seluruh **fitur permainan**, **mekanik simulasi**, serta **teknologi dan arsitektur kode** yang digunakan pada proyek **Simulator Pasar Loak — Pasar Barang Antik Sidomulyo**.

---

## 1. Gambaran Umum Permainan
Pemain berperan sebagai pewaris sebuah lapak kecil di **Pasar Loak Barang Antik Sidomulyo** dengan modal awal **Rp250.000** dan utang warisan sebesar **Rp10.000.000**.
- **Target Utama Season 1**: Melunasi seluruh utang warisan hingga `Rp0` (badge `LUNAS ✓`), lalu terus berdagang dan mengumpulkan uang sebanyak-banyaknya menjelang ekspansi Season 2.
- **Aturan Cicilan & Sanksi**: Wajib mencicil minimal `Rp500.000` setiap `7 hari` (lewat 7 hari tanpa mencicil = utang bertambah `+Rp500.000`). Menunggak `5 kali` terkena sanksi penagih utang (denda kas, penyitaan 1 barang, & penurunan reputasi) lalu hitungan tunggakan direset ke `0/5`.

---

## 2. Teknologi yang Digunakan

Proyek ini dibangun menggunakan teknologi web standar (**Vanilla Web Stack**) tanpa *framework* eksternal dan tanpa *build step* (*zero-dependency*), sehingga ringan, mudah dipelajari, dan langsung berjalan baik melalui klik ganda (`file://`) maupun server lokal (**XAMPP / Apache**).

| Komponen | Teknologi / Teknik | Kegunaan dalam Proyek |
| :--- | :--- | :--- |
| **Struktur Halaman** | **HTML5 Semantik** | Kerangka layar utama (`viewport`), *top bar* HUD, elemen `<canvas>`, lapisan modal/overlay, dan kontrol D-Pad. |
| **Tampilan & Animasi UI** | **CSS3 Modern** | CSS Variables (`:root`), CSS Grid & Flexbox responsif, tekstur kayu/kain goni prosedural (`repeating-linear-gradient`), serta `@keyframes` untuk 4 animasi scan alat inspeksi. |
| **Bahasa & Modul** | **JavaScript (ES6+)** | Pola *IIFE Namespace* (`window.Loak.DATA`, `Loak.Art`, `Loak.Engine`, `Loak.World`) agar modular dan bebas masalah CORS di `file://`. |
| **Dunia Permainan 2.5D** | **HTML5 Canvas 2D API** | *Game loop* berbasis `requestAnimationFrame` & *delta-time*, *High-DPI scaling* (`devicePixelRatio`), *Offscreen Canvas Caching* untuk latar *mirror* bebas kedipan, kamera *smooth follow*, *Y-depth sorting*, dan *depth scaling*. |
| **Ilustrasi Vektor** | **Inline SVG & Data URI Cache** | 20 ilustrasi barang antik unik bergaya *ligne-claire*, 4 ikon alat inspeksi, potret penjual fallback, serta konversi `data:image/svg+xml` ke `Image` transparan untuk digambar langsung di atas meja kanvas. |
| **Aset Ilustrasi Raster** | **JPEG Artwork (`assets/`)** | Latar jalan pasar bergaya komik/cat air (`market_bg.jpg`), potret karakter (`npc_collector.jpg`, `npc_woman.jpg`), serta ilustrasi barang (`item_radio.jpg`, `item_vinyl.jpg`). |
| **Backend & Database Cloud (Vercel)** | **Vercel Serverless (`api/db.js`) + PostgreSQL (`pg`)** | Mendukung **Neon / Supabase / Vercel Postgres** cukup dengan env var `DATABASE_URL` — auto-create tabel `users` & `game_saves`, password `scrypt`, serta cookie sesi bertanda tangan HMAC-SHA256 agar save otomatis sinkron di **HP & Laptop**. |
| **Backend & Database Lokal (XAMPP)** | **PHP 8.2 (PDO) + MySQL / MariaDB** | REST API alternatif (`api/index.php`) untuk menjalankan database lokal di `http://localhost/Simulator_Pasar_Loak/`. |
| **Penyimpanan Fallback & Transfer Save** | **Web Storage API (`localStorage`) + Export/Import `.json`** | Mode Tamu 3 slot di perangkat + fitur **Export/Import file save `.json`** agar save tetap bisa dipindah antara HP ↔ Laptop kapan saja tanpa perlu database. |
| **Server Lokal** | **XAMPP (Apache + MySQL)** | Menjalankan permainan & database melalui `http://localhost/Simulator_Pasar_Loak/`. |
| **Monetisasi Iklan** | **Google AdSense (`adsbygoogle.js` + `ads.txt`)** | Verifikasi kepemilikan publisher (`pub-4626501946259699`, `DIRECT`, `f08c47fec0942fa0`), dukungan *Auto Ads*, serta bar banner responsif di luar area kanvas (`js/ads.js`). |

### Arsitektur File Proyek
```text
Simulator_Pasar_Loak/
├── index.html                    # Struktur utama aplikasi & urutan pemuatan script
├── style.css                     # Seluruh tema ligne-claire, lemari kayu etalase, & animasi
├── database.sql                  # Skema SQL MySQL/MariaDB (tabel users, game_saves, & view)
├── api/
│   ├── config.php                # Koneksi PDO MySQL + auto-create database & tabel
│   └── index.php                 # Endpoint JSON: register, login, logout, save/load/delete slot
├── assets/                       # Aset gambar ilustrasi latar, potret NPC, dan barang
├── js/
│   ├── data.js   (Loak.DATA)     # Data statis: config, 20 barang, atribut, alat, NPC, lore, upgrade
│   ├── art.js    (Loak.Art)      # Ilustrasi SVG 20 barang, 4 ikon alat, & cache gambar transparan
│   ├── engine.js (Loak.Engine)   # Logika & matematika simulasi murni (terpisah dari DOM/UI)
│   ├── db.js     (Loak.DB)       # Klien autentikasi user & sinkronisasi auto-save MySQL
│   ├── world.js  (Loak.World)    # Kanvas jalan pasar 2.5D, pergerakan pemain, NPC, cuaca, & lapak
│   └── ui.js                     # Pengendali HUD, login/register, menu utama, tutorial, & modal
└── README.md
```

---

## 3. Daftar Lengkap Seluruh Fitur Permainan

### A. Akun Multi-User Database MySQL, Menu Utama & Save 3 Slot
- **Registrasi & Login Multi-User (`users` & `game_saves`)**: Setiap pemain bisa membuat akun (`username`, `nama_lengkap`, `password` terenkripsi Bcrypt) sehingga data save tidak tercampur antar pemain.
- **Auto-Create Database & Skema SQL**: Database `db_simulator_pasar_loak` dibuat otomatis oleh `api/config.php` saat Apache & MySQL XAMPP menyala, atau bisa diimpor manual dari `database.sql` lewat phpMyAdmin (termasuk `VIEW v_user_saves` untuk memantau progres tiap pemain).
- **Menu Utama & Manajemen 3 Slot Save per User**: Menampilkan pilihan **Lanjutkan Game**, **Load Save (3 Slot)**, **Mulai Game Baru**, serta **Ganti Akun / Logout**. Setiap aksi penting tersimpan otomatis (*debounced auto-save* + *flush* saat tutup tab), disertai indikator live `👤 @username ☁️` di bar atas.
- **Mode Tamu & Impor 1-Klik**: Tetap bisa dimainkan secara lokal (`localStorage`) bila MySQL belum dinyalakan, lengkap dengan tombol **`📥 Impor Save Browser Lokal ke Akun`** saat pemain login ke akun baru.

### B. Tutorial Lengkap & Pemandu Hari Pertama
- **Buku Panduan 7 Slide**: Muncul otomatis saat pertama kali bermain (dan dapat dibuka ulang kapan saja lewat tombol **`❓`**), menjelaskan tujuan game, HUD, kontrol gerak, 4 lokasi berburu, fungsi 4 alat inspeksi, bengkel & patina, status ekonomi pelanggan, negosiasi etalase, hingga aturan jam tutup.
- **Banner Misi Pemandu (`🎯 TUTORIAL 1/5` – `5/5`)**: Muncul khusus pada **Hari #1** untuk menuntun langkah pertama pemain secara bertahap, dilengkapi tombol **`Arahkan →`** yang menggerakkan karakter otomatis ke lapak tujuan.

### C. Dunia Pasar 2.5D Side-Scrolling yang Bisa Digerakkan
- **Kontrol Fleksibel**: Mendukung keyboard (`W A S D` / Tombol Panah + `E` / `Spasi`), **Klik / Tap** langsung pada jalan atau papan lapak (*auto-walk* bebas *overshoot*), serta **D-Pad layar sentuh**.
- **7 Stasiun Interaktif**: *Pasar Subuh*, *Garage Sale*, *Gudang Pailit*, *Etalase Kamu*, *Meja Bengkel*, *Pengepul Darto*, dan *Kasir & Tidur*.
- **Visual Lapak Etalase Real-Time di Dunia**: Lapak milik pemain digambar lengkap dengan tiang bambu, tenda belang hijau-krem, meja bertaplak biru-hijau, plakat `● BUKA / ● TUTUP`, serta **gambar asli barang yang sedang dipajang berdiri di atas meja beserta label harga kecilnya**.
- **Mini-Map & Dock Alur 1–5**: Mini-map di bagian atas layar memantau posisi pemain dan ketujuh lapak; dock bawah menampilkan urutan alur `1. Berburu` s.d. `5. Evaluasi` beserta **`📝 Catatan Alur`**.

### D. Jam Pasar Real-Time (`06:00–21:00 WIB`) & Cuaca Dinamis
- **Jam Terus Berjalan**: Waktu berjalan halus (`2,5` menit game per detik nyata) termasuk saat pemain sedang membuka jendela Etalase, Bengkel, atau Lapak Berburu (hanya dijeda di Menu Utama, Slot Save, dan Tutorial), serta bertambah saat melakukan aksi.
- **Siklus Pencahayaan & Cuaca**: Nuansa warna pasar berubah otomatis dari fajar sejuk (`06:00`), siang terang, sore keemasan (`15:30–18:30`), hingga malam gelap (`18:30–21:00`), ditambah efek hujan atau bendera festival sesuai event harian.
- **Jam Tutup Malam (`21:00 WIB`)**: Tepat pukul `21:00 WIB`, semua lapak berburu dan etalase otomatis **TUTUP**, lalu muncul pengingat menuju **Kasir & Tidur** untuk memulai hari berikutnya pukul `06:00 WIB`.

### E. Berburu Barang, 5 Rarity & Sistem Pity
- **4 Lokasi Berburu dengan Karakteristik Berbeda**:
  1. *Pasar Subuh* — Gratis masuk, barang murah & acak.
  2. *Garage Sale Warga* — Penjual awam soal harga, peluang untung tinggi.
  3. *Gudang Pailit (Kotak Misteri)* — Membeli 1 paket tertutup berisi 3 barang acak yang baru terungkap setelah dibeli.
  4. *Pengepul Darto* — Bertiket masuk, peluang barang langka tinggi namun penjual ahli & sulit ditawar.
- **20 Barang Unik & 5 Tingkat Kelangkaan**: *Umum (60%)*, *Tidak Umum (25%)*, *Langka (10%)*, *Epik (4%)*, dan *Legendaris (1%)*.
- **Sistem Pity**: Setiap hari tanpa menemukan barang minimal *Langka* akan menaikkan peluang kemunculan barang langka sebesar `+15%` per hari agar pemain tidak frustrasi.

### F. Inspeksi 4 Alat Beranimasi & Estimasi Nilai
- **Nilai Asli Tersembunyi & Rentang Estimasi**: Pemain hanya melihat rentang estimasi harga (`min – maks`) yang menggunakan *seed* stabil per barang dan makin menyempit seiring naiknya skill **Menilai** serta banyaknya atribut yang terungkap.
- **4 Alat Inspeksi Beserta Panduan & Animasi Scan (`~0,9 detik`)**:
  1. **🔍 Kaca Pembesar** *(animasi lensa menyapu + zoom)*: Mengungkap cap pabrik, segel utuh, retak halus, ukiran, surat/naskah lama, dan **Patina Asli**.
  2. **🔦 Lampu UV** *(animasi ruang gelap + sorot sinar UV ungu)*: Mengecek keaslian (**ASLI** vs **REPLIKA** yang nilainya hanya `5%`!), bekas tambalan lama, tanda tangan, dan stiker servis RRI.
  3. **🧲 Magnet Uji** *(animasi gelombang cincin magnetik + getaran)*: Menguji logam murni, komponen orisinal, dan rol film.
  4. **📖 Katalog Antik** *(animasi garis scan arsip + buku)*: Mencocokkan cetakan tahun awal dan edisi terbatas.

### G. Tawar-Menawar Saat Membeli Barang
- **Persepsi & Kesabaran Penjual**: Harga buka dan harga minimal penjual dihitung dengan interpolasi linear (`lerp`) antara harga umum kategori dan nilai asli barang berdasarkan tingkat pengetahuan penjual.
- **Taktik Pembelian**: *Tawar Halus*, *Tawar Rendah*, *Input Nominal Custom*, *Beli Pas*, trik **Pura-pura Pergi** (`1×` per sesi untuk menurunkan harga), serta opsi etis **Beri Tahu Nilai Asli** untuk memperoleh tambahan **Reputasi ⭐**.

### H. Bengkel Restorasi (Minigame Timing Bar) & Dilema Patina
- **4 Aksi Restorasi**: *Bersihkan*, *Poles*, *Perbaiki*, dan *Repaint* dengan biaya uang, energi, waktu, kenaikan kondisi, dan tingkat kecepatan jarum yang berbeda.
- **Minigame Timing Bar (`Target Sempurna`)**: Pemain menghentikan jarum yang bergerak bolak-balik menggunakan klik tombol **`✋ Hentikan! (Spasi)`** atau tombol keyboard **`Spasi`**. Berhenti di **Zona Hijau** memberi hasil *Sempurna!* (bonus kondisi `+115%`), **Zona Kuning** memberi hasil *Cukup Baik* (`+60%`), dan **Zona Merah** menyebabkan *Meleset!* (kondisi turun).
- **Panggung Animasi `Proses Kerja` di Meja Kayu**: Kolom ketiga menampilkan ilustrasi barang yang sedang diperbaiki langsung di atas meja kayu bengkel lengkap dengan animasi alat sesuai aksi (*sikat debu, kain poles memutar, ketukan palu & lap, atau kuas cat*), kepulan debu, kilau bintang, dan indikator progres *Sedang Diperbaiki...*.
- **Barang Rapuh & Skill/Upgrade**: Barang bertanda **⚠️ Rapuh** mempersempit lebar zona hijau & mempercepat ayunan jarum, sedangkan kenaikan skill **Restorasi** dan upgrade **Meja Bengkel** memperlebar zona hijau.
- **Dilema Patina Asli**: Aksi *Poles* dan *Repaint* akan menghapus atribut **Patina Asli** (`×1.60` nilai), sehingga pemain harus cermat menentukan kapan berhenti merestorasi.

### I. Etalase Lemari Kayu Antik, Status Ekonomi & Negosiasi Pembeli
- **UI Lemari Kayu Antik**: Menampilkan rak slot pajangan berstempel *rarity* & berlabel harga miring, peti stok berlapis kain goni, serta buku catatan pelanggan berjilid spiral.
- **Panggil Pelanggan Berulang Kali**: Tombol **`📣 Panggil Pelanggan (+25 mnt)`** (gratis energi) mengundang gelombang `2–6` pengunjung yang berjalan menghampiri etalase di kanvas 2.5D sebelum jam `21:00 WIB`.
- **3 Status Ekonomi Orang (`🪙 Miskin`, `💵 Menengah`, `💎 Orang Kaya`)**:
  - Muncul sebagai label dan warna pakaian NPC di jalan pasar, di buku catatan, serta di papan nama dialog.
  - Memengaruhi **batas anggaran maksimum**, **rentang persentase tawaran**, dan kecenderungan menawar; **Reputasi ⭐** yang lebih tinggi menarik lebih banyak **Orang Kaya** dan **Kolektor**.
- **Negosiasi Penjualan Lengkap (Tanpa Beli Otomatis)**:
  - Pembeli selalu **bertanya harga pas (`🙋`)** atau **menawar (`💬`)** terlebih dahulu.
  - Penjual memiliki 6 mekanik: **Tawar Halus / Coba Naikkan Harga**, **Lepas (Terima)**, **🗣️ Ceritakan Sejarah / Promosikan Keunggulan (+Reputasi & menaikkan tawaran)**, **🔒 Harga Pas**, **🎁 Bungkus Rapi (Rp5.000, memulihkan kesabaran & menaikkan tawaran)**, serta **Input Harga Custom** atau **Tolak Penawaran**.

### J. Temuan Sejarah (Lore), Tren Pasar, Skill, Utang & Upgrade
- **5 Cerita Sejarah (Lore) Berbasis Data**: Terbuka otomatis saat atribut pemicu pada barang milikmu berhasil diungkap (misal *Stiker Studio RRI 1957* atau *Tanda Tangan di Balik Cat*), menghadirkan pilihan dilema antara uang besar atau tambahan Reputasi tinggi.
- **Tren Harga 6 Kategori & 5 Event Harian**: Harga pasar naik-turun setiap pergantian hari menggunakan rumus pemulihan + fluktuasi acak + lonjakan event (*Hari Cerah, Hujan Deras, Festival Kota, Film Analog Viral, Komunitas Antik Berkunjung*).
- **4 Skill & Katalog 20 Koleksi**: Skill *Menilai*, *Menawar*, *Restorasi*, dan *Sejarah* meningkat secara alami dari aktivitas pemain; setiap barang yang ditemukan tercatat permanen di **Katalog Koleksi**.
- **7 Upgrade Lapak & Skill + Evaluasi Malam Bergaya Pasar Malam**: Layar **Evaluasi Malam — Akhir Hari** menampilkan papan kayu gantung berantai dengan lampu hias, laporan **Barang Terjual** terperinci (*modal → untung*), stempel **Untung Bersih Hari Ini**, cicilan utang langsung (+ tombol **Pinjam Modal Darurat** bila kehabisan kas), dan grid kartu upgrade berilustrasi SVG (*Meja Lipat Tambahan*, *Lampu Badai / Tenda* `+1 jam jaga lapak`, *Mesin Poles Karat*, *Skill: Lidah Emas*, *Kopi & Istirahat*, *Gudang Mini*, dan *Lensa Presisi*).
- **Dukungan Versi HP (Mobile & PWA)**: Dilengkapi `manifest.json`, tinggi layar adaptif (`100dvh` + `viewport-fit=cover`), D-Pad sentuh lebih besar di atas dock bawah, gestur *touch drag-to-walk* langsung di kanvas, input `16px` (anti *auto-zoom* browser HP), serta tata letak responsif untuk layar *portrait* maupun *landscape*.
