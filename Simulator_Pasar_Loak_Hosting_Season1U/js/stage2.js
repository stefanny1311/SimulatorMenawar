/**
 * SIMULATOR PASAR LOAK — STAGE 2: RUKO & GALERI BARANG ANTIK (js/stage2.js)
 * -------------------------------------------------------------------------
 * Modul terpisah untuk seluruh logika & data Stage 2 (Pusat Kota):
 * 1. Lelang Kota (Beli di Lelang 5 ronde & Titip Lelang +30% s.d. +80%)
 * 2. Etalase Kaca Sultan (4 slot VIP, bonus kategori sorotan +15%–30%)
 * 3. Kolektor Khusus (Komisi VIP harian berhadiah Uang + Rep Kota + Diamond)
 * 4. Workshop Profesional (Alat Pro, Sertifikasi Keaslian, Asisten Bengkel)
 * 5. Sistem Reputasi Kota (Level 1–5 & syarat Distrik VIP / Stage 3)
 *
 * Seluruh properti state tetap kompatibel dengan Save/Load & Supabase.
 */
window.Loak = window.Loak || {};

window.Loak.Stage2 = (() => {
  const HARGA_ALAT_PRO = 350000;
  const HARGA_ASISTEN = 250000;
  const BIAYA_SERTIFIKASI = 45000;
  const BIAYA_RESTORASI_PRO = 15000;
  const MODAL_PINDAHAN = 1000000;
  const KAP_ETALASE_SULTAN = 4;

  const REPUTASI_LEVELS = [
    { level: 1, minRep: 0,   nama: "Pendatang Baru Kota",  perk: "Akses Ruko & Lelang Kota Harian" },
    { level: 2, minRep: 40,  nama: "Kurator Muda",         perk: "Bonus Etalase Sultan +5% tambahan" },
    { level: 3, minRep: 110, nama: "Pemilik Galeri VIP",   perk: "Terbuka Distrik Galeri VIP & Komisi Langka" },
    { level: 4, minRep: 220, nama: "Maestro Barang Antik", perk: "Potensi Titip Lelang naik hingga +80%" },
    { level: 5, minRep: 360, nama: "Legenda Pusat Kota",   perk: "Syarat Teaser Stage 3 (Rumah Impian) Terpenuhi!" },
  ];

  const KATEGORI_SOROTAN_POOL = [
    { id: "elektronik", nama: "Elektronik Klasik", ikon: "📻" },
    { id: "seni",       nama: "Seni & Koleksi",    ikon: "🖼️" },
    { id: "aksesoris",  nama: "Jam & Perhiasan",   ikon: "⌚" },
    { id: "audio",      nama: "Musik & Audio",     ikon: "🎵" },
  ];

  const DUEL_TIERS = {
    miskin: {
      id: "miskin",
      label: "Miskin (Murah)",
      ikon: "🟢",
      step: 10000,
      minEst: 50000,
      maxEst: 120000,
      capMin: 0.50,
      capMax: 0.65,
      aggression: 0.35,
      rarities: ["umum", "tidak_umum"],
      npcs: [
        { nama: "Pak Darto", sifat: "Hemat & Hati-hati", avatar: "assets/npc_collector.jpg" },
        { nama: "Mang Udin", sifat: "Pedagang Kecil", avatar: "assets/npc_collector.jpg" },
        { nama: "Bu Sri", sifat: "Penawar Teliti", avatar: "assets/npc_woman.jpg" },
      ],
    },
    menengah: {
      id: "menengah",
      label: "Menengah (Sedang)",
      ikon: "🟡",
      step: 25000,
      minEst: 120000,
      maxEst: 300000,
      capMin: 0.65,
      capMax: 0.82,
      aggression: 0.60,
      rarities: ["tidak_umum", "langka"],
      npcs: [
        { nama: "Mas Reyhan", sifat: "Penantang Imbang", avatar: "assets/npc_collector.jpg" },
        { nama: "Mbak Sari", sifat: "Kolektor Muda", avatar: "assets/npc_woman.jpg" },
        { nama: "Ko Hendra", sifat: "Cermat & Sabar", avatar: "assets/npc_collector.jpg" },
      ],
    },
    kaya: {
      id: "kaya",
      label: "Kaya (Agresif)",
      ikon: "🔴",
      step: 50000,
      minEst: 250000,
      maxEst: 600000,
      capMin: 0.80,
      capMax: 1.05,
      aggression: 0.80,
      rarities: ["langka", "epik", "legendaris"],
      npcs: [
        { nama: "Nyonya Hartati", sifat: "Modal Besar", avatar: "assets/npc_woman.jpg" },
        { nama: "Juragan Bram", sifat: "Sangat Agresif", avatar: "assets/npc_collector.jpg" },
        { nama: "Bos Wijaya", sifat: "Sultan Kolektor", avatar: "assets/npc_collector.jpg" },
      ],
    },
  };

  const NPC_LELANG = ["Raka Galeri", "Nyonya Hartati", "Baron Gunawan"];
  const NPC_VIP_BUYERS = [
    { nama: "Sultan Hendra",  tipe: "Sultan",   multMin: 0.96, multMax: 1.08 },
    { nama: "Turis Kenji",    tipe: "Turis",    multMin: 0.92, multMax: 1.05 },
    { nama: "Kolektor Arini", tipe: "Kolektor", multMin: 0.95, multMax: 1.10 },
  ];
  const NPC_KOMISI = ["Prof. Widya", "Bapak Darmanto", "Nona Clarissa", "Dr. Santoso"];

  const BIAYA_SERTIFIKASI_CEPAT = 15000;
  const HARGA_KACA_PEMBESAR = 120000;
  const HARGA_TAS_BESAR = 150000;
  const HARGA_KOPI_HITAM = 5000;
  const HARGA_KOPI_SUSU = 10000;

  const RENOVASI_AREAS = [
    { id: "halaman",    nama: "Halaman & Pagar", ikon: "🌳", hargaDasar: 150000, ket: "Membersihkan halaman & pagar rumah tua." },
    { id: "ruang_tamu", nama: "Ruang Tamu",      ikon: "🛋️", hargaDasar: 220000, ket: "Pajang koleksi restorasi terbaikmu." },
    { id: "kamar_tidur",nama: "Kamar Tidur",     ikon: "🛏️", hargaDasar: 260000, ket: "Istirahat nyaman & buff energi permanen." },
    { id: "gudang",     nama: "Gudang Belakang", ikon: "📦", hargaDasar: 200000, ket: "Sumber barang antik gratis harian." },
  ];

  const txLastAt = {};
  function allowTx(key, cooldownMs = 350) {
    const now = Date.now();
    if (txLastAt[key] && now - txLastAt[key] < cooldownMs) return false;
    txLastAt[key] = now;
    return true;
  }

  function isValidPosAmount(v) {
    const n = Number(v);
    return Number.isFinite(n) && n > 0;
  }

  function deepFreeze(obj) {
    if (!obj || typeof obj !== "object" || Object.isFrozen(obj)) return obj;
    Object.freeze(obj);
    for (const k of Object.keys(obj)) deepFreeze(obj[k]);
    return obj;
  }

  const E = () => window.Loak.Engine;
  const D = () => window.Loak.DATA;

  function ensureState(state) {
    if (!state || typeof state !== "object") return;
    if (state.stageAktif !== "pusat_kota") state.stageAktif = "sidomulyo";
    if (typeof state.stage2Unlocked !== "boolean") state.stage2Unlocked = false;
    state.reputasiKota = Math.max(0, Math.floor(Number(state.reputasiKota) || 0));
    state.levelReputasiKota = hitungLevelReputasi(state.reputasiKota).level;
    if (!Array.isArray(state.etalaseSultan)) state.etalaseSultan = [];
    if (!Array.isArray(state.pesananKolektor)) state.pesananKolektor = [];
    if (typeof state.asistenBengkelAktif !== "boolean") state.asistenBengkelAktif = false;
    if (typeof state.alatRestorasiPro !== "boolean") state.alatRestorasiPro = false;
    if (typeof state.punyaKacaPembesar !== "boolean") state.punyaKacaPembesar = false;
    if (typeof state.punyaTasBesar !== "boolean") state.punyaTasBesar = false;
    if (typeof state.bonusLelangAktif !== "boolean") state.bonusLelangAktif = false;
    if (!state.renovasiRumah || typeof state.renovasiRumah !== "object") {
      state.renovasiRumah = { halaman: 0, ruang_tamu: 0, kamar_tidur: 0, gudang: 0 };
    } else {
      for (const a of RENOVASI_AREAS) {
        state.renovasiRumah[a.id] = Math.max(0, Math.min(3, Math.floor(Number(state.renovasiRumah[a.id]) || 0)));
      }
    }
    if (state.lelangAktif !== null && typeof state.lelangAktif !== "object") state.lelangAktif = null;
  }

  function hitungLevelReputasi(rep) {
    const r = Math.max(0, Math.floor(Number(rep) || 0));
    let cur = REPUTASI_LEVELS[0];
    for (const lv of REPUTASI_LEVELS) {
      if (r >= lv.minRep) cur = lv;
    }
    const next = REPUTASI_LEVELS.find((x) => x.level === cur.level + 1) || null;
    return { ...cur, nextRep: next ? next.minRep : cur.minRep, isMax: !next };
  }

  function tambahReputasiKota(state, jumlah) {
    ensureState(state);
    const prevLv = state.levelReputasiKota;
    state.reputasiKota = Math.max(0, state.reputasiKota + Math.round(jumlah));
    const info = hitungLevelReputasi(state.reputasiKota);
    state.levelReputasiKota = info.level;
    const naikLevel = info.level > prevLv;
    return { reputasiKota: state.reputasiKota, level: info.level, naikLevel, nama: info.nama };
  }

  function getKategoriSorotanHariIni(state) {
    const idx = Math.max(0, (Number(state?.hari) || 1) - 1) % KATEGORI_SOROTAN_POOL.length;
    return KATEGORI_SOROTAN_POOL[idx];
  }

  function estimasiHargaItem(state, item) {
    const eng = E();
    if (!item) return 0;
    const base = eng.hitungNilaiAsli ? eng.hitungNilaiAsli(item, state.pasar) : (item.hargaBeli || 80000) * 1.4;
    const certBonus = item.sertifikatAsli ? 1.25 : 1.0;
    return eng.roundRp(base * certBonus);
  }

  // --- 1. Lelang Kota: Duel Lelang 1v1 vs NPC (Beli & Titip Lelang) ---
  function generateLelangHarian(state, tierChoice = "menengah") {
    ensureState(state);
    const eng = E();
    const data = D();
    const resolvedTier =
      tierChoice === "acak" || !DUEL_TIERS[tierChoice]
        ? ["miskin", "menengah", "kaya"][Math.floor(Math.random() * 3)]
        : tierChoice;
    const tier = DUEL_TIERS[resolvedTier];
    const npc = tier.npcs[Math.floor(Math.random() * tier.npcs.length)];

    const pool = (data.TEMPLATES || []).filter((t) => tier.rarities.includes(t.rarity));
    const pickedTpl = pool[Math.floor(Math.random() * pool.length)] || (data.TEMPLATES && data.TEMPLATES[0]);
    const isFake = Boolean(pickedTpl && pickedTpl.bisaPalsu && Math.random() < 0.08);
    const atrPool = pickedTpl && Array.isArray(pickedTpl.atributPossible) ? pickedTpl.atributPossible : [];
    const chosenAtr = atrPool.length ? [atrPool[Math.floor(Math.random() * atrPool.length)]] : [];
    const kondisi = 65 + Math.floor(Math.random() * 21); // 65%–85%

    // Pastikan estimasi jual jatuh sesuai rentang harga kelas lawan
    const rawEst = pickedTpl ? (pickedTpl.nilaiDasar || 140000) : 140000;
    const estimasiJual = eng.roundRp(
      Math.max(tier.minEst, Math.min(tier.maxEst, rawEst * (0.85 + Math.random() * 0.35)))
    );

    const item = {
      uid: eng.newUid ? eng.newUid() : "auc_itm_" + Date.now().toString(36) + Math.floor(Math.random() * 999),
      templateId: pickedTpl ? pickedTpl.id : "radio_tabung",
      kondisi,
      keaslian: isFake ? "replika" : "asli",
      keaslianTerungkap: false,
      atributTersembunyi: chosenAtr,
      atributTerungkap: [],
      alatSudahDipakai: [],
      patinaHilang: false,
      loreTerbuka: false,
      sertifikatAsli: false,
      tersertifikasi: false,
      hargaBeli: eng.roundRp(estimasiJual * 0.45),
      estimasiSeed: Math.random(),
      terjualAtauPergi: false,
    };

    // Unsur mood acak ±10% agar duel selalu menegangkan (kadang Miskin nekat menang, kadang Kaya mundur cepat)
    const moodDelta = (Math.random() * 0.2) - 0.1;
    const capRatio = Math.max(0.38, tier.capMin + Math.random() * (tier.capMax - tier.capMin) + moodDelta);
    const npcMaxBid = eng.roundRp(estimasiJual * capRatio);
    const startBid = eng.roundRp(estimasiJual * 0.38);

    const tpl = (data.TEMPLATE_MAP && data.TEMPLATE_MAP[item.templateId]) || {
      nama: "Barang Antik",
      rarity: tier.rarities[0],
      kategori: "seni",
    };

    state.lelangAktif = {
      id: "duel_" + Date.now().toString(36),
      hari: state.hari || 1,
      tierChoice,
      tierId: resolvedTier,
      tierLabel: tier.label,
      tierIkon: tier.ikon,
      step: tier.step,
      npc,
      npcMaxBid,
      npcAggression: tier.aggression,
      npcMood: moodDelta >= 0.04 ? "tinggi" : moodDelta <= -0.04 ? "rendah" : "normal",
      npcDialog: `Saya tertarik dengan ${tpl.nama} ini! Berani adu tawar?`,
      estimasiJual,
      item,
      hargaAwal: startBid,
      bidTertinggi: startBid,
      pemimpin: npc.nama,
      ronde: 1,
      maksRonde: 3,
      selesai: false,
      hasil: null,
      riwayat: [`Duel dibuka! ${npc.nama} (${tier.label}) membuka tawaran ${eng.formatRp(startBid)}.`],
    };
    return state.lelangAktif;
  }

  function bidLelang(state, aksi) {
    ensureState(state);
    const eng = E();
    const auc = state.lelangAktif;
    if (!auc || auc.selesai) return { ok: false, pesan: "Tidak ada duel lelang aktif saat ini." };

    // Normalisasi bila save lama memiliki objek lelang format lama
    const step = Number(auc.step) || 25000;
    const npcName = auc.npc?.nama || auc.pemimpin || "NPC";
    const maksRonde = Number(auc.maksRonde) || 3;
    const tplNama = D().TEMPLATE_MAP[auc.item?.templateId]?.nama || "Barang Antik";

    if (aksi === "skip" || aksi === "mundur") {
      auc.selesai = true;
      auc.hasil = "kalah";
      auc.pemimpin = npcName;
      auc.npcDialog = "Hehe, terima kasih sudah mengalah! Barang ini milikku sekarang.";
      auc.riwayat.unshift(`Kamu mundur. ${npcName} membawa pulang ${tplNama}.`);
      return {
        ok: true,
        selesai: true,
        menang: false,
        pesan: `😢 KALAH LELANG! ${npcName} membawa pulang ${tplNama}.`,
      };
    }

    const inc = Number(aksi) || step;
    const myBid = auc.bidTertinggi + inc;
    if ((Number(state.uang) || 0) < myBid) {
      return { ok: false, pesan: `Uang Kurang! Butuh ${eng.formatRp(myBid)}.` };
    }

    auc.bidTertinggi = myBid;
    auc.pemimpin = "Kamu";
    auc.riwayat.unshift(`Ronde ${auc.ronde}/${maksRonde}: Kamu menaikkan ke ${eng.formatRp(myBid)}!`);

    const selesaikanMenang = (alasan) => {
      const cap = eng.kapStok(state);
      if (state.stok.length >= cap) {
        auc.selesai = true;
        auc.hasil = "stok_penuh";
        return { ok: false, pesan: `Stok penuh (${state.stok.length}/${cap})! Kosongkan 1 slot stok dulu.` };
      }
      state.uang -= auc.bidTertinggi;
      auc.item.hargaBeli = auc.bidTertinggi;
      state.stok.push(auc.item);
      state.katalog[auc.item.templateId] = true;
      const repGain = auc.tierId === "kaya" ? 24 : auc.tierId === "menengah" ? 16 : 10;
      const rep = tambahReputasiKota(state, repGain);
      auc.selesai = true;
      auc.hasil = "menang";
      auc.npcDialog = alasan === "mundur" ? "Wah, kemahalan buat saya... silakan kamu ambil!" : "Hebat! Kamu menang tipis di ronde terakhir.";
      return {
        ok: true,
        selesai: true,
        menang: true,
        pesan: `🎉 MENANG LELANG! ${tplNama} masuk ke Stok (${eng.formatRp(auc.bidTertinggi)}) • +${repGain} Rep Kota${rep.naikLevel ? ` (Lv.${rep.level}!)` : ""}`,
      };
    };

    // Hitung apakah NPC menawar balik berdasarkan batas modal (mood ±10%) & aggression
    const nextNpcBid = auc.bidTertinggi + step;
    const canAfford = nextNpcBid <= (auc.npcMaxBid || auc.estimasiJual * 0.75);
    const aggChance = Number(auc.npcAggression) || 0.55;
    const moodBonus = auc.npcMood === "tinggi" ? 0.14 : auc.npcMood === "rendah" ? -0.15 : 0;
    const kopiLuck = state.bonusLelangAktif ? -0.12 : 0;
    const npcRaises = canAfford && Math.random() < Math.max(0.12, Math.min(0.95, aggChance + moodBonus + kopiLuck));

    if (!npcRaises) {
      auc.riwayat.unshift(`${npcName} menyerah! Tawaranmu tak terkejar.`);
      return selesaikanMenang("mundur");
    }

    // NPC menawar balik
    auc.bidTertinggi = nextNpcBid;
    auc.pemimpin = npcName;
    const balasan = ["Aku tawar lagi!", "Belum semudah itu!", "Barang ini harus jadi milikku!"];
    auc.npcDialog = balasan[Math.floor(Math.random() * balasan.length)];
    auc.riwayat.unshift(`Ronde ${auc.ronde}/${maksRonde}: ${npcName} membalas ${eng.formatRp(auc.bidTertinggi)}!`);

    // Jika sudah akhir Ronde 3/3 dan NPC menawar balik paling tinggi -> NPC menang (tanpa potong uang pemain)
    if (auc.ronde >= maksRonde) {
      auc.selesai = true;
      auc.hasil = "kalah";
      auc.npcDialog = "YES! Akhirnya aku menang lelang ini!";
      auc.riwayat.unshift(`Ronde akhir selesai! ${npcName} menang di ${eng.formatRp(auc.bidTertinggi)}.`);
      return {
        ok: true,
        selesai: true,
        menang: false,
        pesan: `😢 KALAH LELANG! ${npcName} membawa pulang ${tplNama} (${eng.formatRp(auc.bidTertinggi)}).`,
      };
    }

    auc.ronde += 1;
    return {
      ok: true,
      selesai: false,
      pesan: `${npcName} membalas ${eng.formatRp(auc.bidTertinggi)}! Ronde ${auc.ronde}/${maksRonde}.`,
    };
  }

  function titipLelang(state, itemUid) {
    ensureState(state);
    const eng = E();
    const idx = state.stok.findIndex((x) => x.uid === itemUid);
    if (idx === -1) return { ok: false, pesan: "Barang tidak ditemukan di stok." };

    const item = state.stok[idx];
    const base = estimasiHargaItem(state, item);
    const kondBonus = (Number(item.kondisi) || 50) >= 85 ? 0.2 : 0.08;
    const certBonus = item.sertifikatAsli ? 0.18 : 0;
    const lvBonus = state.levelReputasiKota >= 4 ? 0.12 : 0;
    const mult = Math.min(1.8, Math.max(1.3, 1.22 + kondBonus + certBonus + lvBonus + Math.random() * 0.15));
    const hasilJual = eng.roundRp(base * mult);

    state.stok.splice(idx, 1);
    state.uang += hasilJual;
    state.totalTerjual = (state.totalTerjual || 0) + 1;
    const gainRep = Math.round(12 + (mult - 1.2) * 20);
    const rep = tambahReputasiKota(state, gainRep);
    const nama = D().TEMPLATE_MAP[item.templateId]?.nama || "Barang Antik";

    return {
      ok: true,
      hasilJual,
      multPct: Math.round((mult - 1) * 100),
      pesan: `🔨 ${nama} terjual di Lelang Kota seharga ${eng.formatRp(hasilJual)} (+${Math.round((mult - 1) * 100)}%) • +${gainRep} Rep Kota${rep.naikLevel ? ` (Lv.${rep.level}!)` : ""}`,
    };
  }

  // --- 2. Etalase Kaca Sultan (VIP Showcase) ---
  function taruhEtalaseSultan(state, itemUid) {
    ensureState(state);
    if (state.etalaseSultan.length >= KAP_ETALASE_SULTAN) {
      return { ok: false, pesan: `Etalase Kaca Sultan penuh (${KAP_ETALASE_SULTAN}/${KAP_ETALASE_SULTAN}).` };
    }
    const idx = state.stok.findIndex((x) => x.uid === itemUid);
    if (idx === -1) return { ok: false, pesan: "Barang tidak ditemukan di stok." };

    const [item] = state.stok.splice(idx, 1);
    const sorotan = getKategoriSorotanHariIni(state);
    const tpl = D().TEMPLATE_MAP[item.templateId];
    const cocok = tpl && tpl.kategori === sorotan.id;
    const bonusPct = cocok ? (state.levelReputasiKota >= 2 ? 30 : 22) : 15;
    const hargaPajang = E().roundRp(estimasiHargaItem(state, item) * (1 + bonusPct / 100));

    state.etalaseSultan.push({ item, hargaPajang, cocokSorotan: Boolean(cocok), bonusPct });
    return {
      ok: true,
      pesan: `💎 ${tpl?.nama || "Barang"} dipajang di Etalase Kaca Sultan (${E().formatRp(hargaPajang)}, +${bonusPct}%).`,
    };
  }

  function tarikEtalaseSultan(state, slotIdx) {
    ensureState(state);
    const eng = E();
    if (!state.etalaseSultan[slotIdx]) return { ok: false, pesan: "Slot etalase kosong." };
    if (state.stok.length >= eng.kapStok(state)) return { ok: false, pesan: "Stok penuh." };
    const [slot] = state.etalaseSultan.splice(slotIdx, 1);
    state.stok.push(slot.item);
    return { ok: true, pesan: "Barang dikembalikan ke stok." };
  }

  function jualEtalaseSultan(state, slotIdx) {
    ensureState(state);
    const eng = E();
    const slot = state.etalaseSultan[slotIdx];
    if (!slot) return { ok: false, pesan: "Slot etalase kosong." };

    const buyer = NPC_VIP_BUYERS[Math.floor(Math.random() * NPC_VIP_BUYERS.length)];
    const mult = buyer.multMin + Math.random() * (buyer.multMax - buyer.multMin);
    const hargaDeal = eng.roundRp(slot.hargaPajang * mult);
    const nama = D().TEMPLATE_MAP[slot.item.templateId]?.nama || "Barang Antik";

    state.etalaseSultan.splice(slotIdx, 1);
    state.uang += hargaDeal;
    state.totalTerjual = (state.totalTerjual || 0) + 1;
    const repGain = slot.cocokSorotan ? 15 : 10;
    const rep = tambahReputasiKota(state, repGain);

    return {
      ok: true,
      pesan: `🤑 ${buyer.nama} (${buyer.tipe}) membeli ${nama} seharga ${eng.formatRp(hargaDeal)}! • +${repGain} Rep Kota${rep.naikLevel ? ` (Lv.${rep.level}!)` : ""}`,
    };
  }

  // --- 3. Kolektor Khusus (VIP Requests & Commissions) ---
  function ensurePesananKolektor(state) {
    ensureState(state);
    const hari = Number(state.hari) || 1;
    // Hapus pesanan kedaluwarsa
    state.pesananKolektor = state.pesananKolektor.filter((p) => (p.batasHari || 0) >= hari);

    const target = state.levelReputasiKota >= 3 ? 3 : 2;
    const pool = (D().TEMPLATES || []).filter((t) =>
      ["tidak_umum", "langka", "epik", "legendaris"].includes(t.rarity)
    );
    while (state.pesananKolektor.length < target && pool.length > 0) {
      const tpl = pool[Math.floor(Math.random() * pool.length)];
      const npc = NPC_KOMISI[Math.floor(Math.random() * NPC_KOMISI.length)];
      const minKondisi = 80 + Math.floor(Math.random() * 15);
      const isHigh = ["epik", "legendaris"].includes(tpl.rarity);
      state.pesananKolektor.push({
        id: "vip_" + Math.random().toString(36).slice(2, 8),
        npc,
        templateId: tpl.id,
        namaBarang: tpl.nama,
        ikon: tpl.ikon || "🏺",
        minKondisi,
        batasHari: hari + (isHigh ? 4 : 3),
        hadiahUang: E().roundRp((tpl.nilaiDasar || 120000) * (isHigh ? 2.1 : 1.7)),
        hadiahRep: isHigh ? 28 : 16,
        hadiahDiamond: isHigh ? 2 : 1,
      });
    }
    return state.pesananKolektor;
  }

  function serahkanPesananKolektor(state, reqId) {
    ensureState(state);
    const idx = state.pesananKolektor.findIndex((p) => p.id === reqId);
    if (idx === -1) return { ok: false, pesan: "Pesanan kolektor tidak ditemukan." };
    const req = state.pesananKolektor[idx];

    const itemIdx = state.stok.findIndex(
      (it) => it.templateId === req.templateId && (Number(it.kondisi) || 0) >= req.minKondisi
    );
    if (itemIdx === -1) {
      return {
        ok: false,
        pesan: `Belum ada ${req.namaBarang} dengan kondisi ≥${req.minKondisi}% di stok.`,
      };
    }

    state.stok.splice(itemIdx, 1);
    state.pesananKolektor.splice(idx, 1);
    state.uang += req.hadiahUang;
    state.diamond = (Number(state.diamond) || 0) + req.hadiahDiamond;
    const rep = tambahReputasiKota(state, req.hadiahRep);
    return {
      ok: true,
      pesan: `🎁 Pesanan ${req.npc} selesai! +${E().formatRp(req.hadiahUang)}, +${req.hadiahRep} Rep Kota, +${req.hadiahDiamond} Diamond${rep.naikLevel ? ` (Naik Lv.${rep.level}!)` : ""}`,
    };
  }

  // --- 4. Workshop Profesional ---
  function beliAlatPro(state) {
    ensureState(state);
    if (state.alatRestorasiPro) return { ok: false, pesan: "Alat Restorasi Pro sudah aktif!" };
    if ((Number(state.uang) || 0) < HARGA_ALAT_PRO) {
      return { ok: false, pesan: `Butuh ${E().formatRp(HARGA_ALAT_PRO)} untuk Alat Restorasi Pro.` };
    }
    state.uang -= HARGA_ALAT_PRO;
    state.alatRestorasiPro = true;
    return { ok: true, pesan: "🛠️ Alat Restorasi Pro aktif! Risiko gagal turun & Sertifikasi Keaslian terbuka." };
  }

  function sertifikasiItem(state, itemUid) {
    ensureState(state);
    if (!state.alatRestorasiPro) return { ok: false, pesan: "Aktifkan Alat Restorasi Pro terlebih dahulu." };
    const item = state.stok.find((x) => x.uid === itemUid);
    if (!item) return { ok: false, pesan: "Barang tidak ditemukan di stok." };
    if (item.sertifikatAsli || item.tersertifikasi) return { ok: false, pesan: "Barang ini sudah memiliki Sertifikat Keaslian." };
    if ((Number(state.uang) || 0) < BIAYA_SERTIFIKASI) {
      return { ok: false, pesan: `Butuh biaya sertifikasi ${E().formatRp(BIAYA_SERTIFIKASI)}.` };
    }
    state.uang -= BIAYA_SERTIFIKASI;
    item.sertifikatAsli = true;
    item.tersertifikasi = true;
    const rep = tambahReputasiKota(state, 6);
    const nama = D().TEMPLATE_MAP[item.templateId]?.nama || "Barang";
    return {
      ok: true,
      pesan: `📜 ${nama} resmi bersertifikat asli (+25% nilai jual) • +6 Rep Kota${rep.naikLevel ? ` (Lv.${rep.level}!)` : ""}`,
    };
  }

  function bersihkanRestorasiItem(state, itemUid) {
    ensureState(state);
    const item = state.stok.find((x) => x.uid === itemUid);
    if (!item) return { ok: false, pesan: "Barang tidak ditemukan di stok." };
    const curKondisi = Math.round(Number(item.kondisi) || 50);
    if (curKondisi >= 100) return { ok: false, pesan: "Kondisi barang sudah 100% prima!" };
    if ((Number(state.uang) || 0) < BIAYA_RESTORASI_PRO) {
      return { ok: false, pesan: `Butuh biaya restorasi ${E().formatRp(BIAYA_RESTORASI_PRO)}.` };
    }
    state.uang -= BIAYA_RESTORASI_PRO;
    if ((Number(state.energi) || 0) > 0) state.energi -= 1;

    const nama = D().TEMPLATE_MAP[item.templateId]?.nama || "Barang";
    const gain = state.alatRestorasiPro ? 22 : 14;
    item.kondisi = Math.min(100, curKondisi + gain);
    state.totalRestorasi = (state.totalRestorasi || 0) + 1;
    return {
      ok: true,
      pesan: `✨ ${nama} dibersihkan & dipoles (${curKondisi}% → ${item.kondisi}%)!`,
    };
  }

  function rekrutAsisten(state) {
    ensureState(state);
    if (state.asistenBengkelAktif) return { ok: false, pesan: "Asisten Bengkel sudah direkrut!" };
    if ((Number(state.uang) || 0) < HARGA_ASISTEN) {
      return { ok: false, pesan: `Butuh ${E().formatRp(HARGA_ASISTEN)} untuk merekrut Asisten Bengkel.` };
    }
    state.uang -= HARGA_ASISTEN;
    state.asistenBengkelAktif = true;
    return { ok: true, pesan: "👨‍🔧 Asisten Bengkel direkrut! Otomatis membersihkan 1–2 barang kotor di stok." };
  }

  function jalankanAsisten(state) {
    ensureState(state);
    if (!state.asistenBengkelAktif) return { cleaned: 0, pesan: "" };
    const dirty = state.stok.filter((x) => (Number(x.kondisi) || 0) < 92);
    if (dirty.length === 0) return { cleaned: 0, pesan: "Semua barang di stok sudah bersih!" };
    const count = Math.min(dirty.length, Math.random() < 0.5 ? 1 : 2);
    for (let i = 0; i < count; i++) {
      dirty[i].kondisi = Math.min(100, (Number(dirty[i].kondisi) || 50) + 15);
    }
    return {
      cleaned: count,
      pesan: `👨‍🔧 Asisten membersihkan ${count} barang kotor di stok (+15 kondisi).`,
    };
  }

  // --- 5. Kedai Kopi Malam, Sertifikasi Cepat, Alat & Stage 3 Rumah Impian ---
  function minumKopi(state, jenis) {
    if (!allowTx("kopi", 300)) return { ok: false, pesan: "Tunggu sebentar sebelum memesan lagi." };
    ensureState(state);
    const eng = E();
    const maks = eng.energiMaks(state);
    const curE = Number(state.energi) || 0;
    if (curE >= maks) {
      return { ok: false, pesan: `Energi sudah penuh (${curE}/${maks})!` };
    }
    const isSusu = jenis === "susu";
    const harga = isSusu ? HARGA_KOPI_SUSU : HARGA_KOPI_HITAM;
    if (!isValidPosAmount(harga)) return { ok: false, pesan: "Nominal harga tidak valid." };
    const pulih = isSusu ? 6 : 3;
    if ((Number(state.uang) || 0) < harga) {
      return { ok: false, pesan: `Uang tidak cukup! Butuh ${eng.formatRp(harga)}.` };
    }
    state.uang -= harga;
    state.energi = Math.min(maks, curE + pulih);
    if (isSusu) state.bonusLelangAktif = true;
    return {
      ok: true,
      pesan: isSusu
        ? `☕ Kopi Susu Spesial dinikmati! +${pulih} Energi (${state.energi}/${maks}) & bonus keberuntungan lelang aktif!`
        : `☕ Kopi Hitam dinikmati! +${pulih} Energi (${state.energi}/${maks}).`,
    };
  }

  function cekKeaslianCepat(state, itemUid) {
    if (!allowTx("cek_asli", 350)) return { ok: false, pesan: "Transaksi sedang diproses..." };
    ensureState(state);
    const eng = E();
    const item = state.stok.find((x) => x.uid === itemUid);
    if (!item) return { ok: false, pesan: "Barang tidak ditemukan di stok." };
    if (item.tersertifikasi || item.sertifikatAsli) {
      return { ok: false, pesan: "Barang ini sudah mendapat stempel ASLI ✓!" };
    }
    if (!isValidPosAmount(BIAYA_SERTIFIKASI_CEPAT) || (Number(state.uang) || 0) < BIAYA_SERTIFIKASI_CEPAT) {
      return { ok: false, pesan: `Butuh biaya ${eng.formatRp(BIAYA_SERTIFIKASI_CEPAT)} untuk cek keaslian.` };
    }
    state.uang -= BIAYA_SERTIFIKASI_CEPAT;
    item.tersertifikasi = true;
    item.sertifikatAsli = true;
    item.keaslian = "asli";
    item.keaslianTerungkap = true;
    const nama = D().TEMPLATE_MAP[item.templateId]?.nama || "Barang";
    const rep = tambahReputasiKota(state, 5);
    return {
      ok: true,
      pesan: `✅ ${nama} resmi berstempel ASLI ✓ (Nilai jual +25% permanen) • +5 Rep Kota${rep.naikLevel ? ` (Lv.${rep.level}!)` : ""}`,
    };
  }

  function beliKacaPembesar(state) {
    ensureState(state);
    if (state.punyaKacaPembesar) return { ok: false, pesan: "Kaca Pembesar Emas sudah dimiliki!" };
    if ((Number(state.uang) || 0) < HARGA_KACA_PEMBESAR) {
      return { ok: false, pesan: `Butuh ${E().formatRp(HARGA_KACA_PEMBESAR)}.` };
    }
    state.uang -= HARGA_KACA_PEMBESAR;
    state.punyaKacaPembesar = true;
    return { ok: true, pesan: "🔍 Kaca Pembesar Emas aktif! Estimasi barang di Duel Lelang lebih akurat." };
  }

  function beliTasBesar(state) {
    ensureState(state);
    if (state.punyaTasBesar) return { ok: false, pesan: "Tas Kulit Besar sudah dimiliki!" };
    if ((Number(state.uang) || 0) < HARGA_TAS_BESAR) {
      return { ok: false, pesan: `Butuh ${E().formatRp(HARGA_TAS_BESAR)}.` };
    }
    state.uang -= HARGA_TAS_BESAR;
    state.punyaTasBesar = true;
    return { ok: true, pesan: `🎒 Tas Kulit Besar aktif! Kapasitas stok bertambah +2 (kini ${E().kapStok(state)} slot).` };
  }

  function hargaRenovasi(state, areaId) {
    ensureState(state);
    const area = RENOVASI_AREAS.find((a) => a.id === areaId);
    if (!area) return 0;
    const lv = state.renovasiRumah[areaId] || 0;
    return Math.round(area.hargaDasar * Math.pow(1.45, lv));
  }

  function upgradeRumah(state, areaId) {
    ensureState(state);
    const area = RENOVASI_AREAS.find((a) => a.id === areaId);
    if (!area) return { ok: false, pesan: "Area renovasi tidak ditemukan." };
    const lv = state.renovasiRumah[areaId] || 0;
    if (lv >= 3) return { ok: false, pesan: `${area.nama} sudah renovasi maksimal (Lv.3/3)!` };
    const harga = hargaRenovasi(state, areaId);
    if ((Number(state.uang) || 0) < harga) {
      return { ok: false, pesan: `Butuh ${E().formatRp(harga)} untuk renovasi ${area.nama}.` };
    }
    state.uang -= harga;
    state.renovasiRumah[areaId] = lv + 1;
    const rep = tambahReputasiKota(state, 15);
    return {
      ok: true,
      pesan: `🏠 ${area.nama} naik ke Lv.${lv + 1}/3! • +15 Rep Kota${rep.naikLevel ? ` (Lv.${rep.level}!)` : ""}`,
    };
  }

  deepFreeze(REPUTASI_LEVELS);
  deepFreeze(KATEGORI_SOROTAN_POOL);
  deepFreeze(DUEL_TIERS);
  deepFreeze(NPC_VIP_BUYERS);
  deepFreeze(RENOVASI_AREAS);

  return Object.freeze({
    HARGA_ALAT_PRO,
    HARGA_ASISTEN,
    BIAYA_SERTIFIKASI,
    BIAYA_RESTORASI_PRO,
    BIAYA_SERTIFIKASI_CEPAT,
    HARGA_KACA_PEMBESAR,
    HARGA_TAS_BESAR,
    HARGA_KOPI_HITAM,
    HARGA_KOPI_SUSU,
    RENOVASI_AREAS,
    MODAL_PINDAHAN,
    KAP_ETALASE_SULTAN,
    REPUTASI_LEVELS,
    DUEL_TIERS,
    ensureState,
    hitungLevelReputasi,
    tambahReputasiKota,
    getKategoriSorotanHariIni,
    estimasiHargaItem,
    generateLelangHarian,
    bidLelang,
    titipLelang,
    taruhEtalaseSultan,
    tarikEtalaseSultan,
    jualEtalaseSultan,
    ensurePesananKolektor,
    serahkanPesananKolektor,
    beliAlatPro,
    bersihkanRestorasiItem,
    sertifikasiItem,
    rekrutAsisten,
    jalankanAsisten,
    minumKopi,
    cekKeaslianCepat,
    beliKacaPembesar,
    beliTasBesar,
    hargaRenovasi,
    upgradeRumah,
  });
})();
