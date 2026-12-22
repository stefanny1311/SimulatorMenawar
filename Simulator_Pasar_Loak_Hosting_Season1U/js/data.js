/**
 * SIMULATOR PASAR LOAK - DATA STATIS (data.js)
 * ------------------------------------------------------------------
 * Semua data game ada di sini: konfigurasi, barang, atribut, alat,
 * sumber berburu, pembeli, lore, event, dan upgrade.
 * Untuk menambah barang atau cerita baru, cukup edit file ini!
 */
window.Loak = window.Loak || {};

window.Loak.DATA = (() => {
  const CONFIG = {
    SAVE_KEY: "simulator_pasar_loak_v2",
    SAVE_VERSION: 2,
    UANG_AWAL: 400000,
    UTANG_AWAL: 10000000, // Target utama Season 1: Rp10 juta
    DIAMOND_AWAL: 10,     // Saldo awal Diamond untuk pemain baru (sesuai default profiles Supabase)
    IKLAN_PER_DIAMOND: 5, // 5 iklan = +1 Diamond
    ENERGI_AWAL: 16,
    KAPASITAS_STOK_AWAL: 8,
    KAPASITAS_ETALASE_AWAL: 4,
    INTERVAL_CICILAN: 7, // Batas waktu 7 hari untuk mencicil
    JUMLAH_CICILAN: 500000, // Minimal cicilan per 7 hari agar bebas denda/bunga
    DENDA_UTANG: 500000, // Tambahan utang (+Rp500rb) jika lewat 7 hari belum mencicil
    MAKS_GAGAL_CICILAN: 5, // Sanksi penagih jika menunggak >7 hari sebanyak 5 kali
    PITY_PER_HARI: 0.08,
    JAM_BUKA_MENIT: 6 * 60,   // 06:00 WIB
    JAM_TUTUP_MENIT: 21 * 60, // 21:00 WIB (pasar & etalase otomatis tutup)
    ADSENSE_CLIENT: "ca-pub-4626501946259699",
    ADSENSE_SLOT_ID: "",      // Opsional: isi 10 digit Ad Unit Slot ID dari dashboard AdSense
    DIRECT_AD_URL: "https://acidic-deal.com/DiSmf5", // Direct Link Iklan / Sponsor
    POPUP_AD_SCRIPT_URL: "https://bauval.org/14/4df68f468c1f32056176984055a76b3a", // Script iklan pop-up (jeda 7 menit)
    AD_INTERVAL_MIN: 7,       // Munculkan jeda iklan & pop-up setiap 7 menit
    ADMIN_WA: "6285235605869", // Nomor WhatsApp Admin (format 628xxxxxxxxxx)
    ADMIN_CHAT_URL: "",       // Opsional: isi link Telegram/IG/Discord Admin jika ada
    ADMIN_NAME: "Admin Pasar Loak",
    SAWERIA_URL: "https://saweria.co/Sidoarjo", // Link Saweria untuk top-up Diamond otomatis
  };

  const KATEGORI = {
    elektronik: { nama: "Elektronik",     nilaiUmum: 10000, faktorUmum: 1.04, ikon: "📻" },
    audio:      { nama: "Audio & Musik",  nilaiUmum: 9000,  faktorUmum: 1.00, ikon: "🎵" },
    kamera:     { nama: "Kamera",         nilaiUmum: 11000, faktorUmum: 1.06, ikon: "📷" },
    rumah:      { nama: "Rumah Tangga",   nilaiUmum: 6000,  faktorUmum: 0.92, ikon: "🏺" },
    seni:       { nama: "Seni & Koleksi", nilaiUmum: 12000, faktorUmum: 1.08, ikon: "🖼️" },
    aksesoris:  { nama: "Jam & Aksesori", nilaiUmum: 9500,  faktorUmum: 1.02, ikon: "⌚" },
  };

  // Rentang harga jual (nilai pasar) & harga beli tiap rarity:
  // Beli: Umum (8rb–25rb), Tidak Umum (26rb–50rb), Langka (50rb–125rb), Epik (126rb–155rb), Legendaris (156rb–222rb)
  const RARITY = {
    umum:       { nama: "Umum",       bobot: 62, warna: "#6b7280", hargaMin: 30000,   hargaMaks: 65000,  beliMin: 8000,   beliMaks: 25000 },
    tidak_umum: { nama: "Tidak Umum", bobot: 27, warna: "#2563eb", hargaMin: 66000,   hargaMaks: 120000, beliMin: 26000,  beliMaks: 50000 },
    langka:     { nama: "Langka",     bobot: 11, warna: "#7c3aed", hargaMin: 121000,  hargaMaks: 180000, beliMin: 50000,  beliMaks: 125000 },
    epik:       { nama: "Epik",       bobot: 72, warna: "#d97706", hargaMin: 190000,  hargaMaks: 340000, beliMin: 126000, beliMaks: 155000 },
    legendaris: { nama: "Legendaris", bobot: 28, warna: "#dc2626", hargaMin: 345000,  hargaMaks: 550000, beliMin: 156000, beliMaks: 222000 },
  };

  // Atribut tersembunyi yang memengaruhi nilai asli dan bisa memicu lore
  const ATRIBUT = {
    tanda_pabrik:   { nama: "Cap Pabrik Asli",      pengali: 1.15, ket: "Stemped pabrik resmi masih terbaca jelas." },
    segel_pabrik:   { nama: "Segel Utuh",           pengali: 1.22, ket: "Belum pernah dibongkar sejak keluar pabrik." },
    retak_halus:    { nama: "Retak Halus",          pengali: 0.76, ket: "Ada retakan tipis yang mengurangi nilai." },
    tabung_asli:    { nama: "Komponen Orisinal",    pengali: 1.25, ket: "Komponen dalam masih bawaan era aslinya." },
    stiker_rri:     { nama: "Stiker Servis RRI",    pengali: 1.55, ket: "Bekas studio siaran RRI daerah!" },
    perbaikan_lama: { nama: "Bekas Tambalan Lama",  pengali: 0.82, ket: "Pernah diperbaiki secara kasar di masa lalu." },
    tanda_tangan:   { nama: "Tanda Tangan Asli",    pengali: 1.65, ket: "Tanda tangan pembuat/tokoh tersembunyi." },
    jenis_logam:    { nama: "Logam Murni/Kuningan", pengali: 1.26, ket: "Material lebih mahal dari versi biasa." },
    ukiran_dalam:   { nama: "Ukiran Nama",          pengali: 1.38, ket: "Ada ukiran pesan pribadi di bagian dalam." },
    tahun_awal:     { nama: "Cetakan Tahun Awal",   pengali: 1.30, ket: "Produksi gelombang pertama, diburu kolektor." },
    kelangkaan:     { nama: "Edisi Terbatas",       pengali: 1.42, ket: "Hanya diproduksi dalam jumlah sedikit." },
    naskah_terlipat:{ nama: "Naskah Terlipat",      pengali: 1.45, ket: "Terselip kertas ketikan lama di dalamnya." },
    rol_film:       { nama: "Rol Film Terpakai",    pengali: 1.42, ket: "Masih ada rol film lawas yang belum dicuci." },
    surat_lama:     { nama: "Surat & Foto Lama",    pengali: 1.20, ket: "Berisi kenangan keluarga puluhan tahun lalu." },
    patina:         { nama: "Patina Asli",          pengali: 1.35, ket: "Lapisan usia alami. Hati-hati: hilang jika dipoles/repaint!" },
  };

  // Alat inspeksi dan atribut apa saja yang bisa diungkapkannya
  const ALAT = {
    kaca_pembesar: {
      nama: "Kaca Pembesar",
      ikon: "🔍",
      biayaEnergi: 1,
      ket: "Mencari cap pabrik, retak halus, ukiran, dan patina.",
      ungkap: ["tanda_pabrik", "segel_pabrik", "retak_halus", "ukiran_dalam", "patina", "naskah_terlipat", "surat_lama"],
    },
    lampu_uv: {
      nama: "Lampu UV",
      ikon: "🔦",
      biayaEnergi: 1,
      ket: "Cek keaslian (asli/replika), bekas perbaikan, tanda tangan, dan stiker.",
      ungkap: ["keaslian", "perbaikan_lama", "tanda_tangan", "stiker_rri"],
    },
    magnet: {
      nama: "Magnet Uji",
      ikon: "🧲",
      biayaEnergi: 1,
      ket: "Mendeteksi jenis logam, komponen orisinal, dan rol film.",
      ungkap: ["jenis_logam", "tabung_asli", "rol_film"],
    },
    buku_katalog: {
      nama: "Buku Katalog",
      ikon: "📖",
      biayaEnergi: 1,
      ket: "Mencocokkan tahun produksi awal dan edisi terbatas.",
      ungkap: ["tahun_awal", "kelangkaan"],
    },
  };

  // Sumber berburu barang
  const SUMBER = {
    pasar_subuh: {
      id: "pasar_subuh",
      nama: "Pasar Subuh",
      ikon: "🌅",
      minLevel: 1,
      biayaMasuk: 0,
      biayaEnergi: 1,
      jumlahBarang: 4,
      bonusLangka: 0.45,
      peluangPalsu: 0.18,
      penjual: { nama: "Pedagang Subuh", pengetahuan: 0.52, faktorKeras: 0.90, kesabaran: 5 },
      ket: "Lv.1–15 mengeluarkan barang Umum–Langka (didominasi Umum). Mulai Lv.16–25 mengeluarkan Epik–Legendaris!",
    },
    garage_sale: {
      id: "garage_sale",
      nama: "Garage Sale Warga",
      ikon: "🏡",
      minLevel: 5,
      biayaMasuk: 0,
      biayaEnergi: 1,
      jumlahBarang: 3,
      bonusLangka: 1.0,
      peluangPalsu: 0.10,
      penjual: { nama: "Pemilik Rumah", pengetahuan: 0.32, faktorKeras: 0.80, kesabaran: 5 },
      ket: "Penjual warga biasa. Peluang barang Tidak Umum & Langka lebih tinggi (Lv.16–25: Epik–Legendaris).",
    },
    gudang_pailit: {
      id: "gudang_pailit",
      nama: "Gudang Pailit (Kotak Misteri)",
      ikon: "📦",
      minLevel: 20,
      biayaMasuk: 0,
      biayaEnergi: 1,
      jumlahBarang: 3,
      bonusLangka: 1.65,
      peluangPalsu: 0.20,
      hargaKotak: 65000,
      isMysteryBox: true,
      penjual: { nama: "Pengurus Gudang", pengetahuan: 0.55, faktorKeras: 1.0, kesabaran: 3 },
      ket: "Terbuka di Lv.20! Beli 1 kotak tertutup berisi 3 barang acak berpeluang Epik–Legendaris.",
    },
    pengepul: {
      id: "pengepul",
      nama: "Pengepul Langganan",
      ikon: "🚚",
      minLevel: 12,
      biayaMasuk: 10000,
      biayaEnergi: 1,
      jumlahBarang: 4,
      bonusLangka: 2.5,
      peluangPalsu: 0.08,
      penjual: { nama: "Bang Darto (Pengepul)", pengetahuan: 0.82, faktorKeras: 0.95, kesabaran: 4 },
      ket: "Terbuka di Lv.12! Peluang Langka tertinggi; mulai Lv.16–25 mengeluarkan Epik & Legendaris terbaik!",
    },
  };

  // Aksi restorasi di bengkel (biaya disesuaikan dengan skala harga barang Rp30rb–Rp550rb)
  const AKSI_RESTORASI = {
    bersihkan: { nama: "Bersihkan", ikon: "🧹", waktu: 1, biaya: 1000, risiko: 0.05, naik: 10, hapusPatina: false, ket: "Aman, mengangkat debu dan kotoran ringan." },
    poles:     { nama: "Poles",     ikon: "✨", waktu: 1, biaya: 2000, risiko: 0.10, naik: 14, hapusPatina: true,  ket: "Membuat mengilap. HATI-HATI: menghapus Patina Asli!" },
    perbaiki:  { nama: "Perbaiki",  ikon: "🔧", waktu: 2, biaya: 4000, risiko: 0.20, naik: 22, hapusPatina: false, ket: "Perbaikan teknis besar, risiko rusak lebih tinggi." },
    repaint:   { nama: "Repaint",   ikon: "🎨", waktu: 3, biaya: 7000, risiko: 0.32, naik: 28, hapusPatina: true,  ket: "Cat ulang total. Menghapus Patina Asli!" },
  };

  // 62 Template barang dengan pembeda tema jelas:
  // - Umum (30rb–65rb), Tidak Umum (66rb–120rb), Langka (121rb–180rb) [Lv.1–15]: Barang bekas / loak harian, elektronik & hobi (tidak harus antik).
  // - Epik (190rb–340rb) & Legendaris (345rb–550rb) [Lv.16–25+]: Barang antik klasik, kolonial, Eropa, & pusaka koleksi bernilai sejarah!
  const TEMPLATES = [
    // ================= UMUM (15) — Rp30.000 s/d Rp65.000 (Barang Bekas Harian) =================
    { id: "gelas_kaleng", nama: "Mug Enamel Seng Bekas", ikon: "☕", kategori: "rumah", era: 2012, nilaiDasar: 32000, rarity: "umum", bobotMuncul: 12, bisaPalsu: false, rapuh: false, atributPossible: ["tanda_pabrik", "retak_halus"] },
    { id: "komik_bekas", nama: "Tumpukan Komik & Majalah Bekas", ikon: "📚", kategori: "seni", era: 2010, nilaiDasar: 34000, rarity: "umum", bobotMuncul: 12, bisaPalsu: false, rapuh: false, atributPossible: ["tahun_awal", "surat_lama"] },
    { id: "sandal_kulit", nama: "Sandal Kulit Pasar Loak", ikon: "🩴", kategori: "aksesoris", era: 2016, nilaiDasar: 36000, rarity: "umum", bobotMuncul: 11, bisaPalsu: false, rapuh: false, atributPossible: ["tanda_pabrik", "perbaikan_lama"] },
    { id: "kaleng_biskuit", nama: "Kaleng Biskuit Keluarga", ikon: "🍪", kategori: "rumah", era: 2008, nilaiDasar: 39000, rarity: "umum", bobotMuncul: 11, bisaPalsu: false, rapuh: false, atributPossible: ["surat_lama", "tahun_awal"], lore: ["lore_kaleng_1"] },
    { id: "senter_besi", nama: "Senter Besi Baterai Besar", ikon: "🔦", kategori: "elektronik", era: 2009, nilaiDasar: 41000, rarity: "umum", bobotMuncul: 11, bisaPalsu: false, rapuh: false, atributPossible: ["jenis_logam", "tabung_asli"] },
    { id: "kaset_pop", nama: "Kaset Pita Musik Pop", ikon: "📼", kategori: "audio", era: 2004, nilaiDasar: 43000, rarity: "umum", bobotMuncul: 12, bisaPalsu: true, rapuh: false, atributPossible: ["segel_pabrik", "tahun_awal"] },
    { id: "mainan_mobil", nama: "Mobil-mobilan Besi Diecast", ikon: "🚗", kategori: "seni", era: 2014, nilaiDasar: 45000, rarity: "umum", bobotMuncul: 11, bisaPalsu: true, rapuh: false, atributPossible: ["tanda_pabrik", "kelangkaan"] },
    { id: "cangkir_keramik", nama: "Teko Teh Keramik Rumahan", ikon: "🫖", kategori: "rumah", era: 2011, nilaiDasar: 48000, rarity: "umum", bobotMuncul: 10, bisaPalsu: false, rapuh: true, atributPossible: ["tanda_pabrik", "retak_halus"] },
    { id: "celengan_ayam", nama: "Celengan Ayam Gerabah", ikon: "🐓", kategori: "rumah", era: 2015, nilaiDasar: 50000, rarity: "umum", bobotMuncul: 10, bisaPalsu: false, rapuh: true, atributPossible: ["retak_halus", "ukiran_dalam"] },
    { id: "jam_beker", nama: "Jam Beker Kamar Tidur", ikon: "⏰", kategori: "aksesoris", era: 2010, nilaiDasar: 52000, rarity: "umum", bobotMuncul: 10, bisaPalsu: false, rapuh: false, atributPossible: ["tanda_pabrik", "jenis_logam"] },
    { id: "raket_badminton", nama: "Raket Badminton Bekas", ikon: "🏸", kategori: "aksesoris", era: 2016, nilaiDasar: 54000, rarity: "umum", bobotMuncul: 10, bisaPalsu: true, rapuh: false, atributPossible: ["tanda_pabrik", "perbaikan_lama"] },
    { id: "setrika_arang", nama: "Setrika Besi Rumahan Bekas", ikon: "🔥", kategori: "rumah", era: 2005, nilaiDasar: 56000, rarity: "umum", bobotMuncul: 9, bisaPalsu: false, rapuh: false, atributPossible: ["jenis_logam", "tanda_pabrik"] },
    { id: "rantang_enamel", nama: "Rantang Susun Piknik", ikon: "🥡", kategori: "rumah", era: 2011, nilaiDasar: 59000, rarity: "umum", bobotMuncul: 9, bisaPalsu: false, rapuh: false, atributPossible: ["tanda_pabrik", "retak_halus"] },
    { id: "lampu_petromaks", nama: "Lampu Badai Kemah Bekas", ikon: "🏮", kategori: "rumah", era: 2013, nilaiDasar: 61000, rarity: "umum", bobotMuncul: 9, bisaPalsu: false, rapuh: true, atributPossible: ["jenis_logam", "retak_halus"] },
    { id: "walkman_kaset", nama: "Pemutar Kaset Saku", ikon: "🎧", kategori: "elektronik", era: 2003, nilaiDasar: 63000, rarity: "umum", bobotMuncul: 8, bisaPalsu: true, rapuh: true, atributPossible: ["tanda_pabrik", "perbaikan_lama"] },

    // ================= TIDAK UMUM (13) — Rp66.000 s/d Rp120.000 (Barang Loak Fungsional & Hobi) =================
    { id: "kipas_meja", nama: "Kipas Angin Meja Bekas", ikon: "🌀", kategori: "elektronik", era: 2012, nilaiDasar: 68000, rarity: "tidak_umum", bobotMuncul: 11, bisaPalsu: false, rapuh: false, atributPossible: ["tabung_asli", "perbaikan_lama"] },
    { id: "telepon_putar", nama: "Telepon Rumah Putar", ikon: "☎️", kategori: "elektronik", era: 1998, nilaiDasar: 72000, rarity: "tidak_umum", bobotMuncul: 10, bisaPalsu: true, rapuh: false, atributPossible: ["tanda_pabrik", "tabung_asli", "perbaikan_lama"] },
    { id: "termos_jadul", nama: "Termos Air Panas Jadul", ikon: "🍶", kategori: "rumah", era: 2006, nilaiDasar: 76000, rarity: "tidak_umum", bobotMuncul: 10, bisaPalsu: false, rapuh: true, atributPossible: ["tanda_pabrik", "retak_halus"] },
    { id: "piringan_dangdut", nama: "Piringan Hitam Musik Lawas", ikon: "💿", kategori: "audio", era: 1995, nilaiDasar: 81000, rarity: "tidak_umum", bobotMuncul: 9, bisaPalsu: true, rapuh: true, atributPossible: ["tahun_awal", "retak_halus", "segel_pabrik"] },
    { id: "blender_kaca", nama: "Blender Tabung Kaca Bekas", ikon: "🥤", kategori: "rumah", era: 2013, nilaiDasar: 85000, rarity: "tidak_umum", bobotMuncul: 10, bisaPalsu: false, rapuh: true, atributPossible: ["tabung_asli", "retak_halus"] },
    { id: "timbangan_dapur", nama: "Timbangan Dapur Besi", ikon: "⚖️", kategori: "rumah", era: 2007, nilaiDasar: 89000, rarity: "tidak_umum", bobotMuncul: 9, bisaPalsu: false, rapuh: false, atributPossible: ["jenis_logam", "tanda_pabrik"] },
    { id: "kamera_saku", nama: "Kamera Digicam Saku 2000-an", ikon: "📸", kategori: "kamera", era: 2006, nilaiDasar: 93000, rarity: "tidak_umum", bobotMuncul: 10, bisaPalsu: true, rapuh: true, atributPossible: ["tanda_pabrik", "segel_pabrik", "retak_halus"] },
    { id: "sepatu_kulit", nama: "Sepatu Boots Kulit Loak", ikon: "👞", kategori: "aksesoris", era: 2015, nilaiDasar: 97000, rarity: "tidak_umum", bobotMuncul: 9, bisaPalsu: true, rapuh: false, atributPossible: ["tanda_pabrik", "perbaikan_lama"] },
    { id: "sepeda_onthel", nama: "Lampu & Bel Sepeda Bekas", ikon: "🚲", kategori: "aksesoris", era: 2005, nilaiDasar: 101000, rarity: "tidak_umum", bobotMuncul: 8, bisaPalsu: false, rapuh: false, atributPossible: ["jenis_logam", "ukiran_dalam"] },
    { id: "koper_kulit", nama: "Koper Kabin Lawas Bekas", ikon: "🧳", kategori: "rumah", era: 2011, nilaiDasar: 106000, rarity: "tidak_umum", bobotMuncul: 9, bisaPalsu: false, rapuh: false, atributPossible: ["surat_lama", "tanda_pabrik"] },
    { id: "jam_dinding_kayu", nama: "Jam Dinding Kayu Ruang Tamu", ikon: "🕒", kategori: "aksesoris", era: 2004, nilaiDasar: 110000, rarity: "tidak_umum", bobotMuncul: 8, bisaPalsu: true, rapuh: true, atributPossible: ["ukiran_dalam", "perbaikan_lama"] },
    { id: "jaket_kulit", nama: "Jaket Kulit Thrifting Motor", ikon: "🧥", kategori: "aksesoris", era: 2014, nilaiDasar: 114000, rarity: "tidak_umum", bobotMuncul: 8, bisaPalsu: true, rapuh: false, atributPossible: ["tanda_pabrik", "kelangkaan"] },
    { id: "gitar_akustik", nama: "Gitar Akustik Kayu Bekas", ikon: "🎸", kategori: "audio", era: 2012, nilaiDasar: 118000, rarity: "tidak_umum", bobotMuncul: 8, bisaPalsu: true, rapuh: true, atributPossible: ["tanda_tangan", "retak_halus"] },

    // ================= LANGKA (11) — Rp121.000 s/d Rp180.000 (Barang Loak Pilihan & Elektronik Hobi) =================
    { id: "konsol_retro", nama: "Konsol Game TV Kaset Bekas", ikon: "🎮", kategori: "elektronik", era: 1998, nilaiDasar: 124000, rarity: "langka", bobotMuncul: 10, bisaPalsu: true, rapuh: true, atributPossible: ["tabung_asli", "segel_pabrik"] },
    { id: "mesin_ketik", nama: "Mesin Ketik Kantor Manual", ikon: "⌨️", kategori: "seni", era: 1989, nilaiDasar: 129000, rarity: "langka", bobotMuncul: 10, bisaPalsu: false, rapuh: false, atributPossible: ["tanda_pabrik", "naskah_terlipat"], lore: ["lore_ketik_1"] },
    { id: "speaker_kayu", nama: "Sepasang Speaker Kayu Aktif", ikon: "🔊", kategori: "audio", era: 2005, nilaiDasar: 135000, rarity: "langka", bobotMuncul: 9, bisaPalsu: true, rapuh: false, atributPossible: ["tabung_asli", "tanda_pabrik"] },
    { id: "lampu_belajar", nama: "Lampu Meja Baca Kap Hijau", ikon: "🛋️", kategori: "rumah", era: 2002, nilaiDasar: 140000, rarity: "langka", bobotMuncul: 9, bisaPalsu: true, rapuh: true, atributPossible: ["jenis_logam", "retak_halus"] },
    { id: "radio_tabung", nama: "Radio Kayu Retro Bekas", ikon: "📻", kategori: "elektronik", era: 1986, nilaiDasar: 146000, rarity: "langka", bobotMuncul: 10, bisaPalsu: true, rapuh: true, atributPossible: ["tabung_asli", "segel_pabrik", "stiker_rri"], lore: ["lore_radio_1"] },
    { id: "teropong_lapangan", nama: "Teropong Binokular Lapangan", ikon: "🔭", kategori: "kamera", era: 2008, nilaiDasar: 151000, rarity: "langka", bobotMuncul: 9, bisaPalsu: true, rapuh: true, atributPossible: ["tanda_pabrik", "retak_halus"] },
    { id: "jam_saku_perak", nama: "Jam Tangan Otomatis Baja", ikon: "⌚", kategori: "aksesoris", era: 1999, nilaiDasar: 156000, rarity: "langka", bobotMuncul: 8, bisaPalsu: true, rapuh: true, atributPossible: ["jenis_logam", "ukiran_dalam", "kelangkaan"] },
    { id: "tv_tabung_mini", nama: "TV Tabung Portabel 14 Inci", ikon: "📺", kategori: "elektronik", era: 1997, nilaiDasar: 162000, rarity: "langka", bobotMuncul: 8, bisaPalsu: false, rapuh: true, atributPossible: ["tabung_asli", "segel_pabrik"] },
    { id: "kamera_kodak", nama: "Kamera SLR Film Mekanik", ikon: "📷", kategori: "kamera", era: 1992, nilaiDasar: 167000, rarity: "langka", bobotMuncul: 8, bisaPalsu: true, rapuh: true, atributPossible: ["rol_film", "tahun_awal"], lore: ["lore_kodak_1"] },
    { id: "mesin_jahit", nama: "Mesin Jahit Meja Besi Bekas", ikon: "🧵", kategori: "rumah", era: 1996, nilaiDasar: 173000, rarity: "langka", bobotMuncul: 8, bisaPalsu: false, rapuh: false, atributPossible: ["jenis_logam", "tanda_pabrik"] },
    { id: "catur_jati", nama: "Papan Catur Kayu Jati Lipat", ikon: "♟️", kategori: "seni", era: 2004, nilaiDasar: 178000, rarity: "langka", bobotMuncul: 8, bisaPalsu: false, rapuh: false, atributPossible: ["ukiran_dalam", "kelangkaan"] },

    // ================= EPIK (12) — Rp190.000 s/d Rp340.000 (Barang Antik Klasik — Muncul di Lv.16–25+) =================
    { id: "sendok_garpu_perak", nama: "Set Sendok & Garpu Perak Antik", ikon: "🍴", kategori: "rumah", era: 1918, nilaiDasar: 196000, rarity: "epik", bobotMuncul: 10, bisaPalsu: true, rapuh: false, atributPossible: ["jenis_logam", "ukiran_dalam", "patina"] },
    { id: "tempat_lilin_kuningan", nama: "Tempat Lilin Kuningan Antik", ikon: "🕯️", kategori: "rumah", era: 1910, nilaiDasar: 209000, rarity: "epik", bobotMuncul: 10, bisaPalsu: true, rapuh: false, atributPossible: ["jenis_logam", "patina", "tanda_pabrik"] },
    { id: "vinyl_band_lokal", nama: "Piringan Hitam Keroncong 1930-an", ikon: "🎶", kategori: "audio", era: 1936, nilaiDasar: 221000, rarity: "epik", bobotMuncul: 9, bisaPalsu: true, rapuh: true, atributPossible: ["tanda_tangan", "kelangkaan", "tahun_awal"] },
    { id: "gilingan_kopi_antik", nama: "Penggiling Kopi Engkol Kayu Antik", ikon: "☕", kategori: "rumah", era: 1915, nilaiDasar: 234000, rarity: "epik", bobotMuncul: 10, bisaPalsu: true, rapuh: false, atributPossible: ["tabung_asli", "tanda_pabrik", "patina"] },
    { id: "guci_keramik_biru", nama: "Guci Porselen Biru Putih Kuno", ikon: "🏺", kategori: "rumah", era: 1905, nilaiDasar: 246000, rarity: "epik", bobotMuncul: 9, bisaPalsu: true, rapuh: true, atributPossible: ["tanda_pabrik", "patina", "retak_halus"] },
    { id: "cermin_perak_antik", nama: "Cermin Rias Perak Ukir Barok", ikon: "🪞", kategori: "aksesoris", era: 1912, nilaiDasar: 259000, rarity: "epik", bobotMuncul: 9, bisaPalsu: true, rapuh: true, atributPossible: ["jenis_logam", "ukiran_dalam", "patina"] },
    { id: "kamera_tlr", nama: "Kamera Antik Lensa Kembar (TLR)", ikon: "📷", kategori: "kamera", era: 1949, nilaiDasar: 271000, rarity: "epik", bobotMuncul: 9, bisaPalsu: true, rapuh: true, atributPossible: ["rol_film", "segel_pabrik", "tahun_awal"] },
    { id: "nampan_perak_ukir", nama: "Nampan Perak Ukir Gagang Klasik", ikon: "🪙", kategori: "rumah", era: 1904, nilaiDasar: 284000, rarity: "epik", bobotMuncul: 10, bisaPalsu: true, rapuh: false, atributPossible: ["jenis_logam", "ukiran_dalam", "patina"] },
    { id: "lonceng_meja_kuningan", nama: "Lonceng Meja Kuningan Kolonial", ikon: "🔔", kategori: "aksesoris", era: 1909, nilaiDasar: 296000, rarity: "epik", bobotMuncul: 8, bisaPalsu: true, rapuh: false, atributPossible: ["jenis_logam", "tahun_awal", "patina"] },
    { id: "gramofon_kuningan", nama: "Gramofon Corong Kuningan Antik", ikon: "🎺", kategori: "audio", era: 1928, nilaiDasar: 309000, rarity: "epik", bobotMuncul: 8, bisaPalsu: true, rapuh: true, atributPossible: ["jenis_logam", "tabung_asli", "patina"] },
    { id: "teko_perak_kolonial", nama: "Teko Perak Ukir Bangsawan", ikon: "🫖", kategori: "rumah", era: 1902, nilaiDasar: 321000, rarity: "epik", bobotMuncul: 8, bisaPalsu: true, rapuh: false, atributPossible: ["jenis_logam", "ukiran_dalam", "patina"] },
    { id: "lukisan_pemandangan", nama: "Lukisan Klasik Hindia Mooi Indie", ikon: "🖼️", kategori: "seni", era: 1934, nilaiDasar: 334000, rarity: "epik", bobotMuncul: 8, bisaPalsu: true, rapuh: true, atributPossible: ["tanda_tangan", "perbaikan_lama", "patina"], lore: ["lore_lukisan_1"] },

    // ================= LEGENDARIS (11) — Rp345.000 s/d Rp550.000 (Barang Antik Pusaka & Bangsawan — Muncul di Lv.16–25+) =================
    { id: "kitab_kulit_kuno", nama: "Kitab Manuskrip Sampul Kulit Tua", ikon: "📖", kategori: "seni", era: 1878, nilaiDasar: 355000, rarity: "legendaris", bobotMuncul: 10, bisaPalsu: true, rapuh: true, atributPossible: ["naskah_terlipat", "tanda_tangan", "tahun_awal"] },
    { id: "uang_kuno_voc", nama: "Kotak Koin Emas & Perak VOC", ikon: "🪙", kategori: "seni", era: 1790, nilaiDasar: 374000, rarity: "legendaris", bobotMuncul: 9, bisaPalsu: true, rapuh: false, atributPossible: ["jenis_logam", "tahun_awal", "kelangkaan", "patina"] },
    { id: "keris_pusaka_mini", nama: "Kompas & Peta Pelayaran Kuno", ikon: "🧭", kategori: "seni", era: 1892, nilaiDasar: 392000, rarity: "legendaris", bobotMuncul: 9, bisaPalsu: true, rapuh: true, atributPossible: ["jenis_logam", "ukiran_dalam", "kelangkaan", "patina"] },
    { id: "teropong_kapten", nama: "Teropong Bintang Kuningan Kapten", ikon: "🔭", kategori: "kamera", era: 1885, nilaiDasar: 411000, rarity: "legendaris", bobotMuncul: 9, bisaPalsu: true, rapuh: true, atributPossible: ["jenis_logam", "ukiran_dalam", "patina"] },
    { id: "jam_mantel_eropa", nama: "Jam Meja Perunggu Ukir Eropa", ikon: "🕰️", kategori: "aksesoris", era: 1898, nilaiDasar: 429000, rarity: "legendaris", bobotMuncul: 9, bisaPalsu: true, rapuh: true, atributPossible: ["jenis_logam", "ukiran_dalam", "tahun_awal", "patina"] },
    { id: "globe_kuningan_tua", nama: "Bola Dunia Peta Kuno Kuningan", ikon: "🌍", kategori: "seni", era: 1888, nilaiDasar: 448000, rarity: "legendaris", bobotMuncul: 8, bisaPalsu: true, rapuh: true, atributPossible: ["jenis_logam", "tahun_awal", "patina"] },
    { id: "proyektor_bioskop", nama: "Proyektor Bioskop Seluloid 1920", ikon: "📽️", kategori: "elektronik", era: 1924, nilaiDasar: 466000, rarity: "legendaris", bobotMuncul: 8, bisaPalsu: true, rapuh: true, atributPossible: ["tabung_asli", "segel_pabrik", "kelangkaan"] },
    { id: "kotak_musik_emas", nama: "Kotak Musik Silinder Emas Eropa", ikon: "🎼", kategori: "audio", era: 1890, nilaiDasar: 485000, rarity: "legendaris", bobotMuncul: 8, bisaPalsu: true, rapuh: true, atributPossible: ["tabung_asli", "ukiran_dalam", "kelangkaan"] },
    { id: "kursi_ukir_viktoria", nama: "Kursi Ukir Viktoria Motif Bunga", ikon: "🪑", kategori: "rumah", era: 1882, nilaiDasar: 503000, rarity: "legendaris", bobotMuncul: 9, bisaPalsu: true, rapuh: false, atributPossible: ["ukiran_dalam", "kelangkaan", "patina"] },
    { id: "wayang_emas_kuno", nama: "Wayang Kulit Prada Emas Keraton", ikon: "🎭", kategori: "seni", era: 1880, nilaiDasar: 522000, rarity: "legendaris", bobotMuncul: 7, bisaPalsu: true, rapuh: true, atributPossible: ["tanda_tangan", "kelangkaan", "patina"] },
    { id: "keris_pamor_sepuh", nama: "Keris Pusaka Warangka Kayu Ukir", ikon: "🗡️", kategori: "seni", era: 1845, nilaiDasar: 540000, rarity: "legendaris", bobotMuncul: 7, bisaPalsu: true, rapuh: false, atributPossible: ["jenis_logam", "ukiran_dalam", "kelangkaan", "patina"] },
  ];

  // Status ekonomi pengunjung/pembeli (memengaruhi anggaran & gaya menawar)
  const STATUS_EKONOMI = {
    miskin: {
      id: "miskin",
      nama: "Miskin",
      badge: "🪙 Miskin",
      pendek: "🪙 Miskin",
      warna: "#4b5563",
      bg: "#e5e7eb",
      anggaranMaks: 130000,
      faktorTawar: [0.55, 0.72],
      peluangLangsung: 0.10,
    },
    menengah: {
      id: "menengah",
      nama: "Menengah",
      badge: "💵 Menengah",
      pendek: "💵 Menengah",
      warna: "#1d4ed8",
      bg: "#dbeafe",
      anggaranMaks: 380000,
      faktorTawar: [0.70, 0.85],
      peluangLangsung: 0.24,
    },
    kaya: {
      id: "kaya",
      nama: "Orang Kaya",
      badge: "💎 Orang Kaya",
      pendek: "💎 Kaya",
      warna: "#92400e",
      bg: "#fde68a",
      anggaranMaks: 900000,
      faktorTawar: [0.82, 0.96],
      peluangLangsung: 0.45,
    },
  };

  // Tipe pembeli yang datang saat Jaga Lapak
  const PEMBELI = [
    { id: "tukang_kos", nama: "Anak Kos",           pengetahuan: 0.25, statusBobot: { miskin: 70, menengah: 28, kaya: 2 },  preferensi: { rumah: 0.85, elektronik: 0.7, audio: 0.5, kamera: 0.2, seni: 0.15, aksesoris: 0.3 } },
    { id: "anak_muda",  nama: "Kolektor Pemula",    pengetahuan: 0.50, statusBobot: { miskin: 35, menengah: 55, kaya: 10 }, preferensi: { kamera: 0.9, audio: 0.85, aksesoris: 0.7, elektronik: 0.6, seni: 0.4, rumah: 0.25 } },
    { id: "turis",      nama: "Turis Wisatawan",    pengetahuan: 0.30, statusBobot: { miskin: 10, menengah: 60, kaya: 30 }, preferensi: { seni: 0.85, rumah: 0.7, aksesoris: 0.75, kamera: 0.6, audio: 0.5, elektronik: 0.35 } },
    { id: "kafe_retro", nama: "Pemilik Kafe Retro", pengetahuan: 0.55, statusBobot: { miskin: 5,  menengah: 55, kaya: 40 }, preferensi: { elektronik: 0.9, audio: 0.85, rumah: 0.8, seni: 0.7, kamera: 0.5, aksesoris: 0.45 } },
    { id: "kolektor",   nama: "Kolektor Senior",    pengetahuan: 0.88, statusBobot: { miskin: 0,  menengah: 20, kaya: 80 }, preferensi: { seni: 0.95, kamera: 0.9, elektronik: 0.85, aksesoris: 0.85, audio: 0.85, rumah: 0.4 } },
  ];

  // Cerita tersembunyi (Lore) berbasis data — hadiah uang selaras dengan rentang harga rarity barangnya
  const LORE = [
    {
      id: "lore_radio_1",
      templateId: "radio_tabung",
      pemicuAtribut: "stiker_rri",
      judul: "Stiker Studio RRI 1957",
      teks: "Di balik panel belakang terdapat stiker servis dari studio siaran RRI daerah, lengkap dengan catatan tangan teknisi tentang siaran malam bersejarah.",
      pilihan: [
        { teks: "Jual langsung ke kolektor (Rp70.000)", efek: { uang: 70000, reputasi: 2, hapusItem: true } },
        { teks: "Sumbangkan ke museum penyiaran (+20 Reputasi)", efek: { reputasi: 20, hapusItem: true } },
        { teks: "Simpan dulu (nilai cerita tetap menempel)", efek: { reputasi: 3 } },
      ],
    },
    {
      id: "lore_ketik_1",
      templateId: "mesin_ketik",
      pemicuAtribut: "naskah_terlipat",
      judul: "Cerpen yang Belum Terbit",
      teks: "Di bawah pita terselip lembar karbon berisi naskah cerpen tahun 1963 dengan nama pena seorang wartawan lokal.",
      pilihan: [
        { teks: "Jual bersama naskah ke pedagang buku (Rp66.000)", efek: { uang: 66000, reputasi: 1, hapusItem: true } },
        { teks: "Serahkan naskah ke perpustakaan kota (+15 Reputasi, Rp15.000)", efek: { reputasi: 15, uang: 15000 } },
        { teks: "Biarkan di stok untuk dijual sendiri", efek: { reputasi: 2 } },
      ],
    },
    {
      id: "lore_kodak_1",
      templateId: "kamera_kodak",
      pemicuAtribut: "rol_film",
      judul: "Potret Pasar Sidomulyo 1960",
      teks: "Rol film di dalamnya masih tergulung rapi. Label kecilnya bertuliskan: 'Pasar Sidomulyo, pagi lebaran 1960'.",
      pilihan: [
        { teks: "Cuci & jual ke kolektor foto (Rp68.000)", efek: { uang: 68000, hapusItem: true } },
        { teks: "Pajang salinannya di arsip pasar (+18 Reputasi)", efek: { reputasi: 18 } },
      ],
    },
    {
      id: "lore_kaleng_1",
      templateId: "kaleng_biskuit",
      pemicuAtribut: "surat_lama",
      judul: "Surat Cinta dalam Kaleng",
      teks: "Di dasar kaleng ada seikat surat cinta beramplop kuning dan foto hitam-putih sepasang pengantin muda dengan alamat kampung sebelah.",
      pilihan: [
        { teks: "Kembalikan ke keluarga asalnya (+12 Reputasi, Rp12.000)", efek: { reputasi: 12, uang: 12000, hapusItem: true } },
        { teks: "Simpan rapi di dalam kaleng", efek: {} },
      ],
    },
    {
      id: "lore_lukisan_1",
      templateId: "lukisan_pemandangan",
      pemicuAtribut: "tanda_tangan",
      judul: "Tanda Tangan di Balik Cat",
      teks: "Sinar UV menyingkap goresan tanda tangan pelukis maestro daerah yang sempat dikira hilang sejak 1958!",
      pilihan: [
        { teks: "Jual ke galeri swasta (Rp100.000)", efek: { uang: 100000, reputasi: 5, hapusItem: true } },
        { teks: "Pinjamkan/sumbang ke museum seni (+35 Reputasi)", efek: { reputasi: 35, hapusItem: true } },
        { teks: "Pajang sendiri di lapak!", efek: { reputasi: 8 } },
      ],
    },
  ];

  // Upgrade yang bisa dibeli saat Evaluasi Malam
  const UPGRADES = [
    { id: "etalase",     nama: "Meja Lipat Tambahan", ikon: "🪑", maks: 4, hargaDasar: 150000, ket: "+2 Slot Etalase Baru (Pajang lebih banyak)." },
    { id: "lampu_tenda", nama: "Lampu Badai / Tenda", ikon: "🏮", maks: 2, hargaDasar: 90000,  ket: "Buka Lebih Malam (+1 Jam Jaga Lapak)." },
    { id: "bengkel",     nama: "Mesin Poles Karat",   ikon: "⚙️", maks: 3, hargaDasar: 250000, ket: "Zona hijau restorasi lebih lebar & aman." },
    { id: "lidah_emas",  nama: "Skill: Lidah Emas",   ikon: "🗣️", maks: 3, hargaDasar: 120000, ket: "+8 Skill Menawar & harga penjual lebih lunak." },
    { id: "energi",      nama: "Kopi & Istirahat",    ikon: "⚡", maks: 4, hargaDasar: 150000, ket: "+2 Energi Maksimum setiap pagi." },
    { id: "stok",        nama: "Gudang Mini",         ikon: "📦", maks: 4, hargaDasar: 180000, ket: "+4 Kapasitas Stok gudang." },
    { id: "inspeksi",    nama: "Lensa Presisi",       ikon: "🔬", maks: 3, hargaDasar: 250000, ket: "+10% peluang mengungkap atribut tersembunyi." },
  ];

  // Event harian acak
  const EVENTS = [
    { id: "cerah", nama: "Hari Cerah", ikon: "☀️", pengunjungMod: 1.0, ket: "Pasar ramai seperti biasa." },
    { id: "hujan", nama: "Hujan Deras", ikon: "🌧️", pengunjungMod: 0.65, ket: "Pengunjung lebih sedikit dari biasanya." },
    { id: "festival", nama: "Festival Kota", ikon: "🎪", pengunjungMod: 1.5, ket: "Banyak turis dan pembeli datang mencari barang unik!" },
    { id: "viral_kamera", nama: "Film Analog Viral", ikon: "📈", pengunjungMod: 1.15, trenBoost: { kamera: 1.4, audio: 1.2 }, ket: "Harga kamera & audio sedang naik!" },
    { id: "kolektor_datang", nama: "Komunitas Antik Berkunjung", ikon: "🎩", pengunjungMod: 1.3, trenBoost: { seni: 1.35, elektronik: 1.25 }, ket: "Kolektor berburu barang seni & elektronik!" },
  ];

  const FASE = [
    { id: "subuh", nama: "1. Berburu",    label: "BERBURU",    targetStation: "pasar_subuh", note: "Jalan ke Pasar Subuh / Garage Sale, lalu beli barang bekas murah." },
    { id: "pagi",  nama: "2. Inspeksi",   label: "INSPEKSI",   targetStation: "pasar_subuh", note: "Pakai 4 alat (termasuk Lampu UV) untuk cek keaslian & harga asli." },
    { id: "siang", nama: "3. Restorasi",  label: "RESTORASI",  targetStation: "bengkel",     note: "Bersihkan & perbaiki barang di Meja Bengkel agar nilainya naik." },
    { id: "sore",  nama: "4. Jaga Lapak", label: "JAGA LAPAK", targetStation: "etalase",     note: "Pajang barang di Etalase Kamu, atur harga, lalu klik Panggil Pelanggan." },
    { id: "malam", nama: "5. Evaluasi",   label: "EVALUASI",   targetStation: "kasir",       note: "Cicil utang, beli upgrade, lalu tidur untuk lanjut hari berikutnya." },
  ];

  // Misi Harian & Mingguan
  const MISI_HARIAN = [
    {
      id: "beli_pasar_subuh",
      ikon: "🛒",
      judul: "Beli 2 Barang di Pasar Subuh",
      metrik: "beliPasarSubuh",
      target: 2,
      hadiahUang: 25000,
      hadiahXp: 20,
      hadiahRep: 0,
      format: "count",
    },
    {
      id: "restorasi_bengkel",
      ikon: "🛠️",
      judul: "Restorasi 1 Barang di Bengkel",
      metrik: "restorasiBerhasil",
      target: 1,
      hadiahUang: 15000,
      hadiahXp: 15,
      hadiahRep: 0,
      format: "count",
    },
    {
      id: "jual_etalase",
      ikon: "🏪",
      judul: "Jual 2 Barang di Etalase",
      metrik: "jualEtalase",
      target: 2,
      hadiahUang: 40000,
      hadiahXp: 30,
      hadiahRep: 0,
      format: "count",
    },
  ];

  const MISI_MINGGUAN = [
    {
      id: "omzet_mingguan",
      ikon: "💰",
      judul: "Kumpulkan Omzet Rp500.000",
      metrik: "omzet",
      target: 500000,
      hadiahUang: 100000,
      hadiahXp: 100,
      hadiahRep: 0,
      format: "rupiah",
    },
    {
      id: "langka_mingguan",
      ikon: "💎",
      judul: "Temukan 1 Barang Langka",
      metrik: "temukanLangka",
      target: 1,
      hadiahUang: 75000,
      hadiahXp: 0,
      hadiahRep: 1,
      format: "count",
    },
    {
      id: "jual_mingguan",
      ikon: "📦",
      judul: "Jual 10 Barang di Etalase",
      metrik: "jualEtalase",
      target: 10,
      hadiahUang: 60000,
      hadiahXp: 50,
      hadiahRep: 0,
      format: "count",
    },
  ];

  // Pemetaan gambar ilustrasi (barang lain memakai SVG unik ligne-claire di art.js)
  const ITEM_IMAGES = {
    radio_tabung: "assets/item_radio.jpg",
    vinyl_band_lokal: "assets/item_vinyl.jpg",
  };

  const NPC_IMAGES = {
    collector: "assets/npc_collector.jpg",
    woman: "assets/npc_woman.jpg",
  };

  // --- Sistem Mata Uang Premium "Diamond" (Rp5.000 = 50 DM, Rp10.000 = 170 DM, Rp20.000 = 400 DM) ---
  const PAKET_DIAMOND = [
    {
      paketId: "pemula",
      nama: "Paket Pemula",
      ikon: "💎",
      diamond: 50,
      bonus: 0,
      total: 50,
      harga: 5000,
      badge: "",
      ket: "Cocok untuk coba-coba boost energi & refresh lapak.",
    },
    {
      paketId: "laris",
      nama: "Paling Laris",
      ikon: "💠",
      diamond: 100,
      bonus: 70,
      total: 170,
      harga: 10000,
      badge: "PALING LARIS",
      ket: "Hemat & favorit juragan! Bonus +70 Diamond gratis.",
    },
    {
      paketId: "juragan",
      nama: "Juragan Antik",
      ikon: "👑",
      diamond: 200,
      bonus: 200,
      total: 400,
      harga: 20000,
      badge: "NILAI TERBAIK",
      ket: "Stok melimpah untuk ekspansi cepat & berburu barang langka! Bonus +200 DM.",
    },
  ];

  // Kode redeem uji coba (validasi 1x per save data via state.kodeTerpakai)
  const KODE_REDEEM = {
    SIDOMULYO2026: { diamond: 10, label: "Bonus Komunitas Sidomulyo 2026" },
    AWALMAIN: { diamond: 10, label: "Hadiah Selamat Datang Pemain Baru" },
    "STPN-84K9M": {
      diamond: 50,
      label: "Kompensasi Top-Up Rp5.000 (khusus @Setipin)",
      onlyUser: "setipin",
      oneTimePerAccount: true,
    },
  };

  const TUKAR_DIAMOND = [
    {
      id: "isi_energi",
      ikon: "⚡",
      nama: "Isi Penuh Energi",
      biaya: 1,
      ket: "Energi langsung penuh kembali ke batas maksimal hari ini.",
    },
    {
      id: "percepat_restorasi",
      ikon: "🛠️",
      nama: "Percepat Restorasi",
      biaya: 3,
      ket: "Selesaikan restorasi instan (kondisi 100%) pada 1 barang stok.",
    },
    {
      id: "modal_cepat",
      ikon: "💰",
      nama: "Uang Modal Cepat",
      biaya: 10,
      ket: "Langsung tambah saldo kas +Rp250.000 untuk berburu & cicil utang.",
    },
    {
      id: "refresh_pasar",
      ikon: "🔄",
      nama: "Tiket Refresh Stok Pasar Subuh",
      biaya: 1,
      ket: "Acak ulang seluruh daftar barang di Pasar Subuh sekarang juga (tanpa biaya energi).",
    },
  ];

  // --- Sistem Achievement / Pencapaian (semua hadiah berupa uang tunai < Rp125.000) ---
  const ACHIEVEMENTS = [
    // A. Katalog Koleksi (total 62 barang)
    {
      id: "kol_5",
      kategori: "koleksi",
      ikon: "🏆",
      nama: "Pemburu Loak Pemula",
      ket: "Temukan 5 barang di Katalog Koleksi.",
      metrik: "katalog",
      target: 5,
      hadiahUang: 10000,
      format: "count",
    },
    {
      id: "kol_15",
      kategori: "koleksi",
      ikon: "🧭",
      nama: "Kolektor Sidomulyo",
      ket: "Temukan 15 barang di Katalog Koleksi.",
      metrik: "katalog",
      target: 15,
      hadiahUang: 20000,
      format: "count",
    },
    {
      id: "kol_31",
      kategori: "koleksi",
      ikon: "📚",
      nama: "Setengah Jalan",
      ket: "Temukan 31 barang (50% Katalog).",
      metrik: "katalog",
      target: 31,
      hadiahUang: 45000,
      format: "count",
    },
    {
      id: "kol_62",
      kategori: "koleksi",
      ikon: "👑",
      nama: "Sultannya Pasar Loak",
      ket: "Lengkapi semua 62 barang di Katalog Koleksi.",
      metrik: "katalog",
      target: 62,
      hadiahUang: 100000,
      format: "count",
    },
    // B. Jualan & Restorasi
    {
      id: "jual_1",
      kategori: "usaha",
      ikon: "🧾",
      nama: "Penglaris Pertama",
      ket: "Berhasil menjual 1 barang.",
      metrik: "totalTerjual",
      target: 1,
      hadiahUang: 5000,
      format: "count",
    },
    {
      id: "jual_20",
      kategori: "usaha",
      ikon: "🏪",
      nama: "Pedagang Ulung",
      ket: "Berhasil menjual 20 barang.",
      metrik: "totalTerjual",
      target: 20,
      hadiahUang: 25000,
      format: "count",
    },
    {
      id: "restorasi_5",
      kategori: "usaha",
      ikon: "🧰",
      nama: "Tangan Ajaib",
      ket: "Berhasil merestorasi 5 barang di Bengkel.",
      metrik: "totalRestorasi",
      target: 5,
      hadiahUang: 15000,
      format: "count",
    },
    // C. Kekayaan & Utang
    {
      id: "uang_500rb",
      kategori: "kekayaan",
      ikon: "💰",
      nama: "Mulai Tajir",
      ket: "Kumpulkan uang kas mencapai Rp500.000.",
      metrik: "uang",
      target: 500000,
      hadiahUang: 15000,
      format: "rupiah",
    },
    {
      id: "uang_2jt",
      kategori: "kekayaan",
      ikon: "💎",
      nama: "Juragan Muda",
      ket: "Kumpulkan uang kas mencapai Rp2.000.000.",
      metrik: "uang",
      target: 2000000,
      hadiahUang: 35000,
      format: "rupiah",
    },
    {
      id: "bebas_utang",
      kategori: "kekayaan",
      ikon: "🎉",
      nama: "Bebas Utang!",
      ket: "Lunasi seluruh Utang Warisan (Rp0).",
      metrik: "utangLunas",
      target: 1,
      hadiahUang: 120000,
      format: "bool",
    },
  ];

  // Index lookup cepat
  const TEMPLATE_MAP = Object.fromEntries(TEMPLATES.map((t) => [t.id, t]));

  // Proteksi anti-tamper: bekukan seluruh data katalog statis agar tidak bisa diubah dari Console/DevTools
  function deepFreeze(obj) {
    if (!obj || typeof obj !== "object" || Object.isFrozen(obj)) return obj;
    Object.freeze(obj);
    for (const key of Object.keys(obj)) {
      deepFreeze(obj[key]);
    }
    return obj;
  }

  return deepFreeze({
    CONFIG,
    KATEGORI,
    RARITY,
    ATRIBUT,
    ALAT,
    SUMBER,
    AKSI_RESTORASI,
    TEMPLATES,
    TEMPLATE_MAP,
    STATUS_EKONOMI,
    PEMBELI,
    LORE,
    UPGRADES,
    EVENTS,
    FASE,
    MISI_HARIAN,
    MISI_MINGGUAN,
    PAKET_DIAMOND,
    KODE_REDEEM,
    TUKAR_DIAMOND,
    ACHIEVEMENTS,
    ITEM_IMAGES,
    NPC_IMAGES,
  });
})();
