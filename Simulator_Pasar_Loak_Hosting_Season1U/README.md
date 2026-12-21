# Simulator Pasar Loak — Sidomulyo

Implementasi **logika game yang rapi dan siap dimainkan** berdasarkan dokumen konsep *Simulator Pasar Loak*. Dibuat dengan HTML, CSS, dan JavaScript murni tanpa build step sehingga langsung bisa dijalankan di browser maupun XAMPP.

## Cara Menjalankan
1. **Mode Database Multi-User (Disarankan)**:
   - Buka **XAMPP Control Panel** lalu klik **Start** pada **Apache** dan **MySQL**.
   - Buka `http://localhost/Simulator_Pasar_Loak/` di browser.
   - Database `db_simulator_pasar_loak` beserta tabel `users` dan `game_saves` akan **dibuat otomatis** oleh `api/config.php` (atau bisa juga diimpor manual dari `database.sql` di `http://localhost/phpmyadmin`).
2. **Mode Tamu / Offline**: Klik ganda `index.html` untuk bermain dengan penyimpanan lokal browser (`localStorage`).

## Struktur Kode (Mudah Dikembangkan)
Logika dipisah menjadi 3 lapisan sesuai rekomendasi dokumen:

- **`js/data.js` (`window.Loak.DATA`)** — Semua data statis:
  - `CONFIG`: modal awal, utang, energi, interval cicilan, dan pity.
  - `TEMPLATES`: 20 barang antik (mencakup semua 5 rarity: Umum, Tidak Umum, Langka, Epik, Legendaris).
  - `ATRIBUT` & `ALAT`: atribut tersembunyi (termasuk `patina`) dan 4 alat inspeksi.
  - `SUMBER`: Pasar Subuh, Garage Sale, Gudang Pailit (Kotak Misteri), dan Pengepul Langganan.
  - `PEMBELI`, `AKSI_RESTORASI`, `LORE`, `UPGRADES`, `EVENTS`.
- **`js/engine.js` (`window.Loak.Engine`)** — Seluruh logika & rumus game (terpisah dari DOM/UI):
  - `hitungNilaiAsli`, `estimasiNilai` (dengan seed stabil agar estimasi tidak berkedip).
  - `rollRarity` & `generateItem` (dengan sistem pity).
  - `bukaSumber` (termasuk pembukaan Kotak Misteri).
  - `inspeksi` (membuka atribut, cek keaslian, dan memicu lore).
  - `mulaiTawar`, `tawar`, `puraPuraPergi`, `beriTahuNilaiAsli`, `selesaikanBeli`.
  - `restorasi` (termasuk risiko barang rapuh & penghapusan patina pada Poles/Repaint).
  - `taruhEtalase`, `simulasiSore`, `peluangBeli` (menggunakan `lerp` + `sigmoid`).
  - `cekLore`, `pilihLore`, `bayarUtang`, `beliUpgrade`, `updateTren`, `lanjutHari`.
  - `saveGame`, `loadGame`, `resetGame` (otomatis ke `localStorage`).
- **`js/world.js` (`window.Loak.World`)** — Dunia 2D top-down di kanvas: gerakan karakter (`WASD` / tombol panah / klik-tap / D-pad), kolisi lapak, NPC penjual & pembeli, efek cuaca/waktu, dan interaksi `[E]` / `[Spasi]`.
- **`js/ui.js`**, **`index.html`**, **`style.css`** — Antarmuka HUD, sidebar, dan modal yang menghubungkan `Loak.World` dengan `Loak.Engine`.

## Dokumentasi Lengkap
Lihat rincian seluruh fitur gameplay, mekanik simulasi, dan teknologi yang digunakan di **[FITUR_DAN_TEKNOLOGI.md] (FITUR_DAN_TEKNOLOGI.md)**.

## Cara Menambah Barang atau Cerita Baru
- **Tambah barang**: tambahkan 1 objek ke array `TEMPLATES` di `js/data.js`.
- **Tambah cerita (lore)**: tambahkan 1 objek ke array `LORE` di `js/data.js` dengan `templateId` dan `pemicuAtribut` yang sesuai.
- **Ubah keseimbangan**: edit `CONFIG`, `RARITY`, atau `AKSI_RESTORASI` di `js/data.js` tanpa menyentuh `engine.js` maupun `ui.js`.
