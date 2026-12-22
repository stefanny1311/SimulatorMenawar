/**
 * SIMULATOR PASAR LOAK - LOGIKA GAME (engine.js)
 * ------------------------------------------------------------------
 * Semua rumus dan aturan dari dokumen berada di sini, terpisah dari UI.
 * Setiap fungsi aksi mengembalikan objek { ok: boolean, pesan: string, ... }
 * sehingga sangat mudah disambungkan ke HTML, React, Godot, atau CLI.
 */
window.Loak = window.Loak || {};

window.Loak.Engine = (() => {
  const D = window.Loak.DATA;
  const C = D.CONFIG;
  const debtTotal = C.UTANG_AWAL || 10000000;

  // --- Helper Matematika & Format ---
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * clamp(t, 0, 1);
  const sigmoid = (x) => 1 / (1 + Math.exp(-x));
  const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
  const roundRp = (n) => Math.max(1000, Math.round(n / 1000) * 1000);
  const formatRp = (n) => "Rp" + Math.round(n).toLocaleString("id-ID");

  let uidCounter = Date.now();
  const newUid = () => "itm_" + (uidCounter++).toString(36);

  function weightedPick(entries) {
    // entries: [{ item, weight }]
    const total = entries.reduce((sum, e) => sum + Math.max(0, e.weight), 0);
    if (total <= 0) return entries[0]?.item ?? null;
    let r = Math.random() * total;
    for (const e of entries) {
      r -= Math.max(0, e.weight);
      if (r <= 0) return e.item;
    }
    return entries[entries.length - 1].item;
  }

  // --- State Awal & Kapasitas ---
  function createInitialState() {
    const tren = {};
    for (const kat of Object.keys(D.KATEGORI)) tren[kat] = 1.0;

    return {
      version: C.SAVE_VERSION,
      hari: 1,
      fase: "subuh", // id langkah alur: subuh(1) | pagi(2) | siang(3) | sore(4) | malam(5)
      namaWarung: "Etalase Kamu",
      namaPasar: "",
      waktuMenit: C.JAM_BUKA_MENIT, // mulai 06:00 WIB (360)
      uang: C.UANG_AWAL,
      utang: C.UTANG_AWAL,
      diamond: C.DIAMOND_AWAL ?? 10,
      kodeTerpakai: [],
      iklanDiamondCount: 0,
      lastRewardedVersion: "",
      utangLunas: false,
      sudahPopupLunas: false,
      spoiler50Shown: false,
      spoiler25Shown: false,
      debtPaidOffShown: false,
      season2TeaserUnlocked: false,
      season2TeaserWatched: false,
      stageAktif: "sidomulyo",
      stage2Unlocked: false,
      stage2TutorialDone: false,
      reputasiKota: 0,
      levelReputasiKota: 1,
      etalaseSultan: [],
      pesananKolektor: [],
      asistenBengkelAktif: false,
      alatRestorasiPro: false,
      punyaKacaPembesar: false,
      punyaTasBesar: false,
      bonusLelangAktif: false,
      santaGiftLastDay: 0,
      santaGiftClaimed: false,
      renovasiRumah: { halaman: 0, ruang_tamu: 0, kamar_tidur: 0, gudang: 0 },
      lelangAktif: null,
      hariTanpaCicil: 0,
      cicilanPeriodeIni: 0,
      gagalCicilan: 0,
      reputasi: 10,
      level: 1,
      xp: 0,
      energi: C.ENERGI_AWAL,
      skill: { menilai: 5, menawar: 5, restorasi: 5, sejarah: 5 },
      upgrades: { energi: 0, etalase: 0, stok: 0, inspeksi: 0, bengkel: 0, lampu_tenda: 0, lidah_emas: 0 },
      stok: [],       // item yang dimiliki (belum dipajang)
      etalase: [],    // { item, harga }
      katalog: {},    // { [templateId]: true }
      loreTerpicu: {},// { [loreId]: true } agar tidak berulang pada item yang sama
      pasar: {
        tren,
        event: D.EVENTS[0],
        sumberAktif: null,
        daftarTemuan: [], // barang yang sedang muncul di lokasi berburu hari ini
        tutupMalam: false,
      },
      sore: {
        sudahBuka: false,
        log: [],
        tawaranPending: [], // [{ id, pembeli, slotUid, hargaTawar }]
      },
      ringkasanHari: createEmptyRingkasan(),
      misi: createEmptyMisi(1),
      achievements: {},
      totalRestorasi: 0,
      totalTerjual: 0,
      totalCuan: 0,
      hariTanpaLangka: 0,
      dapatLangkaHariIni: false,
      statusAkhir: null, // null | "menang" | "bangkrut"
      log: ["Selamat datang di Pasar Loak Sidomulyo! Lunasi utang warisan dengan berburu & menjual barang antik."],
    };
  }

  function createEmptyRingkasan() {
    return {
      pemasukan: 0,
      pengeluaran: 0,
      terjual: 0,
      dibeli: 0,
      biayaBeli: 0,
      biayaRestorasi: 0,
      cicilanDibayar: 0,
      biayaUpgrade: 0,
      repGain: 0,
      xpGain: 0,
      levelUp: 0,
      daftarTerjual: [], // [{ templateId, nama, hargaBeli, hargaJual, untung }]
    };
  }

  // --- Misi Harian & Mingguan ---
  function mingguKe(hari) {
    return Math.floor((Math.max(1, Math.floor(Number(hari) || 1)) - 1) / 7) + 1;
  }

  function createEmptyMisi(hari = 1) {
    return {
      hari: Math.max(1, Math.floor(Number(hari) || 1)),
      minggu: mingguKe(hari),
      harianProgres: {
        beliPasarSubuh: 0,
        restorasiBerhasil: 0,
        jualEtalase: 0,
      },
      harianKlaim: {},
      mingguanProgres: {
        omzet: 0,
        temukanLangka: 0,
        jualEtalase: 0,
      },
      mingguanKlaim: {},
    };
  }

  function ensureMisi(state) {
    if (!state.misi || typeof state.misi !== "object") {
      state.misi = createEmptyMisi(state.hari);
      return state.misi;
    }
    if (!state.misi.harianProgres || typeof state.misi.harianProgres !== "object") {
      state.misi.harianProgres = { beliPasarSubuh: 0, restorasiBerhasil: 0, jualEtalase: 0 };
    }
    if (!state.misi.harianKlaim || typeof state.misi.harianKlaim !== "object") {
      state.misi.harianKlaim = {};
    }
    if (!state.misi.mingguanProgres || typeof state.misi.mingguanProgres !== "object") {
      state.misi.mingguanProgres = { omzet: 0, temukanLangka: 0, jualEtalase: 0 };
    }
    if (!state.misi.mingguanKlaim || typeof state.misi.mingguanKlaim !== "object") {
      state.misi.mingguanKlaim = {};
    }
    if (typeof state.misi.minggu !== "number" || state.misi.minggu < 1) {
      state.misi.minggu = mingguKe(state.hari);
    }
    if (typeof state.misi.hari !== "number" || state.misi.hari < 1) {
      state.misi.hari = Math.max(1, state.hari || 1);
    }
    return state.misi;
  }

  function catatProgresMisi(state, metrik, jumlah = 1) {
    const m = ensureMisi(state);
    if (metrik in m.harianProgres) {
      m.harianProgres[metrik] = (Number(m.harianProgres[metrik]) || 0) + jumlah;
    }
    if (metrik in m.mingguanProgres) {
      m.mingguanProgres[metrik] = (Number(m.mingguanProgres[metrik]) || 0) + jumlah;
    }
  }

  function getDaftarMisi(state) {
    const m = ensureMisi(state);
    const minggu = mingguKe(state.hari);
    const hariResetMingguan = minggu * 7;

    const mapItem = (def, progresMap, klaimMap, tipe) => {
      const progresRaw = Math.max(0, Math.floor(Number(progresMap[def.metrik]) || 0));
      const progres = Math.min(def.target, progresRaw);
      const selesai = progres >= def.target;
      const diklaim = !!klaimMap[def.id];
      return {
        ...def,
        tipe,
        progres,
        progresRaw,
        persen: Math.min(100, Math.round((progres / Math.max(1, def.target)) * 100)),
        selesai,
        diklaim,
        bisaKlaim: selesai && !diklaim,
      };
    };

    const harian = (D.MISI_HARIAN || []).map((d) => mapItem(d, m.harianProgres, m.harianKlaim, "harian"));
    const mingguan = (D.MISI_MINGGUAN || []).map((d) => mapItem(d, m.mingguanProgres, m.mingguanKlaim, "mingguan"));
    const siapKlaimHarian = harian.filter((x) => x.bisaKlaim).length;
    const siapKlaimMingguan = mingguan.filter((x) => x.bisaKlaim).length;

    return {
      minggu,
      hariResetMingguan,
      jamResetHarian: formatJam(C.JAM_BUKA_MENIT),
      harian,
      mingguan,
      siapKlaimHarian,
      siapKlaimMingguan,
      totalSiapKlaim: siapKlaimHarian + siapKlaimMingguan,
    };
  }

  function klaimMisi(state, tipe, misiId) {
    const m = ensureMisi(state);
    const isMingguan = tipe === "mingguan";
    const list = isMingguan ? (D.MISI_MINGGUAN || []) : (D.MISI_HARIAN || []);
    const progresMap = isMingguan ? m.mingguanProgres : m.harianProgres;
    const klaimMap = isMingguan ? m.mingguanKlaim : m.harianKlaim;
    const def = list.find((x) => x.id === misiId);
    if (!def) return { ok: false, pesan: "Misi tidak ditemukan." };
    if (klaimMap[misiId]) return { ok: false, pesan: "Hadiah misi ini sudah diklaim." };
    const progres = Math.max(0, Math.floor(Number(progresMap[def.metrik]) || 0));
    if (progres < def.target) return { ok: false, pesan: "Misi belum selesai." };

    klaimMap[misiId] = true;
    const parts = [];
    if (def.hadiahUang > 0) {
      state.uang += def.hadiahUang;
      state.ringkasanHari.pemasukan = (state.ringkasanHari.pemasukan || 0) + def.hadiahUang;
      parts.push(`+${formatRp(def.hadiahUang)}`);
    }
    let naikLevelCount = 0;
    if (def.hadiahXp > 0) {
      state.level = Math.max(1, Math.floor(Number(state.level) || 1));
      state.xp = Math.max(0, Math.floor(Number(state.xp) || 0)) + def.hadiahXp;
      state.ringkasanHari.xpGain = (state.ringkasanHari.xpGain || 0) + def.hadiahXp;
      while (state.xp >= xpUntukLevel(state.level)) {
        state.xp -= xpUntukLevel(state.level);
        state.level += 1;
        naikLevelCount += 1;
      }
      if (naikLevelCount > 0) {
        state.ringkasanHari.levelUp = (state.ringkasanHari.levelUp || 0) + naikLevelCount;
        tambahLog(state, `🎉 NAIK LEVEL! Kamu sekarang mencapai Level ${state.level}!`);
      }
      parts.push(`+${def.hadiahXp} XP`);
    }
    if (def.hadiahRep > 0) {
      state.reputasi += def.hadiahRep;
      state.ringkasanHari.repGain = (state.ringkasanHari.repGain || 0) + def.hadiahRep;
      parts.push(`+${def.hadiahRep} Reputasi`);
    }

    const label = parts.join(" • ");
    tambahLog(state, `Misi selesai: ${def.judul} (${label}).`);
    saveGame(state, activeSlot, { immediate: true });
    return {
      ok: true,
      pesan: `🎁 Hadiah misi diklaim! ${label}${naikLevelCount > 0 ? ` — Naik ke Level ${state.level}!` : ""}`,
      naikLevel: naikLevelCount > 0,
      levelBaru: state.level,
    };
  }

  // --- Sistem Mata Uang Premium "Diamond" (Tersimpan di Supabase `profiles.diamond`) ---
  function ensureDiamond(state) {
    const authedProf = window.Loak?.DB?.isAuthenticated?.() ? window.Loak.DB.getProfile?.() : null;
    if (authedProf && typeof authedProf.diamond === "number") {
      state.diamond = Math.max(0, Math.floor(authedProf.diamond));
    } else if (typeof state.diamond !== "number" || !Number.isFinite(state.diamond) || state.diamond < 0) {
      state.diamond = C.DIAMOND_AWAL ?? 10;
    } else {
      state.diamond = Math.floor(state.diamond);
    }
    if (!Array.isArray(state.kodeTerpakai)) state.kodeTerpakai = [];
    if (typeof state.iklanDiamondCount !== "number" || !Number.isFinite(state.iklanDiamondCount) || state.iklanDiamondCount < 0) {
      state.iklanDiamondCount = 0;
    } else {
      state.iklanDiamondCount = Math.floor(state.iklanDiamondCount);
    }
    return state;
  }

  function syncDiamondFromServer(state, newBalance, keterangan = "") {
    const next = Math.max(0, Math.floor(Number(newBalance) || 0));
    const prev = Math.max(0, Math.floor(Number(state.diamond) || 0));
    const delta = next - prev;
    state.diamond = next;
    if (delta > 0 && keterangan) {
      tambahLog(state, `💎 +${delta} Diamond (${keterangan}).`);
      saveGame(state, activeSlot, { immediate: true });
    }
    return { ok: true, diamond: next, delta };
  }

  function tambahDiamond(state, jumlah, keterangan = "") {
    ensureDiamond(state);
    const n = Math.max(0, Math.floor(Number(jumlah) || 0));
    if (n <= 0) return { ok: false, pesan: "Jumlah Diamond tidak valid." };
    return syncDiamondFromServer(state, state.diamond + n, keterangan);
  }

  async function redeemKode(state, rawKode) {
    ensureDiamond(state);
    const db = getDB();
    if (!db) {
      return {
        ok: false,
        needLogin: true,
        pesan: "Silakan Login atau Daftar akun terlebih dahulu agar Diamond dari kode redeem tersimpan di akun Anda.",
      };
    }

    const res = await db.redeemDiamondCode(rawKode);
    if (!res.ok) return res;

    if (res.kode && !state.kodeTerpakai.includes(res.kode)) {
      state.kodeTerpakai.push(res.kode);
    }
    state.diamond = res.diamond;
    tambahLog(state, `🎁 Redeem kode ${res.kode}: +${res.diamondGain} Diamond.`);
    await saveGame(state, activeSlot, { immediate: true });
    return res;
  }

  async function tontonIklanDiamond(state) {
    ensureDiamond(state);
    const db = getDB();
    if (!db) {
      return {
        ok: false,
        needLogin: true,
        pesan: "Silakan Login atau Daftar akun terlebih dahulu agar bonus Diamond iklan tersimpan di akun Supabase Anda.",
      };
    }

    const target = Math.max(1, Number(C.IKLAN_PER_DIAMOND) || 5);
    state.iklanDiamondCount += 1;
    let dapatDiamond = false;
    if (state.iklanDiamondCount >= target) {
      const adj = await db.adjustDiamond(1, "bonus_5_iklan");
      if (!adj.ok) {
        state.iklanDiamondCount = target - 1;
        return { ok: false, pesan: adj.pesan || "Gagal menambahkan Diamond iklan ke server." };
      }
      state.iklanDiamondCount -= target;
      state.diamond = adj.diamond;
      dapatDiamond = true;
      tambahLog(state, `📺 Bonus menonton ${target} iklan: +1 Diamond.`);
    }
    await saveGame(state, activeSlot, { immediate: true });
    return {
      ok: true,
      dapatDiamond,
      count: state.iklanDiamondCount,
      target,
      diamond: state.diamond,
      pesan: dapatDiamond
        ? `🎉 Selamat! ${target}/${target} iklan selesai — kamu mendapat +1 Diamond! (Saldo: ${state.diamond})`
        : `📺 Iklan tercatat (${state.iklanDiamondCount}/${target}). Tonton ${target - state.iklanDiamondCount} iklan lagi untuk +1 Diamond!`,
    };
  }

  async function tukarDiamond(state, itemId, targetItemUid = null) {
    ensureDiamond(state);
    const db = getDB();
    if (!db) {
      return {
        ok: false,
        needLogin: true,
        pesan: "Silakan Login terlebih dahulu untuk menukar Diamond.",
      };
    }

    const item = (D.TUKAR_DIAMOND || []).find((x) => x.id === itemId);
    if (!item) return { ok: false, pesan: "Item penukaran tidak ditemukan." };
    if (state.diamond < item.biaya) {
      return { ok: false, pesan: `Diamond tidak cukup! Butuh ${item.biaya} Diamond (saldo kamu: ${state.diamond}).` };
    }

    // Validasi prasyarat sebelum memotong saldo Diamond di Supabase
    let restoTarget = null;
    if (itemId === "isi_energi") {
      const maks = energiMaks(state);
      if (state.energi >= maks) {
        return { ok: false, pesan: `Energi kamu sudah penuh (${state.energi}/${maks})!` };
      }
    } else if (itemId === "percepat_restorasi") {
      restoTarget = targetItemUid ? state.stok.find((i) => i.uid === targetItemUid) : null;
      if (!restoTarget || restoTarget.kondisi >= 100) {
        restoTarget = state.stok.find((i) => i.kondisi < 100);
      }
      if (!restoTarget) {
        return { ok: false, pesan: "Tidak ada barang di stok gudang yang perlu direstorasi (kondisi < 100%)." };
      }
    } else if (itemId === "refresh_pasar") {
      if (!D.SUMBER.pasar_subuh) return { ok: false, pesan: "Data Pasar Subuh tidak ditemukan." };
    } else if (itemId !== "modal_cepat") {
      return { ok: false, pesan: "Aksi penukaran tidak didukung." };
    }

    // Potong saldo Diamond secara atomik di Supabase `profiles.diamond`
    const adj = await db.adjustDiamond(-item.biaya, `tukar_${itemId}`);
    if (!adj.ok) {
      return { ok: false, pesan: adj.pesan || "Gagal memotong saldo Diamond di Supabase." };
    }
    state.diamond = adj.diamond;

    if (itemId === "isi_energi") {
      const maks = energiMaks(state);
      state.energi = maks;
      tambahLog(state, `💎 Menukar ${item.biaya} Diamond: Energi penuh (${maks}/${maks}).`);
      await saveGame(state, activeSlot, { immediate: true });
      return { ok: true, pesan: `⚡ Energi langsung terisi penuh (${maks}/${maks})! (-${item.biaya} Diamond)` };
    }

    if (itemId === "percepat_restorasi" && restoTarget) {
      const nama = D.TEMPLATE_MAP[restoTarget.templateId]?.nama || "Barang";
      if (typeof restoTarget.kondisiAwal !== "number") restoTarget.kondisiAwal = restoTarget.kondisi;
      restoTarget.kondisi = 100;
      state.skill.restorasi = Math.min(100, +(state.skill.restorasi + 0.5).toFixed(1));
      state.totalRestorasi = (Number(state.totalRestorasi) || 0) + 1;
      catatProgresMisi(state, "restorasiBerhasil", 1);
      tambahLog(state, `💎 Menukar ${item.biaya} Diamond: Restorasi instan ${nama} ke 100%.`);
      await saveGame(state, activeSlot, { immediate: true });
      return {
        ok: true,
        itemUid: restoTarget.uid,
        pesan: `🛠️ Restorasi instan selesai! ${nama} kini 100% sempurna. (-${item.biaya} Diamond)`,
      };
    }

    if (itemId === "modal_cepat") {
      const bonus = 250000;
      state.uang += bonus;
      state.ringkasanHari.pemasukan = (state.ringkasanHari.pemasukan || 0) + bonus;
      tambahLog(state, `💎 Menukar ${item.biaya} Diamond: Uang Modal Cepat +${formatRp(bonus)}.`);
      await saveGame(state, activeSlot, { immediate: true });
      return { ok: true, pesan: `💰 Uang Modal Cepat masuk +${formatRp(bonus)}! (-${item.biaya} Diamond)` };
    }

    if (itemId === "refresh_pasar") {
      const sumber = D.SUMBER.pasar_subuh;
      const sudahDipilih = new Set();
      state.pasar.sumberAktif = "pasar_subuh";
      state.pasar.daftarTemuan = Array.from({ length: sumber.jumlahBarang }, () => generateItem(state, sumber, sudahDipilih));
      tambahLog(state, `💎 Menukar ${item.biaya} Diamond: Stok Pasar Subuh di-refresh!`);
      await saveGame(state, activeSlot, { immediate: true });
      return {
        ok: true,
        bukaPasar: true,
        pesan: `🔄 Stok Pasar Subuh berhasil di-refresh! (${sumber.jumlahBarang} barang baru tersedia, -${item.biaya} Diamond)`,
      };
    }

    return { ok: false, pesan: "Aksi penukaran tidak didukung." };
  }

  // --- Sistem Achievement / Pencapaian ---
  function ensureAchievements(state) {
    if (!state.achievements || typeof state.achievements !== "object" || Array.isArray(state.achievements)) {
      state.achievements = {};
    }
    if (typeof state.totalRestorasi !== "number" || !Number.isFinite(state.totalRestorasi) || state.totalRestorasi < 0) {
      state.totalRestorasi = 0;
    }
    if (typeof state.totalTerjual !== "number" || !Number.isFinite(state.totalTerjual) || state.totalTerjual < 0) {
      state.totalTerjual = 0;
    }
    if (typeof state.totalCuan !== "number" || !Number.isFinite(state.totalCuan) || state.totalCuan < 0) {
      state.totalCuan = 0;
    }
    return state.achievements;
  }

  function getAchievementProgressValue(state, metrik) {
    ensureAchievements(state);
    if (metrik === "katalog") return Object.keys(state.katalog || {}).length;
    if (metrik === "totalTerjual") return Math.floor(Number(state.totalTerjual) || 0);
    if (metrik === "totalRestorasi") return Math.floor(Number(state.totalRestorasi) || 0);
    if (metrik === "uang") return Math.max(0, Math.floor(Number(state.uang) || 0));
    if (metrik === "utangLunas") return (state.utangLunas || (state.utang ?? 1) <= 0) ? 1 : 0;
    return 0;
  }

  function cekAchievements(state) {
    const achMap = ensureAchievements(state);
    const newlyUnlocked = [];
    for (const def of (D.ACHIEVEMENTS || [])) {
      const entry = achMap[def.id];
      if (entry && entry.unlocked) continue;
      const val = getAchievementProgressValue(state, def.metrik);
      if (val >= def.target) {
        achMap[def.id] = { unlocked: true, claimed: !!(entry && entry.claimed) };
        newlyUnlocked.push(def);
      }
    }
    if (newlyUnlocked.length > 0) {
      saveGame(state, activeSlot, { immediate: true });
    }
    return { newlyUnlocked };
  }

  function getDaftarAchievements(state) {
    const achMap = ensureAchievements(state);
    const list = (D.ACHIEVEMENTS || []).map((def) => {
      const valRaw = getAchievementProgressValue(state, def.metrik);
      const progres = Math.min(def.target, Math.max(0, valRaw));
      const entry = achMap[def.id] || { unlocked: false, claimed: false };
      const unlocked = !!(entry.unlocked || valRaw >= def.target);
      const claimed = !!entry.claimed;
      const bisaKlaim = unlocked && !claimed;
      return {
        ...def,
        progres,
        progresRaw: valRaw,
        persen: Math.min(100, Math.round((progres / Math.max(1, def.target)) * 100)),
        unlocked,
        claimed,
        bisaKlaim,
      };
    });
    const unlockedCount = list.filter((a) => a.unlocked).length;
    const readyCount = list.filter((a) => a.bisaKlaim).length;
    const claimedCount = list.filter((a) => a.claimed).length;
    return { list, total: list.length, unlockedCount, readyCount, claimedCount };
  }

  function klaimAchievement(state, achId) {
    const achMap = ensureAchievements(state);
    const def = (D.ACHIEVEMENTS || []).find((a) => a.id === achId);
    if (!def) return { ok: false, pesan: "Pencapaian tidak ditemukan." };
    const val = getAchievementProgressValue(state, def.metrik);
    const entry = achMap[achId];
    const unlocked = !!(entry?.unlocked || val >= def.target);
    if (!unlocked) return { ok: false, pesan: "Syarat pencapaian belum terpenuhi." };
    if (entry?.claimed) return { ok: false, pesan: "Hadiah pencapaian ini sudah diklaim." };

    achMap[achId] = { unlocked: true, claimed: true };
    state.uang += def.hadiahUang;
    state.ringkasanHari.pemasukan = (state.ringkasanHari.pemasukan || 0) + def.hadiahUang;
    tambahLog(state, `🏆 Klaim pencapaian "${def.nama}" (+${formatRp(def.hadiahUang)}).`);
    saveGame(state, activeSlot, { immediate: true });
    return {
      ok: true,
      hadiahUang: def.hadiahUang,
      pesan: `🏆 Hadiah "${def.nama}" diklaim! +${formatRp(def.hadiahUang)}`,
    };
  }

  const energiMaks = (state) => C.ENERGI_AWAL + (state.upgrades.energi || 0) * 2;
  const kapStok = (state) => C.KAPASITAS_STOK_AWAL + (state.upgrades.stok || 0) * 4 + (state.punyaTasBesar ? 2 : 0);
  const kapEtalase = (state) => C.KAPASITAS_ETALASE_AWAL + (state.upgrades.etalase || 0) * 2;
  const jamTutupMaks = (state) => C.JAM_TUTUP_MENIT + (state.upgrades?.lampu_tenda || 0) * 60;
  const xpUntukLevel = (level) => 100 + Math.max(0, Math.floor(Number(level) || 1) - 1) * 50;
  const totalBarangDimiliki = (state) => state.stok.length + state.etalase.length;

  function formatJam(menit) {
    const total = Math.max(0, Math.floor(menit));
    const hh = String(Math.floor(total / 60) % 24).padStart(2, "0");
    const mm = String(total % 60).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  function isTutupMalam(state) {
    return !!state.pasar.tutupMalam || (state.waktuMenit ?? C.JAM_BUKA_MENIT) >= jamTutupMaks(state);
  }

  function majukanWaktu(state, menit) {
    if (isTutupMalam(state)) return { baruTutup: false };
    const batas = jamTutupMaks(state);
    state.waktuMenit = Math.min(batas, (state.waktuMenit ?? C.JAM_BUKA_MENIT) + menit);
    if (state.waktuMenit >= batas) {
      state.pasar.tutupMalam = true;
      state.sore.sudahBuka = false;
      const jamTutup = formatJam(batas);
      state.sore.log.unshift(`🌙 [${jamTutup}] Sudah malam, pasar & etalase tutup!`);
      tambahLog(state, `Sudah pukul ${jamTutup} WIB — pasar & etalase tutup. Waktunya evaluasi & tidur.`);
      return { baruTutup: true };
    }
    return { baruTutup: false };
  }

  function tambahLog(state, teks) {
    state.log.unshift(`[H${state.hari}] ${teks}`);
    if (state.log.length > 30) state.log.pop();
  }

  // --- 1. Nilai Barang & Estimasi ---
  function rentangHargaRarity(rarityKey) {
    const r = D.RARITY[rarityKey] || D.RARITY.umum;
    const min = r.hargaMin || 1000;
    const maks = r.hargaMaks || 12000;
    return { min, maks, tengah: Math.round((min + maks) / 2) };
  }

  function hitungNilaiAsli(item, pasar) {
    const t = D.TEMPLATE_MAP[item.templateId];
    if (!t) return 3000;
    const rentang = rentangHargaRarity(t.rarity);
    const kond = clamp(Number(item.kondisi) || 0, 0, 100);

    // Posisi dasar mengikuti rentang rarity terbaru (t.nilaiDasar di-clamp dulu agar skala adil)
    let nilai = clamp(t.nilaiDasar || rentang.tengah, rentang.min, rentang.maks);
    // Restorasi (kondisi naik) secara nyata menaikkan harga pasar! (0.58x -> 1.30x)
    nilai *= 0.58 + 0.72 * (kond / 100);
    // Tren kategori memberi variasi wajar
    const trenKat = pasar?.tren?.[t.kategori] ?? 1;
    nilai *= 1 + (trenKat - 1) * 0.32;
    // Atribut tersembunyi
    let rawAttr = 1;
    for (const a of (Array.isArray(item.atributTersembunyi) ? item.atributTersembunyi : [])) {
      const def = D.ATRIBUT[a];
      if (def) rawAttr *= def.pengali;
    }
    const multAttr = clamp(1 + (rawAttr - 1) * 0.35, 0.82, 1.22);
    nilai *= multAttr;
    // Bonus jika cerita lore sudah terungkap
    if (item.loreTerbuka) nilai *= 1.06;
    // Bonus stempel ASLI ✓ dari Kantor Sertifikasi / Workshop Pro (+25%)
    if (item.tersertifikasi || item.sertifikatAsli) nilai *= 1.25;

    // Barang replika jatuh nilainya (agar inspeksi Lampu UV tetap sangat penting!)
    if (item.keaslian === "replika") {
      return Math.max(1000, Math.round(nilai * 0.35));
    }

    // Izinkan harga pasar menembus batas atas rarity jika barang direstorasi dengan baik (maks +35% di 100%)
    const restorasiCapMult = kond >= 70 ? 1 + ((kond - 70) / 30) * 0.35 : 1;
    const certCapMult = (item.tersertifikasi || item.sertifikatAsli) ? 1.25 : 1;
    const maxCap = Math.round(rentang.maks * restorasiCapMult * certCapMult);
    return Math.round(clamp(nilai, rentang.min, maxCap));
  }

  function estimasiNilai(item, state) {
    const t = D.TEMPLATE_MAP[item.templateId];
    const rentang = rentangHargaRarity(t?.rarity);
    const asli = hitungNilaiAsli(item, state.pasar);
    const ketidakpastian = Math.max(
      0.06,
      0.32 * (1 - state.skill.menilai / 100) * Math.max(0.28, 1 - 0.16 * item.atributTerungkap.length)
    );
    // Pakai seed stabil agar angka tidak berkedip setiap kali UI dirender
    const seed = item.estimasiSeed ?? 0.5;
    const bias = (seed - 0.5) * ketidakpastian;
    const tengah = asli * (1 + bias);
    const batasBawah = item.keaslianTerungkap && item.keaslian === "replika" ? 1000 : rentang.min;
    const batasAtas = roundRp(rentang.maks * 1.05);
    const estMin = clamp(roundRp(tengah * (1 - ketidakpastian)), batasBawah, batasAtas);
    const estMaks = clamp(roundRp(tengah * (1 + ketidakpastian)), estMin, batasAtas);
    return {
      min: estMin,
      maks: estMaks,
      tengah: clamp(roundRp(tengah), estMin, estMaks),
      ketidakpastian,
    };
  }

  // --- 2. Generate Barang & Sistem Pity Berdasarkan Level ---
  // Level 1–15 : mengeluarkan barang Umum – Langka (Rp30.000 – Rp180.000)
  // Level 16–25+ : mengeluarkan barang Epik – Legendaris (Rp190.000 – Rp550.000)
  function rollRarity(state, sumber) {
    const lv = Math.max(1, Math.floor(Number(state?.level) || 1));
    const pity = 1 + Math.min(0.8, (state?.hariTanpaLangka || 0) * C.PITY_PER_HARI);
    const bonusSumber = sumber?.bonusLangka ?? 1;
    const sid = sumber?.id || "pasar_subuh";

    if (lv >= 16) {
      const lvProgress = clamp((lv - 16) / 9, 0, 1.2); // 0 di Lv.16 -> 1.0 di Lv.25
      const sumberMod =
        sid === "pengepul" ? 1.45
        : sid === "gudang_pailit" ? 1.2
        : sid === "garage_sale" ? 0.95
        : 0.72;
      const wEpik = D.RARITY.epik.bobot;
      const wLegendaris = D.RARITY.legendaris.bobot * sumberMod * (0.75 + lvProgress * 0.65) * (0.9 + pity * 0.15);
      return weightedPick([
        { item: "epik", weight: wEpik },
        { item: "legendaris", weight: wLegendaris },
      ]);
    }

    const lvBoost = 1 + ((lv - 1) / 14) * 0.65;
    const wUmum = sid === "pengepul" ? 20 : sid === "gudang_pailit" ? 34 : sid === "garage_sale" ? 50 : D.RARITY.umum.bobot;
    const wTidakUmum = D.RARITY.tidak_umum.bobot * (0.8 + bonusSumber * 0.35) * (0.9 + (lv - 1) * 0.025);
    const wLangka = D.RARITY.langka.bobot * bonusSumber * lvBoost * pity * (sid === "pasar_subuh" ? 0.55 : 1);
    return weightedPick([
      { item: "umum", weight: wUmum },
      { item: "tidak_umum", weight: wTidakUmum },
      { item: "langka", weight: wLangka },
    ]);
  }

  function pickAtribut(template) {
    const list = template.atributPossible || [];
    const hasil = [];
    for (const a of list) {
      const peluang = a === "patina" ? 0.36 : a === "stiker_rri" || a === "tanda_tangan" ? 0.24 : 0.30;
      if (Math.random() < peluang) hasil.push(a);
    }
    return hasil;
  }

  function generateItem(state, sumber, excludeIds = null) {
    const rarity = rollRarity(state, sumber);
    const poolRarity = D.TEMPLATES.filter((t) => t.rarity === rarity);
    const poolUnik = excludeIds ? poolRarity.filter((t) => !excludeIds.has(t.id)) : poolRarity;
    const kandidat = poolUnik.length ? poolUnik : poolRarity.length ? poolRarity : D.TEMPLATES;
    const t = weightedPick(kandidat.map((item) => ({ item, weight: item.bobotMuncul })));
    if (excludeIds && t) excludeIds.add(t.id);
    const palsu = t.bisaPalsu && Math.random() < sumber.peluangPalsu;

    if (["langka", "epik", "legendaris"].includes(t.rarity)) {
      state.hariTanpaLangka = 0;
      state.dapatLangkaHariIni = true;
    }

    return {
      uid: newUid(),
      templateId: t.id,
      kondisi: randomInt(18, 78),
      keaslian: palsu ? "replika" : "asli",
      keaslianTerungkap: false,
      atributTersembunyi: pickAtribut(t),
      atributTerungkap: [],
      alatSudahDipakai: [],
      patinaHilang: false,
      loreTerbuka: false,
      hargaBeli: 0,
      estimasiSeed: Math.random(),
      terjualAtauPergi: false,
    };
  }

  function isSumberTerbuka(state, sumberId) {
    const sumber = D.SUMBER[sumberId];
    if (!sumber) return false;
    const minLv = sumber.minLevel || 1;
    return (Math.floor(Number(state.level) || 1)) >= minLv;
  }

  function bukaSumber(state, sumberId) {
    if (isTutupMalam(state)) return { ok: false, pesan: `🌙 Pasar sudah tutup (${formatJam(jamTutupMaks(state))} WIB). Tidur di Kasir & Tidur untuk lanjut besok!` };
    const sumber = D.SUMBER[sumberId];
    if (!sumber) return { ok: false, pesan: "Sumber tidak ditemukan." };
    const minLv = sumber.minLevel || 1;
    const curLv = Math.floor(Number(state.level) || 1);
    if (curLv < minLv) {
      return {
        ok: false,
        terkunci: true,
        minLevel: minLv,
        pesan: `🔒 ${sumber.nama} baru terbuka di Level ${minLv}! (Saat ini Level ${curLv})`,
      };
    }
    if (state.energi < sumber.biayaEnergi) return { ok: false, pesan: "Energi tidak cukup untuk berburu ke lokasi ini." };
    if (state.uang < sumber.biayaMasuk) return { ok: false, pesan: `Butuh ${formatRp(sumber.biayaMasuk)} untuk masuk.` };

    if (sumber.isMysteryBox) {
      return beliKotakMisteri(state, sumber);
    }

    state.energi -= sumber.biayaEnergi;
    if (sumber.biayaMasuk > 0) {
      state.uang -= sumber.biayaMasuk;
      state.ringkasanHari.pengeluaran += sumber.biayaMasuk;
      state.ringkasanHari.biayaBeli = (state.ringkasanHari.biayaBeli || 0) + sumber.biayaMasuk;
    }

    state.pasar.sumberAktif = sumberId;
    const sudahDipilih = new Set();
    state.pasar.daftarTemuan = Array.from({ length: sumber.jumlahBarang }, () => generateItem(state, sumber, sudahDipilih));
    majukanWaktu(state, 25);
    tambahLog(state, `Berburu di ${sumber.nama}, menemukan ${sumber.jumlahBarang} barang.`);
    return { ok: true, pesan: `Menemukan ${sumber.jumlahBarang} barang di ${sumber.nama}.` };
  }

  function beliKotakMisteri(state, sumber) {
    if (state.uang < sumber.hargaKotak) {
      return { ok: false, pesan: `Uang tidak cukup. Harga kotak misteri ${formatRp(sumber.hargaKotak)}.` };
    }
    if (totalBarangDimiliki(state) + sumber.jumlahBarang > kapStok(state)) {
      return { ok: false, pesan: `Stok gudang butuh minimal ${sumber.jumlahBarang} slot kosong!` };
    }

    state.energi -= sumber.biayaEnergi;
    majukanWaktu(state, 20);
    state.uang -= sumber.hargaKotak;
    state.ringkasanHari.pengeluaran += sumber.hargaKotak;
    state.ringkasanHari.biayaBeli = (state.ringkasanHari.biayaBeli || 0) + sumber.hargaKotak;
    state.ringkasanHari.dibeli += sumber.jumlahBarang;

    const isi = [];
    const sudahKotak = new Set();
    const hargaPerItem = Math.round(sumber.hargaKotak / sumber.jumlahBarang);
    for (let i = 0; i < sumber.jumlahBarang; i++) {
      const item = generateItem(state, sumber, sudahKotak);
      item.hargaBeli = hargaPerItem;
      item.kondisiAwal = item.kondisi;
      item.biayaRestorasiTotal = 0;
      state.stok.push(item);
      state.katalog[item.templateId] = true;
      const tpl = D.TEMPLATE_MAP[item.templateId];
      if (tpl && ["langka", "epik", "legendaris"].includes(tpl.rarity)) {
        catatProgresMisi(state, "temukanLangka", 1);
      }
      isi.push(tpl.nama);
    }

    tambahLog(state, `Membuka Kotak Misteri (${formatRp(sumber.hargaKotak)}): dapat ${isi.join(", ")}!`);
    return { ok: true, pesan: `Kotak dibuka! Kamu mendapat: ${isi.join(", ")}.`, isi };
  }

  // --- 3. Inspeksi ---
  function inspeksi(state, item, alatId) {
    const alat = D.ALAT[alatId];
    if (!alat) return { ok: false, pesan: "Alat tidak valid." };
    if (state.energi < alat.biayaEnergi) return { ok: false, pesan: "Energi tidak cukup untuk inspeksi." };
    if (item.alatSudahDipakai.includes(alatId)) {
      return { ok: false, pesan: `${alat.nama} sudah dipakai pada barang ini.` };
    }

    state.energi -= alat.biayaEnergi;
    majukanWaktu(state, 10);
    item.alatSudahDipakai.push(alatId);

    const peluang = clamp(0.45 + state.skill.menilai * 0.006 + state.upgrades.inspeksi * 0.1, 0.45, 0.95);
    const terungkapBaru = [];

    for (const target of alat.ungkap) {
      if (target === "keaslian") {
        if (!item.keaslianTerungkap && Math.random() < peluang + 0.15) {
          item.keaslianTerungkap = true;
          terungkapBaru.push(item.keaslian === "asli" ? "Keaslian: ASLI" : "Keaslian: REPLIKA!");
        }
        continue;
      }
      if (item.atributTersembunyi.includes(target) && !item.atributTerungkap.includes(target)) {
        if (Math.random() < peluang) {
          item.atributTerungkap.push(target);
          terungkapBaru.push(D.ATRIBUT[target]?.nama || target);
        }
      }
    }

    state.skill.menilai = Math.min(100, +(state.skill.menilai + 0.4).toFixed(1));
    const lore = cekLore(state, item);

    const pesan = terungkapBaru.length
      ? `${alat.nama} menemukan: ${terungkapBaru.join(", ")}!`
      : `${alat.nama} tidak menemukan hal mencolok.`;

    return { ok: true, pesan, terungkapBaru, lore };
  }

  function ubahNamaWarung(state, rawNama) {
    const bersih = String(rawNama || "").replace(/\s+/g, " ").trim();
    if (bersih.length < 2) return { ok: false, pesan: "Nama warung minimal 2 karakter." };
    if (bersih.length > 24) return { ok: false, pesan: "Nama warung maksimal 24 karakter." };
    state.namaWarung = bersih;
    tambahLog(state, `🏪 Nama warung diubah menjadi "${bersih}".`);
    saveGame(state, activeSlot, { immediate: true });
    return { ok: true, namaWarung: bersih, pesan: `✅ Nama warung berhasil diganti menjadi "${bersih}"!` };
  }

  function ubahNamaPasar(state, rawNama) {
    const bersih = String(rawNama || "").replace(/\s+/g, " ").trim();
    if (bersih.length > 28) return { ok: false, pesan: "Nama pasar maksimal 28 karakter." };
    state.namaPasar = bersih;
    const tampil = bersih || "SIMULATOR PASAR LOAK";
    tambahLog(state, `🏷️ Nama pasar diubah menjadi "${tampil}".`);
    saveGame(state, activeSlot, { immediate: true });
    return {
      ok: true,
      namaPasar: bersih,
      pesan: bersih
        ? `✅ Nama pasar berhasil diganti menjadi "${bersih}"!`
        : `✅ Nama pasar dikembalikan ke default "SIMULATOR PASAR LOAK".`,
    };
  }

  // --- 4. Tawar-Menawar (Beli) ---
  function mulaiTawar(state, item, sumberId) {
    const sumber = D.SUMBER[sumberId] || D.SUMBER.pasar_subuh;
    const penjual = sumber.penjual;
    const t = D.TEMPLATE_MAP[item.templateId];
    const rDef = D.RARITY[t.rarity] || D.RARITY.umum;
    const rentang = rentangHargaRarity(t.rarity);
    const nilaiAsli = hitungNilaiAsli(item, state.pasar);
    const nilaiAcuan = Math.round(lerp(t.nilaiDasar, rentang.tengah, 0.4) * (D.KATEGORI[t.kategori]?.faktorUmum ?? 1));

    // Petakan harga beli tepat ke rentang beliMin–beliMaks per rarity
    const beliMin = rDef.beliMin ?? rentang.min;
    const beliMaks = rDef.beliMaks ?? rentang.maks;
    const spanNilai = Math.max(1, rentang.maks - rentang.min);
    const persepsiNilai = lerp(nilaiAcuan, nilaiAsli, penjual.pengetahuan);
    const rasio = clamp((persepsiNilai - rentang.min) / spanNilai, 0, 1);

    const diskonLidah = 1 - (state.upgrades?.lidah_emas || 0) * 0.05;
    const targetBeli = lerp(beliMin, beliMaks, rasio) * diskonLidah;
    const hargaAwal = clamp(roundRp(Math.max(targetBeli * 1.08, beliMin)), beliMin, beliMaks);
    const hargaMinimal = clamp(roundRp(targetBeli * penjual.faktorKeras), beliMin, hargaAwal);

    return {
      itemUid: item.uid,
      sumberId,
      penjual: { ...penjual },
      hargaMinimal,
      hargaAwal,
      hargaSekarang: hargaAwal,
      kesabaran: penjual.kesabaran,
      kesabaranMaks: penjual.kesabaran,
      ronde: 0,
      sudahPuraPura: false,
      sudahJujur: false,
      selesai: false,
      status: "aktif", // aktif | deal | pergi
    };
  }

  function tawar(state, sesi, tawaranPemain) {
    if (sesi.selesai) return { ok: false, pesan: "Sesi tawar sudah selesai." };
    const tawaran = Math.round(Number(tawaranPemain));
    if (!Number.isFinite(tawaran) || tawaran <= 0) return { ok: false, pesan: "Masukkan angka tawaran yang valid." };
    if (tawaran > state.uang) return { ok: false, pesan: "Uangmu tidak cukup untuk tawaran itu." };

    sesi.ronde++;
    if (tawaran >= sesi.hargaMinimal) {
      sesi.selesai = true;
      sesi.status = "deal";
      sesi.hargaSekarang = tawaran;
      state.skill.menawar = Math.min(100, +(state.skill.menawar + 0.6).toFixed(1));
      return { ok: true, status: "deal", harga: tawaran, pesan: `Sepakat di ${formatRp(tawaran)}!` };
    }

    const gap = (sesi.hargaMinimal - tawaran) / Math.max(1, sesi.hargaMinimal);
    sesi.kesabaran -= Math.max(0.35, 0.75 + gap * 2.2 - state.skill.menawar * 0.012);

    if (sesi.kesabaran <= 0) {
      sesi.kesabaran = 0;
      sesi.selesai = true;
      sesi.status = "pergi";
      return { ok: true, status: "pergi", pesan: "😠 Penjual kesal dan menolak menjual barang ini!" };
    }

    const balasan = roundRp(Math.max(sesi.hargaMinimal, sesi.hargaAwal * (1 - 0.1 * sesi.ronde)));
    sesi.hargaSekarang = Math.min(sesi.hargaSekarang, balasan);
    const hint =
      gap <= 0.08
        ? `"Wah, hampir cocok! Tambah sedikit lagi ke ${formatRp(sesi.hargaSekarang)} deh."`
        : gap <= 0.18
        ? `"Lumayan dekat nih. Bagaimana kalau ${formatRp(sesi.hargaSekarang)}?"`
        : `"Belum dapat segitu. Paling mentok sekarang ${formatRp(sesi.hargaSekarang)}."`;
    return {
      ok: true,
      status: "balas",
      harga: sesi.hargaSekarang,
      pesan: hint,
    };
  }

  function puraPuraPergi(state, sesi) {
    if (sesi.selesai || sesi.sudahPuraPura) return { ok: false, pesan: "Trik ini hanya bisa dipakai sekali." };
    sesi.sudahPuraPura = true;
    const berhasil = Math.random() < 0.55 + state.skill.menawar * 0.004;
    if (berhasil) {
      sesi.hargaSekarang = roundRp(Math.max(sesi.hargaMinimal, sesi.hargaSekarang * 0.88));
      return { ok: true, status: "balas", pesan: `Penjual memanggilmu kembali! "Oke deh, ${formatRp(sesi.hargaSekarang)}!"` };
    }
    sesi.kesabaran = Math.max(0, sesi.kesabaran - 1.5);
    if (sesi.kesabaran <= 0) {
      sesi.selesai = true;
      sesi.status = "pergi";
      return { ok: true, status: "pergi", pesan: "Penjual hanya mengangkat bahu dan melayanimu dengan dingin." };
    }
    return { ok: true, status: "balas", pesan: "Penjual tidak terpancing. Kesabarannya berkurang." };
  }

  function beriTahuNilaiAsli(state, sesi, item) {
    if (sesi.selesai || sesi.sudahJujur) return { ok: false, pesan: "Kamu sudah memberitahu nilainya." };
    sesi.sudahJujur = true;
    const asli = hitungNilaiAsli(item, state.pasar);
    if (asli > sesi.hargaMinimal * 1.25) {
      const bonusRep = 6;
      state.reputasi += bonusRep;
      sesi.hargaMinimal = roundRp(asli * 0.85);
      sesi.hargaSekarang = roundRp(asli * 0.95);
      sesi.kesabaran = sesi.kesabaranMaks;
      return {
        ok: true,
        status: "balas",
        pesan: `Penjual terharu dengan kejujuranmu! (+${bonusRep} Reputasi). Ia kini membuka harga ${formatRp(sesi.hargaSekarang)}.`,
      };
    }
    state.reputasi += 1;
    return { ok: true, status: "balas", pesan: "Penjual mengangguk, harganya memang sudah wajar. (+1 Reputasi)" };
  }

  function selesaikanBeli(state, item, hargaBayar, sumberId = null) {
    if (state.uang < hargaBayar) return { ok: false, pesan: "Uang tidak cukup." };
    if (totalBarangDimiliki(state) >= kapStok(state)) return { ok: false, pesan: "Stok gudang penuh! Jual dulu atau upgrade gudang." };

    state.uang -= hargaBayar;
    state.ringkasanHari.pengeluaran += hargaBayar;
    state.ringkasanHari.biayaBeli = (state.ringkasanHari.biayaBeli || 0) + hargaBayar;
    state.ringkasanHari.dibeli += 1;
    item.hargaBeli = hargaBayar;
    item.terjualAtauPergi = true;

    const salinan = { ...item, kondisiAwal: item.kondisi, biayaRestorasiTotal: 0, terjualAtauPergi: false };
    state.stok.push(salinan);
    state.katalog[item.templateId] = true;

    const tpl = D.TEMPLATE_MAP[item.templateId];
    const src = sumberId || state.pasar?.sumberAktif;
    if (src === "pasar_subuh") catatProgresMisi(state, "beliPasarSubuh", 1);
    if (tpl && ["langka", "epik", "legendaris"].includes(tpl.rarity)) {
      catatProgresMisi(state, "temukanLangka", 1);
    }

    const nama = tpl.nama;
    tambahLog(state, `Membeli ${nama} seharga ${formatRp(hargaBayar)}.`);
    const lore = cekLore(state, salinan);
    return { ok: true, pesan: `${nama} masuk ke stok!`, item: salinan, lore };
  }

  // --- 5. Restorasi & Mekanik Timing Bar ---
  const ZONA_DASAR_RESTORASI = {
    bersihkan: { green: 34, yellowExtra: 32, speed: 52 },
    poles:     { green: 29, yellowExtra: 30, speed: 62 },
    perbaiki:  { green: 24, yellowExtra: 28, speed: 72 },
    repaint:   { green: 20, yellowExtra: 26, speed: 84 },
  };

  function hitungZonaRestorasi(state, item, aksiId) {
    const t = item ? D.TEMPLATE_MAP[item.templateId] : null;
    const base = ZONA_DASAR_RESTORASI[aksiId] || ZONA_DASAR_RESTORASI.bersihkan;
    const bonusLebar = 1 + (state.skill.restorasi || 0) / 220 + (state.upgrades.bengkel || 0) * 0.12;

    let greenWidth = base.green * bonusLebar;
    let yellowWidth = greenWidth + base.yellowExtra * (0.95 + (state.upgrades.bengkel || 0) * 0.05);
    let speed = base.speed * (1 - (state.upgrades.bengkel || 0) * 0.07);

    const rapuh = !!t?.rapuh;
    if (rapuh) {
      greenWidth *= 0.78;
      yellowWidth *= 0.88;
      speed *= 1.05;
    }

    greenWidth = +clamp(greenWidth, 10, 46).toFixed(2);
    yellowWidth = +clamp(yellowWidth, greenWidth + 16, 80).toFixed(2);

    return {
      greenWidth,
      yellowWidth,
      greenMin: +(50 - greenWidth / 2).toFixed(2),
      greenMax: +(50 + greenWidth / 2).toFixed(2),
      yellowMin: +(50 - yellowWidth / 2).toFixed(2),
      yellowMax: +(50 + yellowWidth / 2).toFixed(2),
      speed: Math.round(speed),
      rapuh,
    };
  }

  function evaluasiPosisiRestorasi(zona, pos) {
    if (pos >= zona.greenMin && pos <= zona.greenMax) return "sempurna";
    if (pos >= zona.yellowMin && pos <= zona.yellowMax) return "cukup";
    return "gagal";
  }

  function restorasi(state, itemUid, aksiId, hasilMinigame) {
    const item = state.stok.find((i) => i.uid === itemUid);
    const aksi = D.AKSI_RESTORASI[aksiId];
    if (!item || !aksi) return { ok: false, pesan: "Barang atau aksi tidak valid." };
    if (item.kondisi >= 100) return { ok: false, pesan: "Kondisi barang sudah 100% sempurna!" };
    if (state.energi < aksi.waktu) return { ok: false, pesan: `Butuh ${aksi.waktu} energi.` };
    if (state.uang < aksi.biaya) return { ok: false, pesan: `Butuh ${formatRp(aksi.biaya)}.` };

    const t = D.TEMPLATE_MAP[item.templateId];
    if (typeof item.kondisiAwal !== "number") item.kondisiAwal = item.kondisi;
    const kondisiAwal = item.kondisi;
    state.uang -= aksi.biaya;
    item.biayaRestorasiTotal = (item.biayaRestorasiTotal || 0) + aksi.biaya;
    state.ringkasanHari.pengeluaran += aksi.biaya;
    state.ringkasanHari.biayaRestorasi = (state.ringkasanHari.biayaRestorasi || 0) + aksi.biaya;
    state.energi -= aksi.waktu;
    majukanWaktu(state, 15 * aksi.waktu);

    let catatanPatina = "";
    if (aksi.hapusPatina && item.atributTersembunyi.includes("patina")) {
      item.atributTersembunyi = item.atributTersembunyi.filter((a) => a !== "patina");
      item.atributTerungkap = item.atributTerungkap.filter((a) => a !== "patina");
      item.patinaHilang = true;
      catatanPatina = " Patina asli ikut terhapus sehingga nilai antiknya turun!";
    }

    // Jika dipanggil dari minigame timing bar ("sempurna" | "cukup" | "gagal")
    if (hasilMinigame === "sempurna" || hasilMinigame === "cukup" || hasilMinigame === "gagal") {
      if (hasilMinigame === "gagal") {
        const turun = randomInt(10, t.rapuh ? 22 : 16);
        item.kondisi = Math.max(5, kondisiAwal - turun);
        const selisih = kondisiAwal - item.kondisi;
        state.skill.restorasi = Math.min(100, +(state.skill.restorasi + 0.2).toFixed(1));
        return {
          ok: true,
          berhasil: false,
          kualitas: "gagal",
          delta: -selisih,
          kondisiBaru: item.kondisi,
          badgeText: `-${selisih}% Kondisi (Meleset!) 💥`,
          pesan: `Aduh, meleset! ${aksi.nama} gagal, kondisi turun ${selisih}% (kini ${item.kondisi}%).${catatanPatina}`,
        };
      }

      const pengali = hasilMinigame === "sempurna" ? 1.15 : 0.6;
      const gain = Math.max(3, Math.round(aksi.naik * pengali));
      item.kondisi = Math.min(100, kondisiAwal + gain);
      const naikAktual = Math.max(1, item.kondisi - kondisiAwal);
      const naikSkill = hasilMinigame === "sempurna" ? 0.7 : 0.4;
      state.skill.restorasi = Math.min(100, +(state.skill.restorasi + naikSkill).toFixed(1));

      const labelKualitas = hasilMinigame === "sempurna" ? "Sempurna!" : "Cukup Baik";
      const kilau = hasilMinigame === "sempurna" ? " ✨" : "";
      state.totalRestorasi = (Number(state.totalRestorasi) || 0) + 1;
      catatProgresMisi(state, "restorasiBerhasil", 1);
      return {
        ok: true,
        berhasil: true,
        kualitas: hasilMinigame,
        delta: naikAktual,
        badgeText: `+${naikAktual}% Kondisi (${labelKualitas})${kilau}`,
        pesan: `${aksi.nama} ${labelKualitas.toUpperCase()}! Kondisi +${naikAktual}% (kini ${item.kondisi}%).${catatanPatina}`,
      };
    }

    // Fallback probabilitas acak (untuk pemanggilan non-UI / pengujian otomatis)
    let peluangGagal = aksi.risiko * (1 - state.skill.restorasi / 150) * (1 - state.upgrades.bengkel * 0.15);
    if (t.rapuh) peluangGagal *= 1.45;
    peluangGagal = clamp(peluangGagal, 0.01, 0.75);

    if (Math.random() < peluangGagal) {
      const turun = randomInt(5, 16);
      item.kondisi = Math.max(5, item.kondisi - turun);
      return { ok: true, berhasil: false, pesan: `Aduh! ${aksi.nama} gagal, kondisi turun ${turun}%.${catatanPatina}` };
    }

    item.kondisi = Math.min(100, item.kondisi + aksi.naik);
    state.skill.restorasi = Math.min(100, +(state.skill.restorasi + 0.5).toFixed(1));
    state.totalRestorasi = (Number(state.totalRestorasi) || 0) + 1;
    catatProgresMisi(state, "restorasiBerhasil", 1);
    return { ok: true, berhasil: true, pesan: `${aksi.nama} berhasil! Kondisi kini ${item.kondisi}%.${catatanPatina}` };
  }

  // Batas harga wajar penjualan ke pembeli sesuai kelas rarity barang:
  // Umum: ~30rb–65rb | Tidak Umum: ~66rb–120rb | Langka: ~121rb–180rb | Epik: ~190rb–340rb | Legendaris: ~345rb–550rb
  function batasHargaJualMaks(item) {
    const t = D.TEMPLATE_MAP[item?.templateId];
    const rentang = rentangHargaRarity(t?.rarity);
    const modal = Math.max(1000, Number(item?.hargaBeli) || Math.round((t?.nilaiDasar || 5000) * 0.75));
    const k = clamp(Number(item?.kondisi) || 50, 0, 100);
    const kAwal = typeof item?.kondisiAwal === "number" ? item.kondisiAwal : k;
    const selisih = k - kAwal;
    const biayaRes = Math.max(0, Number(item?.biayaRestorasiTotal) || 0);

    // Jika gagal restorasi (kondisi turun), harga pasaran ikut turun
    if (selisih < 0) {
      const multTurun = Math.max(0.75, 1.22 + selisih * 0.007);
      return roundRp(Math.max(1000, modal * multTurun));
    }

    let mult = 1.24 + selisih * 0.0045;
    if (selisih > 0 && k >= 80) mult += 0.10; // Bonus kualitas Bagus (80%+)
    else if (selisih > 0 && k >= 45 && kAwal < 45) mult += 0.05; // Bonus naik dari Rusak -> Menengah

    const rawMaks = roundRp(modal * mult + biayaRes * 0.75);
    const minWajar = Math.max(rentang.min, modal + Math.round(biayaRes * 0.75) + 1000);
    const maksTier = Math.max(minWajar, rentang.maks);
    return roundRp(clamp(rawMaks, minWajar, maksTier));
  }

  // Hitung penalti reputasi langsung jika penjual mematok harga di atas harga pasaran:
  // Setiap kelipatan lebih Rp10.000 di atas harga pasaran -> Reputasi langsung -2
  function hitungPenaltiReputasiHarga(item, harga) {
    const batas = batasHargaJualMaks(item);
    if (!Number.isFinite(harga) || harga <= batas) return 0;
    const lebih = harga - batas;
    return Math.ceil(lebih / 10000) * 2;
  }

  // --- 6. Etalase & Penjualan (Sore) ---
  function taruhEtalase(state, itemUid, hargaJual) {
    if (state.etalase.length >= kapEtalase(state)) return { ok: false, pesan: "Etalase penuh! Upgrade rak untuk menambah slot." };
    const harga = Math.round(Number(hargaJual));
    if (!Number.isFinite(harga) || harga < 1000) return { ok: false, pesan: "Masukkan harga jual yang valid (minimal Rp1.000)." };

    const idx = state.stok.findIndex((i) => i.uid === itemUid);
    if (idx === -1) return { ok: false, pesan: "Barang tidak ada di stok." };

    const [item] = state.stok.splice(idx, 1);
    const nama = D.TEMPLATE_MAP[item.templateId].nama;
    const batasWajar = batasHargaJualMaks(item);
    const penaltiRep = hitungPenaltiReputasiHarga(item, harga);

    state.etalase.push({ item, harga });

    if (penaltiRep > 0) {
      const repTurun = Math.min(state.reputasi, penaltiRep);
      state.reputasi = Math.max(0, state.reputasi - penaltiRep);
      state.ringkasanHari.repGain = (state.ringkasanHari.repGain || 0) - repTurun;
      tambahLog(state, `⚠️ Memasang ${nama} di atas harga pasaran (${formatRp(harga)} > wajar ${formatRp(batasWajar)}). Reputasi -${penaltiRep}.`);
      return {
        ok: true,
        penaltiRep,
        pesan: `⚠️ ${nama} dipajang ${formatRp(harga)} (di atas pasaran ${formatRp(batasWajar)}) — Reputasi langsung turun -${penaltiRep}!`,
      };
    }

    return { ok: true, penaltiRep: 0, pesan: `${nama} dipajang seharga ${formatRp(harga)}.` };
  }

  function tarikEtalase(state, itemUid) {
    if (state.sore.tawaranPending.some((t) => t.slotUid === itemUid)) {
      return { ok: false, pesan: "Jawab dulu tawaran pembeli untuk barang ini." };
    }
    const idx = state.etalase.findIndex((s) => s.item.uid === itemUid);
    if (idx === -1) return { ok: false, pesan: "Barang tidak ada di etalase." };
    const [slot] = state.etalase.splice(idx, 1);
    state.stok.push(slot.item);
    if (state.etalase.length === 0) state.sore.sudahBuka = false;
    return { ok: true, pesan: "Barang dikembalikan ke stok." };
  }

  function peluangBeli(pembeli, slot, state) {
    const t = D.TEMPLATE_MAP[slot.item.templateId];
    const rentang = rentangHargaRarity(t.rarity);
    const asli = hitungNilaiAsli(slot.item, state.pasar);
    const nilaiPasar = slot.item.keaslian === "replika" ? asli : Math.max(asli, batasHargaJualMaks(slot.item));
    const umum = Math.round(rentang.tengah * (D.KATEGORI[t.kategori]?.faktorUmum ?? 1));
    const persepsi = lerp(umum, nilaiPasar, pembeli.pengetahuan);
    const rasio = slot.harga / Math.max(1000, persepsi);

    const minat = pembeli.preferensi[t.kategori] ?? 0.2;
    const bonusCerita = slot.item.loreTerbuka ? 1.25 : 1;
    const bonusReputasi = 1 + state.reputasi / 180;

    return {
      peluang: clamp(minat * bonusCerita * bonusReputasi * sigmoid((1.15 - rasio) * 3.8), 0, 0.95),
      persepsi,
    };
  }

  function pickPembeli(state) {
    // Level & Reputasi lebih tinggi menarik lebih banyak kolektor & orang kaya (di awal didominasi pembeli hemat)
    const lv = Math.max(1, Number(state.level) || 1);
    const repBonus = 0.7 + state.reputasi / 85 + (lv - 1) * 0.08;
    const pembeli = weightedPick(
      D.PEMBELI.map((p) => ({
        item: p,
        weight:
          p.id === "kolektor" ? repBonus * (lv < 5 ? 0.35 : 1)
          : p.id === "kafe_retro" ? repBonus * (lv < 3 ? 0.55 : 1)
          : p.id === "tukang_kos" ? 1.25 / Math.sqrt(Math.max(0.5, repBonus))
          : 1,
      }))
    );
    const sb = pembeli.statusBobot || { miskin: 35, menengah: 45, kaya: 20 };
    const kayaScale = lv < 5 ? 0.45 : lv < 10 ? 0.8 : 1.1;
    const statusId = weightedPick([
      { item: "miskin", weight: (sb.miskin || 0) / Math.sqrt(Math.max(0.5, repBonus)) },
      { item: "menengah", weight: sb.menengah || 0 },
      { item: "kaya", weight: (sb.kaya || 0) * repBonus * kayaScale },
    ]);
    return { ...pembeli, status: D.STATUS_EKONOMI[statusId] || D.STATUS_EKONOMI.menengah };
  }

  let offerCounter = 1;

  function buatTawaranPembeli(state, pembeli, slot, isWalkIn = false) {
    const st = pembeli.status;
    const namaBarang = D.TEMPLATE_MAP[slot.item.templateId].nama;
    const { persepsi } = peluangBeli(pembeli, slot, state);
    const batasWajar = batasHargaJualMaks(slot.item);
    const patokanWajar = Math.max(persepsi * 1.12, batasWajar * 1.04);

    // Pembeli hanya mau langsung harga pas secara acak jika harga pasang masih wajar
    const hargaMasihWajar = slot.harga <= patokanWajar * 1.05 && slot.harga <= st.anggaranMaks;
    const peluangPas = hargaMasihWajar
      ? clamp(st.peluangLangsung * (slot.harga <= persepsi ? 1.15 : 0.65), 0.06, 0.45)
      : 0;
    const siapHargaPas = hargaMasihWajar && Math.random() < peluangPas;

    // Acuan tawar mengikuti nilai wajar agar harga pasang yang kelewat tinggi tetap ditawar turun oleh pembeli
    const acuanTawar = Math.min(slot.harga, roundRp(patokanWajar * 1.08));
    const [minF, maxF] = st.faktorTawar;

    // Gaya menawar acak tiap pelanggan: sadis (keras), normal, atau tipis
    const rollGaya = Math.random();
    let gaya = "normal";
    let faktor = lerp(minF, maxF, Math.random());
    if (!siapHargaPas) {
      const batasSadis = st.id === "miskin" ? 0.38 : st.id === "menengah" ? 0.24 : 0.12;
      const batasTipis = st.id === "kaya" ? 0.42 : st.id === "menengah" ? 0.25 : 0.12;
      if (rollGaya < batasSadis) {
        gaya = "sadis";
        faktor = lerp(0.48, Math.max(0.55, minF), Math.random());
      } else if (rollGaya > 1 - batasTipis) {
        gaya = "tipis";
        faktor = lerp(Math.min(0.84, maxF), 0.94, Math.random());
      }
    }

    let hargaTawar = siapHargaPas
      ? slot.harga
      : roundRp(Math.min(st.anggaranMaks, acuanTawar * faktor));

    if (!siapHargaPas && hargaTawar >= slot.harga && slot.harga > 2000) {
      hargaTawar = Math.max(1000, roundRp(slot.harga * 0.9) === slot.harga ? slot.harga - 1000 : roundRp(slot.harga * 0.9));
    }

    const multMaks =
      st.id === "kaya" ? lerp(0.96, 1.12, Math.random())
      : st.id === "menengah" ? lerp(0.88, 1.03, Math.random())
      : lerp(0.78, 0.94, Math.random());
    const hargaMaks = roundRp(Math.max(hargaTawar, Math.min(st.anggaranMaks, Math.min(slot.harga, patokanWajar) * multMaks)));
    const kesabaranMaks = st.id === "kaya" ? 4 : st.id === "menengah" ? 4 : 5;
    const tipe = siapHargaPas ? "tanya" : "tawar";

    let speech = "";
    if (tipe === "tanya") {
      speech = isWalkIn
        ? `Permisi Mas, saya lewat lihat <b>${namaBarang}</b> ini. Harganya pas <b>${formatRp(hargaTawar)}</b> ya? Boleh saya ambil?`
        : `Permisi Mas, <b>${namaBarang}</b> ini harganya pas <b>${formatRp(hargaTawar)}</b> ya? Boleh saya ambil?`;
    } else if (gaya === "sadis") {
      const sadisLines = [
        `Mas, ini barang loak kan? <b>${namaBarang}</b>-nya saya tawar <b>${formatRp(hargaTawar)}</b> aja ya, langsung bayar tunai!`,
        `Wah agak kemahalan Mas. Kalau <b>${namaBarang}</b> dilepas <b>${formatRp(hargaTawar)}</b> saya angkut sekarang.`,
      ];
      speech = sadisLines[randomInt(0, sadisLines.length - 1)];
    } else if (gaya === "tipis") {
      speech = `Barangnya lumayan cocok nih Mas. Kurangin sedikit jadi <b>${formatRp(hargaTawar)}</b> buat <b>${namaBarang}</b> boleh?`;
    } else {
      const normalLines = [
        `Bagus juga ini, Mas. Kalau <b>${namaBarang}</b>-nya saya tawar <b>${formatRp(hargaTawar)}</b> gimana?`,
        `Halo Mas, tertarik sama <b>${namaBarang}</b>-nya nih. Boleh turun ke <b>${formatRp(hargaTawar)}</b>?`,
      ];
      speech = normalLines[randomInt(0, normalLines.length - 1)];
    }

    return {
      id: `twr_${Date.now()}_${offerCounter++}`,
      pembeli: pembeli.nama,
      pembeliId: pembeli.id,
      statusId: st.id,
      statusNama: st.nama,
      statusBadge: st.badge,
      anggaranMaks: st.anggaranMaks,
      slotUid: slot.item.uid,
      namaBarang,
      tipe,
      gayaTawar: gaya,
      hargaPasang: slot.harga,
      hargaTawar,
      hargaMaks,
      kesabaran: kesabaranMaks,
      kesabaranMaks,
      ronde: 0,
      sudahCerita: false,
      sudahTegas: false,
      sudahBonus: false,
      speech,
    };
  }

  function panggilPelanggan(state) {
    if (isTutupMalam(state)) return { ok: false, pesan: "🌙 Sudah malam, etalase tutup! Tidur dulu untuk lanjut besok." };
    if (state.etalase.length === 0) return { ok: false, pesan: "Pajang minimal 1 barang di etalase sebelum memanggil pelanggan." };

    state.sore.sudahBuka = true;
    const jam = formatJam(state.waktuMenit);
    const modEvent = state.pasar.event?.pengunjungMod ?? 1;
    // Setiap panggilan mengundang 2–6 pelanggan untuk mampir & melihat barang
    const jumlahPengunjung = clamp(Math.round((2 + state.reputasi / 28 + state.etalase.length * 0.45) * modEvent), 2, 6);

    const sudahDitawar = new Set(state.sore.tawaranPending.map((t) => t.slotUid));
    let tawaranBaru = 0;
    const pengunjungStatuses = [];

    for (let i = 0; i < jumlahPengunjung; i++) {
      if (!state.etalase.length) break;
      const pembeli = pickPembeli(state);
      const st = pembeli.status;
      pengunjungStatuses.push(st.id);

      const kandidatSlot = state.etalase.filter((s) => !sudahDitawar.has(s.item.uid));
      const pool = kandidatSlot.length ? kandidatSlot : state.etalase;
      const slot = pool[randomInt(0, pool.length - 1)];
      const namaBarang = D.TEMPLATE_MAP[slot.item.templateId].nama;
      const labelOrang = `${pembeli.nama} (${st.nama})`;

      if (sudahDitawar.has(slot.item.uid)) {
        state.sore.log.unshift(`👀 [${jam}] ${labelOrang} ikut melirik ${namaBarang}.`);
        continue;
      }

      if (slot.harga > st.anggaranMaks * 1.15) {
        state.sore.log.unshift(`👀 [${jam}] ${labelOrang} melihat ${namaBarang} — terlalu mahal untuk kantongnya.`);
        continue;
      }

      const { peluang } = peluangBeli(pembeli, slot, state);
      const bonusKaya = st.id === "kaya" ? 1.15 : st.id === "miskin" ? 0.92 : 1;
      if (Math.random() < clamp(peluang * bonusKaya, 0, 0.96)) {
        sudahDitawar.add(slot.item.uid);
        const offer = buatTawaranPembeli(state, pembeli, slot, false);
        state.sore.tawaranPending.push(offer);
        tawaranBaru++;
        if (offer.tipe === "tanya") {
          state.sore.log.unshift(`🙋 [${jam}] ${labelOrang} tertarik & menanyakan harga ${namaBarang} (${formatRp(offer.hargaTawar)}).`);
        } else {
          state.sore.log.unshift(`💬 [${jam}] ${labelOrang} menawar ${namaBarang} di ${formatRp(offer.hargaTawar)}.`);
        }
      } else {
        state.sore.log.unshift(`👀 [${jam}] ${labelOrang} mampir melihat ${namaBarang}, lalu berlalu.`);
      }
    }

    if (state.sore.log.length > 25) state.sore.log.length = 25;
    if (state.etalase.length === 0) state.sore.sudahBuka = false;

    const ringkas = tawaranBaru
      ? ` — ${tawaranBaru} pelanggan ingin bertanya/menawar!`
      : " — mereka hanya melihat-lihat.";
    const pesan = `📣 ${jumlahPengunjung} pelanggan datang melihat etalase${ringkas}`;

    return { ok: true, pesan, jumlahPengunjung, pengunjungStatuses, baruTutup: false };
  }
  const simulasiSore = panggilPelanggan;

  // Pengunjung acak datang sendiri ke Etalase tanpa perlu klik "Panggil Pelanggan"
  function simulasiPengunjungAcak(state) {
    if (isTutupMalam(state) || !state.etalase.length) {
      return { ok: false, tawaranBaru: 0 };
    }
    const sudahDitawar = new Set(state.sore.tawaranPending.map((t) => t.slotUid));
    const kandidatSlot = state.etalase.filter((s) => !sudahDitawar.has(s.item.uid));
    if (!kandidatSlot.length) {
      return { ok: false, tawaranBaru: 0 };
    }

    state.sore.sudahBuka = true;
    const jam = formatJam(state.waktuMenit);
    const pembeli = pickPembeli(state);
    const st = pembeli.status;
    const slot = kandidatSlot[randomInt(0, kandidatSlot.length - 1)];
    const namaBarang = D.TEMPLATE_MAP[slot.item.templateId].nama;
    const labelOrang = `${pembeli.nama} (${st.nama})`;

    if (slot.harga > st.anggaranMaks * 1.15) {
      state.sore.log.unshift(`👀 [${jam}] ${labelOrang} mampir sendiri melihat ${namaBarang} — terlalu mahal.`);
      if (state.sore.log.length > 25) state.sore.log.length = 25;
      return { ok: true, statusId: st.id, pembeli: pembeli.nama, namaBarang, tawaranBaru: 0 };
    }

    const { peluang } = peluangBeli(pembeli, slot, state);
    const bonusKaya = st.id === "kaya" ? 1.18 : st.id === "miskin" ? 0.94 : 1.05;
    if (Math.random() < clamp(peluang * bonusKaya + 0.12, 0.18, 0.96)) {
      const offer = buatTawaranPembeli(state, pembeli, slot, true);
      state.sore.tawaranPending.push(offer);

      if (offer.tipe === "tanya") {
        state.sore.log.unshift(`🛎️ [${jam}] ${labelOrang} datang sendiri & ingin membeli ${namaBarang} (${formatRp(offer.hargaTawar)})!`);
      } else {
        state.sore.log.unshift(`🛎️ [${jam}] ${labelOrang} datang sendiri & menawar ${namaBarang} di ${formatRp(offer.hargaTawar)}!`);
      }
      if (state.sore.log.length > 25) state.sore.log.length = 25;
      return {
        ok: true,
        statusId: st.id,
        pembeli: pembeli.nama,
        namaBarang,
        tawaranBaru: 1,
        pesan: `🛎️ ${pembeli.nama} (${st.nama}) mampir & ${offer.tipe === "tawar" ? "menawar" : "ingin membeli"} ${namaBarang}!`,
      };
    }

    state.sore.log.unshift(`👀 [${jam}] ${labelOrang} mampir sendiri melihat ${namaBarang}, lalu berlalu.`);
    if (state.sore.log.length > 25) state.sore.log.length = 25;
    return { ok: true, statusId: st.id, pembeli: pembeli.nama, namaBarang, tawaranBaru: 0 };
  }

  function jualSlot(state, itemUid, harga, namaPembeli, meta = {}) {
    const idx = state.etalase.findIndex((s) => s.item.uid === itemUid);
    if (idx === -1) return { ok: false };
    const [slot] = state.etalase.splice(idx, 1);
    const t = D.TEMPLATE_MAP[slot.item.templateId];
    const modal = slot.item.hargaBeli || 0;
    state.uang += harga;
    state.ringkasanHari.pemasukan += harga;
    state.ringkasanHari.terjual += 1;
    if (!Array.isArray(state.ringkasanHari.daftarTerjual)) state.ringkasanHari.daftarTerjual = [];
    state.ringkasanHari.daftarTerjual.push({
      templateId: slot.item.templateId,
      nama: t?.nama || "Barang Antik",
      kondisi: slot.item.kondisi,
      hargaBeli: modal,
      hargaJual: harga,
      untung: harga - modal,
    });

    // Evaluasi reputasi penjualan & XP Level (hanya naik dari menjual barang!)
    const asli = hitungNilaiAsli(slot.item, state.pasar);
    const isReplikaMahal = slot.item.keaslian === "replika" && harga > asli * 1.5;
    const isRusakMahal = slot.item.kondisi < 45 && harga > asli * 1.35;
    const isTerlaluMahal = harga > asli * 1.65;
    const pembeliKecewa = meta.kesabaran !== undefined && meta.kesabaran <= 1;
    const reputasiJelek = isReplikaMahal || isRusakMahal || isTerlaluMahal || pembeliKecewa;

    if (isReplikaMahal) {
      state.reputasi = Math.max(0, state.reputasi - 3);
      state.ringkasanHari.repGain = (state.ringkasanHari.repGain || 0) - 3;
      state.sore.log.unshift(`⚠️ ${namaPembeli} menyadari barang itu replika! (-3 Reputasi, +5 XP)`);
    } else if (reputasiJelek) {
      state.reputasi = Math.max(0, state.reputasi - 1);
      state.ringkasanHari.repGain = (state.ringkasanHari.repGain || 0) - 1;
      state.sore.log.unshift(`😕 ${namaPembeli} kurang puas dengan kondisi/harga ${t.nama}. (-1 Reputasi, +5 XP)`);
    } else {
      state.reputasi += 1;
      state.ringkasanHari.repGain = (state.ringkasanHari.repGain || 0) + 1;
    }

    const xpDidapat = reputasiJelek ? 5 : 20;
    state.level = Math.max(1, Math.floor(Number(state.level) || 1));
    state.xp = Math.max(0, Math.floor(Number(state.xp) || 0)) + xpDidapat;
    state.ringkasanHari.xpGain = (state.ringkasanHari.xpGain || 0) + xpDidapat;

    let naikLevelCount = 0;
    while (state.xp >= xpUntukLevel(state.level)) {
      state.xp -= xpUntukLevel(state.level);
      state.level += 1;
      naikLevelCount += 1;
    }
    if (naikLevelCount > 0) {
      state.ringkasanHari.levelUp = (state.ringkasanHari.levelUp || 0) + naikLevelCount;
      tambahLog(state, `🎉 NAIK LEVEL! Kamu sekarang mencapai Level ${state.level}!`);
    }

    catatProgresMisi(state, "jualEtalase", 1);
    catatProgresMisi(state, "omzet", harga);
    state.totalTerjual = (Number(state.totalTerjual) || 0) + 1;
    state.totalCuan = (Number(state.totalCuan) || 0) + Math.max(0, harga - modal);
    tambahLog(state, `Menjual ${t.nama} seharga ${formatRp(harga)} (+${xpDidapat} XP).`);
    return {
      ok: true,
      xpDidapat,
      reputasiJelek,
      naikLevel: naikLevelCount > 0,
      levelBaru: state.level,
    };
  }

  function getOffer(state, tawaranId) {
    return state.sore.tawaranPending.find((t) => t.id === tawaranId) || null;
  }

  function removeOffer(state, tawaranId) {
    state.sore.tawaranPending = state.sore.tawaranPending.filter((t) => t.id !== tawaranId);
  }

  function terimaTawaranPembeli(state, tawaranId) {
    const idx = state.sore.tawaranPending.findIndex((t) => t.id === tawaranId);
    if (idx === -1) return { ok: false, pesan: "Tawaran tidak ditemukan." };
    const [t] = state.sore.tawaranPending.splice(idx, 1);
    const hasilJual = jualSlot(state, t.slotUid, t.hargaTawar, t.pembeli, { kesabaran: t.kesabaran });
    state.skill.menawar = Math.min(100, +(state.skill.menawar + 0.4).toFixed(1));
    const jam = formatJam(state.waktuMenit);
    const xpTag = hasilJual.ok ? ` (+${hasilJual.xpDidapat} XP${hasilJual.naikLevel ? `, 🎉 Level ${hasilJual.levelBaru}!` : ""})` : "";
    state.sore.log.unshift(`✅ [${jam}] ${t.pembeli} (${t.statusNama || "Menengah"}) sepakat membeli ${t.namaBarang} (${formatRp(t.hargaTawar)})${xpTag}!`);
    if (state.etalase.length === 0) state.sore.sudahBuka = false;
    return {
      ok: true,
      status: "terjual",
      xpDidapat: hasilJual.xpDidapat || 0,
      naikLevel: Boolean(hasilJual.naikLevel),
      levelBaru: state.level,
      pesan: `Terjual ke ${t.pembeli} seharga ${formatRp(t.hargaTawar)}!${xpTag}`,
    };
  }

  function tolakTawaranPembeli(state, tawaranId) {
    const t = getOffer(state, tawaranId);
    removeOffer(state, tawaranId);
    if (t) {
      const jam = formatJam(state.waktuMenit);
      state.sore.log.unshift(`👋 [${jam}] Kamu menolak tawaran ${t.pembeli} (${t.statusNama || "Menengah"}) untuk ${t.namaBarang}.`);
    }
    return { ok: true, status: "tolak", pesan: "Tawaran ditolak." };
  }

  function tawarBalikPembeli(state, tawaranId, hargaBaru) {
    const tw = getOffer(state, tawaranId);
    if (!tw) return { ok: false, pesan: "Tawaran tidak ditemukan." };
    const nominal = Math.round(Number(hargaBaru));
    if (!Number.isFinite(nominal) || nominal <= 0) return { ok: false, pesan: "Masukkan harga yang valid." };

    const slot = state.etalase.find((s) => s.item.uid === tw.slotUid);
    let penaltiNote = "";
    if (slot) {
      const batasWajar = batasHargaJualMaks(slot.item);
      const patokanSebelumnya = Math.max(batasWajar, tw.hargaPasang || 0);
      if (nominal > patokanSebelumnya) {
        const penaltiTawar = Math.ceil((nominal - patokanSebelumnya) / 10000) * 2;
        const repTurun = Math.min(state.reputasi, penaltiTawar);
        state.reputasi = Math.max(0, state.reputasi - penaltiTawar);
        state.ringkasanHari.repGain = (state.ringkasanHari.repGain || 0) - repTurun;
        tw.hargaPasang = nominal;
        penaltiNote = ` (⚠️ Di atas pasaran, Reputasi -${penaltiTawar})`;
      }
    }

    tw.ronde = (tw.ronde || 0) + 1;
    const maks = tw.hargaMaks ?? tw.hargaPasang;

    if (nominal <= tw.hargaTawar) {
      tw.hargaTawar = nominal;
      return terimaTawaranPembeli(state, tawaranId);
    }

    if (nominal <= maks) {
      // Kadang pembeli langsung setuju, kadang masih menawar sekali lagi di ronde awal (random!)
      const peluangMasihNawar = tw.ronde === 1 && nominal - tw.hargaTawar >= 2000 ? 0.48 : 0;
      if (Math.random() < peluangMasihNawar) {
        const tengah = roundRp(tw.hargaTawar + (nominal - tw.hargaTawar) * lerp(0.4, 0.72, Math.random()));
        if (tengah > tw.hargaTawar && tengah < nominal) {
          tw.hargaTawar = tengah;
          tw.kesabaran = Math.max(0.5, (tw.kesabaran ?? 4) - 0.5);
          tw.speech = `"Hmm, ${formatRp(nominal)} masih agak berat Mas. Kita ambil tengahnya di <b>${formatRp(tw.hargaTawar)}</b> gimana?"`;
          return { ok: true, status: "balas", pesan: `${tw.pembeli} menawar balik ke ${formatRp(tw.hargaTawar)}.${penaltiNote}` };
        }
      }
      tw.hargaTawar = nominal;
      return terimaTawaranPembeli(state, tawaranId);
    }

    const gap = (nominal - maks) / Math.max(1000, maks);
    const turunSabar = Math.max(0.6, 1 + gap * 2.8 - state.skill.menawar * 0.01);
    tw.kesabaran = Math.max(0, (tw.kesabaran ?? 4) - turunSabar);

    if (tw.kesabaran <= 0) {
      removeOffer(state, tawaranId);
      const jam = formatJam(state.waktuMenit);
      state.sore.log.unshift(`😤 [${jam}] ${tw.pembeli} (${tw.statusNama || "Menengah"}) pergi karena harga ${tw.namaBarang} terlalu tinggi.`);
      return { ok: true, status: "pergi", pesan: `${tw.pembeli} batal membeli dan pergi!${penaltiNote}` };
    }

    // Reaksi acak pelanggan saat harga penjual masih di atas batasnya:
    // ~30% ngotot bertahan di tawaran lama, ~70% menaikkan tawaran secara acak mendekati hargaMaks
    if (Math.random() < 0.3 || tw.hargaTawar >= maks) {
      tw.speech = `"Waduh maaf Mas, anggaran saya mentok di <b>${formatRp(tw.hargaTawar)}</b>, belum bisa naik lagi."`;
      return { ok: true, status: "balas", pesan: `${tw.pembeli} bertahan di tawaran ${formatRp(tw.hargaTawar)}.${penaltiNote}` };
    }

    const naik = roundRp(Math.min(maks, tw.hargaTawar + (maks - tw.hargaTawar) * lerp(0.28, 0.65, Math.random())));
    tw.hargaTawar = Math.max(tw.hargaTawar, naik);
    tw.speech = `"Wah, ${formatRp(nominal)} masih kemahalan, Mas. Saya berani naik ke <b>${formatRp(tw.hargaTawar)}</b>, gimana?"`;
    return { ok: true, status: "balas", pesan: `${tw.pembeli} menaikkan tawaran ke ${formatRp(tw.hargaTawar)}.${penaltiNote}` };
  }

  function ceritakanBarang(state, tawaranId) {
    const tw = getOffer(state, tawaranId);
    const slot = tw && state.etalase.find((s) => s.item.uid === tw.slotUid);
    if (!tw || !slot) return { ok: false, pesan: "Tawaran tidak ditemukan." };
    if (tw.sudahCerita) return { ok: false, pesan: "Kamu sudah mempromosikan barang ini." };

    tw.sudahCerita = true;
    const punyaLore = !!slot.item.loreTerbuka;
    const jmlAttr = slot.item.atributTerungkap?.length || 0;
    const sukaCerita = tw.statusId === "kaya" || tw.pembeliId === "turis" || tw.pembeliId === "kolektor";

    // Peluang acak: tidak semua pembeli mau/terkesan dengan promosi keunggulan (35%–82%)
    const peluangTertarik = clamp(
      0.48 + (punyaLore ? 0.16 : 0) + jmlAttr * 0.04 + (sukaCerita ? 0.1 : -0.06) + (state.skill.sejarah || 0) * 0.0015,
      0.35,
      0.82
    );

    if (Math.random() >= peluangTertarik) {
      tw.kesabaran = Math.max(0.5, (tw.kesabaran ?? 3) - 0.4);
      state.skill.sejarah = Math.min(100, +(state.skill.sejarah + 0.3).toFixed(1));
      const tolakLines = [
        `"Hmm, biasa saja sih Mas menurut saya. Tawaran saya tetap di <b>${formatRp(tw.hargaTawar)}</b> ya."`,
        `"Saya cuma lihat fisiknya saja Mas, kurang tertarik sama ceritanya. Tetap <b>${formatRp(tw.hargaTawar)}</b> gimana?"`,
        `"Wah, saya nggak terlalu paham soal itu. Harga saya masih sama di <b>${formatRp(tw.hargaTawar)}</b> ya."`,
      ];
      tw.speech = tolakLines[randomInt(0, tolakLines.length - 1)];
      return {
        ok: true,
        berhasil: false,
        pesan: `${tw.pembeli} kurang tertarik dengan promosimu — tawaran tetap ${formatRp(tw.hargaTawar)}.`,
      };
    }

    const boostMaks = (punyaLore ? 0.16 : 0.08 + jmlAttr * 0.025) * (sukaCerita ? 1.15 : 0.85);
    // Pastikan harga tawaran benar-benar naik (minimal +Rp1.000) saat pembeli terkesan promosi/cerita
    const tambahan = Math.max(1000, roundRp(tw.hargaTawar * boostMaks * 0.6));
    tw.hargaTawar = tw.hargaTawar + tambahan;
    tw.hargaMaks = Math.max(tw.hargaMaks || tw.hargaTawar, roundRp(tw.hargaTawar * (1 + boostMaks * 0.35)));
    tw.kesabaran = Math.min(tw.kesabaranMaks ?? 4, (tw.kesabaran ?? 3) + 0.6);

    const bonusRep = punyaLore ? 4 : jmlAttr > 0 ? 2 : 1;
    state.reputasi += bonusRep;
    state.skill.sejarah = Math.min(100, +(state.skill.sejarah + 0.8).toFixed(1));
    tw.speech = punyaLore
      ? `"Wah, luar biasa sejarahnya! Saya jadi makin yakin — saya tambah <b>+${formatRp(tambahan)}</b> jadi <b>${formatRp(tw.hargaTawar)}</b>!"`
      : `"Menarik sekali infonya, Mas! Oke deh, saya tambah <b>+${formatRp(tambahan)}</b> jadi <b>${formatRp(tw.hargaTawar)}</b>."`;

    return { ok: true, berhasil: true, tambahan, pesan: `Pembeli terkesan! (+${bonusRep} Reputasi) Tawaran naik +${formatRp(tambahan)} jadi ${formatRp(tw.hargaTawar)}.` };
  }

  function tahanHarga(state, tawaranId) {
    const tw = getOffer(state, tawaranId);
    if (!tw) return { ok: false, pesan: "Tawaran tidak ditemukan." };
    if (tw.sudahTegas) return { ok: false, pesan: "Kamu sudah menegaskan harga pas." };

    tw.sudahTegas = true;
    const maks = tw.hargaMaks ?? tw.hargaPasang;
    if (maks >= tw.hargaPasang * 0.96 && tw.hargaPasang <= (tw.anggaranMaks || tw.hargaPasang)) {
      tw.hargaTawar = tw.hargaPasang;
      tw.speech = `"Baiklah Mas, karena barangnya bagus saya ambil pas di <b>${formatRp(tw.hargaPasang)}</b>!"`;
      return { ok: true, status: "setuju_pas", pesan: `${tw.pembeli} setuju membayar harga pas ${formatRp(tw.hargaPasang)}!` };
    }

    tw.kesabaran = Math.max(0, (tw.kesabaran ?? 4) - 1.6);
    if (tw.kesabaran <= 0) {
      removeOffer(state, tawaranId);
      const jam = formatJam(state.waktuMenit);
      state.sore.log.unshift(`👋 [${jam}] ${tw.pembeli} (${tw.statusNama || "Menengah"}) tidak cocok dengan harga pas ${tw.namaBarang}.`);
      return { ok: true, status: "pergi", pesan: `${tw.pembeli} menyerah karena harga pas terlalu tinggi.` };
    }
    tw.hargaTawar = roundRp(Math.min(maks, tw.hargaTawar * 1.07));
    tw.speech = `"Waduh, saya belum sanggup harga pasnya. Mentok saya bisa <b>${formatRp(tw.hargaTawar)}</b>, Mas."`;
    return { ok: true, status: "balas", pesan: `${tw.pembeli} naik sedikit ke ${formatRp(tw.hargaTawar)}.` };
  }

  function beriBonusKecil(state, tawaranId) {
    const tw = getOffer(state, tawaranId);
    if (!tw) return { ok: false, pesan: "Tawaran tidak ditemukan." };
    if (tw.sudahBonus) return { ok: false, pesan: "Sudah menawarkan bungkus rapi." };
    const biaya = 2000;
    if (state.uang < biaya) return { ok: false, pesan: `Butuh ${formatRp(biaya)} untuk bungkus rapi.` };

    tw.sudahBonus = true;
    // Peluang acak: kadang pembeli mau bungkus rapi (+Sabar & +Harga), kadang menolak (-Sabar)
    const peluangMau = tw.statusId === "kaya" ? 0.65 : tw.statusId === "miskin" ? 0.45 : 0.55;
    if (Math.random() >= peluangMau) {
      tw.kesabaran = Math.max(0.5, (tw.kesabaran ?? 3) - 0.5);
      const tolakLines = [
        `"Nggak usah dibungkus rapi Mas, saya bawa langsung saja. Harga tetap <b>${formatRp(tw.hargaTawar)}</b> ya."`,
        `"Terima kasih tawarannya Mas, tapi saya nggak butuh bungkus rapi. Jadi gimana di <b>${formatRp(tw.hargaTawar)}</b>?"`,
        `"Nggak perlu repot-repot dibungkus Mas, yang penting harganya cocok di <b>${formatRp(tw.hargaTawar)}</b>."`,
      ];
      tw.speech = tolakLines[randomInt(0, tolakLines.length - 1)];
      return {
        ok: true,
        berhasil: false,
        pesan: `${tw.pembeli} tidak mau bungkus rapi (kesabaran sedikit turun, uang ${formatRp(biaya)} tidak terpotong).`,
      };
    }

    state.uang -= biaya;
    state.ringkasanHari.pengeluaran += biaya;
    state.ringkasanHari.biayaRestorasi = (state.ringkasanHari.biayaRestorasi || 0) + biaya;
    tw.kesabaran = Math.min(tw.kesabaranMaks ?? 4, (tw.kesabaran ?? 3) + 1.5);

    // Tambahan tip/uang bungkus rapi selalu menaikkan harga tawaran (minimal +Rp3.000 agar untung bersih di atas modal Rp2.000)
    const tambahan = Math.max(3000, roundRp(tw.hargaTawar * 0.06));
    tw.hargaTawar = tw.hargaTawar + tambahan;
    tw.hargaMaks = Math.max(tw.hargaMaks || tw.hargaTawar, tw.hargaTawar);
    tw.speech = `"Wah, pelayanannya ramah & rapi banget! Saya tambah <b>+${formatRp(tambahan)}</b> jadi <b>${formatRp(tw.hargaTawar)}</b> ya, Mas!"`;
    return { ok: true, berhasil: true, tambahan, pesan: `Pembeli senang! Kesabaran pulih & harga naik +${formatRp(tambahan)} jadi ${formatRp(tw.hargaTawar)}!` };
  }

  // --- 7. Sistem Lore ---
  function cekLore(state, item) {
    // Lore hanya aktif jika barang sudah dimiliki (di stok) agar tidak dieksploitasi sebelum beli
    const dimiliki = state.stok.some((i) => i.uid === item.uid);
    if (!dimiliki) return null;

    for (const lore of D.LORE) {
      if (lore.templateId !== item.templateId) continue;
      if (state.loreTerpicu[item.uid + "_" + lore.id]) continue;
      if (item.atributTerungkap.includes(lore.pemicuAtribut)) {
        state.loreTerpicu[item.uid + "_" + lore.id] = true;
        item.loreTerbuka = true;
        state.skill.sejarah = Math.min(100, +(state.skill.sejarah + 2).toFixed(1));
        return { lore, itemUid: item.uid };
      }
    }
    return null;
  }

  function pilihLore(state, loreId, itemUid, pilihanIdx) {
    const lore = D.LORE.find((l) => l.id === loreId);
    const pilihan = lore?.pilihan[pilihanIdx];
    if (!lore || !pilihan) return { ok: false, pesan: "Pilihan tidak valid." };

    const efek = pilihan.efek || {};
    const itemLore = state.stok.find((i) => i.uid === itemUid);
    if (efek.uang) {
      state.uang += efek.uang;
      state.ringkasanHari.pemasukan += efek.uang;
      if (efek.hapusItem && itemLore) {
        const tl = D.TEMPLATE_MAP[itemLore.templateId];
        const modal = itemLore.hargaBeli || 0;
        state.ringkasanHari.terjual += 1;
        if (!Array.isArray(state.ringkasanHari.daftarTerjual)) state.ringkasanHari.daftarTerjual = [];
        state.ringkasanHari.daftarTerjual.push({
          templateId: itemLore.templateId,
          nama: `${tl?.nama || "Barang"} (Lore)`,
          hargaBeli: modal,
          hargaJual: efek.uang,
          untung: efek.uang - modal,
        });
      }
    }
    if (efek.reputasi) {
      state.reputasi += efek.reputasi;
      state.ringkasanHari.repGain = (state.ringkasanHari.repGain || 0) + efek.reputasi;
    }
    if (efek.hapusItem) {
      state.stok = state.stok.filter((i) => i.uid !== itemUid);
    }

    tambahLog(state, `Lore "${lore.judul}": ${pilihan.teks}`);
    return { ok: true, pesan: `Pilihan diterapkan: ${pilihan.teks}` };
  }

  // --- 8. Malam: Utang, Upgrade, Tren, Hari Berikutnya ---
  function sisaHariJatuhTempo(state) {
    return Math.max(1, C.INTERVAL_CICILAN - (state.hariTanpaCicil || 0));
  }

  function bayarUtang(state, jumlah) {
    if (state.utangLunas || state.utang <= 0) {
      return { ok: false, pesan: "Utang warisan sudah lunas!" };
    }
    const bayar = Math.min(state.utang, Math.round(Number(jumlah)));
    if (!Number.isFinite(bayar) || bayar <= 0) return { ok: false, pesan: "Masukkan nominal cicilan yang valid." };
    if (bayar > state.uang) return { ok: false, pesan: "Uang tidak cukup." };

    state.uang -= bayar;
    state.utang = Math.max(0, state.utang - bayar);
    state.ringkasanHari.pengeluaran += bayar;
    state.ringkasanHari.cicilanDibayar = (state.ringkasanHari.cicilanDibayar || 0) + bayar;
    state.cicilanPeriodeIni = (state.cicilanPeriodeIni || 0) + bayar;

    let infoReset = "";
    const target = Math.min(state.utang + bayar, C.JUMLAH_CICILAN);
    if (state.cicilanPeriodeIni >= target) {
      state.hariTanpaCicil = 0;
      state.cicilanPeriodeIni = 0;
      infoReset = " Tenggat 7 hari direset (bebas bunga)!";
    }

    tambahLog(state, `Membayar utang ${formatRp(bayar)}. Sisa: ${formatRp(state.utang)}.${infoReset}`);

    if (state.utang <= 0) {
      state.utang = 0;
      state.utangLunas = true;
      state.hariTanpaCicil = 0;
      state.cicilanPeriodeIni = 0;
      state.gagalCicilan = 0;
      const tampilPopupLunas = !state.sudahPopupLunas;
      state.sudahPopupLunas = true;
      tambahLog(state, "🏆 UTANG WARISAN LUNAS! Lapak Sidomulyo kini sepenuhnya milikmu.");
      return {
        ok: true,
        baruLunas: true,
        tampilPopupLunas,
        pesan: "🏆 UTANG WARISAN LUNAS! Lapak Sidomulyo kini sepenuhnya milikmu!",
      };
    }
    return { ok: true, baruLunas: false, tampilPopupLunas: false, pesan: `Berhasil mencicil ${formatRp(bayar)}.${infoReset}` };
  }

  function pinjamDarurat(state) {
    if (state.uang >= 35000 || state.stok.length > 0 || state.etalase.length > 0) {
      return { ok: false, pesan: "Pinjaman darurat hanya tersedia saat modal habis & tanpa barang." };
    }
    const cair = 150000;
    const tambahUtang = 200000;
    state.uang += cair;
    state.utang += tambahUtang;
    state.utangLunas = false;
    tambahLog(state, `Pinjaman modal darurat +${formatRp(cair)} (Utang +${formatRp(tambahUtang)}).`);
    return { ok: true, pesan: `Modal darurat +${formatRp(cair)} cair! Utang bertambah +${formatRp(tambahUtang)}.` };
  }

  function hargaUpgrade(state, upgradeId) {
    const u = D.UPGRADES.find((x) => x.id === upgradeId);
    if (!u) return 0;
    const lvl = state.upgrades[upgradeId] || 0;
    return Math.round(u.hargaDasar * Math.pow(1.6, lvl));
  }

  function beliUpgrade(state, upgradeId) {
    const u = D.UPGRADES.find((x) => x.id === upgradeId);
    if (!u) return { ok: false, pesan: "Upgrade tidak valid." };
    const lvl = state.upgrades[upgradeId] || 0;
    if (lvl >= u.maks) return { ok: false, pesan: "Sudah level maksimum." };
    const harga = hargaUpgrade(state, upgradeId);
    if (state.uang < harga) return { ok: false, pesan: `Butuh ${formatRp(harga)}.` };

    state.uang -= harga;
    state.ringkasanHari.pengeluaran += harga;
    state.ringkasanHari.biayaUpgrade = (state.ringkasanHari.biayaUpgrade || 0) + harga;
    state.upgrades[upgradeId] = lvl + 1;
    if (upgradeId === "energi") state.energi += 2;
    if (upgradeId === "lidah_emas") state.skill.menawar = Math.min(100, +(state.skill.menawar + 8).toFixed(1));
    if (upgradeId === "lampu_tenda" && state.pasar.tutupMalam && state.waktuMenit < jamTutupMaks(state)) {
      state.pasar.tutupMalam = false;
    }
    tambahLog(state, `Upgrade ${u.nama} ke Lv.${lvl + 1}.`);
    return { ok: true, pesan: `${u.nama} naik ke Lv.${lvl + 1}!` };
  }

  function updateTren(pasar) {
    for (const kat of Object.keys(pasar.tren)) {
      const pulih = (1 - pasar.tren[kat]) * 0.12;
      const acak = (Math.random() - 0.5) * 0.16;
      pasar.tren[kat] = +clamp(pasar.tren[kat] + pulih + acak, 0.65, 2.2).toFixed(2);
      if (Math.random() < 0.04) pasar.tren[kat] = +clamp(pasar.tren[kat] * 1.4, 0.65, 2.2).toFixed(2);
    }
    const ev = D.EVENTS[randomInt(0, D.EVENTS.length - 1)];
    pasar.event = ev;
    if (ev.trenBoost) {
      for (const [kat, mult] of Object.entries(ev.trenBoost)) {
        pasar.tren[kat] = +clamp((pasar.tren[kat] ?? 1) * mult, 0.65, 2.4).toFixed(2);
      }
    }
  }

  function lanjutHari(state) {
    const catatan = [];
    let sanksiPenagih = null;

    // Cek batas 7 hari pembayaran utang hanya jika utang belum lunas
    if (!state.utangLunas && state.utang > 0) {
      state.hariTanpaCicil = (state.hariTanpaCicil || 0) + 1;
      const target = Math.min(state.utang, C.JUMLAH_CICILAN);
      if ((state.cicilanPeriodeIni || 0) >= target) {
        state.hariTanpaCicil = 0;
        state.cicilanPeriodeIni = 0;
      } else if (state.hariTanpaCicil >= C.INTERVAL_CICILAN) {
        const denda = C.DENDA_UTANG || C.JUMLAH_CICILAN;
        state.utang += denda;
        state.hariTanpaCicil = 0;
        state.cicilanPeriodeIni = 0;
        state.gagalCicilan = (state.gagalCicilan || 0) + 1;
        state.reputasi = Math.max(0, state.reputasi - 3);
        catatan.push(
          `⚠️ Lewat ${C.INTERVAL_CICILAN} hari belum mencicil ${formatRp(target)}! Bunga/denda menambah utang +${formatRp(denda)} menjadi ${formatRp(state.utang)} (${state.gagalCicilan}/${C.MAKS_GAGAL_CICILAN}).`
        );

        // Menunggak 5 kali: TIDAK Game Over — terkena sanksi penagih utang lalu tunggakan direset 0/5
        if (state.gagalCicilan >= C.MAKS_GAGAL_CICILAN) {
          const dendaKas = state.uang >= 20000 ? roundRp(Math.min(state.uang, Math.max(25000, state.uang * 0.2))) : 0;
          state.uang = Math.max(0, state.uang - dendaKas);

          let barangDisita = null;
          if (state.stok.length > 0) {
            const [diambil] = state.stok.splice(0, 1);
            barangDisita = D.TEMPLATE_MAP[diambil.templateId]?.nama || "Barang Stok";
          } else if (state.etalase.length > 0) {
            const [slotDiambil] = state.etalase.splice(0, 1);
            barangDisita = D.TEMPLATE_MAP[slotDiambil.item.templateId]?.nama || "Barang Etalase";
          }

          const repTurun = Math.min(state.reputasi, 5);
          state.reputasi = Math.max(0, state.reputasi - repTurun);
          state.gagalCicilan = 0;
          state.hariTanpaCicil = 0;
          state.cicilanPeriodeIni = 0;

          sanksiPenagih = { dendaKas, barangDisita, repTurun };
          const bagian = [];
          if (dendaKas > 0) bagian.push(`denda kas ${formatRp(dendaKas)}`);
          if (barangDisita) bagian.push(`sita 1 barang (${barangDisita})`);
          if (repTurun > 0) bagian.push(`Reputasi -${repTurun}`);
          catatan.push(
            `🚨 Penagih utang datang! Sanksi: ${bagian.join(", ") || "peringatan keras"}. Tunggakan direset ke 0/${C.MAKS_GAGAL_CICILAN} agar kamu tetap bisa lanjut berjualan.`
          );
        }
      }
    }

    if (!state.dapatLangkaHariIni) state.hariTanpaLangka += 1;
    state.dapatLangkaHariIni = false;

    state.hari += 1;
    state.fase = "subuh";
    state.waktuMenit = C.JAM_BUKA_MENIT;
    state.energi = energiMaks(state);
    state.pasar.sumberAktif = null;
    state.pasar.daftarTemuan = [];
    state.pasar.tutupMalam = false;
    state.sore = { sudahBuka: false, log: [], tawaranPending: [] };
    state.ringkasanHari = createEmptyRingkasan();

    // Reset Misi Harian tiap hari baru, dan Misi Mingguan tiap masuk minggu baru (Hari 8, 15, dst.)
    const misi = ensureMisi(state);
    misi.hari = state.hari;
    misi.harianProgres = { beliPasarSubuh: 0, restorasiBerhasil: 0, jualEtalase: 0 };
    misi.harianKlaim = {};
    const mingguBaru = mingguKe(state.hari);
    if (mingguBaru !== misi.minggu) {
      misi.minggu = mingguBaru;
      misi.mingguanProgres = { omzet: 0, temukanLangka: 0, jualEtalase: 0 };
      misi.mingguanKlaim = {};
      catatan.push(`📋 Misi Mingguan direset (Minggu ${mingguBaru})!`);
    }

    updateTren(state.pasar);
    catatan.push(`Hari ${state.hari} dimulai — ${state.pasar.event.ikon} ${state.pasar.event.nama}.`);
    tambahLog(state, catatan.join(" "));
    saveGame(state, activeSlot, { immediate: true });

    return { ok: true, pesan: catatan.join(" "), sanksiPenagih };
  }

  // --- 9. Save / Load (Cloud Database Supabase — Tanpa Penyimpanan Akun/Data di localStorage) ---
  const MAX_SLOTS = 3;
  let activeSlot = 1;

  const getDB = () => (window.Loak?.DB?.isAuthenticated?.() ? window.Loak.DB : null);

  function normalizeState(parsed) {
    if (!parsed || typeof parsed !== "object") return null;
    // Migrasi otomatis save lama agar data tidak pernah hilang/dihapus saat game di-update
    if (typeof parsed.version !== "number" || parsed.version < C.SAVE_VERSION) {
      parsed.version = C.SAVE_VERSION;
    }
    if (!Array.isArray(parsed.stok)) parsed.stok = [];
    if (!Array.isArray(parsed.etalase)) parsed.etalase = [];
    if (!parsed.katalog || typeof parsed.katalog !== "object") parsed.katalog = {};
    if (!parsed.loreTerpicu || typeof parsed.loreTerpicu !== "object") parsed.loreTerpicu = {};
    if (!parsed.skill || typeof parsed.skill !== "object") parsed.skill = { menilai: 5, menawar: 5, restorasi: 5, sejarah: 5 };
    if (!parsed.pasar || typeof parsed.pasar !== "object") {
      const tren = {};
      for (const kat of Object.keys(D.KATEGORI)) tren[kat] = 1.0;
      parsed.pasar = { tren, event: D.EVENTS[0], sumberAktif: null, daftarTemuan: [], tutupMalam: false };
    }
    if (!parsed.sore || typeof parsed.sore !== "object") {
      parsed.sore = { sudahBuka: false, log: [], tawaranPending: [] };
    }
    if (!Array.isArray(parsed.log)) parsed.log = [];
    const faseMap = { berburu: "subuh", restorasi: "siang", lapak: "sore" };
    if (faseMap[parsed.fase]) parsed.fase = faseMap[parsed.fase];
    if (typeof parsed.waktuMenit !== "number") parsed.waktuMenit = C.JAM_BUKA_MENIT;
    if (typeof parsed.namaWarung !== "string" || !parsed.namaWarung.trim()) parsed.namaWarung = "Etalase Kamu";
    if (typeof parsed.namaPasar !== "string") parsed.namaPasar = "";
    if (typeof parsed.lastRewardedVersion !== "string") parsed.lastRewardedVersion = "";
    if (typeof parsed.hariTanpaCicil !== "number") parsed.hariTanpaCicil = (Math.max(1, parsed.hari || 1) - 1) % C.INTERVAL_CICILAN;
    if (typeof parsed.cicilanPeriodeIni !== "number") parsed.cicilanPeriodeIni = 0;
    if (typeof parsed.level !== "number" || parsed.level < 1) parsed.level = 1;
    if (typeof parsed.xp !== "number" || parsed.xp < 0) parsed.xp = 0;
    parsed.utang = Math.max(0, Number(parsed.utang) || 0);
    if (typeof parsed.utangLunas !== "boolean") parsed.utangLunas = parsed.utang <= 0;
    if (typeof parsed.sudahPopupLunas !== "boolean") parsed.sudahPopupLunas = parsed.utangLunas;
    if (typeof parsed.spoiler50Shown !== "boolean") parsed.spoiler50Shown = false;
    if (typeof parsed.spoiler25Shown !== "boolean") parsed.spoiler25Shown = false;
    if (typeof parsed.debtPaidOffShown !== "boolean") parsed.debtPaidOffShown = false;
    if (typeof parsed.season2TeaserUnlocked !== "boolean") parsed.season2TeaserUnlocked = false;
    if (typeof parsed.season2TeaserWatched !== "boolean") parsed.season2TeaserWatched = false;
    if (parsed.stageAktif !== "pusat_kota") parsed.stageAktif = "sidomulyo";
    if (typeof parsed.stage2Unlocked !== "boolean") parsed.stage2Unlocked = false;
    if (typeof parsed.stage2TutorialDone !== "boolean") parsed.stage2TutorialDone = false;
    parsed.reputasiKota = Math.max(0, Math.floor(Number(parsed.reputasiKota) || 0));
    parsed.levelReputasiKota = clamp(Math.floor(Number(parsed.levelReputasiKota) || 1), 1, 5);
    if (!Array.isArray(parsed.etalaseSultan)) parsed.etalaseSultan = [];
    if (!Array.isArray(parsed.pesananKolektor)) parsed.pesananKolektor = [];
    if (typeof parsed.asistenBengkelAktif !== "boolean") parsed.asistenBengkelAktif = false;
    if (typeof parsed.alatRestorasiPro !== "boolean") parsed.alatRestorasiPro = false;
    if (typeof parsed.punyaKacaPembesar !== "boolean") parsed.punyaKacaPembesar = false;
    if (typeof parsed.punyaTasBesar !== "boolean") parsed.punyaTasBesar = false;
    if (typeof parsed.bonusLelangAktif !== "boolean") parsed.bonusLelangAktif = false;
    parsed.santaGiftLastDay = Math.max(0, Math.floor(Number(parsed.santaGiftLastDay) || 0));
    if (typeof parsed.santaGiftClaimed !== "boolean") {
      parsed.santaGiftClaimed = parsed.santaGiftLastDay > 0;
    }
    parsed.renovasiRumah = {
      halaman: 0,
      ruang_tamu: 0,
      kamar_tidur: 0,
      gudang: 0,
      ...(parsed.renovasiRumah && typeof parsed.renovasiRumah === "object" ? parsed.renovasiRumah : {}),
    };
    if (parsed.lelangAktif !== null && typeof parsed.lelangAktif !== "object") parsed.lelangAktif = null;
    parsed.statusAkhir = null; // Season 1 terus berlanjut tanpa layar Win/Game Over
    if (parsed.pasar && typeof parsed.pasar.tutupMalam !== "boolean") parsed.pasar.tutupMalam = false;
    parsed.upgrades = { energi: 0, etalase: 0, stok: 0, inspeksi: 0, bengkel: 0, lampu_tenda: 0, lidah_emas: 0, ...(parsed.upgrades || {}) };
    parsed.ringkasanHari = { ...createEmptyRingkasan(), ...(parsed.ringkasanHari || {}) };
    if (!Array.isArray(parsed.ringkasanHari.daftarTerjual)) parsed.ringkasanHari.daftarTerjual = [];
    ensureMisi(parsed);
    ensureDiamond(parsed);
    ensureAchievements(parsed);
    return parsed;
  }

  function getActiveSlot() {
    return activeSlot;
  }

  function setActiveSlot(slot) {
    activeSlot = clamp(Math.round(Number(slot) || 1), 1, MAX_SLOTS);
    return activeSlot;
  }

  function readSlotRaw() {
    return null;
  }

  function getLocalSlotList() {
    return [1, 2, 3].map((slot) => ({ slot, empty: true, summary: null }));
  }

  function getSlotList() {
    const db = getDB();
    if (db) return db.getSlots();
    return getLocalSlotList();
  }

  function getLastSlot() {
    const db = getDB();
    if (db) return db.getLastSlot();
    return null;
  }

  function saveGame(state, slot = activeSlot, opts = {}) {
    const target = clamp(Math.round(Number(slot) || 1), 1, MAX_SLOTS);
    activeSlot = target;
    const db = getDB();
    if (db) {
      return db.queueSaveSlot(target, state, opts);
    }
    // Tidak menyimpan data perusahaan/pemain ke localStorage saat belum login
    return Promise.resolve({ ok: false, guest: true });
  }

  function loadSlot() {
    return null;
  }

  function startNewInSlot(slot) {
    const target = clamp(Math.round(Number(slot) || 1), 1, MAX_SLOTS);
    activeSlot = target;
    const fresh = createInitialState();
    const db = getDB();
    if (db) {
      fresh.diamond = db.getProfile()?.diamond ?? 0;
      db.queueSaveSlot(target, fresh, { immediate: true });
    }
    return fresh;
  }

  function deleteSlot(slot) {
    const target = clamp(Math.round(Number(slot) || 1), 1, MAX_SLOTS);
    const db = getDB();
    if (db) {
      return db.deleteSlot(target);
    }
    return Promise.resolve({ ok: false, guest: true });
  }

  function loadGame() {
    return createInitialState();
  }

  function exportSlotJson(slot, stateObj = null) {
    const target = clamp(Math.round(Number(slot) || activeSlot || 1), 1, MAX_SLOTS);
    const data = stateObj ? normalizeState(stateObj) : readSlotRaw(target);
    if (!data) return null;
    return JSON.stringify(
      {
        app: "Simulator_Pasar_Loak",
        version: 1,
        exportedAt: Date.now(),
        slot: target,
        state: data,
      },
      null,
      2
    );
  }

  function importSlotJson(rawText, targetSlot = null) {
    let parsed = null;
    try {
      parsed = JSON.parse(String(rawText || "").trim());
    } catch (_) {
      return { ok: false, pesan: "File/kode save tidak valid (bukan format JSON)." };
    }
    const candidate = parsed && parsed.state ? parsed.state : parsed;
    const norm = normalizeState(candidate);
    if (!norm) {
      return { ok: false, pesan: "Isi file save tidak dikenali sebagai save Simulator Pasar Loak." };
    }
    const slot = clamp(Math.round(Number(targetSlot || parsed?.slot || activeSlot || 1)), 1, MAX_SLOTS);
    norm.savedAt = Date.now();
    return { ok: true, slot, state: norm };
  }

  function encodeSaveCode(slot, stateObj = null) {
    const json = exportSlotJson(slot, stateObj);
    if (!json) return null;
    try {
      const bytes = new TextEncoder().encode(json);
      let bin = "";
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return "LOAK1:" + btoa(bin);
    } catch (_) {
      return null;
    }
  }

  function decodeSaveCode(rawText, targetSlot = null) {
    const txt = String(rawText || "").trim();
    if (!txt) return { ok: false, pesan: "Kode save kosong." };
    if (txt.startsWith("LOAK1:")) {
      try {
        const bin = atob(txt.slice(6).replace(/\s+/g, ""));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const json = new TextDecoder().decode(bytes);
        return importSlotJson(json, targetSlot);
      } catch (_) {
        return { ok: false, pesan: "Kode save tidak valid atau terpotong." };
      }
    }
    return importSlotJson(txt, targetSlot);
  }

  function resetGame() {
    return startNewInSlot(activeSlot);
  }

  function berikanBonusUpdate(state, serverVersion) {
    const ver = String(serverVersion || "").trim();
    if (!ver) return { ok: false, rewarded: false, bonus: 0 };
    if (state.lastRewardedVersion === ver) {
      return { ok: true, rewarded: false, bonus: 0, version: ver };
    }
    const bonus = 30000;
    state.uang = (Number(state.uang) || 0) + bonus;
    state.ringkasanHari.pemasukan = (state.ringkasanHari.pemasukan || 0) + bonus;
    state.lastRewardedVersion = ver;
    tambahLog(state, `🎉 Update game selesai (${ver}) — bonus kompensasi +${formatRp(bonus)}.`);
    saveGame(state, activeSlot, { immediate: true });
    return {
      ok: true,
      rewarded: true,
      bonus,
      version: ver,
      pesan: `🎉 Update Selesai! Bonus kompensasi +${formatRp(bonus)} telah ditambahkan.`,
    };
  }

  return {
    debtTotal,
    clamp, lerp, sigmoid, randomInt, roundRp, formatRp, formatJam,
    createInitialState, energiMaks, kapStok, kapEtalase, jamTutupMaks, xpUntukLevel, totalBarangDimiliki,
    isTutupMalam, majukanWaktu,
    hitungNilaiAsli, estimasiNilai,
    rollRarity, generateItem, isSumberTerbuka, bukaSumber,
    inspeksi,
    ubahNamaWarung, ubahNamaPasar,
    mulaiTawar, tawar, puraPuraPergi, beriTahuNilaiAsli, selesaikanBeli,
    hitungZonaRestorasi, evaluasiPosisiRestorasi, restorasi,
    taruhEtalase, tarikEtalase, batasHargaJualMaks, hitungPenaltiReputasiHarga, pickPembeli, panggilPelanggan, simulasiPengunjungAcak, simulasiSore,
    terimaTawaranPembeli, tolakTawaranPembeli, tawarBalikPembeli, ceritakanBarang, tahanHarga, beriBonusKecil,
    cekLore, pilihLore,
    sisaHariJatuhTempo, bayarUtang, pinjamDarurat, hargaUpgrade, beliUpgrade, updateTren, lanjutHari,
    mingguKe, getDaftarMisi, klaimMisi,
    ensureDiamond, syncDiamondFromServer, tambahDiamond, redeemKode, tontonIklanDiamond, tukarDiamond,
    ensureAchievements, cekAchievements, getDaftarAchievements, klaimAchievement,
    berikanBonusUpdate,
    MAX_SLOTS, normalizeState, getActiveSlot, setActiveSlot,
    getSlotList, getLocalSlotList, readLocalSlot: readSlotRaw, getLastSlot,
    saveGame, loadSlot, startNewInSlot, deleteSlot, exportSlotJson, importSlotJson, encodeSaveCode, decodeSaveCode, loadGame, resetGame,
  };
})();
