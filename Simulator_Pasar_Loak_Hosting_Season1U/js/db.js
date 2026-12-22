/**
 * SIMULATOR PASAR LOAK — SUPABASE AUTH, PROFILES & REALTIME SYNC (js/db.js)
 * -------------------------------------------------------------------------
 * Seluruh sistem akun (Email & Password), Player ID (`PL-XXXXXX`), saldo
 * Diamond, uang, hari, dan seluruh `company_data` (toko, inventaris, etalase,
 * upgrade, katalog, misi, achievement, & slot) disimpan langsung di database
 * Supabase (PostgreSQL) — BUKAN di localStorage maupun memori variabel JS.
 */
window.Loak = window.Loak || {};

window.Loak.DB = (() => {
  const MAX_SLOTS = 3;
  const AUTOSAVE_DEBOUNCE_MS = 2500;

  let supabase = null;
  let configReady = false;
  let dbOnline = false;
  let dbMessage = "Menghubungkan ke database cloud Supabase...";
  let initPromise = null;

  // Representasi cache tampilan dari baris `public.profiles` user yang sedang login
  let authUser = null;     // auth.users object dari Supabase Auth
  let profileRow = null;   // { id, player_id, username, email, diamond, money, day, company_data, updated_at }
  let cachedSlots = emptySlots();
  let syncState = "idle";  // idle | saving | saved | error

  const listeners = new Set();
  const diamondListeners = new Set();

  let realtimeChannel = null;
  let saveTimer = null;
  let pendingPayload = null; // { userId, slot, stateClone }
  let activeSavePromise = null;
  const rpcInFlight = new Set();
  const rpcLastCall = {};

  function canCallRpc(name, cooldownMs = 800) {
    if (rpcInFlight.has(name)) return { ok: false, pesan: "Permintaan sebelumnya masih diproses..." };
    const now = Date.now();
    if (rpcLastCall[name] && now - rpcLastCall[name] < cooldownMs) {
      return { ok: false, pesan: "Terlalu cepat! Tunggu sebentar sebelum mencoba lagi." };
    }
    return { ok: true };
  }

  function emptySlots() {
    return [1, 2, 3].map((slot) => ({ slot, empty: true, summary: null }));
  }

  function notify() {
    const snap = getSnapshot();
    listeners.forEach((fn) => {
      try { fn(snap); } catch (_) {}
    });
  }

  function notifyDiamond(newBalance, delta = 0, source = "sync") {
    diamondListeners.forEach((fn) => {
      try { fn({ balance: newBalance, delta, source }); } catch (_) {}
    });
  }

  function setSyncState(next) {
    if (syncState !== next) {
      syncState = next;
      notify();
    }
  }

  function generateFallbackPlayerId() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return `PL-${code}`;
  }

  function buildSummary(state) {
    if (!state || typeof state !== "object") return null;
    return {
      hari: Number(state.hari) || 1,
      waktuMenit: state.waktuMenit ?? 360,
      uang: Number(state.uang) || 0,
      utang: Number(state.utang) || 0,
      reputasi: Number(state.reputasi) || 10,
      katalogCount: state.katalog && typeof state.katalog === "object" ? Object.keys(state.katalog).length : 0,
      statusAkhir: state.statusAkhir || null,
      savedAt: Number(state.savedAt) || 0,
    };
  }

  function isMeaningfulState(st) {
    if (!st || typeof st !== "object") return false;
    const C = window.Loak?.DATA?.CONFIG || {};
    const uangAwal = C.UANG_AWAL ?? 400000;
    const jamAwal = C.JAM_BUKA_MENIT ?? 360;
    if ((Number(st.hari) || 1) > 1) return true;
    if (Number(st.uang) !== uangAwal && Number.isFinite(Number(st.uang))) return true;
    if (Array.isArray(st.stok) && st.stok.length > 0) return true;
    if (Array.isArray(st.etalase) && st.etalase.length > 0) return true;
    if (st.katalog && Object.keys(st.katalog).length > 0) return true;
    if ((Number(st.totalTerjual) || 0) > 0 || (Number(st.totalRestorasi) || 0) > 0) return true;
    if ((Number(st.waktuMenit) || jamAwal) > jamAwal + 8) return true;
    if (st.namaWarung && st.namaWarung !== "Etalase Kamu") return true;
    return false;
  }

  /**
   * Membaca save lama dari localStorage (jika pemain pernah bermain di versi lokal lama)
   * untuk dimigrasikan 1x ke database Supabase saat login/daftar, lalu dihapus bersih.
   */
  function collectLegacyLocalStorageSaves() {
    const foundSlots = {};
    try {
      const C = window.Loak?.DATA?.CONFIG || {};
      const E = window.Loak?.Engine;
      const baseKey = C.SAVE_KEY || "simulator_pasar_loak_v2";

      // 1. Cek slot guest lama: simulator_pasar_loak_v2_slot_1..3
      for (let i = 1; i <= MAX_SLOTS; i++) {
        const raw = localStorage.getItem(`${baseKey}_slot_${i}`);
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw);
          const norm = E?.normalizeState ? E.normalizeState(parsed) : parsed;
          if (norm && isMeaningfulState(norm)) {
            foundSlots[i] = norm;
          }
        } catch (_) {}
      }

      // 2. Cek slot akun lokal lama (loak_local_session_v2 / loak_u2_<id>_slot_1..3)
      const oldUid = localStorage.getItem("loak_local_session_v2");
      const oldUsersRaw = localStorage.getItem("loak_local_users_v2");
      const oldUsers = oldUsersRaw ? JSON.parse(oldUsersRaw) : [];
      const candidateUids = [];
      if (oldUid) candidateUids.push(oldUid);
      if (Array.isArray(oldUsers)) {
        oldUsers.forEach((u) => {
          if (u?.id && !candidateUids.includes(u.id)) candidateUids.push(u.id);
        });
      }
      for (const uid of candidateUids) {
        for (let i = 1; i <= MAX_SLOTS; i++) {
          if (foundSlots[i]) continue;
          const raw = localStorage.getItem(`loak_u2_${uid}_slot_${i}`);
          if (!raw) continue;
          try {
            const parsed = JSON.parse(raw);
            const norm = E?.normalizeState ? E.normalizeState(parsed) : parsed;
            if (norm && isMeaningfulState(norm)) {
              foundSlots[i] = norm;
            }
          } catch (_) {}
        }
      }
    } catch (_) {}
    return foundSlots;
  }

  /**
   * Menghapus seluruh sisa data akun/perusahaan/player_id lama dari localStorage
   * sesuai aturan arsitektur (data wajib 100% berada di Supabase).
   */
  function purgeLegacyLocalStorage() {
    try {
      const C = window.Loak?.DATA?.CONFIG || {};
      const baseKey = C.SAVE_KEY || "simulator_pasar_loak_v2";
      const keysToRemove = [
        baseKey,
        `${baseKey}_last_slot`,
        "loak_local_users_v2",
        "loak_local_session_v2",
        "loak_player_id_v1",
      ];
      for (let i = 1; i <= MAX_SLOTS; i++) {
        keysToRemove.push(`${baseKey}_slot_${i}`);
      }
      for (let idx = localStorage.length - 1; idx >= 0; idx--) {
        const k = localStorage.key(idx);
        if (!k) continue;
        if (
          k.startsWith("loak_u2_") ||
          k.startsWith("loak_u_") ||
          k.startsWith("loak_redeem_once_") ||
          k.startsWith(`${baseKey}_slot_`)
        ) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => {
        try { localStorage.removeItem(k); } catch (_) {}
      });
    } catch (_) {}
  }

  function extractSlotsFromCompanyData(companyData, profile) {
    const cd = companyData && typeof companyData === "object" ? companyData : {};
    const E = window.Loak?.Engine;
    const rawSlots = cd.slots && typeof cd.slots === "object" ? cd.slots : {};
    const slotMap = {};

    for (let i = 1; i <= MAX_SLOTS; i++) {
      const candidate = rawSlots[String(i)] || rawSlots[i] || null;
      if (candidate && typeof candidate === "object") {
        const norm = E?.normalizeState ? E.normalizeState(JSON.parse(JSON.stringify(candidate))) : candidate;
        if (norm) {
          norm.diamond = Math.max(0, Math.floor(Number(profile?.diamond) || 0));
          slotMap[i] = norm;
        }
      }
    }

    // Jika company_data menyimpan state langsung di root tanpa objek `slots`, masukkan ke activeSlot
    if (Object.keys(slotMap).length === 0 && cd.version) {
      const active = clampSlot(cd.activeSlot || 1);
      const norm = E?.normalizeState ? E.normalizeState(JSON.parse(JSON.stringify(cd))) : cd;
      if (norm) {
        if (typeof profile?.money === "number") norm.uang = profile.money;
        if (typeof profile?.day === "number" && profile.day >= 1) norm.hari = profile.day;
        norm.diamond = Math.max(0, Math.floor(Number(profile?.diamond) || 0));
        slotMap[active] = norm;
      }
    }

    // Sinkronkan slot aktif dengan kolom utama `money`, `day`, dan `diamond` dari tabel `profiles`
    const activeSlot = clampSlot(cd.activeSlot || 1);
    if (slotMap[activeSlot] && profile) {
      if (typeof profile.money === "number") slotMap[activeSlot].uang = Math.floor(profile.money);
      if (typeof profile.day === "number" && profile.day >= 1) slotMap[activeSlot].hari = Math.floor(profile.day);
      slotMap[activeSlot].diamond = Math.max(0, Math.floor(Number(profile.diamond) || 0));
      const redeemed = Array.isArray(cd.redeemed_codes) ? cd.redeemed_codes : [];
      if (redeemed.length > 0) {
        const mergedCodes = new Set([...(slotMap[activeSlot].kodeTerpakai || []), ...redeemed]);
        slotMap[activeSlot].kodeTerpakai = Array.from(mergedCodes);
      }
    }

    return slotMap;
  }

  function buildSlotsSummaryList(slotMap) {
    const list = [];
    for (let i = 1; i <= MAX_SLOTS; i++) {
      const st = slotMap[i];
      list.push(
        st
          ? { slot: i, empty: false, summary: buildSummary(st) }
          : { slot: i, empty: true, summary: null }
      );
    }
    return list;
  }

  function clampSlot(slot) {
    return Math.max(1, Math.min(MAX_SLOTS, Math.round(Number(slot) || 1)));
  }

  function resolveLastSlot(slots, preferred) {
    if (preferred >= 1 && preferred <= MAX_SLOTS) {
      if (slots.some((s) => s.slot === preferred && !s.empty)) return preferred;
    }
    const any = slots.find((s) => !s.empty);
    return any ? any.slot : null;
  }

  /**
   * Menyusun payload `company_data` (JSONB) yang menyimpan state toko aktif
   * di level atas sekaligus daftar 3 slot di dalam `slots`.
   */
  function composeCompanyData(existingCd, activeSlot, activeState, overrideSlotMap = null) {
    const baseCd = existingCd && typeof existingCd === "object" ? existingCd : {};
    const slotMap = overrideSlotMap || extractSlotsFromCompanyData(baseCd, profileRow);
    const targetSlot = clampSlot(activeSlot);

    let cleanActive = null;
    if (activeState && typeof activeState === "object") {
      cleanActive = JSON.parse(JSON.stringify(activeState));
      delete cleanActive.slots;
      slotMap[targetSlot] = cleanActive;
    }

    const serializedSlots = {};
    for (let i = 1; i <= MAX_SLOTS; i++) {
      if (slotMap[i]) {
        const copy = JSON.parse(JSON.stringify(slotMap[i]));
        delete copy.slots;
        serializedSlots[String(i)] = copy;
      }
    }

    const primaryState = cleanActive || slotMap[targetSlot] || slotMap[1] || slotMap[2] || slotMap[3] || {};
    const redeemedSet = new Set([
      ...(Array.isArray(baseCd.redeemed_codes) ? baseCd.redeemed_codes : []),
      ...(Array.isArray(primaryState.kodeTerpakai) ? primaryState.kodeTerpakai : []),
    ]);

    return {
      ...primaryState,
      initialized: Object.keys(serializedSlots).length > 0,
      activeSlot: targetSlot,
      tutorial_done: Boolean(baseCd.tutorial_done),
      legacy_diamond_migrated: Boolean(baseCd.legacy_diamond_migrated),
      redeemed_codes: Array.from(redeemedSet),
      slots: serializedSlots,
    };
  }

  function applyProfileRow(row) {
    if (!row) {
      profileRow = null;
      cachedSlots = emptySlots();
      return;
    }
    profileRow = {
      id: String(row.id),
      player_id: String(row.player_id || ""),
      username: String(row.username || "juragan"),
      email: String(row.email || authUser?.email || ""),
      diamond: Math.max(0, Math.floor(Number(row.diamond) || 0)),
      money: Math.floor(Number(row.money) ?? 400000),
      day: Math.max(1, Math.floor(Number(row.day) || 1)),
      company_data: row.company_data && typeof row.company_data === "object" ? row.company_data : {},
      updated_at: row.updated_at || new Date().toISOString(),
    };
    const slotMap = extractSlotsFromCompanyData(profileRow.company_data, profileRow);
    cachedSlots = buildSlotsSummaryList(slotMap);
  }

  function teardownRealtime() {
    if (realtimeChannel && supabase) {
      try { supabase.removeChannel(realtimeChannel); } catch (_) {}
    }
    realtimeChannel = null;
  }

  function setupRealtimeSubscription(userId) {
    if (!supabase || !userId) return;
    teardownRealtime();

    realtimeChannel = supabase
      .channel(`loak-profile-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${userId}`,
        },
        (payload) => {
          const nextRow = payload?.new;
          if (!nextRow || !profileRow || String(nextRow.id) !== String(profileRow.id)) return;
          const prevDiamond = profileRow.diamond;
          const nextDiamond = Math.max(0, Math.floor(Number(nextRow.diamond) || 0));
          profileRow.diamond = nextDiamond;
          if (nextRow.player_id) profileRow.player_id = String(nextRow.player_id);
          if (nextDiamond !== prevDiamond) {
            notifyDiamond(nextDiamond, nextDiamond - prevDiamond, "realtime");
          }
          notify();
        }
      )
      .subscribe();
  }

  async function fetchSupabaseConfig() {
    if (window.LOAK_SUPABASE_CONFIG?.supabaseUrl && window.LOAK_SUPABASE_CONFIG?.supabaseAnonKey) {
      return {
        ok: true,
        supabaseUrl: window.LOAK_SUPABASE_CONFIG.supabaseUrl,
        supabaseAnonKey: window.LOAK_SUPABASE_CONFIG.supabaseAnonKey,
      };
    }
    if (window.location?.protocol === "file:") {
      return {
        ok: false,
        error: "Game dibuka via file://. Jalankan di Vercel (https://) atau `vercel dev` agar terhubung ke Supabase.",
      };
    }
    try {
      const resp = await fetch("/api/supabase-config", {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data?.ok && data.supabaseUrl && data.supabaseAnonKey) {
        return {
          ok: true,
          supabaseUrl: data.supabaseUrl,
          supabaseAnonKey: data.supabaseAnonKey,
        };
      }
      return {
        ok: false,
        error:
          data?.error ||
          "SUPABASE_URL dan SUPABASE_ANON_KEY belum dikonfigurasi di Vercel Dashboard.",
      };
    } catch (_) {
      return {
        ok: false,
        error: "Tidak dapat menghubungi /api/supabase-config. Periksa koneksi internet Anda.",
      };
    }
  }

  async function ensureProfileForUser(user, preferredUsername = "", preferredWarung = "") {
    if (!supabase || !user) return null;

    const { data: existing, error: selErr } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (existing) {
      return existing;
    }

    // Fallback pembuatan baris profiles bila trigger on_auth_user_created belum dijalankan
    const metaUser =
      preferredUsername ||
      user.user_metadata?.username ||
      (user.email ? user.email.split("@")[0] : "juragan");
    const cleanBase =
      String(metaUser)
        .trim()
        .replace(/[^a-zA-Z0-9_]/g, "_")
        .slice(0, 20) || "juragan";

    const C = window.Loak?.DATA?.CONFIG || {};
    const initialCd = preferredWarung
      ? { namaWarung: String(preferredWarung).trim().slice(0, 24) }
      : {};

    for (let attempt = 0; attempt < 4; attempt++) {
      const candidateUsername =
        attempt === 0 ? cleanBase : `${cleanBase.slice(0, 16)}_${Math.floor(100 + Math.random() * 900)}`;
      const candidatePid = generateFallbackPlayerId();

      const { data: inserted, error: insErr } = await supabase
        .from("profiles")
        .insert({
          id: user.id,
          player_id: candidatePid,
          username: candidateUsername,
          email: user.email || null,
          diamond: C.DIAMOND_AWAL ?? 10,
          money: C.UANG_AWAL ?? 400000,
          day: 1,
          company_data: initialCd,
        })
        .select("*")
        .single();

      if (!insErr && inserted) {
        return inserted;
      }
      if (selErr && selErr.code !== "PGRST116") break;
    }

    const { data: retryFetch } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();
    return retryFetch || null;
  }

  /**
   * Jika user sebelumnya sempat bermain sebagai guest di tab ini atau punya
   * save lokal lama di browser, pindahkan/sinkronkan seluruh progresnya ke
   * tabel `profiles` di Supabase lalu bersihkan localStorage lama.
   */
  async function migrateGuestAndLegacyIfNeeded(guestState = null, preferredWarung = "") {
    if (!supabase || !profileRow) return { migrated: false };

    const cd = profileRow.company_data || {};
    const existingSlots = extractSlotsFromCompanyData(cd, profileRow);
    const hasCloudSaves = Object.keys(existingSlots).length > 0 && Boolean(cd.initialized);

    const legacySlots = collectLegacyLocalStorageSaves();
    const hasLegacy = Object.keys(legacySlots).length > 0;
    const hasActiveGuest = isMeaningfulState(guestState);

    if (!hasLegacy && !hasActiveGuest && !preferredWarung) {
      return { migrated: false };
    }

    const C = window.Loak?.DATA?.CONFIG || {};
    const E = window.Loak?.Engine;
    const mergedSlots = { ...existingSlots };
    let migrated = false;
    let targetActiveSlot = clampSlot(cd.activeSlot || 1);
    let legacyDiamondMax = 0;

    Object.values(legacySlots).forEach((st) => {
      const d = Math.max(0, Math.floor(Number(st?.diamond) || 0));
      if (d > legacyDiamondMax) legacyDiamondMax = d;
    });
    if (hasActiveGuest) {
      const d = Math.max(0, Math.floor(Number(guestState?.diamond) || 0));
      if (d > legacyDiamondMax) legacyDiamondMax = d;
    }

    if (!hasCloudSaves) {
      // Akun baru / belum punya progres di Supabase: prioritaskan save lama dari localStorage
      for (const [slotStr, st] of Object.entries(legacySlots)) {
        const sNum = clampSlot(slotStr);
        mergedSlots[sNum] = JSON.parse(JSON.stringify(st));
        migrated = true;
      }
      if (hasActiveGuest) {
        const copy = JSON.parse(JSON.stringify(guestState));
        if (preferredWarung && copy.namaWarung === "Etalase Kamu") {
          copy.namaWarung = preferredWarung;
        }
        // Jangan pernah menimpa slot 1 lama jika sudah ada save dari localStorage!
        if (!mergedSlots[1]) {
          mergedSlots[1] = copy;
          targetActiveSlot = 1;
          migrated = true;
        } else {
          const emptySlotNum = [2, 3].find((n) => !mergedSlots[n]);
          if (emptySlotNum) {
            mergedSlots[emptySlotNum] = copy;
            migrated = true;
          }
        }
      } else if (preferredWarung && !mergedSlots[1]) {
        const fresh = E?.createInitialState ? E.createInitialState() : { hari: 1, uang: C.UANG_AWAL ?? 400000 };
        fresh.namaWarung = preferredWarung;
        mergedSlots[1] = fresh;
        targetActiveSlot = 1;
        migrated = true;
      }
      // Pilih slot pertama yang terisi sebagai activeSlot
      const firstFilled = [1, 2, 3].find((n) => mergedSlots[n]);
      if (firstFilled) targetActiveSlot = firstFilled;
    } else {
      // Akun sudah punya save di Supabase: masukkan save lama & guest ke slot kosong tanpa menimpa
      if (hasLegacy) {
        for (const [slotStr, st] of Object.entries(legacySlots)) {
          const sNum = clampSlot(slotStr);
          if (!mergedSlots[sNum]) {
            mergedSlots[sNum] = JSON.parse(JSON.stringify(st));
            migrated = true;
          } else {
            const emptySlotNum = [1, 2, 3].find((n) => !mergedSlots[n]);
            if (emptySlotNum) {
              mergedSlots[emptySlotNum] = JSON.parse(JSON.stringify(st));
              migrated = true;
            }
          }
        }
      }
      if (hasActiveGuest) {
        const emptySlotNum = [1, 2, 3].find((n) => !mergedSlots[n]);
        if (emptySlotNum) {
          mergedSlots[emptySlotNum] = JSON.parse(JSON.stringify(guestState));
          migrated = true;
        }
      }
    }

    if (!migrated && legacyDiamondMax <= 0) {
      return { migrated: false };
    }

    // Pulihkan saldo Diamond lama dari localStorage (1x per akun melalui RPC resmi)
    if (legacyDiamondMax > 0 && !cd.legacy_diamond_migrated) {
      try {
        const { data: dmRes } = await supabase.rpc("migrate_legacy_diamond", {
          p_amount: legacyDiamondMax,
        });
        if (dmRes?.ok && typeof dmRes.diamond === "number") {
          profileRow.diamond = dmRes.diamond;
          cd.legacy_diamond_migrated = true;
        }
      } catch (_) {}
    }

    if (!migrated) {
      return { migrated: false };
    }

    const primary = mergedSlots[targetActiveSlot] || mergedSlots[1] || mergedSlots[2] || mergedSlots[3];
    const nextMoney = Math.floor(Number(primary?.uang) ?? profileRow.money);
    const nextDay = Math.max(1, Math.floor(Number(primary?.hari) || profileRow.day));
    const nextCompanyData = composeCompanyData(cd, targetActiveSlot, primary, mergedSlots);

    const { data: updated, error } = await supabase
      .from("profiles")
      .update({
        money: nextMoney,
        day: nextDay,
        company_data: nextCompanyData,
        updated_at: new Date().toISOString(),
      })
      .eq("id", profileRow.id)
      .select("*")
      .single();

    if (!error && updated) {
      // Hapus localStorage lama HANYA setelah data benar-benar tersimpan di Supabase!
      purgeLegacyLocalStorage();
      applyProfileRow(updated);
      setSyncState("saved");
      notify();
      return { migrated: true, activeSlot: targetActiveSlot };
    }

    return { migrated: false };
  }

  async function init({ guestState = null } = {}) {
    if (initPromise) return initPromise;

    initPromise = (async () => {
      if (!window.supabase || typeof window.supabase.createClient !== "function") {
        dbOnline = false;
        configReady = false;
        dbMessage = "SDK Supabase belum termuat di browser. Periksa koneksi internet Anda.";
        notify();
        return getSnapshot();
      }

      const cfg = await fetchSupabaseConfig();
      if (!cfg.ok) {
        dbOnline = false;
        configReady = false;
        dbMessage = cfg.error;
        notify();
        return getSnapshot();
      }

      supabase = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });

      configReady = true;
      dbOnline = true;
      dbMessage = "Terhubung ke Cloud Database Supabase (PostgreSQL).";

      const { data: sessionData } = await supabase.auth.getSession();
      const session = sessionData?.session || null;

      if (session?.user) {
        authUser = session.user;
        const row = await ensureProfileForUser(session.user);
        applyProfileRow(row);
        if (profileRow) {
          await migrateGuestAndLegacyIfNeeded(guestState);
          setupRealtimeSubscription(session.user.id);
        }
      } else {
        authUser = null;
        applyProfileRow(null);
      }

      supabase.auth.onAuthStateChange(async (event, nextSession) => {
        if (event === "SIGNED_OUT" || !nextSession?.user) {
          teardownRealtime();
          authUser = null;
          applyProfileRow(null);
          notify();
          return;
        }
        if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
          authUser = nextSession.user;
          notify();
        }
      });

      notify();
      return getSnapshot();
    })();

    return initPromise;
  }

  function checkStatus(opts = {}) {
    return init(opts);
  }

  function getUser() {
    if (!profileRow) return null;
    const activePref = clampSlot(profileRow.company_data?.activeSlot || 1);
    return {
      id: profileRow.id,
      player_id: profileRow.player_id,
      username: profileRow.username,
      email: profileRow.email,
      diamond: profileRow.diamond,
      money: profileRow.money,
      day: profileRow.day,
      nama_lengkap: profileRow.company_data?.namaWarung || profileRow.username,
      last_slot: resolveLastSlot(cachedSlots, activePref),
      tutorial_done: Boolean(profileRow.company_data?.tutorial_done),
    };
  }

  function getProfile() {
    return profileRow;
  }

  function getPlayerId() {
    return profileRow?.player_id || null;
  }

  function getSnapshot() {
    return {
      dbOnline,
      configReady,
      dbEngine: "supabase",
      dbMessage,
      user: getUser(),
      profile: profileRow,
      slots: cachedSlots,
      syncState,
    };
  }

  async function register({ username, email, password, nama_warung = "", guestState = null }) {
    await init();
    await flushPendingSave();

    if (!supabase || !configReady) {
      return {
        ok: false,
        pesan: dbMessage || "Supabase belum dikonfigurasi di Vercel Environment Variables.",
      };
    }

    const cleanUser = String(username || "").trim();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanPass = String(password || "");
    const cleanWarung = String(nama_warung || "").trim().slice(0, 24);

    if (!/^[a-zA-Z0-9_]{3,24}$/.test(cleanUser)) {
      return {
        ok: false,
        pesan: "Username harus 3–24 karakter (huruf, angka, atau garis bawah _).",
      };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return {
        ok: false,
        pesan: "Masukkan alamat email yang valid.",
      };
    }
    if (cleanPass.length < 6) {
      return {
        ok: false,
        pesan: "Password minimal 6 karakter (ketentuan keamanan Supabase Auth).",
      };
    }

    // Cek ketersediaan username melalui RPC (jika sudah tersedia di Supabase)
    try {
      const { data: available, error: rpcErr } = await supabase.rpc("is_username_available", {
        p_username: cleanUser,
      });
      if (!rpcErr && available === false) {
        return {
          ok: false,
          pesan: `Username @${cleanUser} sudah dipakai. Silakan pilih username lain.`,
        };
      }
    } catch (_) {}

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: cleanPass,
      options: {
        data: {
          username: cleanUser,
          nama_warung: cleanWarung || undefined,
        },
      },
    });

    if (error) {
      const msg = String(error.message || "");
      if (/already registered|already been registered/i.test(msg)) {
        return { ok: false, pesan: "Email tersebut sudah terdaftar. Silakan gunakan tab Masuk Akun." };
      }
      return { ok: false, pesan: `Gagal mendaftar: ${msg}` };
    }

    if (!data?.session || !data?.user) {
      return {
        ok: true,
        needsEmailConfirm: true,
        pesan: "✅ Pendaftaran berhasil! Silakan cek inbox/spam email Anda untuk konfirmasi akun, lalu login.",
      };
    }

    authUser = data.user;
    const row = await ensureProfileForUser(data.user, cleanUser, cleanWarung);
    if (!row) {
      return {
        ok: false,
        pesan: "Akun terdaftar, tetapi tabel `profiles` belum ditemukan. Pastikan `supabase_schema.sql` sudah dijalankan di Supabase SQL Editor.",
      };
    }

    applyProfileRow(row);
    const mig = await migrateGuestAndLegacyIfNeeded(guestState, cleanWarung);
    setupRealtimeSubscription(data.user.id);
    setSyncState("saved");
    notify();

    return {
      ok: true,
      migrated: mig.migrated,
      activeSlot: mig.activeSlot || 1,
      pesan: mig.migrated
        ? `🎉 Akun @${profileRow.username} (${profileRow.player_id}) dibuat & progres game disinkronkan ke Supabase!`
        : `🎉 Akun @${profileRow.username} (${profileRow.player_id}) berhasil dibuat di Supabase!`,
      user: getUser(),
      slots: cachedSlots,
    };
  }

  async function login({ email, password, guestState = null }) {
    await init();
    await flushPendingSave();

    if (!supabase || !configReady) {
      return {
        ok: false,
        pesan: dbMessage || "Supabase belum dikonfigurasi di Vercel Environment Variables.",
      };
    }

    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanPass = String(password || "");

    if (!cleanEmail || !cleanPass) {
      return { ok: false, pesan: "Masukkan email dan password akun Anda." };
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password: cleanPass,
    });

    if (error || !data?.user) {
      const msg = String(error?.message || "");
      if (/invalid login credentials/i.test(msg)) {
        return { ok: false, pesan: "Email atau password salah." };
      }
      if (/email not confirmed/i.test(msg)) {
        return { ok: false, pesan: "Email belum dikonfirmasi. Silakan cek kotak masuk email Anda terlebih dahulu." };
      }
      return { ok: false, pesan: `Gagal masuk: ${msg || "Terjadi kesalahan autentikasi."}` };
    }

    authUser = data.user;
    const row = await ensureProfileForUser(data.user);
    if (!row) {
      return {
        ok: false,
        pesan: "Berhasil autentikasi, tetapi tabel `profiles` belum ada di Supabase. Jalankan `supabase_schema.sql` di SQL Editor.",
      };
    }

    applyProfileRow(row);
    const mig = await migrateGuestAndLegacyIfNeeded(guestState);
    setupRealtimeSubscription(data.user.id);
    setSyncState("idle");
    notify();

    return {
      ok: true,
      migrated: mig.migrated,
      activeSlot: mig.activeSlot || getLastSlot() || 1,
      pesan: mig.migrated
        ? `Selamat datang, @${profileRow.username}! Progres permainanmu berhasil disinkronkan ke Supabase.`
        : `Selamat datang kembali, @${profileRow.username} (${profileRow.player_id})!`,
      user: getUser(),
      slots: cachedSlots,
    };
  }

  async function flushPendingSave() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (!pendingPayload) {
      return activeSavePromise || Promise.resolve({ ok: true });
    }
    if (!supabase || !profileRow) {
      pendingPayload = null;
      return Promise.resolve({ ok: false });
    }

    const { userId, slot, stateClone } = pendingPayload;
    pendingPayload = null;

    if (!userId || String(userId) !== String(profileRow.id)) {
      return Promise.resolve({ ok: false });
    }

    activeSavePromise = (async () => {
      try {
        stateClone.savedAt = Date.now();
        const nextMoney = Math.floor(Number(stateClone.uang) || 0);
        const nextDay = Math.max(1, Math.floor(Number(stateClone.hari) || 1));
        const nextCompanyData = composeCompanyData(profileRow.company_data, slot, stateClone);

        // PENTING: Jangan mengirim kolom `diamond` pada auto-save rutin agar tidak
        // pernah menimpa penambahan Diamond dari webhook Saweria di sisi server.
        const { data: updated, error } = await supabase
          .from("profiles")
          .update({
            money: nextMoney,
            day: nextDay,
            company_data: nextCompanyData,
            updated_at: new Date().toISOString(),
          })
          .eq("id", userId)
          .select("*")
          .single();

        if (error) {
          throw error;
        }

        if (updated) {
          const prevDm = profileRow?.diamond ?? 0;
          applyProfileRow(updated);
          if (profileRow.diamond !== prevDm) {
            notifyDiamond(profileRow.diamond, profileRow.diamond - prevDm, "autosave_sync");
          }
        }
        setSyncState("saved");
        notify();
        return { ok: true, slot, slots: cachedSlots, diamond: profileRow?.diamond ?? 0 };
      } catch (err) {
        console.error("[Loak.DB] Gagal menyimpan progres ke Supabase:", err);
        setSyncState("error");
        notify();
        return { ok: false, pesan: "Gagal menyimpan progres ke Supabase. Periksa koneksi internet." };
      } finally {
        activeSavePromise = null;
      }
    })();

    return activeSavePromise;
  }

  async function logout() {
    await flushPendingSave();
    teardownRealtime();
    if (supabase) {
      try { await supabase.auth.signOut(); } catch (_) {}
    }
    authUser = null;
    applyProfileRow(null);
    pendingPayload = null;
    setSyncState("idle");
    notify();
    return { ok: true, pesan: "Berhasil keluar dari akun Supabase." };
  }

  async function loginWithGoogle() {
    await init();
    if (!supabase || !configReady) {
      return { ok: false, pesan: dbMessage || "Supabase belum dikonfigurasi." };
    }
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + window.location.pathname },
    });
    if (error) return { ok: false, pesan: error.message || "Gagal memulai login Google." };
    return { ok: true, data };
  }

  function isAuthenticated() {
    return Boolean(
      authUser &&
      authUser.email &&
      authUser.is_anonymous !== true &&
      profileRow &&
      profileRow.id
    );
  }

  function getSlots() {
    return cachedSlots;
  }

  function getLastSlot() {
    if (!profileRow) return null;
    const pref = clampSlot(profileRow.company_data?.activeSlot || 1);
    return resolveLastSlot(cachedSlots, pref);
  }

  function queueSaveSlot(slot, state, { immediate = false } = {}) {
    if (!isAuthenticated()) return Promise.resolve({ ok: false, guest: true });
    const target = clampSlot(slot);
    state.savedAt = Date.now();
    // Jaga agar state.diamond selalu mengikuti saldo akun Supabase
    state.diamond = profileRow.diamond;

    const summary = buildSummary(state);
    cachedSlots = cachedSlots.map((s) =>
      s.slot === target ? { slot: target, empty: false, summary } : s
    );

    let stateClone;
    try {
      stateClone = JSON.parse(JSON.stringify(state));
    } catch (_) {
      stateClone = state;
    }

    pendingPayload = { userId: profileRow.id, slot: target, stateClone };
    setSyncState("saving");

    if (immediate) {
      return flushPendingSave();
    }
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      flushPendingSave();
    }, AUTOSAVE_DEBOUNCE_MS);

    return Promise.resolve({ ok: true, queued: true });
  }

  async function loadSlot(slot) {
    await flushPendingSave();
    if (!isAuthenticated()) {
      return { ok: false, pesan: "Silakan login terlebih dahulu." };
    }

    const target = clampSlot(slot);
    // Ambil data paling segar dari tabel `profiles` di Supabase
    const { data: freshRow, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", profileRow.id)
      .single();

    if (!error && freshRow) {
      applyProfileRow(freshRow);
    }

    const slotMap = extractSlotsFromCompanyData(profileRow.company_data, profileRow);
    const loadedState = slotMap[target];
    if (!loadedState) {
      return { ok: false, pesan: `Slot ${target} masih kosong di akun Anda.` };
    }

    // Pastikan nilai money, day, & diamond konsisten dengan database
    loadedState.diamond = profileRow.diamond;
    if (target === clampSlot(profileRow.company_data?.activeSlot || target)) {
      loadedState.uang = profileRow.money;
      loadedState.hari = profileRow.day;
    }

    const E = window.Loak.Engine;
    if (E?.setActiveSlot) E.setActiveSlot(target);

    // Update activeSlot, money, & day di tabel profiles bila user berganti slot
    if (profileRow.company_data?.activeSlot !== target) {
      const nextCd = composeCompanyData(profileRow.company_data, target, loadedState, slotMap);
      const { data: upd } = await supabase
        .from("profiles")
        .update({
          money: Math.floor(Number(loadedState.uang) || 0),
          day: Math.max(1, Math.floor(Number(loadedState.hari) || 1)),
          company_data: nextCd,
          updated_at: new Date().toISOString(),
        })
        .eq("id", profileRow.id)
        .select("*")
        .single();
      if (upd) applyProfileRow(upd);
    }

    notify();
    return {
      ok: true,
      state: loadedState,
      pesan: `Slot ${target} berhasil dimuat dari Cloud Supabase.`,
    };
  }

  async function deleteSlot(slot) {
    const target = clampSlot(slot);
    if (pendingPayload && pendingPayload.slot === target) {
      pendingPayload = null;
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
    }
    if (!isAuthenticated()) {
      return { ok: false, pesan: "Belum login." };
    }

    const slotMap = extractSlotsFromCompanyData(profileRow.company_data, profileRow);
    delete slotMap[target];

    const remainingSlot = [1, 2, 3].find((n) => Boolean(slotMap[n])) || 1;
    const primary = slotMap[remainingSlot] || null;
    const C = window.Loak?.DATA?.CONFIG || {};

    const serializedSlots = {};
    for (let i = 1; i <= MAX_SLOTS; i++) {
      if (slotMap[i]) serializedSlots[String(i)] = slotMap[i];
    }

    const nextCd = {
      ...(primary || {}),
      initialized: Object.keys(serializedSlots).length > 0,
      activeSlot: remainingSlot,
      tutorial_done: Boolean(profileRow.company_data?.tutorial_done),
      redeemed_codes: Array.isArray(profileRow.company_data?.redeemed_codes)
        ? profileRow.company_data.redeemed_codes
        : [],
      slots: serializedSlots,
    };

    const { data: updated, error } = await supabase
      .from("profiles")
      .update({
        money: primary ? Math.floor(Number(primary.uang) || 0) : (C.UANG_AWAL ?? 400000),
        day: primary ? Math.max(1, Math.floor(Number(primary.hari) || 1)) : 1,
        company_data: nextCd,
        updated_at: new Date().toISOString(),
      })
      .eq("id", profileRow.id)
      .select("*")
      .single();

    if (error) {
      return { ok: false, pesan: "Gagal menghapus slot di Supabase." };
    }

    applyProfileRow(updated);
    const nextLast = resolveLastSlot(cachedSlots, remainingSlot);
    notify();
    return { ok: true, slots: cachedSlots, lastSlot: nextLast };
  }

  async function markTutorialDone() {
    if (!isAuthenticated()) return { ok: false };
    const nextCd = {
      ...(profileRow.company_data || {}),
      tutorial_done: true,
    };
    profileRow.company_data = nextCd;
    const { data: updated } = await supabase
      .from("profiles")
      .update({
        company_data: nextCd,
        updated_at: new Date().toISOString(),
      })
      .eq("id", profileRow.id)
      .select("*")
      .single();
    if (updated) applyProfileRow(updated);
    notify();
    return { ok: true };
  }

  /**
   * Operasi atomik pengurangan/penambahan Diamond di Supabase (tukar item atau bonus 5 iklan).
   */
  async function adjustDiamond(delta, reason = "") {
    if (!isAuthenticated()) {
      return { ok: false, pesan: "Silakan Login terlebih dahulu untuk menggunakan Diamond." };
    }
    const n = Math.trunc(Number(delta));
    if (!Number.isFinite(n)) return { ok: false, pesan: "Nominal Diamond tidak valid." };
    if (n === 0) return { ok: true, diamond: profileRow.diamond };

    const gate = canCallRpc("adjust_my_diamond", 700);
    if (!gate.ok) return gate;

    rpcInFlight.add("adjust_my_diamond");
    rpcLastCall["adjust_my_diamond"] = Date.now();
    let data, error;
    try {
      const resp = await supabase.rpc("adjust_my_diamond", {
        p_delta: n,
        p_reason: String(reason || "").slice(0, 80),
      });
      data = resp.data;
      error = resp.error;
    } finally {
      rpcInFlight.delete("adjust_my_diamond");
    }

    if (error) {
      return {
        ok: false,
        pesan: error.message || "Gagal memperbarui saldo Diamond di Supabase.",
      };
    }

    const newBal = Math.max(0, Math.floor(Number(data) || 0));
    const prevBal = profileRow.diamond;
    profileRow.diamond = newBal;
    notifyDiamond(newBal, newBal - prevBal, "rpc");
    notify();
    return { ok: true, diamond: newBal };
  }

  /**
   * Menukar kode redeem langsung di sisi PostgreSQL Supabase (anti-duplikat per akun).
   */
  async function redeemDiamondCode(rawCode) {
    if (!isAuthenticated()) {
      return {
        ok: false,
        pesan: "Silakan Login atau Daftar akun terlebih dahulu untuk menukar kode redeem.",
      };
    }
    const code = String(rawCode || "").trim().toUpperCase();
    if (!code) {
      return { ok: false, pesan: "Masukkan kode redeem terlebih dahulu." };
    }

    const gate = canCallRpc("redeem_diamond_code", 1200);
    if (!gate.ok) return gate;

    rpcInFlight.add("redeem_diamond_code");
    rpcLastCall["redeem_diamond_code"] = Date.now();
    let data, error;
    try {
      const resp = await supabase.rpc("redeem_diamond_code", {
        p_code: code,
      });
      data = resp.data;
      error = resp.error;
    } finally {
      rpcInFlight.delete("redeem_diamond_code");
    }

    if (error) {
      return { ok: false, pesan: error.message || "Gagal memproses kode redeem di server." };
    }

    if (!data?.ok) {
      return { ok: false, pesan: data?.pesan || "Kode redeem tidak dapat digunakan." };
    }

    const newBal = Math.max(0, Math.floor(Number(data.diamond) || profileRow.diamond));
    const gain = Math.max(0, Math.floor(Number(data.diamondGain) || 0));
    profileRow.diamond = newBal;
    const prevUsed = Array.isArray(profileRow.company_data?.redeemed_codes)
      ? profileRow.company_data.redeemed_codes
      : [];
    if (!prevUsed.includes(code)) {
      profileRow.company_data = {
        ...(profileRow.company_data || {}),
        redeemed_codes: [...prevUsed, code],
      };
    }
    notifyDiamond(newBal, gain, "redeem");
    notify();

    return {
      ok: true,
      kode: code,
      diamondGain: gain,
      diamond: newBal,
      pesan: data.pesan,
    };
  }

  /**
   * Membaca ulang saldo `diamond` terbaru langsung dari Supabase `profiles`
   */
  async function refreshProfileBalance() {
    if (!isAuthenticated()) return { ok: false, balance: 0 };
    const { data, error } = await supabase
      .from("profiles")
      .select("diamond, player_id, money, day")
      .eq("id", profileRow.id)
      .single();

    if (error || !data) {
      return { ok: false, balance: profileRow.diamond };
    }

    const prev = profileRow.diamond;
    const next = Math.max(0, Math.floor(Number(data.diamond) || 0));
    profileRow.diamond = next;
    if (data.player_id) profileRow.player_id = String(data.player_id);
    if (next !== prev) {
      notifyDiamond(next, next - prev, "refresh");
    }
    notify();
    return { ok: true, balance: next, delta: next - prev };
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function onDiamondChange(fn) {
    diamondListeners.add(fn);
    return () => diamondListeners.delete(fn);
  }

  // Flush antrean auto-save saat tab disembunyikan atau ditutup
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && pendingPayload && isAuthenticated()) {
      flushPendingSave();
    }
  });
  window.addEventListener("pagehide", () => {
    if (pendingPayload && isAuthenticated()) {
      flushPendingSave();
    }
  });

  return Object.freeze({
    init,
    checkStatus,
    register,
    login,
    loginWithGoogle,
    logout,
    isAuthenticated,
    getUser,
    getProfile,
    getPlayerId,
    getSlots,
    getLastSlot,
    getSnapshot,
    queueSaveSlot,
    flushPendingSave,
    loadSlot,
    deleteSlot,
    markTutorialDone,
    adjustDiamond,
    redeemDiamondCode,
    refreshProfileBalance,
    isMeaningfulState,
    onChange,
    onDiamondChange,
  });
})();
