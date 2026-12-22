/**
 * SIMULATOR PASAR LOAK - ANTARMUKA (ui.js)
 * ------------------------------------------------------------------
 * Tata letak bergaya ilustrasi komik hangat seperti mockup referensi:
 * - Top bar krem tipis (Hari, Jam WIB, Uang, Utang, Energi, Reputasi)
 * - Kanvas jalan 2.5D penuh layar (pemain bebas bergerak)
 * - Overlay dual-panel (Kartu Inspeksi di tengah + Potret & Dialog NPC di kanan)
 * - Dock 5 fase waktu mengambang di bawah
 */
(() => {
  const D = window.Loak.DATA;
  const E = window.Loak.Engine;
  const DB = window.Loak.DB;
  const W = window.Loak.World;
  const Art = window.Loak.Art;

  let state = E.createInitialState();
  let activeSesiTawar = null;
  let activeTool = "kaca_pembesar";
  let lastInspectMsg = "";
  let lastNpcSpeech = "";
  let overlayOpen = false;
  let storyModalOpen = false;
  let storyModalEl = null;
  let activeOverlayKind = null; // "tutorial" | "etalase" | "sumber" | null
  // Mode Admin Uji Coba hanya aktif di lokal (file://, localhost, 127.0.0.1) — tersembunyi total di publik
  const isLocalAdminAllowed = (() => {
    try {
      const proto = window.location?.protocol || "";
      const host = (window.location?.hostname || "").toLowerCase();
      if (proto === "file:") return true;
      if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".local")) return true;
    } catch (_) {}
    return false;
  })();
  let isAdminSession = false;
  let activeSumberId = null;
  let toastTimer = null;
  let guestTutorialDone = false;
  const PAD_HIDDEN_KEY = "loak_pad_hidden_v1";
  let padHidden = (() => { try { return localStorage.getItem(PAD_HIDDEN_KEY) === "1"; } catch (_) { return false; } })();
  let questDismissed = false;
  let lastShownMinute = -1;
  let periodicCloudSaveSec = 0;
  // Anti-spam Panggil Pelanggan: jika klik 3x berturut-turut dalam 6 detik -> jeda 10 detik
  let callSpamTimestamps = [];
  let callCooldownUntil = 0;
  let callCooldownTimer = null;
  // Timer pengunjung acak datang sendiri ke Etalase tanpa perlu dipanggil
  let walkInTimer = 8 + Math.random() * 7;

  function stopCallCooldownTimer() {
    if (callCooldownTimer) {
      clearInterval(callCooldownTimer);
      callCooldownTimer = null;
    }
  }

  function getCallCooldownSec() {
    const rem = callCooldownUntil - Date.now();
    return rem > 0 ? Math.ceil(rem / 1000) : 0;
  }

  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function syncTouchPadVisibility() {
    const pad = $("touchPad");
    const reopen = $("btnShowPad");
    if (!pad) return;
    if (overlayOpen || storyModalOpen) {
      pad.style.display = "none";
      if (reopen) reopen.classList.add("hidden");
      return;
    }
    if (padHidden) {
      pad.style.display = "none";
      if (reopen) reopen.classList.remove("hidden");
    } else {
      pad.style.display = "";
      if (reopen) reopen.classList.add("hidden");
    }
  }

  function showOverlay(html, kind = null) {
    stopRepairLoop();
    stopCallCooldownTimer();
    if (kind !== "diamond") stopDiamondPoll();
    $("overlay").innerHTML = html;
    $("overlay").classList.toggle("night-eval-mode", kind === "eval");
    $("overlay").classList.remove("hidden");
    overlayOpen = true;
    activeOverlayKind = kind;
    syncTouchPadVisibility();
    $("questBanner").classList.add("hidden");
    const hideDock = kind === "menu" || kind === "slots-menu" || kind === "auth" || kind === "eval";
    $("phaseDock").style.display = hideDock ? "none" : "";
  }

  function closeOverlay() {
    stopRepairLoop();
    stopCallCooldownTimer();
    stopDiamondPoll();
    $("overlay").classList.add("hidden");
    $("overlay").classList.remove("night-eval-mode");
    $("overlay").innerHTML = "";
    overlayOpen = false;
    activeOverlayKind = null;
    activeSumberId = null;
    activeSesiTawar = null;
    isScanning = false;
    repairAnim.lastResult = null;
    lastInspectMsg = "";
    lastNpcSpeech = "";
    syncTouchPadVisibility();
    $("phaseDock").style.display = "";
    renderQuestBanner();
  }

  const isLockedOverlay = () =>
    !!state.statusAkhir ||
    activeOverlayKind === "menu" ||
    activeOverlayKind === "slots-menu" ||
    (activeOverlayKind === "auth" && !inGameSession);

  $("overlay").addEventListener("click", (e) => {
    if (e.target === $("overlay") && !isLockedOverlay()) closeOverlay();
  });

  window.addEventListener("keydown", (e) => {
    if (isLocalAdminAllowed && e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "a") {
      e.preventDefault();
      openAdminTestModal();
      return;
    }
    if (e.key === "Escape" && storyModalOpen) {
      closeStoryModal();
      return;
    }
    if (e.key === "Escape" && overlayOpen && !isLockedOverlay()) {
      closeOverlay();
      return;
    }
    if ((e.code === "Space" || e.key === " ") && overlayOpen && activeOverlayKind === "bengkel") {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const stopBtn = $("btnRepairStop");
      if (stopBtn && !stopBtn.disabled) {
        e.preventDefault();
        stopBtn.click();
      }
    }
  });

  // Inisialisasi Dunia 2.5D
  const world = W.create($("gameCanvas"), {
    getState: () => state,
    isPaused: () => overlayOpen || storyModalOpen || !!state.statusAkhir,
    onInteract: (station) => {
      if (station.type === "sumber") openSumberOverlay(station.id);
      else if (station.type === "bengkel") openBengkelOverlay();
      else if (station.type === "etalase") openEtalaseOverlay();
      else if (station.type === "kasir") openKasirOverlay();
      else if (station.type === "signpost") {
        // Dibuka untuk umum agar semua pemain dapat melihat countdown & event tayang perdana Season 2
        openSeason2TeaserModal();
      }
    },
    onTick: (dt) => {
      // Jam tetap berjalan saat menu lapak/etalase terbuka (jeda di menu utama, slot save, tutorial, game selesai, atau sudah tutup)
      const pauseClock =
        state.statusAkhir ||
        storyModalOpen ||
        E.isTutupMalam(state) ||
        activeOverlayKind === "tutorial" ||
        activeOverlayKind === "auth" ||
        activeOverlayKind === "menu" ||
        activeOverlayKind === "slots-menu" ||
        activeOverlayKind === "slots" ||
        activeOverlayKind === "eval";
      if (pauseClock) return;
      const { baruTutup } = E.majukanWaktu(state, dt * 2.5);
      const curMin = Math.floor(state.waktuMenit);
      if (curMin !== lastShownMinute || baruTutup) {
        lastShownMinute = curMin;
        renderTopBar();
      }
      if (DB?.isAuthenticated?.() && inGameSession) {
        periodicCloudSaveSec += dt;
        if (periodicCloudSaveSec >= 18) {
          periodicCloudSaveSec = 0;
          E.saveGame(state);
        }
      }
      if (baruTutup) {
        const jamTutup = E.formatJam(E.jamTutupMaks(state));
        E.saveGame(state);
        showToast(`🌙 Sudah pukul ${jamTutup} WIB! Pasar & etalase tutup — waktunya evaluasi & tidur.`);
        renderPhaseDock();
        renderQuestBanner();
        if (activeOverlayKind === "etalase") openEtalaseOverlay();
        else if (activeOverlayKind === "sumber" && activeSumberId) openSumberOverlay(activeSumberId);
      } else if (state.etalase.length > 0 && !E.isTutupMalam(state)) {
        // Pengunjung acak bisa datang sendiri untuk melihat / memesan barang tanpa harus dipanggil
        walkInTimer -= dt;
        if (walkInTimer <= 0) {
          walkInTimer = 9 + Math.random() * 10;
          const res = E.simulasiPengunjungAcak(state);
          if (res.ok) {
            world.spawnShoppers(1, [res.statusId]);
            if (res.tawaranBaru > 0) {
              E.saveGame(state);
              showToast(res.pesan);
              render();
              if (activeOverlayKind === "etalase") openEtalaseOverlay();
            }
          }
        }
      }

      // Tampilkan popup jeda iklan & muat ulang script pop-up otomatis setiap 7 menit saat bebas di pasar
      if (!overlayOpen && window.Loak.Ads?.isAdDue?.()) {
        window.Loak.Ads.triggerPopupAdScript?.();
        window.Loak.Ads.resetAdTimer();
        openSponsorAdOverlay();
      }
    },
  });

  // D-Pad Sentuh
  document.querySelectorAll(".pad-btn[data-dir]").forEach((btn) => {
    const dir = btn.dataset.dir;
    const on = (e) => { e.preventDefault(); world.setDpad(dir, true); };
    const off = () => world.setDpad(dir, false);
    btn.addEventListener("pointerdown", on);
    btn.addEventListener("pointerup", off);
    btn.addEventListener("pointerleave", off);
    btn.addEventListener("pointercancel", off);
  });
  $("btnPadAct").addEventListener("click", () => world.interactNearest());
  if ($("btnClosePad")) {
    $("btnClosePad").addEventListener("click", () => {
      padHidden = true;
      try { localStorage.setItem(PAD_HIDDEN_KEY, "1"); } catch (_) {}
      syncTouchPadVisibility();
      showToast("Kontrol disembunyikan. Klik 🎮 di pojok kanan jika ingin memunculkan lagi.");
    });
  }
  if ($("btnShowPad")) {
    $("btnShowPad").addEventListener("click", () => {
      padHidden = false;
      try { localStorage.removeItem(PAD_HIDDEN_KEY); } catch (_) {}
      syncTouchPadVisibility();
    });
  }
  syncTouchPadVisibility();

  // --- Helper ---
  function kondisiLabel(val) {
    if (val >= 80) return "Bagus";
    if (val >= 45) return "Menengah";
    return "Rusak";
  }

  function kondisiBadge(val) {
    const tier = Art.kondisiTier(val);
    if (tier === "bagus") return `<span class="cond-tier-badge bagus">✨ Bagus</span>`;
    if (tier === "menengah") return `<span class="cond-tier-badge menengah">🟡 Menengah</span>`;
    return `<span class="cond-tier-badge rusak">💔 Rusak</span>`;
  }

  function rarityBadge(key) {
    const r = D.RARITY[key] || D.RARITY.umum;
    return `<span class="r-badge" style="background:${r.warna}">${esc(r.nama)}</span>`;
  }

  function npcStyleForSumber(sumberId) {
    if (sumberId === "garage_sale") return "woman";
    if (sumberId === "pengepul") return "collector";
    return "seller";
  }

  function formatShortRp(n) {
    if (n >= 1000000) return `Rp ${(n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1)}jt`;
    if (n >= 1000) return `Rp ${Math.round(n / 1000)}rb`;
    return E.formatRp(n);
  }

  function repRankTitle(lv) {
    if (lv >= 5) return "Maestro Antik";
    if (lv === 4) return "Juragan Loak";
    if (lv === 3) return "Kurator Andal";
    if (lv === 2) return "Pemburu Antik";
    return "Pedagang Pemula";
  }

  // --- Render Top Bar (Gaya Kayu Antik & Kuningan) & Bottom Phase Dock ---
  function renderTopBar() {
    const curLv = Math.max(1, Math.floor(Number(state.level) || 1));
    const curXp = Math.max(0, Math.floor(Number(state.xp) || 0));
    const xpNeed = E.xpUntukLevel(curLv);
    const xpPct = Math.min(100, Math.round((curXp / Math.max(1, xpNeed)) * 100));
    const stars = "⭐".repeat(Math.min(5, curLv));
    const rankName = repRankTitle(curLv);
    const tutup = E.isTutupMalam(state);
    const jamTxt = E.formatJam(state.waktuMenit ?? D.CONFIG.JAM_BUKA_MENIT);
    const eMax = E.energiMaks(state);
    const eSegs = Math.min(10, eMax);
    const eFilled = Math.round((Math.max(0, state.energi) / Math.max(1, eMax)) * eSegs);

    const isAuthed = Boolean(DB?.isAuthenticated?.());
    let userInner = `<span class="hud-user-inner is-login-cta" title="Klik untuk Daftar atau Login akun Cloud Supabase">🔑 Daftar / Login</span>`;
    if (isAuthed) {
      const snap = DB.getSnapshot();
      const cls = snap.syncState === "saving" ? "db-saving" : snap.syncState === "error" ? "db-err" : "db-ok";
      const ico = snap.syncState === "saving" ? "⏳" : snap.syncState === "error" ? "⚠️" : "☁️";
      const pidInfo = snap.user.player_id ? ` • ${snap.user.player_id}` : "";
      userInner = `<span class="hud-user-inner ${cls}" title="Akun Supabase @${esc(snap.user.username)}${esc(pidInfo)} — Klik untuk profil akun">👤 @${esc(snap.user.username)} ${ico}</span>`;
    }

    const watchSvg = `<svg class="hud-watch-svg" viewBox="0 0 36 40" aria-hidden="true">
      <rect x="14" y="2" width="8" height="4" rx="1.5" fill="#d9a648" stroke="#3b200e" stroke-width="1.6"/>
      <circle cx="18" cy="22" r="14" fill="#d9a648" stroke="#3b200e" stroke-width="2"/>
      <circle cx="18" cy="22" r="10.5" fill="#fbf3df" stroke="#6d4723" stroke-width="1.3"/>
      <line x1="18" y1="22" x2="18" y2="15" stroke="#3b200e" stroke-width="2" stroke-linecap="round"/>
      <line x1="18" y1="22" x2="23" y2="24" stroke="#3b200e" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="18" cy="22" r="1.6" fill="#3b200e"/>
    </svg>`;

    const rawNamaPasar = String(state.namaPasar || "").replace(/\s+/g, " ").trim();
    const brandDisplay = rawNamaPasar || "SIMULATOR PASAR LOAK";
    const brandLinesHtml = (() => {
      if (!rawNamaPasar) return `<span>SIMULATOR</span><span>PASAR LOAK</span>`;
      const upper = rawNamaPasar.toUpperCase();
      const words = upper.split(" ").filter(Boolean);
      if (words.length <= 1) return `<span>${esc(upper)}</span>`;
      const splitIdx = Math.ceil(words.length / 2);
      const line1 = words.slice(0, splitIdx).join(" ");
      const line2 = words.slice(splitIdx).join(" ");
      return `<span>${esc(line1)}</span><span>${esc(line2)}</span>`;
    })();

    $("topLeft").innerHTML = `
      <button type="button" class="hud-brand brand-title-txt hud-brand-editable" id="btnEditNamaPasar" title="${esc(brandDisplay)} — Klik untuk mengganti nama pasar">
        <img src="assets/logo-bar.png" alt="Logo ${esc(brandDisplay)}" class="hud-brand-logo" />
        <div class="hud-brand-txt">${brandLinesHtml}</div>
      </button>
      <span class="hud-day-plaque">HARI ${state.hari}</span>
      <div class="hud-clock-box">
        ${watchSvg}
        <span class="hud-clock-time">${jamTxt} WIB</span>
        <span class="hud-status-pill ${tutup ? "closed" : ""}"><span class="hud-dot"></span> ${tutup ? "TUTUP" : "BUKA"}</span>
      </div>
      <button type="button" class="hud-user-leather hud-user-btn" id="btnHudUser">${userInner}</button>
    `;
    const btnEditPasar = $("btnEditNamaPasar");
    if (btnEditPasar) {
      btnEditPasar.onclick = () => openUbahNamaPasarOverlay();
    }
    const hudUserBtn = $("btnHudUser");
    if (hudUserBtn) {
      hudUserBtn.onclick = () => {
        if (DB?.isAuthenticated?.()) openAccountProfileOverlay();
        else openAuthOverlay("login", { returnTo: inGameSession ? "game" : "menu" });
      };
    }

    const denda = formatShortRp(D.CONFIG.DENDA_UTANG || D.CONFIG.JUMLAH_CICILAN);
    const sisaHari = E.sisaHariJatuhTempo(state);
    const lunas = Boolean(state.utangLunas || state.utang <= 0);
    const inKota = state.stageAktif === "pusat_kota";
    const repKotaLv = window.Loak?.Stage2?.hitungLevelReputasi
      ? window.Loak.Stage2.hitungLevelReputasi(state.reputasiKota || 0).level
      : (state.levelReputasiKota || 1);
    const segsHtml = Array.from({ length: eSegs }, (_, i) => `<span class="hud-eseg ${i < eFilled ? "on" : ""}"></span>`).join("");

    const debtCardHtml = inKota
      ? `<button type="button" class="hud-card hud-debt-paid hud-clickable" id="btnHudDebt" title="${lunas ? "Utang lunas — " : ""}Reputasi Kota Lv.${repKotaLv}">
          <span class="hud-card-ico">${lunas ? "✅" : "⭐"}</span>
          <div class="hud-card-txt">
            <b class="hud-card-val paid-val">${lunas ? "LUNAS ✓" : `Kota Lv.${repKotaLv}`}</b>
            <span class="hud-card-sub paid-sub">${lunas ? `Rep Kota Lv.${repKotaLv}` : "Ruko Pusat Kota"}</span>
          </div>
        </button>`
      : lunas
      ? `<button type="button" class="hud-card hud-debt-paid hud-clickable" id="btnHudDebt" title="Utang warisan sudah lunas! Klik untuk info">
          <span class="hud-card-ico">✅</span>
          <div class="hud-card-txt">
            <b class="hud-card-val paid-val">LUNAS ✓</b>
            <span class="hud-card-sub paid-sub">Bebas Utang ⓘ</span>
          </div>
        </button>`
      : `<button type="button" class="hud-card hud-debt hud-clickable" id="btnHudDebt" title="Klik untuk melihat penjelasan aturan Utang Warisan">
          <span class="hud-card-ico">📄</span>
          <div class="hud-card-txt">
            <b class="hud-card-val debt-val">Utang: ${E.formatRp(state.utang)}</b>
            <span class="hud-card-sub">+${denda}/7hr • ${sisaHari}h <span style="opacity:.75">ⓘ</span></span>
          </div>
        </button>`;

    const curDiamond = E.ensureDiamond ? (E.ensureDiamond(state), state.diamond) : (state.diamond ?? 10);
    const diamondSvg = `<svg class="hud-diamond-svg" viewBox="0 0 24 24" aria-hidden="true">
      <polygon points="12,21 2,9 6,4 18,4 22,9" fill="#38bdf8" stroke="#0c4a6e" stroke-width="1.8" stroke-linejoin="round"/>
      <polygon points="12,21 7,9 17,9" fill="#0ea5e9"/>
      <polygon points="6,4 12,4 7,9 2,9" fill="#bae6fd"/>
      <polygon points="12,4 18,4 22,9 17,9" fill="#7dd3fc"/>
      <polygon points="12,4 7,9 17,9" fill="#e0f2fe"/>
    </svg>`;

    $("topRight").innerHTML = `
      <div class="hud-card hud-money">
        <span class="hud-card-ico">💰</span>
        <div class="hud-card-txt">
          <span class="hud-card-lbl">Uang:</span>
          <b class="hud-card-val">${E.formatRp(state.uang)}</b>
        </div>
      </div>
      <div class="hud-card hud-diamond" title="Saldo Diamond premium — klik + untuk buka Toko Diamond">
        ${diamondSvg}
        <b class="hud-card-val diamond-val">${curDiamond.toLocaleString("id-ID")}</b>
        <button type="button" class="hud-diamond-plus" id="btnOpenDiamond" aria-label="Buka Toko Diamond" title="Buka Toko Diamond">+</button>
      </div>
      ${debtCardHtml}
      <div class="hud-card hud-energy">
        <span class="hud-card-ico">⚡</span>
        <div class="hud-card-txt">
          <b class="hud-card-lbl-strong">Energi: ${state.energi}/${eMax} ⚡</b>
          <div class="hud-energy-segs">${segsHtml}</div>
        </div>
      </div>
      <div class="hud-card hud-rep" title="Level hanya naik dari menjual barang (+20 XP jika penjualan bagus, +5 XP jika reputasi penjualan jelek). Reputasi: ${state.reputasi}">
        <div class="hud-card-txt" style="align-items:center">
          <b class="hud-card-lbl-strong">Lv.${curLv} ${stars} <span style="font-weight:700;color:#6c5032">(${curXp}/${xpNeed} XP)</span></b>
          <div class="hud-xp-bar"><div class="hud-xp-fill" style="width:${xpPct}%"></div></div>
          <span class="hud-rep-rank">${rankName} • Rep ${state.reputasi}</span>
        </div>
      </div>
    `;
    const diamondBtn = $("btnOpenDiamond");
    if (diamondBtn) diamondBtn.onclick = () => openDiamondOverlay("topup");
    const debtBtn = $("btnHudDebt");
    if (debtBtn) debtBtn.onclick = openDebtInfoOverlay;

    const misiReady = E.getDaftarMisi ? (E.getDaftarMisi(state).totalSiapKlaim || 0) : 0;
    const misiBadge = $("misiBadge");
    if (misiBadge) {
      if (misiReady > 0) {
        misiBadge.textContent = misiReady;
        misiBadge.classList.remove("hidden");
      } else {
        misiBadge.classList.add("hidden");
      }
    }

    const achReady = E.getDaftarAchievements ? (E.getDaftarAchievements(state).readyCount || 0) : 0;
    const katalogBadge = $("katalogBadge");
    if (katalogBadge) {
      if (achReady > 0) {
        katalogBadge.textContent = achReady;
        katalogBadge.classList.remove("hidden");
      } else {
        katalogBadge.classList.add("hidden");
      }
    }

    // Badge Event Season 2 di kanan atas (muncul saat tayang perdana sudah live & belum ditonton 1x)
    const s2LiveUnwatched = isSeason2PremiereLive() && !isSeason2TeaserWatched();
    const s2Badge = $("season2Badge");
    if (s2Badge) {
      if (s2LiveUnwatched) {
        s2Badge.textContent = "1";
        s2Badge.classList.remove("hidden");
      } else {
        s2Badge.classList.add("hidden");
      }
    }
    const mmS2Badge = $("mmBadgeSeason2");
    if (mmS2Badge) {
      mmS2Badge.textContent = "LIVE";
      mmS2Badge.classList.toggle("hidden", !s2LiveUnwatched);
    }

    // Sinkronisasi badge & info user pada dropdown menu HP
    const totalReady = misiReady + achReady + (s2LiveUnwatched ? 1 : 0);
    const mmBadge = $("mobileMenuBadge");
    if (mmBadge) {
      if (totalReady > 0) {
        mmBadge.textContent = totalReady;
        mmBadge.classList.remove("hidden");
      } else {
        mmBadge.classList.add("hidden");
      }
    }
    const mmMisi = $("mmBadgeMisi");
    if (mmMisi) {
      mmMisi.textContent = misiReady;
      mmMisi.classList.toggle("hidden", misiReady <= 0);
    }
    const mmKat = $("mmBadgeKatalog");
    if (mmKat) {
      mmKat.textContent = achReady;
      mmKat.classList.toggle("hidden", achReady <= 0);
    }
    const accTopBtn = $("btnAccount");
    if (accTopBtn) {
      accTopBtn.classList.toggle("is-authed", isAuthed);
      accTopBtn.classList.toggle("is-guest", !isAuthed);
      accTopBtn.textContent = isAuthed ? "👤" : "🔑";
      accTopBtn.title = isAuthed
        ? `Profil Akun Cloud @${DB.getUser().username} (${DB.getPlayerId() || ""})`
        : "Daftar / Login Akun Cloud Supabase";
    }
    const mmUser = $("mobileMenuUser");
    if (mmUser) {
      const slotNum = E.getActiveSlot();
      mmUser.textContent = isAuthed
        ? `☁️ @${DB.getUser().username} (${DB.getPlayerId() || "-"}) • Slot ${slotNum}`
        : `☁️ Belum Login • Mode Tamu`;
    }
    const mmAccLbl = $("mmAccountLbl");
    if (mmAccLbl) {
      mmAccLbl.textContent = isAuthed
        ? `Profil Akun (@${DB.getUser().username})`
        : "Daftar / Login Akun";
    }
  }

  function openDebtInfoOverlay() {
    const lunas = Boolean(state.utangLunas || state.utang <= 0);
    const sisaHari = E.sisaHariJatuhTempo(state);
    const interval = D.CONFIG.INTERVAL_CICILAN;
    const minCicil = Math.min(state.utang, D.CONFIG.JUMLAH_CICILAN);
    const denda = D.CONFIG.DENDA_UTANG || D.CONFIG.JUMLAH_CICILAN;
    const tercicil = state.cicilanPeriodeIni || 0;
    const kurang = Math.max(0, minCicil - tercicil);
    const tunggakan = state.gagalCicilan || 0;
    const maksTunggakan = D.CONFIG.MAKS_GAGAL_CICILAN;

    showOverlay(`
      <div class="comic-card card-md shop-modal" style="width:min(580px,94vw)">
        <div class="shop-head">
          <h2 class="shop-title">${lunas ? "✅ Status Utang Warisan — LUNAS" : "📄 Info Utang Warisan"}</h2>
          <button class="shop-close-btn" id="btnCloseOverlay">✕ Tutup</button>
        </div>
        <div class="shop-body">
          ${
            lunas
              ? `<div class="alert" style="background:#e7f6ec;border-color:#2f855a;color:#1c5b37;margin-bottom:12px">
                  <b>🏆 Utang Warisan LUNAS ✓</b><br>
                  Lapak Sidomulyo kini sepenuhnya milikmu! Tidak ada lagi cicilan maupun bunga harian. Terus berburu barang langka &amp; kumpulkan uang sebanyak-banyaknya menjelang ekspansi <b>Season 2</b>!
                </div>`
              : `<div class="stat-row"><span>Sisa Utang Warisan</span><b style="color:var(--danger)">${E.formatRp(state.utang)}</b></div>
                 <div class="stat-row"><span>Sudah Tercicil Periode Ini</span><b style="color:var(--ok)">${E.formatRp(tercicil)} / ${E.formatRp(minCicil)}</b></div>
                 <div class="stat-row"><span>Sisa Tenggat (<b>${sisaHari}h</b>)</span><b style="color:${sisaHari <= 2 ? "var(--danger)" : "inherit"}">${sisaHari} hari lagi</b></div>
                 <div class="stat-row"><span>Catatan Tunggakan</span><b>${tunggakan}/${maksTunggakan}</b></div>`
          }

          <div class="alert ${!lunas && kurang > 0 && sisaHari <= 2 ? "danger" : ""}" style="margin:12px 0;line-height:1.5">
            <b>Apa arti tulisan di kotak merah atas?</b>
            <ul style="margin:6px 0 0 18px;padding:0">
              <li><b>Utang (${E.formatRp(lunas ? 0 : state.utang)})</b>: Target utama Season 1. Lunasi sampai <b>Rp0</b> untuk membebaskan lapakmu dari utang, lalu lanjutkan berdagang untuk mengumpulkan uang sebanyak-banyaknya!</li>
              <li><b>+${formatShortRp(denda)}/${interval}hr</b>: Setiap <b>${interval} hari</b>, kamu wajib mencicil minimal <b>${E.formatRp(D.CONFIG.JUMLAH_CICILAN)}</b>. Jika lewat ${interval} hari belum mencicil, utangmu otomatis bertambah <b>+${E.formatRp(denda)}</b> (bunga/denda).</li>
              <li><b>${sisaHari}h</b>: Sisa waktu <b>${sisaHari} hari lagi</b> sebelum batas ${interval} hari berakhir.</li>
              <li><b>Catatan Tunggakan (${tunggakan}/${maksTunggakan})</b>: Jika menunggak sebanyak <b>${maksTunggakan} kali</b>, kamu akan terkena sanksi penagih utang (denda uang atau penyitaan sebagian barang/stok dan reputasi turun), lalu hitungan tunggakan direset agar kamu tetap bisa lanjut berjualan.</li>
            </ul>
          </div>

          <button class="shop-cta-gold mystery-cta" id="btnDebtGoKasir">${lunas ? "📒 Buka Evaluasi & Upgrade" : "📒 Bayar Cicilan di Kasir & Evaluasi"}</button>
        </div>
      </div>`);

    $("btnCloseOverlay").onclick = closeOverlay;
    $("btnDebtGoKasir").onclick = () => openKasirOverlay();
  }

  const S2_WATCHED_STORAGE_KEY = "loak_s2_teaser_watched_v1";
  let s2CountdownTimer = null;
  let activeTeaserPlayer = null;
  let s2AutoBroadcastTriggered = false;
  let s2LiveWatcherTimer = null;

  function getSeason2PremiereMs() {
    // Target tayang perdana: 22 Desember pukul 17.00 WIB (UTC+7 = 10:00 UTC)
    return Date.UTC(new Date().getFullYear(), 11, 22, 10, 0, 0);
  }

  function isSeason2PremiereLive() {
    return Date.now() >= getSeason2PremiereMs();
  }

  function isSeason2TeaserWatched() {
    if (state && state.season2TeaserWatched === true) return true;
    try {
      if (localStorage.getItem(S2_WATCHED_STORAGE_KEY) === "1") return true;
    } catch (_) {}
    return false;
  }

  function markSeason2TeaserWatched() {
    if (state) state.season2TeaserWatched = true;
    try { localStorage.setItem(S2_WATCHED_STORAGE_KEY, "1"); } catch (_) {}
    E.saveGame(state, E.getActiveSlot(), { immediate: true });
    renderTopBar();
  }

  function stopSeason2Countdown() {
    if (s2CountdownTimer) {
      clearInterval(s2CountdownTimer);
      s2CountdownTimer = null;
    }
  }

  function pauseSeason2Video() {
    const vid = document.getElementById("s2TeaserVideo");
    if (vid && typeof vid.pause === "function") {
      try { vid.pause(); } catch (_) {}
    }
  }

  function closeStoryModal() {
    stopSeason2Countdown();
    if (activeTeaserPlayer && typeof activeTeaserPlayer.destroy === "function") {
      try { activeTeaserPlayer.destroy(); } catch (_) {}
    }
    activeTeaserPlayer = null;
    pauseSeason2Video();
    if (storyModalEl && storyModalEl.parentNode) {
      storyModalEl.parentNode.removeChild(storyModalEl);
    }
    storyModalEl = null;
    storyModalOpen = false;
    syncTouchPadVisibility();
  }

  function formatSeason2Countdown(diffMs) {
    const totalSec = Math.max(0, Math.floor(diffMs / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return { hrs, mins, secs, hrsStr: pad(hrs), minsStr: pad(mins), secsStr: pad(secs) };
  }

  function getSeason2LiveBadgeText() {
    const diffMs = getSeason2PremiereMs() - Date.now();
    if (diffMs <= 0) {
      return isSeason2TeaserWatched()
        ? "✅ SUDAH DITONTON • Batas 1× Penayangan"
        : "🔴 LIVE PREMIERE • 1× Penayangan Saja";
    }
    const { hrs, mins } = formatSeason2Countdown(diffMs);
    return `⏳ TAYANG 22 DES 17.00 WIB • ${hrs}j ${mins}m lagi`;
  }

  function openDartoSpoilerModal(message) {
    closeStoryModal();
    const wrap = document.createElement("div");
    wrap.className = "story-modal-backdrop darto-backdrop";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `
      <div class="darto-dialog-card">
        <div class="darto-dialog-head">
          <div class="darto-head-title">🚚 PENGEPUL DARTO</div>
          <button type="button" class="s2-close-x" id="btnCloseDartoX" aria-label="Tutup">✕ Tutup</button>
        </div>
        <div class="darto-dialog-body">
          <div class="darto-portrait-wrap">
            <img src="assets/npc_collector.jpg" alt="Pengepul Darto" class="darto-portrait" />
          </div>
          <div class="darto-speech-wrap">
            <div class="darto-badge">Kabar dari Pusat Kota</div>
            <p class="darto-speech-txt">“${esc(message)}”</p>
          </div>
        </div>
        <div class="darto-dialog-foot">
          <button type="button" class="s2-cta-btn darto-ok-btn" id="btnCloseDartoOk">Oke</button>
        </div>
      </div>`;

    document.body.appendChild(wrap);
    storyModalEl = wrap;
    storyModalOpen = true;
    syncTouchPadVisibility();

    const closeFn = () => closeStoryModal();
    wrap.addEventListener("click", (e) => {
      if (e.target === wrap) closeFn();
    });
    wrap.querySelector("#btnCloseDartoX").onclick = closeFn;
    wrap.querySelector("#btnCloseDartoOk").onclick = closeFn;
  }

  function openSeason2TeaserModal({ forcePreviewVideo = false, autoPlay = false, previewVideoUrl = null } = {}) {
    closeStoryModal();
    const isLive = forcePreviewVideo || isSeason2PremiereLive();
    const watched = !forcePreviewVideo && isSeason2TeaserWatched();
    const liveBadge = forcePreviewVideo ? "🛠️ PREVIEW ADMIN • Teaser Season 2" : getSeason2LiveBadgeText();
    const debtPaid = Boolean(state.utangLunas || (Number(state.utang) || 0) <= 0);
    const modalKicker = debtPaid
      ? "📜 SURAT RESMI • PASAR LOAK SIDOMULYO"
      : "🎬 EVENT UMUM • PENAYANGAN PERDANA SEASON 2";
    const modalTitle = debtPaid
      ? "BEBAS UTANG — SURAT UNDANGAN KOTA"
      : "TEASER SEASON 2 — TAYANG PERDANA";
    const letterText = debtPaid
      ? "Selamat! Nama baikmu di Pasar Loak Sidomulyo resmi bersih. Sebagai hadiah, aku sudah menahan kunci satu Ruko Antik di Pusat Kota—siapkan modal pindahanmu untuk membuka Season 2!"
      : "Kabar besar untuk seluruh pedagang Pasar Loak Sidomulyo! Penayangan perdana cuplikan Ruko Antik Pusat Kota & Renovasi Rumah Impian dibuka untuk umum pada 22 Desember pukul 17.00 WIB (hanya 1× penayangan per pemain).";
    const letterSeal = debtPaid ? "🏆 NAMA BAIK BERSIH" : "📣 EVENT TERBUKA UNTUK UMUM";
    const initDiff = Math.max(0, getSeason2PremiereMs() - Date.now());
    const initCd = formatSeason2Countdown(initDiff);

    const wrap = document.createElement("div");
    wrap.className = "story-modal-backdrop s2-backdrop";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-labelledby", "s2ModalTitle");
    wrap.innerHTML = `
      <div class="s2-wood-modal">
        <div class="s2-wood-head">
          <div class="s2-head-left">
            <span class="s2-head-kicker">${modalKicker}</span>
            <h2 class="s2-head-title" id="s2ModalTitle">${modalTitle}</h2>
          </div>
          <button type="button" class="s2-close-x" id="btnCloseS2X" aria-label="Tutup">✕</button>
        </div>
        <div class="s2-parchment-body">
          <div class="s2-letter-box">
            <div class="s2-letter-portrait-wrap">
              <img src="assets/npc_collector.jpg" alt="Pengepul Darto" class="s2-letter-portrait" />
              <span class="s2-letter-sender">Pengepul Darto</span>
            </div>
            <div class="s2-letter-content">
              <div class="s2-letter-seal">${letterSeal}</div>
              <p class="s2-letter-text">“${letterText}”</p>
            </div>
          </div>

          <div class="s2-video-section">
            <div class="s2-video-header">
              <span class="s2-video-label">🎬 CUPLIKAN TEASER SEASON 2</span>
              <span class="s2-live-pill" id="s2LivePill">${esc(liveBadge)}</span>
            </div>
            <div class="s2-video-frame" id="s2VideoFrame">
              ${
                watched
                  ? `<div class="s2-video-fallback s2-watched-lock">
                      <div class="s2-fallback-icon">✅🎟️</div>
                      <p class="s2-fallback-msg"><b>Penayangan Perdana Telah Ditonton</b><br><em>Video teaser Season 2 hanya dapat diputar 1 kali saja per pemain.</em></p>
                      <span class="s2-fallback-date">Terima kasih sudah menyaksikan!</span>
                    </div>`
                  : !isLive
                  ? `<div class="s2-video-fallback s2-countdown-box" id="s2CountdownBox">
                      <div class="s2-fallback-icon">⏳🎬</div>
                      <div class="s2-cd-title">Menuju Penayangan Perdana Season 2</div>
                      <div class="s2-cd-grid" aria-live="polite">
                        <div class="s2-cd-cell"><b id="s2CdHrs">${initCd.hrsStr}</b><span>JAM</span></div>
                        <div class="s2-cd-sep">:</div>
                        <div class="s2-cd-cell"><b id="s2CdMins">${initCd.minsStr}</b><span>MENIT</span></div>
                        <div class="s2-cd-sep">:</div>
                        <div class="s2-cd-cell"><b id="s2CdSecs">${initCd.secsStr}</b><span>DETIK</span></div>
                      </div>
                      <span class="s2-fallback-date">Live 22 Desember Pukul 17.00 WIB • 1× Penayangan</span>
                      ${
                        isLocalAdminAllowed && isAdminSession
                          ? `<button type="button" class="s2-admin-pick-inline" id="btnAdminWatchNow">▶️ Admin: Tonton Teaser Sekarang</button>`
                          : ""
                      }
                    </div>`
                  : previewVideoUrl
                  ? `<video id="s2TeaserVideo" class="s2-video" controls playsinline preload="metadata" poster="assets/market_bg.jpg" controlsList="nodownload" src="${esc(previewVideoUrl)}">
                      Browser kamu belum mendukung pemutar video HTML5.
                    </video>`
                  : `<div id="s2CanvasHost" style="width:100%;height:100%"></div>`
              }
            </div>
            ${
              isLive && !watched && !forcePreviewVideo
                ? `<div class="s2-one-time-note">⚠️ Perhatian: Penayangan perdana hanya dapat diputar <b>1 kali saja</b>.</div>`
                : ""
            }
          </div>

          <div class="s2-preview-grid">
            <article class="s2-preview-card">
              <div class="s2-card-silhouette s2-sil-city" style="background:url('assets/teaser_stage2.jpg') center/cover no-repeat">
                <span class="s2-coming-badge">${isLocalAdminAllowed && isAdminSession ? "AKSES ADMIN" : "SEGERA HADIR"}</span>
              </div>
              <div class="s2-card-info">
                <h3 class="s2-card-title">Stage 2 — Ruko &amp; Galeri Barang Antik (Pusat Kota)</h3>
                <p class="s2-card-desc">Lelang kota, etalase kaca sultan, workshop profesional, dan kolektor khusus.</p>
                ${
                  isLocalAdminAllowed && isAdminSession
                    ? `<button type="button" class="adm-btn is-gold" id="btnS2CardEnterStage2" style="margin-top:6px;width:100%">🏛️ Admin: Masuk Stage 2 Sekarang</button>`
                    : ""
                }
              </div>
            </article>

            <article class="s2-preview-card">
              <div class="s2-card-silhouette s2-sil-house">
                <span class="s2-sil-icon">🏚️🔨🏡</span>
                <span class="s2-coming-badge">SEGERA HADIR</span>
              </div>
              <div class="s2-card-info">
                <h3 class="s2-card-title">Stage 3 — Renovasi Rumah Impian</h3>
                <p class="s2-card-desc">Bersihkan rumah tua jadi sumber barang antik gratis, pajang hasil restorasi terbaik, dan dapatkan buff Energi maksimal permanen.</p>
              </div>
            </article>
          </div>
        </div>
        <div class="s2-wood-foot" style="gap:8px;flex-wrap:wrap">
          ${
            (isLive && watched) || (isLocalAdminAllowed && isAdminSession)
              ? `<button type="button" class="s2-cta-btn" id="btnS2EnterStage2" style="flex:1;min-width:200px">🏛️ ${isLocalAdminAllowed && isAdminSession ? "Admin: " : ""}Masuk Stage 2 (Ruko Kota)</button>`
              : ""
          }
          <button type="button" class="s2-cta-btn" id="btnS2LanjutModal">${debtPaid ? "💰 Lanjut Kumpulkan Modal" : "👍 Mengerti &amp; Lanjut Main"}</button>
        </div>
      </div>`;

    document.body.appendChild(wrap);
    storyModalEl = wrap;
    storyModalOpen = true;
    syncTouchPadVisibility();

    // Hitung mundur real-time jika belum masuk jadwal tayang perdana
    if (!isLive && !watched) {
      const tickCd = () => {
        const diff = getSeason2PremiereMs() - Date.now();
        if (diff <= 0) {
          stopSeason2Countdown();
          s2AutoBroadcastTriggered = true;
          openSeason2TeaserModal({ autoPlay: true });
          return;
        }
        const cd = formatSeason2Countdown(diff);
        const h = wrap.querySelector("#s2CdHrs");
        const m = wrap.querySelector("#s2CdMins");
        const s = wrap.querySelector("#s2CdSecs");
        const pill = wrap.querySelector("#s2LivePill");
        if (h) h.textContent = cd.hrsStr;
        if (m) m.textContent = cd.minsStr;
        if (s) s.textContent = cd.secsStr;
        if (pill) pill.textContent = `⏳ TAYANG 22 DES 17.00 WIB • ${cd.hrs}j ${cd.mins}m lagi`;
      };
      s2CountdownTimer = setInterval(tickCd, 1000);
    }

    const adminWatchNowBtn = wrap.querySelector("#btnAdminWatchNow");
    if (adminWatchNowBtn) {
      adminWatchNowBtn.onclick = () => {
        openSeason2TeaserModal({ forcePreviewVideo: true, autoPlay: true });
      };
    }

    const canvasHost = wrap.querySelector("#s2CanvasHost");
    if (canvasHost && window.Loak?.TeaserPlayer?.create) {
      activeTeaserPlayer = window.Loak.TeaserPlayer.create(canvasHost, {
        autoPlay,
        onEnded: () => {
          if (!forcePreviewVideo) {
            markSeason2TeaserWatched();
            const frame = wrap.querySelector("#s2VideoFrame");
            const pill = wrap.querySelector("#s2LivePill");
            if (pill) pill.textContent = "✅ SUDAH DITONTON • Batas 1× Penayangan";
            if (frame) {
              frame.innerHTML = `
                <div class="s2-video-fallback s2-watched-lock">
                  <div class="s2-fallback-icon">✅🎟️</div>
                  <p class="s2-fallback-msg"><b>Penayangan Perdana Telah Ditonton</b><br><em>Video teaser Season 2 hanya dapat diputar 1 kali saja per pemain.</em></p>
                  <span class="s2-fallback-date">Terima kasih sudah menyaksikan!</span>
                </div>`;
            }
            showToast("✅ Penayangan perdana Season 2 selesai ditonton (1× penayangan).");
            const foot = wrap.querySelector(".s2-wood-foot");
            if (foot && !foot.querySelector("#btnS2EnterStage2")) {
              const btn = document.createElement("button");
              btn.type = "button";
              btn.className = "s2-cta-btn";
              btn.id = "btnS2EnterStage2";
              btn.style.flex = "1";
              btn.style.minWidth = "200px";
              btn.textContent = "🏛️ Masuk Stage 2 (Ruko Kota)";
              btn.onclick = () => {
                if (!canAccessStage2()) {
                  if (hasValidAccountSession() && isSeason2PremiereLive() && isSeason2TeaserWatched() && !state?.utangLunas && (Number(state?.utang) || 0) > 0) {
                    openStage2DebtLockedPopup();
                  } else {
                    showToast(getStage2LockReason());
                  }
                  return;
                }
                enterStage2Scene();
              };
              foot.insertBefore(btn, foot.firstChild);
            }
            if (!canAccessStage2() && hasValidAccountSession() && !state?.utangLunas && (Number(state?.utang) || 0) > 0) {
              setTimeout(() => openStage2DebtLockedPopup(), 450);
            }
          }
        },
      });
    }

    const vid = wrap.querySelector("#s2TeaserVideo");
    const fallback = wrap.querySelector("#s2VideoFallback");
    const showVideoFallback = () => {
      if (vid) vid.classList.add("hidden");
      if (fallback) fallback.classList.remove("hidden");
    };
    if (vid) {
      vid.addEventListener("error", showVideoFallback);
      const srcEl = vid.querySelector("source");
      if (srcEl) srcEl.addEventListener("error", showVideoFallback);

      if (!forcePreviewVideo) {
        vid.addEventListener("ended", () => {
          markSeason2TeaserWatched();
          const frame = wrap.querySelector("#s2VideoFrame");
          const pill = wrap.querySelector("#s2LivePill");
          if (pill) pill.textContent = "✅ SUDAH DITONTON • Batas 1× Penayangan";
          if (frame) {
            frame.innerHTML = `
              <div class="s2-video-fallback s2-watched-lock">
                <div class="s2-fallback-icon">✅🎟️</div>
                <p class="s2-fallback-msg"><b>Penayangan Perdana Telah Ditonton</b><br><em>Video teaser Season 2 hanya dapat diputar 1 kali saja per pemain.</em></p>
                <span class="s2-fallback-date">Terima kasih sudah menyaksikan!</span>
              </div>`;
          }
          showToast("✅ Penayangan perdana Season 2 selesai ditonton (1× penayangan).");
        });
      }

      // Tayang otomatis saat countdown habis untuk user yang sedang bermain
      if (autoPlay && !watched) {
        const tryAutoPlay = () => {
          const playPromise = vid.play();
          if (playPromise && typeof playPromise.catch === "function") {
            playPromise.catch(() => {
              // Jika browser memblokir autoplay bersuara, putar muted + tombol nyalakan suara
              vid.muted = true;
              vid.play().catch(() => {});
              const frame = wrap.querySelector("#s2VideoFrame");
              if (frame && !frame.querySelector("#btnS2Unmute")) {
                const unmuteBtn = document.createElement("button");
                unmuteBtn.type = "button";
                unmuteBtn.id = "btnS2Unmute";
                unmuteBtn.className = "s2-unmute-pill";
                unmuteBtn.textContent = "🔊 Ketuk untuk menyalakan suara";
                unmuteBtn.onclick = () => {
                  vid.muted = false;
                  vid.play().catch(() => {});
                  unmuteBtn.remove();
                };
                frame.appendChild(unmuteBtn);
              }
            });
          }
        };
        setTimeout(tryAutoPlay, 120);
      }
    }

    const inlinePick = wrap.querySelector("#s2InlinePickVideo");
    if (inlinePick) {
      inlinePick.onchange = () => {
        const f = inlinePick.files && inlinePick.files[0];
        if (!f) return;
        const blobUrl = URL.createObjectURL(f);
        openSeason2TeaserModal({ forcePreviewVideo: true, autoPlay: true, previewVideoUrl: blobUrl });
      };
    }

    const closeFn = () => closeStoryModal();
    const handleEnterStage2 = () => {
      if (!canAccessStage2()) {
        if (hasValidAccountSession() && isSeason2PremiereLive() && isSeason2TeaserWatched() && !state?.utangLunas && (Number(state?.utang) || 0) > 0) {
          openStage2DebtLockedPopup();
        } else {
          showToast(getStage2LockReason());
        }
        return;
      }
      enterStage2Scene();
    };
    const enterSt2Btn = wrap.querySelector("#btnS2EnterStage2");
    if (enterSt2Btn) enterSt2Btn.onclick = handleEnterStage2;
    const cardEnterSt2Btn = wrap.querySelector("#btnS2CardEnterStage2");
    if (cardEnterSt2Btn) cardEnterSt2Btn.onclick = handleEnterStage2;
    wrap.addEventListener("click", (e) => {
      if (e.target === wrap) closeFn();
    });
    wrap.querySelector("#btnCloseS2X").onclick = closeFn;
    wrap.querySelector("#btnS2LanjutModal").onclick = closeFn;
  }

  function checkDebtMilestones() {
    if (!state || typeof state !== "object") return null;
    const debtTotal = E.debtTotal || D.CONFIG.UTANG_AWAL || 10000000;
    state.utang = Math.max(0, Number(state.utang) || 0);

    // Urutan pengecekan dari paling klimaks agar TIDAK terjadi tumpukan pop-up
    if (state.utang <= 0 && state.debtPaidOffShown === false) {
      state.utang = 0;
      state.utangLunas = true;
      state.sudahPopupLunas = true;
      state.debtPaidOffShown = true;
      state.season2TeaserUnlocked = true;
      state.spoiler50Shown = true;
      state.spoiler25Shown = true;
      E.saveGame(state, E.getActiveSlot(), { immediate: true });
      if (overlayOpen) closeOverlay();
      openSeason2TeaserModal();
      return "paid_off";
    } else if (state.utang <= debtTotal * 0.25 && state.spoiler25Shown === false) {
      state.spoiler25Shown = true;
      state.spoiler50Shown = true;
      E.saveGame(state, E.getActiveSlot(), { immediate: true });
      openDartoSpoilerModal(
        "Tinggal sedikit lagi bebas utang! Aku sudah pegang brosur Ruko Antik Pusat Kota. Bahkan di pinggiran kota ada lahan rumah tua penuh rongsokan yang bisa kamu renovasi sendiri nanti!"
      );
      return "spoiler_25";
    } else if (state.utang <= debtTotal * 0.50 && state.spoiler50Shown === false) {
      state.spoiler50Shown = true;
      E.saveGame(state, E.getActiveSlot(), { immediate: true });
      openDartoSpoilerModal(
        "Lumayan juga insting barang antikmu! Setengah utang sudah lewat. Kalau beres nanti, aku kenalin ke kolektor di Pusat Kota. Ada ruko kosong yang cocok buatmu!"
      );
      return "spoiler_50";
    }
    return null;
  }

  function openUtangLunasOverlay() {
    openSeason2TeaserModal();
  }

  function openAdminTestModal() {
    if (!isLocalAdminAllowed) return;
    isAdminSession = true;
    closeStoryModal();
    const debtTotal = E.debtTotal || D.CONFIG.UTANG_AWAL || 10000000;
    const flagPill = (ok) =>
      `<span class="adm-flag-pill ${ok ? "is-on" : ""}">${ok ? "TRUE" : "FALSE"}</span>`;

    const wrap = document.createElement("div");
    wrap.className = "story-modal-backdrop adm-backdrop";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `
      <div class="adm-wood-modal">
        <div class="s2-wood-head">
          <div class="s2-head-left">
            <span class="s2-head-kicker">🛠️ MODE PENGUJIAN • SIMULATOR PASAR LOAK</span>
            <h2 class="s2-head-title">PANEL ADMIN UJI COBA</h2>
          </div>
          <button type="button" class="s2-close-x" id="btnCloseAdmX" aria-label="Tutup">✕ Tutup</button>
        </div>
        <div class="s2-parchment-body adm-body">
          <div class="adm-stats-box">
            <div class="adm-stat-row"><span>Uang Tunai</span><b>${E.formatRp(state.uang || 0)}</b></div>
            <div class="adm-stat-row"><span>Sisa Utang</span><b>${E.formatRp(state.utang || 0)} / ${E.formatRp(debtTotal)}</b></div>
            <div class="adm-stat-row"><span>Level &amp; Energi</span><b>Lv.${state.level || 1} • ⚡${state.energi || 0}/${E.energiMaks(state)}</b></div>
            <div class="adm-flags-grid">
              <div class="adm-flag-item"><span>spoiler50Shown</span>${flagPill(!!state.spoiler50Shown)}</div>
              <div class="adm-flag-item"><span>spoiler25Shown</span>${flagPill(!!state.spoiler25Shown)}</div>
              <div class="adm-flag-item"><span>debtPaidOffShown</span>${flagPill(!!state.debtPaidOffShown)}</div>
              <div class="adm-flag-item"><span>season2TeaserUnlocked</span>${flagPill(!!state.season2TeaserUnlocked)}</div>
            </div>
          </div>

          <div class="adm-section-title">💰 Modal &amp; Progres Cepat</div>
          <div class="adm-btn-grid">
            <button type="button" class="adm-btn is-gold" id="admAddMoney">+Rp10.000.000 Uang</button>
            <button type="button" class="adm-btn" id="admFullEnergy">⚡ Energi Penuh</button>
            <button type="button" class="adm-btn" id="admAddLevel">⭐ +5 Level</button>
            <button type="button" class="adm-btn" id="admGoSignpost">🏙️ Jalan ke Papan Kota</button>
          </div>
          <button type="button" class="adm-btn is-gold adm-btn-full" id="admEnterStage2">
            🏛️ Masuk Stage 2: Ruko &amp; Galeri Pusat Kota (Khusus Admin)
          </button>
          <button type="button" class="adm-btn is-green adm-btn-full" id="admCallSanta">
            🎅 Panggil Santa Claus (+Rp10.000 &amp; +1 💎)
          </button>

          <div class="adm-section-title">📜 Uji Coba Milestone Utang &amp; Season 2</div>
          <div class="adm-btn-grid">
            <button type="button" class="adm-btn" id="admDebt50">📉 Set Utang 50% (Rp5 Jt)</button>
            <button type="button" class="adm-btn" id="admDebt25">📉 Set Utang 25% (Rp2,5 Jt)</button>
            <button type="button" class="adm-btn is-green" id="admDebt0">🏆 Lunasi Utang (Rp0)</button>
            <button type="button" class="adm-btn is-gold" id="admOpenTeaser">🎬 Preview Video Season 2</button>
          </div>

          <div class="adm-btn-grid" style="margin-top:-2px">
            <button type="button" class="adm-btn is-gold" id="admPlayNowAuto">▶️ Tes Autoplay Sekarang</button>
            <label class="adm-btn" for="admPickVideo" style="cursor:pointer;display:flex;align-items:center;justify-content:center">📁 Pilih Video Lokal (.mp4)</label>
            <input type="file" id="admPickVideo" accept="video/mp4,video/webm,video/*" style="display:none" />
          </div>

          <div class="adm-section-title">🔄 Reset Pengujian</div>
          <button type="button" class="adm-btn is-danger adm-btn-full" id="admResetFlags">
            🔄 Reset Utang ke Rp10.000.000 &amp; Semua Flag Milestone (FALSE)
          </button>
        </div>
      </div>`;

    document.body.appendChild(wrap);
    storyModalEl = wrap;
    storyModalOpen = true;
    syncTouchPadVisibility();

    const ensureInGame = () => {
      if (!inGameSession) {
        inGameSession = true;
        guestTutorialDone = true;
        world.resetPosition();
        world.spawnAmbientWalkers();
      }
      if (overlayOpen && (activeOverlayKind === "menu" || activeOverlayKind === "slots-menu" || activeOverlayKind === "auth")) {
        closeOverlay();
      }
    };

    const commit = (msg) => {
      ensureInGame();
      E.saveGame(state, E.getActiveSlot(), { immediate: true });
      render();
      if (msg) showToast(msg);
    };

    wrap.addEventListener("click", (e) => {
      if (e.target === wrap) closeStoryModal();
    });
    wrap.querySelector("#btnCloseAdmX").onclick = closeStoryModal;

    wrap.querySelector("#admAddMoney").onclick = () => {
      state.uang = (Number(state.uang) || 0) + 10000000;
      commit("🛠️ Admin: +Rp10.000.000 ditambahkan.");
      openAdminTestModal();
    };
    wrap.querySelector("#admFullEnergy").onclick = () => {
      state.energi = E.energiMaks(state);
      commit("🛠️ Admin: Energi diisi penuh.");
      openAdminTestModal();
    };
    wrap.querySelector("#admAddLevel").onclick = () => {
      state.level = (Number(state.level) || 1) + 5;
      commit(`🛠️ Admin: Level naik menjadi Lv.${state.level}.`);
      openAdminTestModal();
    };
    wrap.querySelector("#admGoSignpost").onclick = () => {
      ensureInGame();
      closeStoryModal();
      if (overlayOpen) closeOverlay();
      world.walkToStation("pusat_kota", true);
      showToast("🏙️ Berjalan menuju Papan Pusat Kota di ujung kanan map...");
    };
    wrap.querySelector("#admEnterStage2").onclick = () => {
      ensureInGame();
      enterStage2Scene();
    };
    wrap.querySelector("#admCallSanta").onclick = () => {
      ensureInGame();
      closeStoryModal();
      spawnSantaVisit({ force: true });
    };
    wrap.querySelector("#admDebt50").onclick = () => {
      state.utang = Math.round(debtTotal * 0.5);
      state.utangLunas = false;
      state.spoiler50Shown = false;
      commit("🛠️ Admin: Sisa utang diset ke Rp5.000.000 (50%).");
      closeStoryModal();
      checkDebtMilestones();
    };
    wrap.querySelector("#admDebt25").onclick = () => {
      state.utang = Math.round(debtTotal * 0.25);
      state.utangLunas = false;
      state.spoiler25Shown = false;
      commit("🛠️ Admin: Sisa utang diset ke Rp2.500.000 (25%).");
      closeStoryModal();
      checkDebtMilestones();
    };
    wrap.querySelector("#admDebt0").onclick = () => {
      state.utang = 0;
      state.debtPaidOffShown = false;
      commit("🛠️ Admin: Utang dilunasi (Rp0)!");
      closeStoryModal();
      checkDebtMilestones();
    };
    wrap.querySelector("#admOpenTeaser").onclick = () => {
      ensureInGame();
      openSeason2TeaserModal({ forcePreviewVideo: true });
    };
    wrap.querySelector("#admPlayNowAuto").onclick = () => {
      ensureInGame();
      openSeason2TeaserModal({ forcePreviewVideo: true, autoPlay: true });
    };
    const fileInput = wrap.querySelector("#admPickVideo");
    if (fileInput) {
      fileInput.onchange = () => {
        const f = fileInput.files && fileInput.files[0];
        if (!f) return;
        const blobUrl = URL.createObjectURL(f);
        ensureInGame();
        openSeason2TeaserModal({ forcePreviewVideo: true, autoPlay: true, previewVideoUrl: blobUrl });
      };
    }
    wrap.querySelector("#admResetFlags").onclick = () => {
      state.utang = debtTotal;
      state.utangLunas = false;
      state.sudahPopupLunas = false;
      state.spoiler50Shown = false;
      state.spoiler25Shown = false;
      state.debtPaidOffShown = false;
      state.season2TeaserUnlocked = false;
      state.season2TeaserWatched = false;
      s2AutoBroadcastTriggered = false;
      try { localStorage.removeItem(S2_WATCHED_STORAGE_KEY); } catch (_) {}
      commit("🛠️ Admin: Utang & seluruh flag milestone + status tonton direset.");
      openAdminTestModal();
    };
  }

  let activeStage2Tab = "lelang";
  let activeAuctionSubTab = "beli";
  let stage2SceneEl = null;

  function canAccessStage2() {
    if (isLocalAdminAllowed && isAdminSession) return true;
    if (!hasValidAccountSession()) return false;
    const debtPaid = Boolean(state?.utangLunas || (Number(state?.utang) || 0) <= 0);
    return isSeason2PremiereLive() && isSeason2TeaserWatched() && debtPaid;
  }

  const ST2_STATIONS = [
    { id: "back_market",  x: 9,  icon: "←",  label: "Pasar Sidomulyo",     act: "Kembali" },
    { id: "kedai_kopi",   x: 24, icon: "☕", label: "Kedai Kopi Malam",    act: "Masuk" },
    { id: "balai_lelang", x: 50, icon: "🔨", label: "Balai Lelang",        act: "Masuk" },
    { id: "sertifikasi",  x: 76, icon: "🔍", label: "Sertifikasi & Alat",  act: "Masuk" },
  ];
  const ST2_LUXURY_NPCS = [
    {
      id: "hartati",
      nama: "Nyonya Hartati",
      tag: "💎 Kaya",
      x: 18,
      dir: 1,
      speed: 4.8,
      minX: 12,
      maxX: 88,
      dialog: "Malam ini barang di Balai Lelang bagus-bagus!",
      svg: `<svg viewBox="0 0 46 72" class="st2-npc-svg" aria-hidden="true">
        <ellipse cx="23" cy="65" rx="14" ry="4" fill="rgba(25,15,6,0.38)"/>
        <rect x="16" y="47" width="6" height="17" rx="3" fill="#b47f19" stroke="#3b2c1e" stroke-width="2.6"/>
        <rect x="24" y="47" width="6" height="17" rx="3" fill="#b47f19" stroke="#3b2c1e" stroke-width="2.6"/>
        <rect x="13" y="27" width="20" height="22" rx="7" fill="#e5b33d" stroke="#3b2c1e" stroke-width="2.6"/>
        <path d="M18 28 L28 28 L26 39 L20 39 Z" fill="#fef08a"/>
        <circle cx="23" cy="31" r="2.2" fill="#38bdf8" stroke="#3b2c1e" stroke-width="1.2"/>
        <rect x="9" y="29" width="5.5" height="14" rx="3" fill="#d4a029" stroke="#3b2c1e" stroke-width="2.3"/>
        <rect x="31.5" y="29" width="5.5" height="14" rx="3" fill="#d4a029" stroke="#3b2c1e" stroke-width="2.3"/>
        <circle cx="23" cy="16" r="10.2" fill="#d9a574" stroke="#3b2c1e" stroke-width="2.6"/>
        <path d="M12.5 14 Q23 3 33.5 14 L32 9 Q23 4 14 9 Z" fill="#231914" stroke="#3b2c1e" stroke-width="1.8"/>
        <circle cx="33" cy="9" r="3.4" fill="#231914" stroke="#facc15" stroke-width="1.3"/>
        <rect x="20.5" y="14.5" width="2.4" height="2.4" fill="#3b2c1e"/>
        <rect x="26.5" y="14.5" width="2.4" height="2.4" fill="#3b2c1e"/>
        <path d="M21 20 Q24 23 27 20" fill="none" stroke="#3b2c1e" stroke-width="2.1" stroke-linecap="round"/>
      </svg>`,
    },
    {
      id: "bram",
      nama: "Juragan Bram",
      tag: "🎩 Kaya",
      x: 42,
      dir: -1,
      speed: 4.2,
      minX: 14,
      maxX: 86,
      dialog: "Siapkan modalmu kalau mau melawanku di lelang!",
      svg: `<svg viewBox="0 0 46 72" class="st2-npc-svg" aria-hidden="true">
        <ellipse cx="23" cy="65" rx="14" ry="4" fill="rgba(25,15,6,0.38)"/>
        <rect x="16" y="47" width="6" height="17" rx="3" fill="#18181b" stroke="#3b2c1e" stroke-width="2.6"/>
        <rect x="24" y="47" width="6" height="17" rx="3" fill="#18181b" stroke="#3b2c1e" stroke-width="2.6"/>
        <rect x="13" y="27" width="20" height="22" rx="7" fill="#27272a" stroke="#3b2c1e" stroke-width="2.6"/>
        <path d="M18.5 27.5 L27.5 27.5 L23 39 Z" fill="#fff"/>
        <path d="M20 29 L26 32 L26 29 L20 32 Z" fill="#dc2626"/>
        <rect x="9" y="29" width="5.5" height="14" rx="3" fill="#27272a" stroke="#3b2c1e" stroke-width="2.3"/>
        <rect x="31.5" y="29" width="5.5" height="14" rx="3" fill="#27272a" stroke="#3b2c1e" stroke-width="2.3"/>
        <circle cx="23" cy="16" r="10.2" fill="#d9a574" stroke="#3b2c1e" stroke-width="2.6"/>
        <rect x="13.5" y="3" width="19" height="8" rx="2" fill="#18181b" stroke="#3b2c1e" stroke-width="2.1"/>
        <rect x="10.5" y="9" width="25" height="3.2" rx="1.5" fill="#18181b" stroke="#facc15" stroke-width="1"/>
        <rect x="20.5" y="14.5" width="2.4" height="2.4" fill="#3b2c1e"/>
        <rect x="26.5" y="14.5" width="2.4" height="2.4" fill="#3b2c1e"/>
        <path d="M21 20 Q24 23 27 20" fill="none" stroke="#3b2c1e" stroke-width="2.1" stroke-linecap="round"/>
      </svg>`,
    },
    {
      id: "wijaya",
      nama: "Bos Wijaya",
      tag: "💎 Kaya",
      x: 66,
      dir: 1,
      speed: 3.9,
      minX: 15,
      maxX: 90,
      dialog: "Jangan lupa cek keaslian barangmu di Kantor Sertifikasi!",
      svg: `<svg viewBox="0 0 46 72" class="st2-npc-svg" aria-hidden="true">
        <ellipse cx="23" cy="65" rx="14" ry="4" fill="rgba(25,15,6,0.38)"/>
        <rect x="16" y="47" width="6" height="17" rx="3" fill="#1f242e" stroke="#3b2c1e" stroke-width="2.6"/>
        <rect x="24" y="47" width="6" height="17" rx="3" fill="#1f242e" stroke="#3b2c1e" stroke-width="2.6"/>
        <rect x="13" y="27" width="20" height="22" rx="7" fill="#7c3e16" stroke="#3b2c1e" stroke-width="2.6"/>
        <path d="M16 32 L30 40 M16 40 L30 32 M23 28 L23 48" stroke="#facc15" stroke-width="1.8" opacity="0.9"/>
        <rect x="9" y="29" width="5.5" height="14" rx="3" fill="#6b3410" stroke="#3b2c1e" stroke-width="2.3"/>
        <rect x="31.5" y="29" width="5.5" height="14" rx="3" fill="#6b3410" stroke="#3b2c1e" stroke-width="2.3"/>
        <circle cx="34.2" cy="40" r="2.1" fill="#fde047" stroke="#3b2c1e" stroke-width="1"/>
        <circle cx="23" cy="16" r="10.2" fill="#d9a574" stroke="#3b2c1e" stroke-width="2.6"/>
        <rect x="13.5" y="4.5" width="19" height="7" rx="2.2" fill="#18181b" stroke="#3b2c1e" stroke-width="2.2"/>
        <rect x="20.5" y="14.5" width="2.4" height="2.4" fill="#3b2c1e"/>
        <rect x="26.5" y="14.5" width="2.4" height="2.4" fill="#3b2c1e"/>
        <path d="M21 20 Q24 23 27 20" fill="none" stroke="#3b2c1e" stroke-width="2.1" stroke-linecap="round"/>
      </svg>`,
    },
    {
      id: "clara",
      nama: "Nona Clara",
      tag: "💵 Menengah",
      x: 82,
      dir: -1,
      speed: 5.1,
      minX: 16,
      maxX: 90,
      dialog: "Kopi di sini lumayan untuk menambah energi.",
      svg: `<svg viewBox="0 0 46 72" class="st2-npc-svg" aria-hidden="true">
        <ellipse cx="23" cy="65" rx="14" ry="4" fill="rgba(25,15,6,0.38)"/>
        <rect x="16" y="47" width="6" height="17" rx="3" fill="#2c2520" stroke="#3b2c1e" stroke-width="2.6"/>
        <rect x="24" y="47" width="6" height="17" rx="3" fill="#2c2520" stroke="#3b2c1e" stroke-width="2.6"/>
        <rect x="13" y="27" width="20" height="22" rx="7" fill="#9f1239" stroke="#3b2c1e" stroke-width="2.6"/>
        <path d="M19 27.5 L27 27.5 L23 36 Z" fill="#fff1f2"/>
        <rect x="9" y="29" width="5.5" height="14" rx="3" fill="#881337" stroke="#3b2c1e" stroke-width="2.3"/>
        <rect x="31.5" y="29" width="5.5" height="14" rx="3" fill="#881337" stroke="#3b2c1e" stroke-width="2.3"/>
        <rect x="33" y="38" width="8" height="8" rx="2" fill="#451a03" stroke="#facc15" stroke-width="1.4"/>
        <circle cx="23" cy="16" r="10.2" fill="#e2b487" stroke="#3b2c1e" stroke-width="2.6"/>
        <path d="M12.5 15 Q23 2.5 33.5 15 Q30 9 23 9 Q16 9 12.5 15 Z" fill="#3f2718" stroke="#3b2c1e" stroke-width="1.8"/>
        <rect x="20.5" y="14.5" width="2.4" height="2.4" fill="#3b2c1e"/>
        <rect x="26.5" y="14.5" width="2.4" height="2.4" fill="#3b2c1e"/>
        <path d="M21 20 Q24 23 27 20" fill="none" stroke="#3b2c1e" stroke-width="2.1" stroke-linecap="round"/>
      </svg>`,
    },
  ];
  let st2ActiveNpcChatId = null;
  let st2NpcChatTimer = null;
  let st2PlayerX = 50; // persen (5..95)
  let st2TargetX = null; // target jalan halus saat klik/tap jalan
  let st2PendingStation = null;
  let st2PlayerFacing = 1;
  let st2MoveDir = 0; // -1 | 0 | 1
  let st2LastRenderedX = -1;
  let st2LoopId = null;
  let st2KeysBound = false;
  let st2KeyState = { left: false, right: false };
  let st2CertTab = "cek";

  function getNearestSt2Station() {
    let best = ST2_STATIONS[0];
    let bestDist = Infinity;
    for (const st of ST2_STATIONS) {
      const d = Math.abs(st2PlayerX - st.x);
      if (d < bestDist) {
        bestDist = d;
        best = st;
      }
    }
    return bestDist <= 13 ? best : null;
  }

  function updateSt2PlayerDOM() {
    if (!stage2SceneEl) return;
    const pl = stage2SceneEl.querySelector("#st2PlayerChar");
    if (pl) {
      const rx = Math.round(st2PlayerX * 100) / 100;
      if (rx !== st2LastRenderedX) {
        pl.style.left = `${rx}%`;
        st2LastRenderedX = rx;
      }
      pl.classList.toggle("is-flip", st2PlayerFacing < 0);
      pl.classList.toggle("is-walk", st2MoveDir !== 0);
    }
    const near = getNearestSt2Station();
    stage2SceneEl.querySelectorAll(".st2-stop").forEach((el) => {
      const isNear = near && near.id === el.dataset.st2Stop;
      el.classList.toggle("is-near", Boolean(isNear));
    });
    const actBtn = stage2SceneEl.querySelector("#btnSt2PadAct");
    if (actBtn) {
      actBtn.disabled = !near;
      actBtn.title = near ? `[E] ${near.act} ${near.label}` : "Dekati lokasi";
    }
  }

  function handleSt2Blur() {
    st2KeyState.left = false;
    st2KeyState.right = false;
    st2TargetX = null;
    st2PendingStation = null;
    st2MoveDir = 0;
  }

  function interactSt2Station(st) {
    if (!st) return;
    if (st.id === "back_market") exitStage2Scene();
    else if (st.id === "kedai_kopi") openKedaiKopiModal();
    else if (st.id === "balai_lelang") openDuelLelangModal();
    else if (st.id === "sertifikasi") openKantorSertifikasiModal(st2CertTab);
    else if (st.id === "rumah_impian") openRumahImpianModal();
  }

  function handleSt2KeyDown(e) {
    if (!stage2SceneEl || storyModalOpen) return;
    const k = e.key.toLowerCase();
    if (k === "a" || k === "arrowleft") { st2KeyState.left = true; st2TargetX = null; st2PendingStation = null; e.preventDefault(); }
    else if (k === "d" || k === "arrowright") { st2KeyState.right = true; st2TargetX = null; st2PendingStation = null; e.preventDefault(); }
    else if (k === "e") {
      const near = getNearestSt2Station();
      if (near) {
        e.preventDefault();
        interactSt2Station(near);
      }
    }
  }

  function handleSt2KeyUp(e) {
    const k = e.key.toLowerCase();
    if (k === "a" || k === "arrowleft") st2KeyState.left = false;
    else if (k === "d" || k === "arrowright") st2KeyState.right = false;
  }

  function startSt2Loop() {
    if (!st2KeysBound) {
      window.addEventListener("keydown", handleSt2KeyDown);
      window.addEventListener("keyup", handleSt2KeyUp);
      window.addEventListener("blur", handleSt2Blur);
      st2KeysBound = true;
    }
    if (st2LoopId) return;
    let last = performance.now();
    const tick = (now) => {
      if (!stage2SceneEl) { st2LoopId = null; return; }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!storyModalOpen) {
        let dir = 0;
        if (st2KeyState.left) dir -= 1;
        if (st2KeyState.right) dir += 1;
        if (dir !== 0) {
          st2TargetX = null;
          st2PendingStation = null;
          st2MoveDir = dir;
          st2PlayerFacing = dir;
          st2PlayerX = Math.max(5, Math.min(95, st2PlayerX + dir * 24 * dt));
        } else if (st2TargetX !== null) {
          const diff = st2TargetX - st2PlayerX;
          const step = 26 * dt;
          if (Math.abs(diff) <= step + 0.15) {
            st2PlayerX = st2TargetX;
            st2TargetX = null;
            st2MoveDir = 0;
            const st = st2PendingStation;
            st2PendingStation = null;
            if (st) interactSt2Station(st);
          } else {
            const sDir = diff > 0 ? 1 : -1;
            st2MoveDir = sDir;
            st2PlayerFacing = sDir;
            st2PlayerX = Math.max(5, Math.min(95, st2PlayerX + sDir * step));
          }
        } else {
          st2MoveDir = 0;
        }
        updateSt2PlayerDOM();
      } else if (st2MoveDir !== 0) {
        st2MoveDir = 0;
        updateSt2PlayerDOM();
      }
      // 4 NPC mewah tetap berjalan santai di latar belakang meski panel/modal sedang terbuka
      for (const n of ST2_LUXURY_NPCS) {
        n.x += n.dir * n.speed * dt;
        if (n.x >= n.maxX) { n.x = n.maxX; n.dir = -1; }
        else if (n.x <= n.minX) { n.x = n.minX; n.dir = 1; }
        const nEl = stage2SceneEl.querySelector(`[data-st2-npc="${n.id}"]`);
        if (nEl) {
          nEl.style.left = `${Math.round(n.x * 100) / 100}%`;
          nEl.classList.toggle("is-flip", n.dir < 0);
          const showBubble = !storyModalOpen && (st2ActiveNpcChatId === n.id || Math.abs(st2PlayerX - n.x) < 7.5);
          nEl.classList.toggle("show-bubble", showBubble);
        }
      }
      st2LoopId = requestAnimationFrame(tick);
    };
    st2LoopId = requestAnimationFrame(tick);
  }

  function stopSt2Loop() {
    if (st2LoopId) {
      cancelAnimationFrame(st2LoopId);
      st2LoopId = null;
    }
    handleSt2Blur();
    st2LastRenderedX = -1;
    if (st2KeysBound) {
      window.removeEventListener("keydown", handleSt2KeyDown);
      window.removeEventListener("keyup", handleSt2KeyUp);
      window.removeEventListener("blur", handleSt2Blur);
      st2KeysBound = false;
    }
  }

  function renderStage2Scene() {
    if (!stage2SceneEl) return;
    const S2 = window.Loak.Stage2;
    if (!S2) return;
    S2.ensureState(state);

    stage2SceneEl.innerHTML = `
      <img src="assets/stage2_street_bg.jpg" alt="Balai Lelang Pusat Kota" class="st2-scene-bg st2-street-bg" />

      <div class="st2-scene-topbar">
        <button type="button" class="st2-back-btn" id="btnSt2BackMarket">← Pasar Sidomulyo</button>
        <div class="st2-scene-title">
          <b>BALAI LELANG PUSAT KOTA</b>
        </div>
        <button type="button" class="st2-back-btn" id="btnSt2RulesTop" title="Aturan Duel Lelang">? Aturan</button>
      </div>

      <div class="st2-street-area" id="st2StreetArea">
        <div class="st2-stops-row">
          ${ST2_STATIONS.map((s) => `
            <button type="button" class="st2-stop st2-stop-clean" data-st2-stop="${s.id}" style="left:${s.x}%" aria-label="${esc(s.label)}">
              <span class="st2-stop-prompt">[E] ${s.act} ${esc(s.label)}</span>
              <span class="st2-stop-hitbox"></span>
            </button>
          `).join("")}
        </div>

        <div class="st2-sidewalk st2-cobble-lane">
          ${ST2_LUXURY_NPCS.map((n) => `
            <button type="button" class="st2-luxury-npc" data-st2-npc="${n.id}" style="left:${n.x}%" aria-label="${esc(n.nama)}">
              <span class="st2-npc-bubble"><b>${esc(n.nama)}:</b> ${esc(n.dialog)}</span>
              ${n.svg}
              <span class="st2-char-pill ${n.tag.includes("Kaya") ? "is-rich" : "is-mid"}">${n.tag}</span>
            </button>
          `).join("")}

          <div class="st2-player" id="st2PlayerChar" style="left:${st2PlayerX}%">
            <svg viewBox="0 0 46 72" class="st2-npc-svg" aria-hidden="true">
              <ellipse cx="23" cy="65" rx="14" ry="4" fill="rgba(25,15,6,0.4)"/>
              <rect x="16" y="47" width="6" height="17" rx="3" fill="#1e293b" stroke="#3b2c1e" stroke-width="2.6"/>
              <rect x="24" y="47" width="6" height="17" rx="3" fill="#1e293b" stroke="#3b2c1e" stroke-width="2.6"/>
              <rect x="13" y="27" width="20" height="22" rx="7" fill="#1e4b3a" stroke="#3b2c1e" stroke-width="2.6"/>
              <path d="M19 27.5 L27 27.5 L23 36 Z" fill="#fef3c7"/>
              <path d="M21 28 L25 32 L23 41 L21 32 Z" fill="#d99326"/>
              <rect x="9" y="29" width="5.5" height="14" rx="3" fill="#183d30" stroke="#3b2c1e" stroke-width="2.3"/>
              <rect x="31.5" y="29" width="5.5" height="14" rx="3" fill="#183d30" stroke="#3b2c1e" stroke-width="2.3"/>
              <circle cx="23" cy="16" r="10.2" fill="#d9a574" stroke="#3b2c1e" stroke-width="2.6"/>
              <path d="M12.5 13 Q23 2 33.5 13 Z" fill="#8b5a2b" stroke="#3b2c1e" stroke-width="2.2"/>
              <rect x="11" y="11" width="26" height="4" rx="2" fill="#6d431d" stroke="#3b2c1e" stroke-width="2"/>
              <rect x="20.5" y="14.5" width="2.4" height="2.4" fill="#3b2c1e"/>
              <rect x="26.5" y="14.5" width="2.4" height="2.4" fill="#3b2c1e"/>
              <path d="M21 20 Q24 23 27 20" fill="none" stroke="#3b2c1e" stroke-width="2.1" stroke-linecap="round"/>
            </svg>
            <span class="st2-char-pill is-me">KAMU</span>
          </div>
        </div>
      </div>

      <div class="st2-mobile-pad" id="st2MobilePad">
        <button type="button" class="st2-pad-btn" id="btnSt2PadLeft" aria-label="Jalan Kiri">◄</button>
        <button type="button" class="st2-pad-btn is-act" id="btnSt2PadAct" aria-label="Interaksi">E</button>
        <button type="button" class="st2-pad-btn" id="btnSt2PadRight" aria-label="Jalan Kanan">►</button>
      </div>
      <div class="st2-key-hint">A / D / Panah untuk jalan • E atau Klik pintu / NPC</div>
    `;

    stage2SceneEl.querySelectorAll(".st2-luxury-npc").forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        st2ActiveNpcChatId = el.dataset.st2Npc;
        clearTimeout(st2NpcChatTimer);
        st2NpcChatTimer = setTimeout(() => { st2ActiveNpcChatId = null; }, 3800);
      };
    });

    stage2SceneEl.querySelector("#btnSt2BackMarket").onclick = exitStage2Scene;
    stage2SceneEl.querySelector("#btnSt2RulesTop").onclick = openStage2RulesModal;

    stage2SceneEl.querySelectorAll(".st2-stop").forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        const st = ST2_STATIONS.find((x) => x.id === el.dataset.st2Stop);
        if (!st) return;
        if (Math.abs(st2PlayerX - st.x) < 10) {
          interactSt2Station(st);
        } else {
          st2TargetX = st.x;
          st2PendingStation = st;
        }
      };
    });

    const street = stage2SceneEl.querySelector("#st2StreetArea");
    if (street) {
      street.onclick = (e) => {
        const rect = street.getBoundingClientRect();
        const pct = Math.max(5, Math.min(95, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100));
        st2PendingStation = null;
        st2TargetX = pct;
      };
    }

    const bindHold = (btn, side) => {
      if (!btn) return;
      const down = (e) => { e.preventDefault(); st2KeyState[side] = true; };
      const up = () => { st2KeyState[side] = false; };
      btn.addEventListener("pointerdown", down);
      btn.addEventListener("pointerup", up);
      btn.addEventListener("pointerleave", up);
      btn.addEventListener("pointercancel", up);
    };
    bindHold(stage2SceneEl.querySelector("#btnSt2PadLeft"), "left");
    bindHold(stage2SceneEl.querySelector("#btnSt2PadRight"), "right");
    const actBtn = stage2SceneEl.querySelector("#btnSt2PadAct");
    if (actBtn) {
      actBtn.onclick = () => {
        const near = getNearestSt2Station();
        if (near) interactSt2Station(near);
      };
    }

    updateSt2PlayerDOM();
    startSt2Loop();
  }

  function openDuelLelangModal() {
    const S2 = window.Loak.Stage2;
    if (!S2) return;
    S2.ensureState(state);
    if (!state.lelangAktif || !state.lelangAktif.npc) {
      S2.generateLelangHarian(state, "menengah");
    }
    const auc = state.lelangAktif;
    const tpl = D.TEMPLATE_MAP[auc.item.templateId] || { nama: "Barang Antik", ikon: "🏺", rarity: "langka", kategori: "seni" };
    const katDef = D.KATEGORI && D.KATEGORI[tpl.kategori] ? D.KATEGORI[tpl.kategori] : { nama: tpl.kategori || "Antik", ikon: "🏺" };
    const npc = auc.npc || { nama: auc.pemimpin || "Mas Reyhan", sifat: "Penantang Imbang", avatar: "assets/npc_collector.jpg" };
    const step = Number(auc.step) || 25000;
    const nextBidCost = auc.bidTertinggi + step;
    const uangKurang = (Number(state.uang) || 0) < nextBidCost;
    const playerLeading = auc.pemimpin === "Kamu";
    const ribbonTxt = auc.selesai
      ? auc.hasil === "menang"
        ? "🎉 MENANG LELANG!"
        : auc.hasil === "stok_penuh"
        ? "📦 STOK PENUH"
        : "😢 KALAH LELANG"
      : `🔨 DUEL LELANG • RONDE ${auc.ronde}/${auc.maksRonde || 3}`;
    const ribbonCls = auc.selesai ? (auc.hasil === "menang" ? "is-win" : "is-lose") : "";
    const tierChoice = auc.tierChoice || auc.tierId || "menengah";
    const estText = state.punyaKacaPembesar
      ? `Estimasi Akurat: ~${E.formatRp(auc.estimasiJual || 0)} (Kondisi ${Math.round(auc.item.kondisi || 75)}%)`
      : `Estimasi Jual: ~${E.formatRp(auc.estimasiJual || 0)}`;

    closeStoryModal();
    const wrap = document.createElement("div");
    wrap.className = "story-modal-backdrop";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `
      <div class="duel-wood-panel" style="max-height:calc(100dvh - 82px);overflow-y:auto">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <b style="font-size:0.95rem;color:#361c07">🔨 BALAI LELANG PUSAT KOTA — DUEL 1v1</b>
          <button type="button" class="s2-close-x" id="btnCloseDuelModal">✕ Tutup</button>
        </div>

        <div class="duel-tier-grid" role="group" aria-label="Pilih Kelas Lawan NPC">
          <button type="button" class="duel-tier-btn ${tierChoice === "miskin" ? "active" : ""}" data-duel-tier="miskin">🟢 Miskin (Murah)</button>
          <button type="button" class="duel-tier-btn ${tierChoice === "menengah" ? "active" : ""}" data-duel-tier="menengah">🟡 Menengah (Sedang)</button>
          <button type="button" class="duel-tier-btn ${tierChoice === "kaya" ? "active" : ""}" data-duel-tier="kaya">🔴 Kaya (Agresif)</button>
          <button type="button" class="duel-tier-btn ${tierChoice === "acak" ? "active" : ""}" data-duel-tier="acak">🎲 Acak (Random)</button>
        </div>

        <div class="duel-ribbon-wrap">
          <div class="duel-ribbon ${ribbonCls}">${ribbonTxt}</div>
        </div>

        <div class="duel-arena">
          <div class="duel-side duel-npc">
            <div class="duel-npc-bubble">${esc(auc.npcDialog || "Berani adu tawar?")}</div>
            <div class="duel-avatar-frame">
              <img src="${esc(npc.avatar || "assets/npc_collector.jpg")}" alt="${esc(npc.nama)}" class="duel-avatar-img" />
            </div>
            <b class="duel-name">${esc(npc.nama)}</b>
            <span class="duel-role-pill">${esc(auc.tierLabel || "Menengah")}</span>
            <small class="duel-trait">${esc(npc.sifat || "")}</small>
          </div>

          <div class="duel-center">
            <div class="duel-item-icon">${tpl.ikon || "🏺"}</div>
            <b class="duel-item-title">${esc(tpl.nama)}</b>
            <div class="duel-item-meta">${katDef.ikon} ${esc(katDef.nama)} • Kondisi ${Math.round(auc.item.kondisi || 75)}%</div>
            <div class="duel-item-est">${estText}${state.bonusLelangAktif ? " • ☕ Lucky" : ""}</div>
            <div class="duel-bid-box">
              <div class="duel-bid-val">Tawaran Saat Ini: <b>${E.formatRp(auc.bidTertinggi)}</b></div>
              <div class="duel-bid-lead">Penawar Tertinggi: <b>${playerLeading ? "⭐ Kamu" : esc(auc.pemimpin)}</b></div>
            </div>
          </div>

          <div class="duel-side duel-player">
            <div class="duel-avatar-frame is-player"><span class="duel-player-sil">👤</span></div>
            <b class="duel-name">KAMU</b>
            <small class="duel-trait">${E.formatRp(state.uang || 0)}</small>
            <span class="duel-status-pill ${playerLeading ? "is-lead" : "is-behind"}">${playerLeading ? "Memimpin ✨" : "Tertinggal ⚠️"}</span>
          </div>
        </div>

        <div class="duel-actions">
          ${
            !auc.selesai
              ? `<button type="button" class="duel-btn-raise" id="st2DuelRaise" ${uangKurang ? "disabled" : ""}>${uangKurang ? "Uang Kurang" : `Naikkan +${E.formatRp(step)}`}</button>
                 <button type="button" class="duel-btn-fold" id="st2DuelFold">Mundur (Lepas)</button>`
              : auc.hasil === "menang"
              ? `<button type="button" class="duel-btn-raise" id="st2DuelAgain">Duel Lagi</button>
                 <button type="button" class="duel-btn-fold" id="st2WinBackMarket">← Bawa ke Pasar Sidomulyo (Poles &amp; Jual)</button>`
              : `<button type="button" class="duel-btn-raise" id="st2DuelAgain">Duel Lagi</button>`
          }
        </div>
      </div>`;

    document.body.appendChild(wrap);
    storyModalEl = wrap;
    storyModalOpen = true;

    const refreshDuel = (msg, ok = true) => {
      E.saveGame(state, E.getActiveSlot(), { immediate: Boolean(ok) });
      render();
      if (msg) showToast(msg);
      openDuelLelangModal();
    };
    wrap.querySelector("#btnCloseDuelModal").onclick = closeStoryModal;
    wrap.addEventListener("click", (e) => { if (e.target === wrap) closeStoryModal(); });
    wrap.querySelectorAll("[data-duel-tier]").forEach((b) => {
      b.onclick = () => {
        S2.generateLelangHarian(state, b.dataset.duelTier);
        refreshDuel(`🎯 Lawan baru disiapkan (${b.textContent.trim()})!`);
      };
    });
    if (wrap.querySelector("#st2DuelRaise")) {
      wrap.querySelector("#st2DuelRaise").onclick = () => {
        const r = S2.bidLelang(state, step);
        refreshDuel(r.pesan, r.ok);
      };
    }
    if (wrap.querySelector("#st2DuelFold")) {
      wrap.querySelector("#st2DuelFold").onclick = () => {
        const r = S2.bidLelang(state, "mundur");
        refreshDuel(r.pesan, r.ok);
      };
    }
    if (wrap.querySelector("#st2DuelAgain")) {
      wrap.querySelector("#st2DuelAgain").onclick = () => {
        S2.generateLelangHarian(state, tierChoice);
        refreshDuel("🔨 Lawan baru siap di arena Duel Lelang!");
      };
    }
    if (wrap.querySelector("#st2WinBackMarket")) {
      wrap.querySelector("#st2WinBackMarket").onclick = exitStage2Scene;
    }
  }

  function openKedaiKopiModal() {
    const S2 = window.Loak.Stage2;
    if (!S2) return;
    S2.ensureState(state);
    const maksE = E.energiMaks(state);
    const curE = Number(state.energi) || 0;
    const penuh = curE >= maksE;
    const uang = Number(state.uang) || 0;

    closeStoryModal();
    const wrap = document.createElement("div");
    wrap.className = "story-modal-backdrop";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `
      <div class="darto-dialog-card">
        <div class="darto-dialog-head">
          <div class="darto-head-title">☕ KEDAI KOPI MALAM</div>
          <button type="button" class="s2-close-x" id="btnCloseKopi">✕ Tutup</button>
        </div>
        <div class="s2-parchment-body" style="gap:10px">
          <div class="st2-banner">⚡ Energi Saat Ini: <b>${curE}/${maksE}</b> ${state.bonusLelangAktif ? "• ☕ Bonus Lelang Aktif!" : ""}</div>
          <div class="st2-card">
            <div class="st2-list-row">
              <div><b>☕ Kopi Hitam</b><div class="st2-sub">Pulihkan +3 Energi</div></div>
              <button type="button" class="adm-btn is-gold" id="btnBuyKopiHitam" ${penuh || uang < S2.HARGA_KOPI_HITAM ? "disabled" : ""}>Rp5.000</button>
            </div>
          </div>
          <div class="st2-card">
            <div class="st2-list-row">
              <div><b>🥛 Kopi Susu Spesial</b><div class="st2-sub">Pulihkan +6 Energi + bonus keberuntungan lelang hari ini</div></div>
              <button type="button" class="adm-btn is-green" id="btnBuyKopiSusu" ${penuh || uang < S2.HARGA_KOPI_SUSU ? "disabled" : ""}>Rp10.000</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    storyModalEl = wrap;
    storyModalOpen = true;
    wrap.querySelector("#btnCloseKopi").onclick = closeStoryModal;
    wrap.addEventListener("click", (e) => { if (e.target === wrap) closeStoryModal(); });
    wrap.querySelector("#btnBuyKopiHitam").onclick = () => {
      const r = S2.minumKopi(state, "hitam");
      E.saveGame(state, E.getActiveSlot(), { immediate: r.ok });
      render();
      showToast(r.pesan);
      openKedaiKopiModal();
    };
    wrap.querySelector("#btnBuyKopiSusu").onclick = () => {
      const r = S2.minumKopi(state, "susu");
      E.saveGame(state, E.getActiveSlot(), { immediate: r.ok });
      render();
      showToast(r.pesan);
      openKedaiKopiModal();
    };
  }

  function openKantorSertifikasiModal(tab = st2CertTab) {
    const S2 = window.Loak.Stage2;
    if (!S2) return;
    S2.ensureState(state);
    st2CertTab = tab === "alat" ? "alat" : "cek";
    const uang = Number(state.uang) || 0;

    const cekHtml = state.stok.length
      ? state.stok.map((it) => {
          const t = D.TEMPLATE_MAP[it.templateId] || { nama: "Barang", ikon: "📦" };
          const sudah = Boolean(it.tersertifikasi || it.sertifikatAsli);
          return `<div class="st2-list-row">
            <div><b>${t.ikon || "📦"} ${esc(t.nama)}</b><div class="st2-sub">Kondisi ${Math.round(it.kondisi || 50)}% ${sudah ? "• <b>ASLI ✓ (+25%)</b>" : ""}</div></div>
            <button type="button" class="adm-btn ${sudah ? "" : "is-green"}" data-st2-cek="${esc(it.uid)}" ${sudah || uang < S2.BIAYA_SERTIFIKASI_CEPAT ? "disabled" : ""}>${sudah ? "ASLI ✓" : "Cek (Rp15.000)"}</button>
          </div>`;
        }).join("")
      : `<div class="st2-empty">Stok kosong — menangkan barang di Balai Lelang atau berburu di Pasar Sidomulyo!</div>`;

    const alatHtml = `
      <div class="st2-card">
        <div class="st2-list-row">
          <div><b>🔍 Kaca Pembesar Emas</b><div class="st2-sub">Estimasi kondisi barang lebih akurat saat Duel Lelang (1× beli).</div></div>
          <button type="button" class="adm-btn is-gold" id="btnBuyKaca" ${state.punyaKacaPembesar || uang < S2.HARGA_KACA_PEMBESAR ? "disabled" : ""}>${state.punyaKacaPembesar ? "Dimiliki ✓" : E.formatRp(S2.HARGA_KACA_PEMBESAR)}</button>
        </div>
      </div>
      <div class="st2-card">
        <div class="st2-list-row">
          <div><b>🎒 Tas Kulit Besar</b><div class="st2-sub">Menambah kapasitas slot stok barang +2 permanen (1× beli).</div></div>
          <button type="button" class="adm-btn is-gold" id="btnBuyTas" ${state.punyaTasBesar || uang < S2.HARGA_TAS_BESAR ? "disabled" : ""}>${state.punyaTasBesar ? "Dimiliki ✓" : E.formatRp(S2.HARGA_TAS_BESAR)}</button>
        </div>
      </div>`;

    closeStoryModal();
    const wrap = document.createElement("div");
    wrap.className = "story-modal-backdrop";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `
      <div class="s2-wood-modal" style="width:min(620px,96vw)">
        <div class="s2-wood-head">
          <div class="s2-head-left">
            <span class="s2-head-kicker">PUSAT KOTA • RESMI</span>
            <h2 class="s2-head-title">🔍 KANTOR SERTIFIKASI &amp; ALAT</h2>
          </div>
          <button type="button" class="s2-close-x" id="btnCloseCert">✕ Tutup</button>
        </div>
        <div class="st2-tabs">
          <button type="button" class="st2-tab ${st2CertTab === "cek" ? "active" : ""}" id="tabCertCek">📜 Cek Keaslian</button>
          <button type="button" class="st2-tab ${st2CertTab === "alat" ? "active" : ""}" id="tabCertAlat">🧰 Upgrade Alat</button>
        </div>
        <div class="s2-parchment-body"><div class="st2-list">${st2CertTab === "cek" ? cekHtml : alatHtml}</div></div>
      </div>`;
    document.body.appendChild(wrap);
    storyModalEl = wrap;
    storyModalOpen = true;
    wrap.querySelector("#btnCloseCert").onclick = closeStoryModal;
    wrap.addEventListener("click", (e) => { if (e.target === wrap) closeStoryModal(); });
    wrap.querySelector("#tabCertCek").onclick = () => openKantorSertifikasiModal("cek");
    wrap.querySelector("#tabCertAlat").onclick = () => openKantorSertifikasiModal("alat");
    wrap.querySelectorAll("[data-st2-cek]").forEach((b) => {
      b.onclick = () => {
        const r = S2.cekKeaslianCepat(state, b.dataset.st2Cek);
        E.saveGame(state, E.getActiveSlot(), { immediate: r.ok });
        render();
        showToast(r.pesan);
        openKantorSertifikasiModal("cek");
      };
    });
    if (wrap.querySelector("#btnBuyKaca")) {
      wrap.querySelector("#btnBuyKaca").onclick = () => {
        const r = S2.beliKacaPembesar(state);
        E.saveGame(state, E.getActiveSlot(), { immediate: r.ok });
        render();
        showToast(r.pesan);
        openKantorSertifikasiModal("alat");
      };
    }
    if (wrap.querySelector("#btnBuyTas")) {
      wrap.querySelector("#btnBuyTas").onclick = () => {
        const r = S2.beliTasBesar(state);
        E.saveGame(state, E.getActiveSlot(), { immediate: r.ok });
        render();
        showToast(r.pesan);
        openKantorSertifikasiModal("alat");
      };
    }
  }

  function openRumahImpianModal() {
    const S2 = window.Loak.Stage2;
    if (!S2) return;
    S2.ensureState(state);
    const uang = Number(state.uang) || 0;
    const cards = S2.RENOVASI_AREAS.map((a) => {
      const lv = state.renovasiRumah[a.id] || 0;
      const harga = S2.hargaRenovasi(state, a.id);
      const isMax = lv >= 3;
      return `
        <div class="st2-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
            <b>${a.ikon} ${esc(a.nama)}</b>
            <span class="adm-flag-pill ${lv > 0 ? "is-on" : ""}">Lv.${lv}/3</span>
          </div>
          <div class="st2-sub">${esc(a.ket)}</div>
          <div class="st2-prog"><div class="st2-prog-fill" style="width:${Math.round((lv / 3) * 100)}%"></div></div>
          <button type="button" class="adm-btn ${isMax ? "" : "is-gold"}" data-st3-upg="${a.id}" ${isMax || uang < harga ? "disabled" : ""}>
            ${isMax ? "✅ Selesai (Lv.3/3)" : `Renovasi ${E.formatRp(harga)}`}
          </button>
        </div>`;
    }).join("");

    closeStoryModal();
    const wrap = document.createElement("div");
    wrap.className = "story-modal-backdrop";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `
      <div class="s2-wood-modal" style="width:min(680px,96vw)">
        <div class="s2-wood-head">
          <div class="s2-head-left">
            <span class="s2-head-kicker">STAGE 3 • PINGGIRAN KOTA</span>
            <h2 class="s2-head-title">🏠 RENOVASI RUMAH IMPIAN</h2>
          </div>
          <button type="button" class="s2-close-x" id="btnCloseRumah">✕ Tutup</button>
        </div>
        <div class="s2-parchment-body"><div class="st2-vip-grid">${cards}</div></div>
      </div>`;
    document.body.appendChild(wrap);
    storyModalEl = wrap;
    storyModalOpen = true;
    wrap.querySelector("#btnCloseRumah").onclick = closeStoryModal;
    wrap.addEventListener("click", (e) => { if (e.target === wrap) closeStoryModal(); });
    wrap.querySelectorAll("[data-st3-upg]").forEach((b) => {
      b.onclick = () => {
        const r = S2.upgradeRumah(state, b.dataset.st3Upg);
        E.saveGame(state, E.getActiveSlot(), { immediate: r.ok });
        render();
        showToast(r.pesan);
        openRumahImpianModal();
      };
    });
  }

  function openStage2RulesModal() {
    closeStoryModal();
    const wrap = document.createElement("div");
    wrap.className = "story-modal-backdrop darto-backdrop";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `
      <div class="darto-dialog-card">
        <div class="darto-dialog-head">
          <div class="darto-head-title">? ATURAN DUEL LELANG</div>
          <button type="button" class="s2-close-x" id="btnCloseS2Rules">✕</button>
        </div>
        <div class="s2-parchment-body" style="gap:8px;padding:14px 16px;font-size:0.88rem;line-height:1.5;color:#2f1b0a">
          <div>1. Pilih kelas lawan (<b>Miskin</b>, <b>Menengah</b>, <b>Kaya</b>, atau <b>Acak</b>) lalu adu tawar maksimal <b>3 ronde</b>.</div>
          <div>2. Tekan <b>Naikkan</b> untuk melawan bid NPC, atau <b>Mundur (Lepas)</b> jika harga terlalu tinggi (tanpa potong uang).</div>
          <div>3. Jika menang, uang dipotong sesuai bid terakhir dan barang langsung masuk ke <b>Stok Pasar Sidomulyo</b> untuk dipoles &amp; dijual.</div>
        </div>
        <div class="s2-wood-foot">
          <button type="button" class="s2-cta-btn" id="btnOkS2Rules">Mengerti</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    storyModalEl = wrap;
    storyModalOpen = true;
    wrap.querySelector("#btnCloseS2Rules").onclick = closeStoryModal;
    wrap.querySelector("#btnOkS2Rules").onclick = closeStoryModal;
    wrap.addEventListener("click", (e) => { if (e.target === wrap) closeStoryModal(); });
  }

  function enterStage2Scene(openTab = null) {
    if (!canAccessStage2()) {
      showToast(getStage2LockReason() || "🔒 Stage 2 belum terbuka.");
      return;
    }
    const S2 = window.Loak.Stage2;
    if (!S2) {
      showToast("Modul Stage 2 belum dimuat.");
      return;
    }
    S2.ensureState(state);
    S2.ensurePesananKolektor(state);
    if (!state.lelangAktif || !state.lelangAktif.npc) S2.generateLelangHarian(state, "menengah");

    state.stage2Unlocked = true;
    state.stageAktif = "pusat_kota";
    closeStoryModal();
    if (overlayOpen) closeOverlay();

    const host = document.querySelector(".stage-wrap") || document.body;
    if (!stage2SceneEl) {
      stage2SceneEl = document.createElement("div");
      stage2SceneEl.className = "st2-scene";
      stage2SceneEl.id = "stage2Scene";
      host.appendChild(stage2SceneEl);
    }
    stage2SceneEl.classList.remove("hidden");
    const dock = $("phaseDock");
    if (dock) dock.style.display = "none";
    const pad = $("touchPad");
    if (pad) pad.style.display = "none";
    const reopen = $("btnShowPad");
    if (reopen) reopen.classList.add("hidden");
    const qb = $("questBanner");
    if (qb) qb.classList.add("hidden");

    renderStage2Scene();
    E.saveGame(state, E.getActiveSlot(), { immediate: true });
    render();
  }

  function exitStage2Scene() {
    stopSt2Loop();
    closeStoryModal();
    if (stage2SceneEl && stage2SceneEl.parentNode) {
      stage2SceneEl.parentNode.removeChild(stage2SceneEl);
    }
    stage2SceneEl = null;
    state.stageAktif = "sidomulyo";
    const dock = $("phaseDock");
    if (dock) dock.style.display = "";
    syncTouchPadVisibility();
    renderQuestBanner();
    E.saveGame(state, E.getActiveSlot(), { immediate: true });
    render();
    showToast("↩️ Kembali ke Pasar Loak Sidomulyo.");
  }

  function openStage2DebtLockedPopup() {
    closeStoryModal();
    const total = E.debtTotal || D.CONFIG.UTANG_AWAL || 10000000;
    const sisa = Math.max(0, Number(state?.utang) || 0);
    const paidPct = Math.max(0, Math.min(100, Math.round(((total - sisa) / Math.max(1, total)) * 100)));

    const wrap = document.createElement("div");
    wrap.className = "story-modal-backdrop darto-backdrop";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-labelledby", "s2DebtLockTitle");
    wrap.innerHTML = `
      <div class="darto-dialog-card">
        <div class="darto-dialog-head">
          <div class="darto-head-title" id="s2DebtLockTitle">🔒 STAGE 2 BELUM TERBUKA</div>
          <button type="button" class="s2-close-x" id="btnCloseDebtLockX" aria-label="Tutup">✕</button>
        </div>
        <div class="s2-parchment-body" style="gap:10px;text-align:center">
          <div style="font-size:2.4rem;line-height:1">📋💰</div>
          <div class="darto-badge" style="align-self:center">Misi Utama Stage 1</div>
          <p class="darto-speech-txt" style="margin:0">
            Kamu sudah menonton cuplikan Season 2! Untuk masuk ke <b>Stage 2 (Balai Lelang Pusat Kota)</b>, selesaikan tugas utamamu terlebih dahulu yaitu <b>melunasi seluruh utang warisan</b> di Pasar Loak Sidomulyo.
          </p>
          <div class="st2-card" style="text-align:left">
            <div style="display:flex;justify-content:space-between;font-size:0.8rem;font-weight:800;color:#4a2a0f">
              <span>Sisa Utang: <b style="color:#9b1c1c">${E.formatRp(sisa)}</b></span>
              <span>${paidPct}% Lunas</span>
            </div>
            <div class="st2-prog"><div class="st2-prog-fill" style="width:${paidPct}%"></div></div>
          </div>
        </div>
        <div class="s2-wood-foot" style="gap:8px;flex-wrap:wrap">
          <button type="button" class="s2-cta-btn" id="btnDebtLockGoKasir" style="flex:1;min-width:170px">📒 Bayar Utang Sekarang</button>
          <button type="button" class="adm-btn" id="btnDebtLockLater" style="padding:10px 14px">Nanti Dulu</button>
        </div>
      </div>`;

    document.body.appendChild(wrap);
    storyModalEl = wrap;
    storyModalOpen = true;
    syncTouchPadVisibility();

    wrap.querySelector("#btnCloseDebtLockX").onclick = closeStoryModal;
    wrap.querySelector("#btnDebtLockLater").onclick = closeStoryModal;
    wrap.querySelector("#btnDebtLockGoKasir").onclick = () => {
      closeStoryModal();
      openKasirOverlay();
    };
    wrap.addEventListener("click", (e) => {
      if (e.target === wrap) closeStoryModal();
    });
  }

  function getStage2LockReason() {
    if (!hasValidAccountSession()) {
      return "🔒 Wajib Login akun Google / Supabase terlebih dahulu untuk mengakses Stage 2 & Stage 3!";
    }
    if (!isSeason2PremiereLive()) {
      return "⏳ Stage 2 baru dapat diakses setelah penayangan perdana (22 Desember 17.00 WIB).";
    }
    if (!isSeason2TeaserWatched()) {
      return "🎬 Tonton video tayang perdana Season 2 dulu sebelum masuk ke Stage 2!";
    }
    if (!state?.utangLunas && (Number(state?.utang) || 0) > 0) {
      return "💰 Lunasi utang Rp10.000.000 di Stage 1 terlebih dahulu untuk masuk ke Stage 2!";
    }
    return "";
  }

  function openStage2Modal(tab = activeStage2Tab) {
    if (!canAccessStage2()) {
      showToast(getStage2LockReason() || "🔒 Stage 2 belum terbuka.");
      return;
    }
    const S2 = window.Loak.Stage2;
    if (!S2) {
      showToast("Modul Stage 2 belum dimuat.");
      return;
    }
    S2.ensureState(state);
    S2.ensurePesananKolektor(state);
    if (!state.lelangAktif || !state.lelangAktif.npc) S2.generateLelangHarian(state, "menengah");

    activeStage2Tab = tab;
    state.stageAktif = "pusat_kota";
    closeStoryModal();

    const repInfo = S2.hitungLevelReputasi(state.reputasiKota);
    const sorotan = S2.getKategoriSorotanHariIni(state);
    const repPct = repInfo.isMax
      ? 100
      : Math.min(100, Math.round(((state.reputasiKota - repInfo.minRep) / Math.max(1, repInfo.nextRep - repInfo.minRep)) * 100));

    let bodyHtml = "";
    if (tab === "lelang") {
      const auc = state.lelangAktif;
      const tpl = D.TEMPLATE_MAP[auc.item.templateId] || { nama: "Barang Antik", ikon: "🏺", rarity: "langka", kategori: "seni" };
      const katDef = D.KATEGORI && D.KATEGORI[tpl.kategori] ? D.KATEGORI[tpl.kategori] : { nama: tpl.kategori || "Antik", ikon: "🏺" };
      const npc = auc.npc || { nama: auc.pemimpin || "Mas Reyhan", sifat: "Penantang Imbang", avatar: "assets/npc_collector.jpg" };
      const step = Number(auc.step) || 25000;
      const nextBidCost = auc.bidTertinggi + step;
      const uangKurang = (Number(state.uang) || 0) < nextBidCost;
      const playerLeading = auc.pemimpin === "Kamu";
      const ribbonTxt = auc.selesai
        ? auc.hasil === "menang"
          ? "🎉 MENANG LELANG!"
          : auc.hasil === "stok_penuh"
          ? "📦 STOK PENUH"
          : "😢 KALAH LELANG"
        : `🔨 DUEL LELANG • RONDE ${auc.ronde}/${auc.maksRonde || 3}`;
      const ribbonCls = auc.selesai
        ? auc.hasil === "menang"
          ? "is-win"
          : "is-lose"
        : "";
      const tierChoice = auc.tierChoice || auc.tierId || "menengah";

      const beliHtml = `
        <div class="duel-tier-grid" role="group" aria-label="Pilih Kelas Lawan NPC">
          <button type="button" class="duel-tier-btn ${tierChoice === "miskin" ? "active" : ""}" data-duel-tier="miskin">🟢 Miskin (Murah)</button>
          <button type="button" class="duel-tier-btn ${tierChoice === "menengah" ? "active" : ""}" data-duel-tier="menengah">🟡 Menengah (Sedang)</button>
          <button type="button" class="duel-tier-btn ${tierChoice === "kaya" ? "active" : ""}" data-duel-tier="kaya">🔴 Kaya (Agresif)</button>
          <button type="button" class="duel-tier-btn ${tierChoice === "acak" ? "active" : ""}" data-duel-tier="acak">🎲 Acak (Random)</button>
        </div>

        <div class="duel-ribbon-wrap">
          <div class="duel-ribbon ${ribbonCls}">${ribbonTxt}</div>
        </div>

        <div class="duel-arena">
          <div class="duel-side duel-npc">
            <div class="duel-npc-bubble">${esc(auc.npcDialog || "Berani adu tawar?")}</div>
            <div class="duel-avatar-frame">
              <img src="${esc(npc.avatar || "assets/npc_collector.jpg")}" alt="${esc(npc.nama)}" class="duel-avatar-img" />
            </div>
            <b class="duel-name">${esc(npc.nama)}</b>
            <span class="duel-role-pill">${esc(auc.tierLabel || "Menengah")}</span>
            <small class="duel-trait">${esc(npc.sifat || "")}</small>
          </div>

          <div class="duel-center">
            <div class="duel-item-icon">${tpl.ikon || "🏺"}</div>
            <b class="duel-item-title">${esc(tpl.nama)}</b>
            <div class="duel-item-meta">${katDef.ikon} ${esc(katDef.nama)} • Kondisi ${Math.round(auc.item.kondisi || 75)}%</div>
            <div class="duel-item-est">Estimasi Jual: <b>~${E.formatRp(auc.estimasiJual || 0)}</b></div>
            <div class="duel-bid-box">
              <div class="duel-bid-val">Tawaran Saat Ini: <b>${E.formatRp(auc.bidTertinggi)}</b></div>
              <div class="duel-bid-lead">Penawar Tertinggi: <b>${playerLeading ? "⭐ Kamu" : esc(auc.pemimpin)}</b></div>
            </div>
          </div>

          <div class="duel-side duel-player">
            <div class="duel-avatar-frame is-player">
              <span class="duel-player-sil">👤</span>
            </div>
            <b class="duel-name">KAMU</b>
            <small class="duel-trait">${E.formatRp(state.uang || 0)}</small>
            <span class="duel-status-pill ${playerLeading ? "is-lead" : "is-behind"}">${playerLeading ? "Memimpin ✨" : "Tertinggal ⚠️"}</span>
          </div>
        </div>

        <div class="duel-actions">
          ${
            !auc.selesai
              ? `<button type="button" class="duel-btn-raise" id="st2DuelRaise" ${uangKurang ? "disabled" : ""}>${uangKurang ? "Uang Kurang" : `Naikkan +${E.formatRp(step)}`}</button>
                 <button type="button" class="duel-btn-fold" id="st2DuelFold">Mundur (Lepas)</button>`
              : auc.hasil === "menang"
              ? `<button type="button" class="duel-btn-raise" id="st2ClaimWorkshop">Klaim Barang &amp; Lanjut ke Workshop →</button>
                 <button type="button" class="duel-btn-fold" id="st2DuelAgain">Duel Lagi</button>`
              : `<button type="button" class="duel-btn-raise" id="st2DuelAgain">Duel Lagi (Pilih Lawan Baru)</button>`
          }
        </div>
        <div class="duel-tip">💡 Tips: Pilih lawan sesuai modalmu. Lawan kaya menawar agresif tapi barangnya bernilai tinggi!</div>`;

      const titipRows = state.stok.length
        ? state.stok.map((it) => {
            const t = D.TEMPLATE_MAP[it.templateId] || { nama: "Barang", ikon: "📦" };
            const est = S2.estimasiHargaItem(state, it);
            return `<div class="st2-list-row">
              <div><b>${t.ikon || "📦"} ${esc(t.nama)}</b><div class="st2-sub">Kondisi ${Math.round(it.kondisi || 50)}% ${it.sertifikatAsli || it.tersertifikasi ? "• 📜 Bersertifikat" : ""} • Est. ${E.formatRp(est)}</div></div>
              <button type="button" class="adm-btn is-green" data-st2-titip="${esc(it.uid)}">Titipkan</button>
            </div>`;
          }).join("")
        : `<div class="st2-empty">Stok kosong — berburu dulu di Pasar Sidomulyo atau Lelang Kota!</div>`;

      bodyHtml = `
        <div class="st2-subtabs">
          <button type="button" class="st2-subtab ${activeAuctionSubTab === "beli" ? "active" : ""}" id="st2SubBeli">🔨 Beli di Lelang</button>
          <button type="button" class="st2-subtab ${activeAuctionSubTab === "titip" ? "active" : ""}" id="st2SubTitip">📤 Titip Lelang (+30%–80%)</button>
        </div>
        ${activeAuctionSubTab === "beli" ? beliHtml : `<div class="st2-list">${titipRows}</div>`}`;
    } else if (tab === "etalase") {
      const slotCards = [];
      for (let i = 0; i < S2.KAP_ETALASE_SULTAN; i++) {
        const slot = state.etalaseSultan[i];
        if (!slot) {
          slotCards.push(`<button type="button" class="st2-vip-slot is-empty" data-st2-focus-stok="1"><span>💎 Slot VIP #${i + 1} Kosong</span><small>Pilih dari stok di bawah</small></button>`);
        } else {
          const t = D.TEMPLATE_MAP[slot.item.templateId] || { nama: "Barang", ikon: "🏺" };
          slotCards.push(`<div class="st2-vip-slot">
            <b>${t.ikon || "🏺"} ${esc(t.nama)}</b>
            <div class="st2-sub">${slot.cocokSorotan ? "✨ Cocok Sorotan" : "Bonus VIP"} +${slot.bonusPct}% • ${E.formatRp(slot.hargaPajang)}</div>
            <div class="st2-btn-row">
              <button type="button" class="adm-btn is-green" data-st2-jual="${i}">Jual Cepat (Pembeli Sultan)</button>
              <button type="button" class="adm-btn" data-st2-tarik="${i}">Tarik ke Stok</button>
            </div>
          </div>`);
        }
      }
      const stokRows = state.stok.length
        ? state.stok.map((it) => {
            const t = D.TEMPLATE_MAP[it.templateId] || { nama: "Barang", ikon: "📦" };
            const isMatch = t.kategori === sorotan.id;
            return `<div class="st2-list-row">
              <div><b>${t.ikon || "📦"} ${esc(t.nama)}</b><div class="st2-sub">Kondisi ${Math.round(it.kondisi || 50)}% ${isMatch ? "• ✨ Cocok Sorotan (+30%)" : "• Bonus VIP (+15%)"} ${it.sertifikatAsli || it.tersertifikasi ? "• 📜 Asli" : ""}</div></div>
              <button type="button" class="adm-btn is-gold" data-st2-pajang="${esc(it.uid)}">Pajang</button>
            </div>`;
          }).join("")
        : `<div class="st2-empty">Stok kosong — berburu dulu di Pasar Sidomulyo atau Lelang Kota!</div>`;

      bodyHtml = `
        <div class="st2-banner">🎯 Kategori Sorotan Hari Ini: <b>${sorotan.ikon} ${esc(sorotan.nama)}</b> (Bonus harga hingga +${state.levelReputasiKota >= 2 ? 30 : 22}%)</div>
        <div class="st2-vip-grid">${slotCards.join("")}</div>
        <div class="adm-section-title" id="st2StokPickerTitle" style="margin-top:6px">Pilih dari Stok</div>
        <div class="st2-list">${stokRows}</div>`;
    } else if (tab === "kolektor") {
      const reqRows = state.pesananKolektor.map((r) => {
        const hasMatch = state.stok.some(
          (it) => it.templateId === r.templateId && (Number(it.kondisi) || 0) >= r.minKondisi
        );
        return `
        <div class="st2-card">
          <div class="st2-list-row">
            <div>
              <b>${r.ikon} ${esc(r.namaBarang)}</b>
              <div class="st2-sub">Pemesan: <b>${esc(r.npc)}</b> • Min Kondisi ${r.minKondisi}% • Batas Hari #${r.batasHari}</div>
              <div class="st2-reward">Hadiah: ${E.formatRp(r.hadiahUang)} • +${r.hadiahRep} Rep Kota • +${r.hadiahDiamond} 💎</div>
            </div>
            <button type="button" class="adm-btn ${hasMatch ? "is-green" : ""}" data-st2-serah="${esc(r.id)}" ${hasMatch ? "" : "disabled"}>${hasMatch ? "Serahkan Barang" : "Stok Belum Cocok"}</button>
          </div>
        </div>`;
      }).join("");
      bodyHtml = `<div class="st2-list">${reqRows}</div>`;
    } else if (tab === "workshop") {
      const wsRows = state.stok.map((it) => {
        const t = D.TEMPLATE_MAP[it.templateId] || { nama: "Barang", ikon: "📦" };
        const kond = Math.round(Number(it.kondisi) || 50);
        const sudahCert = Boolean(it.sertifikatAsli || it.tersertifikasi);
        return `<div class="st2-list-row">
          <div>
            <b>${t.ikon || "📦"} ${esc(t.nama)}</b>
            <div class="st2-sub">Kondisi ${kond}% ${sudahCert ? "• 📜 Tersertifikasi (+25%)" : ""}</div>
          </div>
          <div class="st2-btn-row">
            <button type="button" class="adm-btn is-green" data-st2-clean="${esc(it.uid)}" ${kond >= 100 ? "disabled" : ""}>${kond >= 100 ? "Prima 100%" : `Bersihkan (${E.formatRp(S2.BIAYA_RESTORASI_PRO)})`}</button>
            <button type="button" class="adm-btn is-gold" data-st2-cert="${esc(it.uid)}" ${!state.alatRestorasiPro || sudahCert ? "disabled" : ""}>${sudahCert ? "📜 Bersertifikat" : `Sertifikat (${E.formatRp(S2.BIAYA_SERTIFIKASI)})`}</button>
          </div>
        </div>`;
      }).join("");
      bodyHtml = `
        <div class="st2-vip-grid">
          <div class="st2-card">
            <b>🛠️ Alat Restorasi Pro</b>
            <div class="st2-sub">Kurangi risiko gagal &amp; buka opsi Sertifikasi Keaslian (+25% nilai jual).</div>
            <button type="button" class="adm-btn is-gold" id="st2BuyAlatPro" ${state.alatRestorasiPro ? "disabled" : ""}>
              ${state.alatRestorasiPro ? "✅ Sudah Aktif" : `Aktifkan (${E.formatRp(S2.HARGA_ALAT_PRO)})`}
            </button>
          </div>
          <div class="st2-card">
            <b>👨‍🔧 Asisten Bengkel</b>
            <div class="st2-sub">Otomatis membersihkan 1–2 barang kotor di stok (+15 kondisi).</div>
            <div class="st2-btn-row">
              ${
                state.asistenBengkelAktif
                  ? `<button type="button" class="adm-btn is-green" id="st2RunAsisten">Bersihkan Stok Sekarang</button>`
                  : `<button type="button" class="adm-btn is-gold" id="st2BuyAsisten">Rekrut (${E.formatRp(S2.HARGA_ASISTEN)})</button>`
              }
            </div>
          </div>
        </div>
        <div class="adm-section-title" style="margin-top:6px">🔧 Restorasi &amp; Sertifikasi Barang Stok</div>
        <div class="st2-list">${wsRows || `<div class="st2-empty">Stok kosong — berburu dulu di Pasar Sidomulyo atau Lelang Kota!</div>`}</div>`;
    } else {
      const lvRows = S2.REPUTASI_LEVELS.map((lv) => {
        const done = state.reputasiKota >= lv.minRep;
        return `<div class="st2-list-row ${done ? "is-unlocked" : ""}">
          <div><b>${done ? "✅" : "🔒"} Lv.${lv.level} — ${esc(lv.nama)}</b><div class="st2-sub">${esc(lv.perk)}</div></div>
          <span class="adm-flag-pill ${done ? "is-on" : ""}">${lv.minRep} Rep</span>
        </div>`;
      }).join("");
      bodyHtml = `
        <div class="st2-card">
          <div class="st2-list-row">
            <div><b>Lv.${repInfo.level} — ${esc(repInfo.nama)}</b><div class="st2-sub">${state.reputasiKota} / ${repInfo.nextRep} Reputasi Kota</div></div>
            <span class="adm-flag-pill is-on">${repPct}%</span>
          </div>
          <div class="st2-prog"><div class="st2-prog-fill" style="width:${repPct}%"></div></div>
        </div>
        <div class="st2-list">${lvRows}</div>`;
    }

    const wrap = document.createElement("div");
    wrap.className = "story-modal-backdrop s2-backdrop";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `
      <div class="s2-wood-modal st2-modal">
        <div class="s2-wood-head">
          <div class="s2-head-left">
            <span class="s2-head-kicker">${isLocalAdminAllowed && isAdminSession ? "🛠️ MODE ADMIN • " : ""}STAGE 2 • PUSAT KOTA</span>
            <h2 class="s2-head-title">🏛️ RUKO &amp; GALERI BARANG ANTIK (PUSAT KOTA)</h2>
          </div>
          <div style="display:flex;gap:6px;flex-shrink:0">
            <button type="button" class="s2-close-x" id="btnSt2HelpModal" title="Panduan Stage 2">?</button>
            <button type="button" class="s2-close-x" id="btnCloseSt2">✕ Tutup Panel</button>
          </div>
        </div>
        <div class="st2-top-meta">
          <span>💰 <b>${E.formatRp(state.uang || 0)}</b></span>
          <span>💎 <b>${(state.diamond || 0)}</b></span>
          <span>⭐ Rep Kota Lv.${repInfo.level} (<b>${state.reputasiKota}</b>)</span>
          <span>📦 Stok: <b>${state.stok.length}/${E.kapStok(state)}</b></span>
        </div>
        <div class="st2-tabs">
          <button type="button" class="st2-tab ${tab === "lelang" ? "active" : ""}" data-st2-tab="lelang">🔨 Lelang</button>
          <button type="button" class="st2-tab ${tab === "etalase" ? "active" : ""}" data-st2-tab="etalase">💎 Etalase VIP</button>
          <button type="button" class="st2-tab ${tab === "kolektor" ? "active" : ""}" data-st2-tab="kolektor">📜 Kolektor</button>
          <button type="button" class="st2-tab ${tab === "workshop" ? "active" : ""}" data-st2-tab="workshop">🔧 Workshop</button>
          <button type="button" class="st2-tab ${tab === "reputasi" ? "active" : ""}" data-st2-tab="reputasi">⭐ Reputasi</button>
        </div>
        <div class="s2-parchment-body">${bodyHtml}</div>
      </div>`;

    document.body.appendChild(wrap);
    storyModalEl = wrap;
    storyModalOpen = true;
    syncTouchPadVisibility();

    const refresh = (msg, ok = true) => {
      E.saveGame(state, E.getActiveSlot(), { immediate: Boolean(ok) });
      render();
      renderStage2Scene();
      if (msg) showToast(msg);
      openStage2Modal(activeStage2Tab);
    };

    wrap.querySelector("#btnCloseSt2").onclick = () => {
      closeStoryModal();
      if (stage2SceneEl) {
        renderStage2Scene();
      } else {
        enterStage2Scene();
      }
    };
    wrap.addEventListener("click", (e) => {
      if (e.target === wrap) {
        closeStoryModal();
        if (stage2SceneEl) renderStage2Scene();
      }
    });
    wrap.querySelectorAll("[data-st2-tab]").forEach((b) => {
      b.onclick = () => openStage2Modal(b.dataset.st2Tab);
    });
    if (wrap.querySelector("#st2SubBeli")) wrap.querySelector("#st2SubBeli").onclick = () => { activeAuctionSubTab = "beli"; openStage2Modal("lelang"); };
    if (wrap.querySelector("#st2SubTitip")) wrap.querySelector("#st2SubTitip").onclick = () => { activeAuctionSubTab = "titip"; openStage2Modal("lelang"); };
    wrap.querySelectorAll("[data-duel-tier]").forEach((b) => {
      b.onclick = () => {
        S2.generateLelangHarian(state, b.dataset.duelTier);
        refresh(`🎯 Duel baru disiapkan (${b.textContent.trim()})!`);
      };
    });
    if (wrap.querySelector("#st2DuelRaise")) {
      wrap.querySelector("#st2DuelRaise").onclick = () => {
        const r = S2.bidLelang(state, state.lelangAktif?.step || 25000);
        refresh(r.pesan, r.ok);
      };
    }
    if (wrap.querySelector("#st2DuelFold")) {
      wrap.querySelector("#st2DuelFold").onclick = () => {
        const r = S2.bidLelang(state, "mundur");
        refresh(r.pesan, r.ok);
      };
    }
    if (wrap.querySelector("#st2DuelAgain")) {
      wrap.querySelector("#st2DuelAgain").onclick = () => {
        S2.generateLelangHarian(state, state.lelangAktif?.tierChoice || "menengah");
        refresh("🔨 Lawan baru siap di arena Duel Lelang!");
      };
    }
    if (wrap.querySelector("#st2ClaimWorkshop")) {
      wrap.querySelector("#st2ClaimWorkshop").onclick = () => {
        openStage2Modal("workshop");
      };
    }
    wrap.querySelectorAll("[data-st2-titip]").forEach((b) => {
      b.onclick = () => { const r = S2.titipLelang(state, b.dataset.st2Titip); refresh(r.pesan, r.ok); };
    });
    wrap.querySelectorAll("[data-st2-pajang]").forEach((b) => {
      b.onclick = () => { const r = S2.taruhEtalaseSultan(state, b.dataset.st2Pajang); refresh(r.pesan, r.ok); };
    });
    wrap.querySelectorAll("[data-st2-tarik]").forEach((b) => {
      b.onclick = () => { const r = S2.tarikEtalaseSultan(state, Number(b.dataset.st2Tarik)); refresh(r.pesan, r.ok); };
    });
    wrap.querySelectorAll("[data-st2-jual]").forEach((b) => {
      b.onclick = () => { const r = S2.jualEtalaseSultan(state, Number(b.dataset.st2Jual)); refresh(r.pesan, r.ok); };
    });
    wrap.querySelectorAll("[data-st2-serah]").forEach((b) => {
      b.onclick = () => { const r = S2.serahkanPesananKolektor(state, b.dataset.st2Serah); refresh(r.pesan, r.ok); };
    });
    if (wrap.querySelector("#st2BuyAlatPro")) wrap.querySelector("#st2BuyAlatPro").onclick = () => { const r = S2.beliAlatPro(state); refresh(r.pesan, r.ok); };
    if (wrap.querySelector("#st2BuyAsisten")) wrap.querySelector("#st2BuyAsisten").onclick = () => { const r = S2.rekrutAsisten(state); refresh(r.pesan, r.ok); };
    if (wrap.querySelector("#st2RunAsisten")) wrap.querySelector("#st2RunAsisten").onclick = () => { const r = S2.jalankanAsisten(state); refresh(r.pesan, true); };
    wrap.querySelector("#btnSt2HelpModal").onclick = () => openStage2TutorialModal(0);
    wrap.querySelectorAll("[data-st2-focus-stok]").forEach((b) => {
      b.onclick = () => {
        const el = wrap.querySelector("#st2StokPickerTitle");
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      };
    });
    wrap.querySelectorAll("[data-st2-clean]").forEach((b) => {
      b.onclick = () => { const r = S2.bersihkanRestorasiItem(state, b.dataset.st2Clean); refresh(r.pesan, r.ok); };
    });
    wrap.querySelectorAll("[data-st2-cert]").forEach((b) => {
      b.onclick = () => { const r = S2.sertifikasiItem(state, b.dataset.st2Cert); refresh(r.pesan, r.ok); };
    });
  }

  function openSanksiPenagihOverlay(sanksi) {
    const rincian = [];
    if (sanksi.dendaKas > 0) rincian.push(`<li>Denda uang tunai: <b style="color:var(--danger)">-${E.formatRp(sanksi.dendaKas)}</b></li>`);
    if (sanksi.barangDisita) rincian.push(`<li>Penyitaan 1 barang: <b style="color:var(--danger)">${esc(sanksi.barangDisita)}</b></li>`);
    if (sanksi.repTurun > 0) rincian.push(`<li>Penurunan reputasi: <b style="color:var(--danger)">-${sanksi.repTurun} Reputasi</b></li>`);

    showOverlay(`
      <div class="comic-card card-md shop-modal" style="width:min(540px,94vw)">
        <div class="shop-head">
          <h2 class="shop-title">🚨 Sanksi Penagih Utang</h2>
          <button class="shop-close-btn" id="btnCloseOverlay">✕ Tutup</button>
        </div>
        <div class="shop-body">
          <div class="alert danger" style="margin-bottom:12px">
            Kamu menunggak cicilan sebanyak <b>${D.CONFIG.MAKS_GAGAL_CICILAN} kali</b>! Penagih utang datang menagih sanksi ke lapakmu:
            <ul style="margin:6px 0 0 18px;padding:0">${rincian.join("") || "<li>Peringatan keras dari penagih utang.</li>"}</ul>
          </div>
          <p class="muted" style="margin:0 0 14px">
            Catatan tunggakan sudah direset ke <b>0/${D.CONFIG.MAKS_GAGAL_CICILAN}</b> agar kamu tetap bisa lanjut berjualan!
          </p>
          <button class="shop-cta-gold mystery-cta" id="btnSanksiOk">💪 Lanjut Berjualan</button>
        </div>
      </div>`);
    $("btnCloseOverlay").onclick = closeOverlay;
    $("btnSanksiOk").onclick = closeOverlay;
  }

  function renderPhaseDock() {
    const needSleep = E.isTutupMalam(state);
    const active = D.FASE.find((f) => f.id === state.fase) || D.FASE[0];
    const pills = D.FASE.map((f, i) => {
      const pulseSleep = needSleep && f.id === "malam" ? "sleep-pulse" : "";
      return `${i > 0 ? `<span class="phase-arrow">→</span>` : ""}<button class="phase-pill ${state.fase === f.id ? "active" : ""} ${pulseSleep}" data-fase="${f.id}" title="${esc(f.note)}">${esc(f.nama)}</button>`;
    }).join("");

    const defaultNote = needSleep
      ? `🌙 <b>Waktunya Tidur!</b> Klik <b>5. Evaluasi</b> di bawah atau jalan ke ujung kanan (<b>📒 Kasir &amp; Tidur</b>) untuk lanjut ke Hari #${state.hari + 1}.`
      : `📝 <b>Catatan Alur:</b> ${esc(active.note)}`;

    $("phaseDock").innerHTML = `
      <div class="phase-note" id="phaseNote">${defaultNote}</div>
      <div class="phase-row">${pills}</div>
    `;

    const noteEl = $("phaseNote");
    $("phaseDock").querySelectorAll(".phase-pill").forEach((btn) => {
      const f = D.FASE.find((x) => x.id === btn.dataset.fase);
      btn.onmouseenter = () => {
        if (f && noteEl) noteEl.innerHTML = `📝 <b>${esc(f.nama)}:</b> ${esc(f.note)}`;
      };
      btn.onmouseleave = () => {
        if (noteEl) noteEl.innerHTML = defaultNote;
      };
      btn.onclick = () => {
        state.fase = btn.dataset.fase;
        E.saveGame(state);
        renderTopBar();
        renderPhaseDock();
        if (overlayOpen) closeOverlay();
        if (f?.targetStation) {
          world.walkToStation(f.targetStation, f.id === "malam" && needSleep);
        }
      };
    });
  }

  let achUnlockGuard = true; // Jangan bunyikan toast sebelum game masuk slot

  function showAchToast(ach) {
    const host = $("achToastHost");
    if (!host || !ach) return;
    const card = document.createElement("div");
    card.className = "ach-toast";
    card.innerHTML = `
      <span class="ach-toast-ico">🏆</span>
      <div class="ach-toast-txt">
        <div class="ach-toast-lbl">Achievement Terbuka:</div>
        <div class="ach-toast-name">${esc(ach.nama)}!</div>
      </div>
    `;
    host.appendChild(card);
    requestAnimationFrame(() => card.classList.add("show"));
    setTimeout(() => {
      card.classList.remove("show");
      setTimeout(() => card.remove(), 260);
    }, 3000);
  }

  function cekAchievements({ silent = false } = {}) {
    if (!E.cekAchievements) return [];
    const { newlyUnlocked } = E.cekAchievements(state);
    if (newlyUnlocked.length > 0 && !silent && !achUnlockGuard) {
      newlyUnlocked.forEach((a) => showAchToast(a));
    }
    return newlyUnlocked;
  }
  window.cekAchievements = cekAchievements;

  function render() {
    cekAchievements();
    renderTopBar();
    renderPhaseDock();
    renderQuestBanner();
  }

  // --- Banner Pemandu (Tutorial hanya Hari #1; petunjuk tidur hanya muncul saat waktunya tidur / jam tutup malam) ---
  function renderQuestBanner() {
    const el = $("questBanner");
    if (!el || overlayOpen || state.statusAkhir) {
      el?.classList.add("hidden");
      return;
    }

    el.classList.remove("sleep-guide");

    // Hanya tampilkan arahan menuju Kasir & Tidur saat sudah malam (jam tutup)
    if (E.isTutupMalam(state)) {
      const jamTutup = E.formatJam(E.jamTutupMaks(state));
      el.classList.add("sleep-guide");
      el.innerHTML = `
        <span class="quest-badge" style="background:#fde68a;color:#78350f">🌙 ${jamTutup} WAKTUNYA TIDUR</span>
        <span class="quest-text">Jalan ke ujung kanan ke <b>📒 Kasir &amp; Tidur</b> untuk istirahat &amp; lanjut ke Hari #${state.hari + 1}.</span>
        <button class="btn-sm primary" id="btnQuestGo">🌙 Tidur Sekarang →</button>
      `;
      el.classList.remove("hidden");
      $("btnQuestGo").onclick = () => world.walkToStation("kasir", true);
      return;
    }

    // Panduan langkah tutorial hanya tampil di Hari #1
    if (state.hari > 1 || questDismissed) {
      el.classList.add("hidden");
      return;
    }

    let badge = "";
    let text = "";
    let station = null;

    if (state.stok.length === 0 && state.etalase.length === 0 && !state.sore.log.length) {
      badge = "TUTORIAL 1/6";
      text = "Jalan ke kiri ke 🌅 <b>Pasar Subuh</b>, tekan <kbd>E</kbd>, lalu beli 1 barang.";
      station = "pasar_subuh";
    } else if (
      state.etalase.length === 0 &&
      state.stok.length > 0 &&
      !state.sore.log.length &&
      (state.ringkasanHari.biayaRestorasi || 0) === 0
    ) {
      badge = "TUTORIAL 2/6";
      text = "Bagus! Jalan ke kanan (sebelah Etalase) atau klik <b>3. Restorasi</b> di bawah menuju 🔧 <b>Meja Bengkel</b> untuk memperbaiki barang agar harganya naik!";
      station = "bengkel";
    } else if (state.etalase.length === 0 && state.stok.length > 0 && !state.sore.log.length) {
      badge = "TUTORIAL 3/6";
      text = "Mantap! Sekarang jalan ke 🏪 <b>Etalase Kamu</b> untuk memajang barang dan tentukan harga jualnya.";
      station = "etalase";
    } else if (state.etalase.length > 0 && !state.sore.log.length) {
      badge = "TUTORIAL 4/6";
      text = "Buka 🏪 <b>Etalase Kamu</b> lalu klik <b>📣 Panggil Pelanggan</b> (atau tunggu pembeli mampir sendiri)!";
      station = "etalase";
    } else if (state.sore.tawaranPending.length > 0) {
      badge = "TUTORIAL 5/6";
      text = `Ada <b>${state.sore.tawaranPending.length} tawaran</b> masuk! Buka 🏪 <b>Etalase Kamu</b> untuk menemui pembeli.`;
      station = "etalase";
    } else {
      badge = "TUTORIAL 6/6";
      text = "Tutorial selesai! Silakan lanjut berburu, restorasi, &amp; berjualan sampai jam tutup malam.";
      station = null;
    }

    el.innerHTML = `
      <span class="quest-badge">🎯 ${badge}</span>
      <span class="quest-text">${text}</span>
      ${station ? `<button class="btn-sm primary" id="btnQuestGo">Arahkan →</button>` : ""}
      <button class="btn-sm" id="btnQuestHide" title="Sembunyikan panduan">✕</button>
    `;
    el.classList.remove("hidden");

    if ($("btnQuestGo")) {
      $("btnQuestGo").onclick = () => world.walkToStation(station, true);
    }
    $("btnQuestHide").onclick = () => {
      questDismissed = true;
      el.classList.add("hidden");
    };
  }

  // --- Tutorial Awal Lengkap (7 Slide — mencakup semua fitur game) ---
  const TUTORIAL_SLIDES = [
    {
      title: "Selamat Datang & Tujuan Game",
      hero: () => `<div class="tut-portrait">${Art.npcPortrait("collector", "Pak Budi")}</div>
        <div>
          <p class="npc-speech" style="margin:0"><b>"Halo, Mas! Saya Pak Budi."</b><br>
          Kamu mewarisi lapak kecil beserta modal <b>${E.formatRp(D.CONFIG.UANG_AWAL)}</b> dan <b>utang ${E.formatRp(D.CONFIG.UTANG_AWAL)}</b>.</p>
        </div>`,
      body: `<ul class="tut-list">
          <li><b>Target Season 1:</b> Lunasi utang warisan sampai <b>Rp0</b> agar lapakmu bebas utang, lalu terus kumpulkan uang sebanyak-banyaknya!</li>
          <li><b>Tunggakan (${D.CONFIG.MAKS_GAGAL_CICILAN}×):</b> Kamu akan terkena sanksi penagih utang (denda/sita 1 barang &amp; reputasi turun), lalu tunggakan direset agar tetap bisa lanjut berjualan.</li>
          <li><i>Panduan misi aktif hanya muncul di <b>Hari #1</b>. Kamu bisa membuka buku panduan ini kapan saja lewat tombol <b>❓</b>.</i></li>
        </ul>`,
    },
    {
      title: "Mengenal Bar Atas (HUD) & Tombol",
      hero: () => `<div class="tut-icon-box">🕐</div>
        <div>
          <b>Semua status pentingmu ada di baris paling atas.</b>
          <div class="muted" style="margin-top:4px">Jam pasar tetap berjalan saat kamu membuka lapak/etalase (hanya jeda saat membaca tutorial).</div>
        </div>`,
      body: `<ul class="tut-list">
          <li><b>Jam Pasar (06:00–21:00 WIB):</b> Terus berjalan saat kamu berkeliling &amp; beraktivitas. Pukul <b>21:00</b> pasar &amp; etalase <b>otomatis tutup</b>!</li>
          <li><b>Uang &amp; Utang:</b> Cicil minimal <b>${E.formatRp(D.CONFIG.JUMLAH_CICILAN)}</b> di <b>Kasir &amp; Tidur</b> setiap <b>${D.CONFIG.INTERVAL_CICILAN} hari</b>. Jika lewat ${D.CONFIG.INTERVAL_CICILAN} hari belum mencicil, <b>utangmu bertambah +${E.formatRp(D.CONFIG.DENDA_UTANG || D.CONFIG.JUMLAH_CICILAN)}</b> (bunga/denda)!</li>
          <li><b>Energi ⚡:</b> Dipakai untuk berburu, inspeksi, dan restorasi. Terisi penuh lagi setelah tidur.</li>
          <li><b>Reputasi ⭐:</b> Semakin tinggi, semakin banyak pelanggan &amp; semakin percaya pada hargamu.</li>
          <li><b>Tombol Kanan Atas:</b> <b>❓</b> Panduan • <b>📈</b> Tren harga, event, skill &amp; catatan • <b>📚</b> Katalog 20 koleksi barang • <b>🔄</b> Reset dari Hari #1.</li>
        </ul>`,
    },
    {
      title: "Cara Bergerak, Mini-Map & Alur",
      hero: () => `<div class="tut-icon-box">🚶</div>
        <div>
          <b>Jalan pasar memanjang dari kiri ke kanan (7 lapak).</b>
          <div class="muted" style="margin-top:4px">Garis <b>mini-map</b> di tengah atas menunjukkan posisimu (titik oranye) dan semua lapak.</div>
        </div>`,
      body: `<ul class="tut-list">
          <li><b>Keyboard:</b> <kbd>A</kbd><kbd>D</kbd> / <kbd>◄</kbd><kbd>►</kbd> jalan kiri-kanan, <kbd>W</kbd><kbd>S</kbd> / <kbd>▲</kbd><kbd>▼</kbd> maju-mundur, <kbd>E</kbd>/<kbd>Spasi</kbd> buka lapak, <kbd>Esc</kbd> tutup jendela.</li>
          <li><b>Mouse / Sentuh:</b> Klik langsung di jalan atau papan lapak untuk jalan otomatis, atau gunakan <b>D-Pad</b> di pojok kanan bawah.</li>
          <li><b>Dock Alur 1–5 di Bawah:</b> Berisi urutan main (<i>1. Berburu → 5. Evaluasi</i>) beserta <b>📝 Catatan Alur</b>. Arahkan kursor untuk membaca tips, atau klik agar karaktermu jalan ke lapak terkait.</li>
        </ul>`,
    },
    {
      title: "4 Lokasi Berburu Barang",
      hero: () => `<div class="tut-icon-box">🧺</div>
        <div>
          <b>Tiap lapak penjual punya karakter &amp; peluang berbeda.</b>
          <div class="muted" style="margin-top:4px">Semua lapak berburu tutup saat pukul 21:00 WIB.</div>
        </div>`,
      body: `<ul class="tut-list">
          <li><b>🌅 Pasar Subuh (Lv.1 • Gratis, ⚡1):</b> Murah dan acak. Cocok untuk pemula, sesekali ada barang bagus.</li>
          <li><b>🏡 Garage Sale (Terbuka Lv.5 • Gratis, ⚡1):</b> Penjual awam soal harga — peluang untung besar, stok sedikit.</li>
          <li><b>🚚 Pengepul Darto (Terbuka Lv.${D.SUMBER.pengepul.minLevel} • Tiket ${E.formatRp(D.SUMBER.pengepul.biayaMasuk)}, ⚡1):</b> Peluang barang <b>Langka/Epik/Legendaris</b> tinggi, tapi penjual paham harga dan sulit ditawar.</li>
          <li><b>📦 Gudang Pailit (Terbuka Lv.${D.SUMBER.gudang_pailit.minLevel} • ${E.formatRp(D.SUMBER.gudang_pailit.hargaKotak)}, ⚡1):</b> <i>Kotak Misteri</i> berisi 3 barang tertutup (butuh 3 slot stok kosong). Isinya baru terlihat setelah dibeli!</li>
        </ul>`,
    },
    {
      title: "Inspeksi, 4 Alat, Tawar & Lore",
      hero: () => `<div class="tut-icon-box">🔍</div>
        <div>
          <b>Cek barang dulu sebelum menawar agar tidak tertipu!</b>
          <div class="muted" style="margin-top:4px">5 Rarity: Umum → Tidak Umum → Langka → Epik → Legendaris.</div>
        </div>`,
      body: `<ul class="tut-list">
          <li><b>🔍 Kaca Pembesar:</b> Cap pabrik, retak halus, ukiran, surat lama, &amp; <b>Patina Asli</b>.</li>
          <li><b>🔦 Lampu UV:</b> Cek <b>ASLI atau REPLIKA!</b> (replika nilainya sangat kecil!), bekas tambalan, tanda tangan, &amp; stiker RRI.</li>
          <li><b>🧲 Magnet:</b> Jenis logam murni, komponen orisinal, &amp; rol film.</li>
          <li><b>📖 Katalog Antik:</b> Cetakan tahun awal &amp; edisi terbatas.</li>
          <li><b>Tawar &amp; Lore:</b> Tawar sebelum <b>Kesabaran</b> habis. Pakai <i>Pura-pura Pergi</i> (1×) untuk turunkan harga, atau <i>Beri Tahu Nilai Asli</i> (+Reputasi). Barang tertentu punya <b>📜 Temuan Sejarah (Lore)</b> dengan pilihan hadiah uang/reputasi!</li>
        </ul>`,
    },
    {
      title: "Meja Bengkel & Etalase Kamu",
      hero: () => `<div class="tut-icon-box">🏪</div>
        <div>
          <b>Kelola barangmu di area tengah–kanan pasar.</b>
          <div class="muted" style="margin-top:4px">Kamu bisa memanggil pelanggan berkali-kali sebelum jam 21:00!</div>
        </div>`,
      body: `<ul class="tut-list">
          <li><b>Cara ke 🔧 Meja Bengkel:</b> Lokasinya ada di <b>sebelah kanan Etalase Kamu</b>. Kamu bisa berjalan ke kanan sampai papan <b>🔧 Meja Bengkel</b> lalu tekan <kbd>E</kbd>, <b>klik langsung papan Meja Bengkel</b>, atau klik tombol <b>3. Restorasi</b> di dock bawah untuk jalan otomatis ke sana!</li>
          <li><b>Cara Perbaiki di Bengkel:</b> Pilih aksi (<i>Bersihkan, Poles, Perbaiki, Repaint</i>) lalu tekan <b>Hentikan! (Spasi)</b> tepat di <b>zona hijau (Target Sempurna)</b> agar kualitas barang naik (<i>Rusak → Menengah → Bagus</i>) dan harga jualnya ikut naik! <b>Hati-hati:</b> <i>Poles</i> &amp; <i>Repaint</i> menghapus <b>Patina Asli</b>.</li>
          <li><b>🏪 Etalase Kamu:</b> Pajang barang dari stok dan tentukan harga jual. Pembeli bisa datang acak sendiri, atau klik <b>📣 Panggil Pelanggan</b> (gratis energi &amp; tidak menambah jam; spam 3× berturut-turut = jeda 10 detik).</li>
          <li><b>Tawaran &amp; Negosiasi:</b> Pembeli akan <b>bertanya</b> atau <b>menawar</b> dulu. Kamu bisa <i>Lepas</i>, <i>Promosikan Keunggulan (+Rep)</i>, <i>Harga Pas</i>, <i>Bungkus Rapi (Rp2.000, +/- Sabar)</i>, atau masukkan harga tawar balik sendiri!</li>
        </ul>`,
    },
    {
      title: "Kasir & Tidur, Upgrade & Tutup Malam",
      hero: () => `<div class="tut-icon-box">📒</div>
        <div>
          <b>Di ujung paling kanan ada 📒 Kasir &amp; Tidur.</b>
          <div class="muted" style="margin-top:4px">Selalu tetap buka meski sudah malam agar kamu bisa istirahat.</div>
        </div>`,
      body: `<ul class="tut-list">
          <li><b>Laporan &amp; Cicil Utang:</b> Lihat pemasukan/pengeluaran harian dan cicil utang kapan saja tanpa menunggu hari ke-7.</li>
          <li><b>5 Upgrade:</b> <i>Kopi &amp; Istirahat</i> (+Energi), <i>Rak Etalase</i> (+Slot pajangan), <i>Gudang Mini</i> (+Kapasitas stok), <i>Lensa Presisi</i> (+Peluang inspeksi), dan <i>Meja Bengkel</i> (-Risiko gagal).</li>
          <li><b>🌙 Tidur &amp; Lanjut Hari:</b> Saat jam <b>21:00 WIB</b> (atau saat energimu habis), klik Tidur untuk mengisi penuh energi, memperbarui tren &amp; cuaca, dan mulai besok pukul <b>06:00 WIB</b>!</li>
        </ul>`,
    },
  ];

  function openTutorialOverlay(step = 0) {
    const idx = Math.max(0, Math.min(TUTORIAL_SLIDES.length - 1, step));
    const s = TUTORIAL_SLIDES[idx];
    const isLast = idx === TUTORIAL_SLIDES.length - 1;
    const dots = TUTORIAL_SLIDES.map((_, i) => `<span class="tut-dot ${i === idx ? "active" : ""}"></span>`).join("");

    showOverlay(`
      <div class="comic-card tut-card">
        <div class="comic-head centered">
          <span class="sub-title">PANDUAN PEMULA (${idx + 1}/${TUTORIAL_SLIDES.length})</span>
          <h2>${s.title}</h2>
          <button class="close-x" id="btnTutSkipX" title="Lewati">✕</button>
        </div>
        <div class="comic-body">
          <div class="tut-hero">${s.hero()}</div>
          ${s.body}
          <div class="tut-footer">
            <button class="btn-sm" id="btnTutPrev" ${idx === 0 ? "disabled" : ""}>← Sebelumnya</button>
            <div class="tut-dots">${dots}</div>
            <button class="btn-sm primary" id="btnTutNext">${isLast ? "Mulai Main! 🚀" : "Lanjut →"}</button>
          </div>
        </div>
      </div>`, "tutorial");

    const finish = () => {
      if (DB?.isAuthenticated()) {
        DB.markTutorialDone();
      } else {
        guestTutorialDone = true;
      }
      closeOverlay();
      showToast("Ikuti kotak 🎯 Langkah di atas untuk memulai!");
    };

    $("btnTutSkipX").onclick = finish;
    $("btnTutPrev").onclick = () => openTutorialOverlay(idx - 1);
    $("btnTutNext").onclick = () => (isLast ? finish() : openTutorialOverlay(idx + 1));
  }

  let isScanning = false;
  let bengkelItemUid = null;
  let bengkelAksiId = "perbaiki";
  let repairAnim = {
    rafId: null,
    running: false,
    pos: 50,
    dir: 1,
    lastTs: 0,
    lastResult: null, // { badgeText, kualitas }
  };

  function stopRepairLoop() {
    if (repairAnim.rafId) {
      cancelAnimationFrame(repairAnim.rafId);
      repairAnim.rafId = null;
    }
    repairAnim.running = false;
  }

  const TOOL_GUIDE = {
    kaca_pembesar: {
      judul: "🔍 Kaca Pembesar",
      ket: "Melihat permukaan: <b>Cap Pabrik, Segel Utuh, Retak Halus, Ukiran, Surat/Naskah Lama, &amp; Patina Asli</b>. Cocok untuk semua barang!",
      scanTxt: "Memeriksa detail permukaan...",
    },
    lampu_uv: {
      judul: "🔦 Lampu UV (Wajib!)",
      ket: "Mengecek <b>ASLI atau REPLIKA!</b> (replika cuma bernilai 5%!), plus <b>Tambalan Lama, Tanda Tangan, &amp; Stiker RRI</b>.",
      scanTxt: "Menyorot dengan sinar UV...",
    },
    magnet: {
      judul: "🧲 Magnet Uji",
      ket: "Mengecek isi dalam: <b>Logam Murni, Komponen Orisinal, &amp; Rol Film</b>. Cocok untuk radio, kamera, jam, &amp; logam.",
      scanTxt: "Menguji medan magnet...",
    },
    buku_katalog: {
      judul: "📖 Katalog Antik",
      ket: "Mencocokkan arsip sejarah: <b>Cetakan Tahun Awal &amp; Edisi Terbatas</b>. Cocok untuk barang Langka / Epik / Legendaris!",
      scanTxt: "Mencocokkan arsip katalog...",
    },
  };

  function playInspectAnimation(toolId, onDone) {
    const vp = $("inspectViewport");
    if (!vp) return onDone();
    isScanning = true;
    const g = TOOL_GUIDE[toolId] || TOOL_GUIDE.kaca_pembesar;

    vp.classList.add("scanning");
    if (toolId === "kaca_pembesar") vp.classList.add("scanning-kaca");
    if (toolId === "magnet") vp.classList.add("scanning-magnet");

    let inner = "";
    if (toolId === "kaca_pembesar") inner = `<div class="anim-kaca"></div>`;
    else if (toolId === "lampu_uv") inner = `<div class="anim-uv-bg"></div><div class="anim-uv-beam"></div>`;
    else if (toolId === "magnet") inner = `<div class="anim-magnet-ring"></div><div class="anim-magnet-ring r2"></div><div class="anim-magnet-ico">🧲</div>`;
    else inner = `<div class="anim-kat-line"></div><div class="anim-kat-book">📖</div>`;

    const layer = document.createElement("div");
    layer.className = "scan-layer";
    layer.innerHTML = `${inner}<span class="scan-status">${g.scanTxt}</span>`;
    vp.appendChild(layer);

    setTimeout(() => {
      isScanning = false;
      onDone();
    }, 880);
  }

  function wireInspectControls(item, { onRerender, onLore }) {
    const vp = $("inspectViewport");
    const fx = $("lensFx");
    const guideEl = $("toolGuide");
    const useBtn = $("btnUseTool");

    const setGuide = (id) => {
      const g = TOOL_GUIDE[id];
      if (g && guideEl) guideEl.innerHTML = `<b>${g.judul}:</b> ${g.ket}`;
    };

    const runWithAnim = () => {
      if (isScanning) return;
      const alat = D.ALAT[activeTool];
      if (!alat) return;
      if (item.alatSudahDipakai.includes(activeTool)) {
        showToast(`${alat.nama} sudah dipakai pada barang ini.`);
        return;
      }
      if (state.energi < alat.biayaEnergi) {
        showToast("Energi tidak cukup untuk inspeksi!");
        return;
      }
      if (useBtn) useBtn.disabled = true;
      playInspectAnimation(activeTool, () => {
        const res = E.inspeksi(state, item, activeTool);
        lastInspectMsg = res.pesan;
        showToast(res.pesan);
        E.saveGame(state);
        render();
        if (res.lore && onLore) onLore(res.lore);
        else onRerender();
      });
    };

    if (vp && fx) {
      vp.addEventListener("pointermove", (e) => {
        if (isScanning) return;
        const r = vp.getBoundingClientRect();
        fx.style.left = `${e.clientX - r.left}px`;
        fx.style.top = `${e.clientY - r.top}px`;
        fx.classList.add("active");
      });
      vp.addEventListener("pointerleave", () => fx.classList.remove("active"));
      vp.addEventListener("click", runWithAnim);
    }

    if (useBtn) useBtn.onclick = runWithAnim;

    $("overlay").querySelectorAll("[data-select-tool]").forEach((b) => {
      const id = b.dataset.selectTool;
      b.onmouseenter = () => setGuide(id);
      b.onmouseleave = () => setGuide(activeTool);
      b.onclick = () => {
        if (isScanning) return;
        if (activeTool === id) {
          runWithAnim();
        } else {
          activeTool = id;
          onRerender();
        }
      };
    });
  }

  // --- Bangun HTML Kartu Inspeksi Tengah (persis referensi!) ---
  function buildInspectCardHtml(item, { showClose = true, interactive = true } = {}) {
    const t = D.TEMPLATE_MAP[item.templateId];
    const r = D.RARITY[t.rarity] || D.RARITY.umum;
    const est = E.estimasiNilai(item, state);
    const keaslianTxt = item.keaslianTerungkap
      ? item.keaslian === "asli"
        ? "Keaslian: <b>ASLI</b>"
        : `Keaslian: <b style="color:var(--danger)">REPLIKA!</b>`
      : "Keaslian: Belum dicek";

    let foundHtml = "";
    if (lastInspectMsg) {
      foundHtml = `<div class="found-line">🔍 ${esc(lastInspectMsg)}</div>`;
    } else if (item.atributTerungkap.length) {
      const names = item.atributTerungkap.map((a) => D.ATRIBUT[a]?.nama || a).join(", ");
      foundHtml = `<div class="found-line">🔍 Ditemukan: ${esc(names)}</div>`;
    } else {
      foundHtml = `<div class="muted">Pilih alat di bawah, lalu klik gambar barang untuk memeriksa.</div>`;
    }

    const toolDone = item.alatSudahDipakai.includes(activeTool);
    const toolsHtml = Object.entries(D.ALAT)
      .map(([id, a]) => {
        const done = item.alatSudahDipakai.includes(id);
        const sel = activeTool === id;
        const shortName = a.nama === "Buku Katalog" ? "Katalog Antik" : a.nama === "Magnet Uji" ? "Magnet" : a.nama;
        return `
        <button class="tool-btn ${sel ? "selected" : ""} ${done ? "done" : ""}" data-select-tool="${id}" title="${esc(a.ket)}">
          <div class="tool-box">${Art.TOOL_SVG[id] || a.ikon}</div>
          <span class="tool-label">${esc(shortName)}<br><span class="muted">${done ? "(Selesai)" : sel ? "(Aktif)" : `⚡${a.biayaEnergi}`}</span></span>
        </button>`;
      })
      .join("");

    return `
      <div class="comic-card inspect-card">
        <div class="comic-head centered">
          <span class="sub-title">INSPEKSI BARANG:</span>
          <h2>${esc(t.nama)} (${t.era}) [${esc(r.nama.toUpperCase())}]</h2>
          ${showClose ? `<button class="close-x" id="btnCloseOverlay" title="Tutup">✕</button>` : ""}
        </div>
        <div class="comic-body">
          <div class="inspect-viewport" id="inspectViewport" style="${interactive ? "" : "cursor:default"}" title="${interactive ? "Klik untuk memeriksa dengan alat aktif" : ""}">
            ${Art.itemIllustration(t, item.kondisi)}
            ${interactive ? `<div class="lens-fx mode-${activeTool}" id="lensFx"></div>` : ""}
            ${interactive ? `<span class="inspect-tap-hint">${toolDone ? "Alat ini sudah dipakai" : `Klik untuk cek (${D.ALAT[activeTool].nama})`}</span>` : ""}
          </div>
          <div class="inspect-meta">
            <div>Kondisi: <b>${item.kondisi}%</b> (${kondisiLabel(item.kondisi)}) &nbsp;|&nbsp; ${keaslianTxt}</div>
            ${foundHtml}
            <div class="est-line">Estimasi Nilai: ${E.formatRp(est.min)} — ${E.formatRp(est.maks)}</div>
          </div>
          ${interactive ? `<div class="tool-grid">${toolsHtml}</div>` : ""}
          ${interactive ? `<div class="tool-guide" id="toolGuide"><b>${(TOOL_GUIDE[activeTool] || TOOL_GUIDE.kaca_pembesar).judul}:</b> ${(TOOL_GUIDE[activeTool] || TOOL_GUIDE.kaca_pembesar).ket}</div>` : ""}
          ${interactive ? `<button class="use-tool-btn" id="btnUseTool" ${toolDone ? "disabled" : ""}>${toolDone ? `✓ ${D.ALAT[activeTool].nama} Sudah Dipakai` : `${D.ALAT[activeTool].ikon} Gunakan ${D.ALAT[activeTool].nama} (⚡${D.ALAT[activeTool].biayaEnergi})`}</button>` : ""}
        </div>
      </div>`;
  }

  // --- 1. Sumber Berburu (UI Toko Berilustrasi: Pasar Subuh, Garage Sale, Gudang Pailit, Pengepul) ---
  function openSumberOverlay(sumberId) {
    const s = D.SUMBER[sumberId];
    if (!s) return;
    activeSumberId = sumberId;

    if (!E.isSumberTerbuka(state, sumberId)) {
      const minLv = s.minLevel || 1;
      const curLv = Math.floor(Number(state.level) || 1);
      const curXp = Math.floor(Number(state.xp) || 0);
      const xpNeed = E.xpUntukLevel(curLv);
      showOverlay(`
        <div class="comic-card card-md shop-modal" style="width:min(540px,94vw)">
          <div class="shop-head">
            <h2 class="shop-title">🔒 ${esc(s.nama)}</h2>
            <button class="shop-close-btn" id="btnCloseOverlay">✕ Tutup</button>
          </div>
          <div class="shop-body">
            <div class="shop-intro-box">
              <div class="shop-intro-ico">🔒</div>
              <p class="mystery-desc">Lokasi <b>${esc(s.nama)}</b> baru terbuka saat mencapai <b>Level ${minLv}</b>!</p>
              <div class="mystery-pills" style="max-width:460px">
                <div class="mystery-pill">⭐ Level Kamu: <b>Lv.${curLv}</b></div>
                <div class="mystery-pill">🎯 Syarat: <b>Level ${minLv}</b></div>
                <div class="mystery-pill">✨ XP: <b>${curXp}/${xpNeed}</b></div>
              </div>
              <p class="muted" style="margin:2px 0 6px;font-size:0.84rem">Terus jual barang di <b>Etalase Kamu</b> untuk menambah XP dan menaikkan Level!</p>
              <button class="shop-cta-gold mystery-cta" id="btnLockedClose" style="max-width:340px">🏪 Mengerti, Kembali ke Pasar</button>
            </div>
          </div>
        </div>`, "sumber");
      $("btnCloseOverlay").onclick = closeOverlay;
      $("btnLockedClose").onclick = closeOverlay;
      return;
    }

    if (E.isTutupMalam(state)) {
      showOverlay(`
        <div class="comic-card card-md shop-modal">
          <div class="shop-head">
            <h2 class="shop-title">${s.ikon} ${esc(s.nama)} — TUTUP</h2>
            <button class="shop-close-btn" id="btnCloseOverlay">✕ Tutup</button>
          </div>
          <div class="shop-body">
            <div class="alert danger">🌙 Sudah pukul <b>${E.formatJam(state.waktuMenit)} WIB</b>. Lapak penjual sudah tutup untuk malam ini!</div>
            <p class="muted" style="margin:10px 0 14px">Pergi ke <b>📒 Kasir &amp; Tidur</b> di ujung kanan untuk evaluasi malam dan mulai besok pukul 06:00 WIB.</p>
            <button class="shop-cta-gold mystery-cta" id="btnKeKasir">📒 Jalan ke Kasir &amp; Tidur</button>
          </div>
        </div>`);
      $("btnCloseOverlay").onclick = closeOverlay;
      $("btnKeKasir").onclick = () => {
        closeOverlay();
        world.walkToStation("kasir", true);
      };
      return;
    }

    const curLv = Math.max(1, Math.floor(Number(state.level) || 1));
    const dropTierTxt = curLv >= 16 ? "🔥 Epik – Legendaris (Lv.16–25+)" : "📦 Umum – Langka (Lv.1–15)";

    if (s.isMysteryBox) {
      const slotKosong = Math.max(0, E.kapStok(state) - state.stok.length);
      showOverlay(`
        <div class="comic-card card-md shop-modal" style="width:min(680px,95vw)">
          <div class="shop-head">
            <h2 class="shop-title">${s.ikon} ${esc(s.nama)}</h2>
            <button class="shop-close-btn" id="btnCloseOverlay">✕ Tutup</button>
          </div>
          <div class="shop-body">
            <div class="mystery-stage">
              ${Art.MYSTERY_BOX_SVG}
              <p class="mystery-desc">${esc(s.ket)}</p>
              <div class="mystery-pills">
                <div class="mystery-pill">💰 Harga: <b>${E.formatRp(s.hargaKotak)}</b></div>
                <div class="mystery-pill">Energi: <b>⚡ ${s.biayaEnergi}</b></div>
                <div class="mystery-pill">Kelas: <b>${dropTierTxt}</b></div>
                <div class="mystery-pill">Slot: <b>📦 ${s.jumlahBarang} Kosong</b> <span class="muted">(sisa ${slotKosong})</span></div>
              </div>
              <button class="shop-cta-gold mystery-cta" id="btnBeliKotak">📦 Beli &amp; Buka Kotak Misteri</button>
            </div>
          </div>
        </div>`, "sumber");
      $("btnCloseOverlay").onclick = closeOverlay;
      $("btnBeliKotak").onclick = () => {
        const res = E.bukaSumber(state, sumberId);
        showToast(res.pesan);
        E.saveGame(state);
        render();
        if (res.ok) {
          const isiHtml = (res.isi || [])
            .map((nama) => {
              const tpl = D.TEMPLATES.find((x) => x.nama === nama);
              const thumb = tpl ? Art.itemTransparentSvg(tpl) : `<span>📦</span>`;
              return `<div class="mystery-open-item"><div class="mystery-open-thumb">${thumb}</div><span>${esc(nama)}</span></div>`;
            })
            .join("");
          showOverlay(`
            <div class="comic-card card-md shop-modal">
              <div class="shop-head">
                <h2 class="shop-title">🎉 Kotak Misteri Terbuka!</h2>
                <button class="shop-close-btn" id="btnCloseOverlay">✕ Tutup</button>
              </div>
              <div class="shop-body">
                <p style="margin:0 0 12px;font-weight:700;color:#4b321a">3 barang ini sudah masuk ke stok gudangmu (cek &amp; perbaiki di <b>Meja Bengkel</b>):</p>
                <div class="mystery-open-list">${isiHtml}</div>
                <button class="shop-cta-gold mystery-cta" id="btnGoBengkelFromBox" style="margin-top:14px">🛠️ Buka Meja Bengkel</button>
              </div>
            </div>`);
          $("btnCloseOverlay").onclick = closeOverlay;
          $("btnGoBengkelFromBox").onclick = () => openBengkelOverlay();
        }
      };
      return;
    }

    const aktif = state.pasar.sumberAktif === sumberId && state.pasar.daftarTemuan.length > 0;
    const biayaTxt = s.biayaMasuk > 0 ? `${formatShortRp(s.biayaMasuk)} • ` : "";
    const sellerIco = sumberId === "garage_sale" ? "👩‍🌾" : sumberId === "pengepul" ? "🧔" : "🧑‍🌾";

    const body = aktif
      ? `
        <div class="shop-toolbar">
          <div class="shop-seller-lbl"><span>${sellerIco}</span> Penjual: <b>${esc(s.penjual.nama)}</b></div>
          <button class="shop-refresh-btn" id="btnCariBaru">🔄 Cari Stok Baru (${biayaTxt}⚡ ${s.biayaEnergi})</button>
        </div>
        <div class="shop-item-grid">
          ${state.pasar.daftarTemuan
            .map((item) => {
              const t = D.TEMPLATE_MAP[item.templateId];
              const est = E.estimasiNilai(item, state);
              return `
              <div class="shop-item-card ${item.terjualAtauPergi ? "disabled" : ""}">
                <div class="shop-item-top">
                  <div class="shop-item-art">${Art.itemTransparentSvg(t, "bench-item-svg", item.kondisi)}</div>
                  <div class="shop-item-info">
                    <div class="shop-item-head">
                      <div class="shop-item-name">${esc(t.nama)}</div>
                      ${rarityBadge(t.rarity)}
                    </div>
                    <div class="shop-item-meta">${esc(D.KATEGORI[t.kategori].nama)} • ${t.era} ${kondisiBadge(item.kondisi)}</div>
                    <div class="shop-item-meta">Kondisi ${item.kondisi}% • Est: ${E.formatRp(est.min)}–${E.formatRp(est.maks)}</div>
                  </div>
                </div>
                <button class="shop-cta-gold" data-pick-item="${item.uid}" ${item.terjualAtauPergi ? "disabled" : ""}>
                  ${item.terjualAtauPergi ? "✓ Selesai" : "🔍 Periksa & Tawar"}
                </button>
              </div>`;
            })
            .join("")}
        </div>`
      : `
        <div class="shop-intro-box">
          <div class="shop-intro-ico">${s.ikon}</div>
          <p class="mystery-desc">${esc(s.ket)}</p>
          <div class="mystery-pills" style="max-width:560px">
            <div class="mystery-pill">${sellerIco} Penjual: <b>${esc(s.penjual.nama)}</b></div>
            <div class="mystery-pill">📦 Stok: <b>${s.jumlahBarang} Barang</b></div>
            <div class="mystery-pill">Kelas: <b>${dropTierTxt}</b></div>
            <div class="mystery-pill">Biaya: <b>${biayaTxt}⚡ ${s.biayaEnergi}</b></div>
          </div>
          <button class="shop-cta-gold mystery-cta" id="btnMulaiCari" style="max-width:460px">🔍 Lihat Barang (${biayaTxt}⚡ ${s.biayaEnergi})</button>
        </div>`;

    showOverlay(`
      <div class="comic-card card-wide shop-modal">
        <div class="shop-head">
          <h2 class="shop-title">${s.ikon} ${esc(s.nama)}</h2>
          <button class="shop-close-btn" id="btnCloseOverlay">✕ Tutup</button>
        </div>
        <div class="shop-body">${body}</div>
      </div>`, "sumber");

    $("btnCloseOverlay").onclick = closeOverlay;
    const doCari = () => {
      const res = E.bukaSumber(state, sumberId);
      showToast(res.pesan);
      E.saveGame(state);
      render();
      if (res.ok) openSumberOverlay(sumberId);
    };
    if ($("btnMulaiCari")) $("btnMulaiCari").onclick = doCari;
    if ($("btnCariBaru")) $("btnCariBaru").onclick = doCari;
    $("overlay").querySelectorAll("[data-pick-item]").forEach((b) => {
      b.onclick = () => {
        const item = state.pasar.daftarTemuan.find((i) => i.uid === b.dataset.pickItem);
        if (item) {
          lastInspectMsg = "";
          lastNpcSpeech = "";
          openHuntDualOverlay(item, sumberId);
        }
      };
    });
  }

  // Dual-Panel Inspeksi + Tawar-Menawar (Beli) — PERSIS REFERENSI!
  function openHuntDualOverlay(item, sumberId) {
    if (!activeSesiTawar || activeSesiTawar.itemUid !== item.uid) {
      activeSesiTawar = E.mulaiTawar(state, item, sumberId);
    }
    const sesi = activeSesiTawar;
    const npcStyle = npcStyleForSumber(sumberId);
    const sabarPct = Math.round((sesi.kesabaran / sesi.kesabaranMaks) * 100);
    const moodInfo = sesi.status === "deal"
      ? { ico: "😄", label: "Deal! Puas", cls: "mood-ok" }
      : sesi.status === "pergi"
      ? { ico: "😡", label: "Kesal & Pergi", cls: "mood-angry" }
      : sabarPct >= 75
      ? { ico: "😊", label: "Ramah & Terbuka", cls: "mood-ok" }
      : sabarPct >= 50
      ? { ico: "🙂", label: "Mulai Pertimbangkan", cls: "mood-warm" }
      : sabarPct >= 25
      ? { ico: "😐", label: "Agak Ragu", cls: "mood-mid" }
      : { ico: "😠", label: "Hampir Marah!", cls: "mood-angry" };
    const tawarHalus = E.roundRp(sesi.hargaSekarang * 0.85);
    const tawarNgegas = E.roundRp(sesi.hargaSekarang * 0.65);

    const speech = lastNpcSpeech || `Silakan dilihat-lihat, Mas. Barang ini saya buka di <b>${E.formatRp(sesi.hargaSekarang)}</b>. Mau ditawar?`;

    let choicesHtml = "";
    if (sesi.status === "deal") {
      choicesHtml = `
        <button class="choice-btn primary" id="btnBeliPas">[${E.formatRp(sesi.hargaSekarang)}] Bayar & Ambil</button>
        <button class="choice-btn" id="btnKembaliLapak">[Kembali ke Lapak]</button>`;
    } else if (sesi.status === "pergi") {
      choicesHtml = `<button class="choice-btn" id="btnKembaliLapak">[Kembali ke Lapak]</button>`;
    } else {
      choicesHtml = `
        <button class="choice-btn" id="btnTawarHalus">[${E.formatRp(tawarHalus)}] Tawar Halus</button>
        <button class="choice-btn" id="btnTawarNgegas">[${E.formatRp(tawarNgegas)}] Tawar Rendah</button>
        <button class="choice-btn primary" id="btnBeliPas">[${E.formatRp(sesi.hargaSekarang)}] Beli Pas</button>
        <button class="choice-btn" id="btnJujur" ${sesi.sudahJujur ? "disabled" : ""}>[Beri Tahu Nilai Asli (+Reputasi)]</button>
        <button class="choice-btn" id="btnPuraPura" ${sesi.sudahPuraPura ? "disabled" : ""}>[Pura-pura Pergi]</button>
        <div class="custom-offer">
          <input type="number" id="inputTawar" value="${tawarHalus}" step="1000" min="1000" aria-label="Nominal tawaran" />
          <button class="btn-sm primary" id="btnKirimCustom">Tawar</button>
        </div>`;
    }

    showOverlay(`
      <div class="dual-layout">
        ${buildInspectCardHtml(item)}
        <div class="npc-panel">
          <div class="npc-portrait-wrap">
            ${Art.npcPortrait(npcStyle, sesi.penjual.nama)}
            <span class="npc-mood-float ${moodInfo.cls}" title="Suasana hati penjual">${moodInfo.ico}</span>
          </div>
          <div class="npc-nameplate">${esc(sesi.penjual.nama)}</div>
          <div class="npc-box">
            <div class="npc-mood-pill ${moodInfo.cls}">${moodInfo.ico} Suasana hati: <b>${moodInfo.label}</b></div>
            <p class="npc-speech">${speech}</p>
            <div class="muted" style="margin-bottom:6px">Kesabaran: <b>${sabarPct}%</b></div>
            <div class="bar-wrap" style="margin-bottom:12px"><div class="bar-fill ${sabarPct < 35 ? "low" : sabarPct < 65 ? "mid" : ""}" style="width:${sabarPct}%"></div></div>
            <div class="choice-stack">${choicesHtml}</div>
          </div>
        </div>
      </div>`);

    $("btnCloseOverlay").onclick = () => {
      activeSesiTawar = null;
      openSumberOverlay(sumberId);
    };

    wireInspectControls(item, {
      onRerender: () => openHuntDualOverlay(item, sumberId),
    });

    const kirimTawar = (val) => {
      const res = E.tawar(state, sesi, val);
      lastNpcSpeech = esc(res.pesan);
      showToast(res.pesan);
      if (res.status === "pergi") item.terjualAtauPergi = true;
      E.saveGame(state);
      render();
      openHuntDualOverlay(item, sumberId);
    };

    if ($("btnTawarHalus")) $("btnTawarHalus").onclick = () => kirimTawar(tawarHalus);
    if ($("btnTawarNgegas")) $("btnTawarNgegas").onclick = () => kirimTawar(tawarNgegas);
    if ($("btnKirimCustom")) $("btnKirimCustom").onclick = () => kirimTawar($("inputTawar").value);
    if ($("btnBeliPas")) {
      $("btnBeliPas").onclick = () => {
        const res = E.selesaikanBeli(state, item, sesi.hargaSekarang, sumberId);
        showToast(res.pesan);
        E.saveGame(state, E.getActiveSlot(), { immediate: Boolean(res.ok) });
        render();
        if (res.ok) {
          activeSesiTawar = null;
          if (res.lore) openLoreOverlay(res.lore.lore, res.lore.itemUid);
          else openSumberOverlay(sumberId);
        }
      };
    }
    if ($("btnJujur")) {
      $("btnJujur").onclick = () => {
        const res = E.beriTahuNilaiAsli(state, sesi, item);
        lastNpcSpeech = esc(res.pesan);
        showToast(res.pesan);
        render();
        openHuntDualOverlay(item, sumberId);
      };
    }
    if ($("btnPuraPura")) {
      $("btnPuraPura").onclick = () => {
        const res = E.puraPuraPergi(state, sesi);
        lastNpcSpeech = esc(res.pesan);
        showToast(res.pesan);
        if (res.status === "pergi") item.terjualAtauPergi = true;
        render();
        openHuntDualOverlay(item, sumberId);
      };
    }
    if ($("btnKembaliLapak")) {
      $("btnKembaliLapak").onclick = () => {
        activeSesiTawar = null;
        openSumberOverlay(sumberId);
      };
    }
  }

  // --- 2. Bengkel 3 Kolom (Detail + Timing Bar + Animasi Proses Kerja) ---
  const WORKBENCH_BG_SVG = `<svg viewBox="0 0 260 200" preserveAspectRatio="xMidYMid slice" class="proses-bg-svg" aria-hidden="true">
    <!-- Dinding Kayu Belakang -->
    <rect width="260" height="86" fill="#6f4a2b"/>
    <line x1="0" y1="28" x2="260" y2="28" stroke="#472d18" stroke-width="1.5"/>
    <line x1="0" y1="58" x2="260" y2="58" stroke="#472d18" stroke-width="1.5"/>
    <!-- Rak Pahat/Obeng di Kiri Atas -->
    <g stroke="#2b1a0e" stroke-width="1.8">
      <rect x="8" y="14" width="66" height="10" rx="2" fill="#9c6c41"/>
      <rect x="18" y="4" width="7" height="12" rx="2" fill="#b45309"/>
      <rect x="20" y="24" width="3" height="22" fill="#cbd5e1"/>
      <rect x="42" y="4" width="7" height="12" rx="2" fill="#8b5a2b"/>
      <rect x="44" y="24" width="3.5" height="20" fill="#cbd5e1"/>
    </g>
    <!-- Permukaan Meja Kayu Miring Perspektif -->
    <polygon points="0,72 260,36 260,200 0,200" fill="#b88452" stroke="#2b1a0e" stroke-width="2"/>
    <polygon points="0,174 260,126 260,200 0,200" fill="#8e5e33" stroke="#2b1a0e" stroke-width="1.8"/>
    <!-- Garis Papan Meja -->
    <line x1="0" y1="104" x2="260" y2="64" stroke="#7d522b" stroke-width="1.4" opacity="0.65"/>
    <line x1="0" y1="138" x2="260" y2="95" stroke="#7d522b" stroke-width="1.4" opacity="0.65"/>
    <!-- Penjepit Lampu Meja di Kanan Atas & Sorot Cahaya Hangat -->
    <polygon points="222,22 62,92 198,176 254,40" fill="rgba(255, 232, 158, 0.2)"/>
    <g stroke="#2b1a0e" stroke-width="1.8">
      <rect x="218" y="28" width="24" height="9" rx="2" fill="#7c8791"/>
      <line x1="230" y1="0" x2="226" y2="30" stroke="#4b5563" stroke-width="4"/>
      <line x1="238" y1="0" x2="234" y2="30" stroke="#9ca3af" stroke-width="2.5"/>
    </g>
    <!-- Kain Gulung & Baut Kecil di Pojok Kiri Bawah -->
    <g stroke="#2b1a0e" stroke-width="1.6">
      <path d="M12 152 L38 140 L56 154 L30 167 Z" fill="#dfd3bc"/>
      <ellipse cx="52" cy="158" rx="6" ry="4" fill="#c9baa0"/>
      <rect x="58" y="168" width="7" height="3" rx="1" fill="#cbd5e1" transform="rotate(-18 58 168)"/>
      <rect x="69" y="162" width="7" height="3" rx="1" fill="#cbd5e1" transform="rotate(24 69 162)"/>
    </g>
  </svg>`;

  const PROSES_HEAD_ICON = `<svg viewBox="0 0 36 36" class="proses-head-ico" aria-hidden="true">
    <path d="M8 15 A11 11 0 0 1 27 11" fill="none" stroke="#8a5a32" stroke-width="2.6" stroke-linecap="round"/>
    <polygon points="28,7 30,14 23,13" fill="#8a5a32"/>
    <path d="M28 21 A11 11 0 0 1 9 25" fill="none" stroke="#8a5a32" stroke-width="2.6" stroke-linecap="round"/>
    <polygon points="8,29 6,22 13,23" fill="#8a5a32"/>
    <path d="M14 22 L22 14" stroke="#3b2c1e" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="22.5" cy="13.5" r="2.5" fill="#f5ebd6" stroke="#3b2c1e" stroke-width="1.8"/>
  </svg>`;

  const PUFF_LEFT_SVG = `<svg viewBox="0 0 56 30" class="proses-puff-svg __CLS__" aria-hidden="true">
    <path d="M14 23 C8 23 6 16 12 14 C13 8 22 6 26 11 C31 8 38 12 36 18 C40 19 39 24 34 24 Z" fill="#efe4cc" stroke="#7c6850" stroke-width="1.6"/>
    <path d="M36 18 L48 16 M38 22 L46 22" stroke="#9c8669" stroke-width="1.5" stroke-linecap="round"/>
    <circle cx="8" cy="10" r="1.5" fill="#c99c4e"/>
  </svg>`;

  const PUFF_RIGHT_SVG = `<svg viewBox="0 0 56 30" class="proses-puff-svg __CLS__" aria-hidden="true">
    <path d="M22 24 C17 24 16 19 20 18 C18 12 25 8 30 11 C34 6 43 8 44 14 C50 16 48 23 42 23 Z" fill="#efe4cc" stroke="#7c6850" stroke-width="1.6"/>
    <path d="M20 18 L8 16 M18 22 L10 22" stroke="#9c8669" stroke-width="1.5" stroke-linecap="round"/>
    <text x="11" y="12" font-size="9" fill="#c99c4e">✦</text>
  </svg>`;

  function buildProsesFxSvg(aksiId, resKualitas) {
    let toolLayer = "";
    if (aksiId === "perbaiki") {
      toolLayer = `
        <!-- Palu mengetuk & kain lap (persis gambar referensi) -->
        <g class="tool-hammer">
          <line x1="176" y1="54" x2="216" y2="96" stroke="#2b1a0e" stroke-width="8" stroke-linecap="round"/>
          <line x1="176" y1="54" x2="216" y2="96" stroke="#a46d3b" stroke-width="4.8" stroke-linecap="round"/>
          <path d="M160 62 L185 40 Q192 43 189 51 L170 68 Z" fill="#9aa5b1" stroke="#2b1a0e" stroke-width="2.2"/>
          <rect x="155" y="59" width="11" height="10" rx="2" transform="rotate(-42 160 64)" fill="#cbd5e1" stroke="#2b1a0e" stroke-width="2"/>
        </g>
        <g class="tool-impact" stroke="#fff" stroke-width="2.2" stroke-linecap="round">
          <line x1="146" y1="74" x2="138" y2="66"/>
          <line x1="154" y1="70" x2="154" y2="59"/>
          <line x1="161" y1="76" x2="170" y2="71"/>
        </g>
        <g class="tool-cloth">
          <line x1="166" y1="128" x2="192" y2="162" stroke="#2b1a0e" stroke-width="7.5" stroke-linecap="round"/>
          <line x1="166" y1="128" x2="192" y2="162" stroke="#b07b48" stroke-width="4.5" stroke-linecap="round"/>
          <path d="M148 126 Q164 106 180 124 L173 142 Q158 134 146 140 Z" fill="#e6edf5" stroke="#2b1a0e" stroke-width="2"/>
        </g>`;
    } else if (aksiId === "bersihkan") {
      toolLayer = `
        <!-- Sikat / Kemoceng menyapu debu -->
        <g class="tool-brush">
          <line x1="192" y1="42" x2="154" y2="86" stroke="#2b1a0e" stroke-width="7.5" stroke-linecap="round"/>
          <line x1="192" y1="42" x2="154" y2="86" stroke="#9c6635" stroke-width="4.5" stroke-linecap="round"/>
          <path d="M158 80 L132 96 L146 116 L168 92 Z" fill="#e9c46a" stroke="#2b1a0e" stroke-width="2"/>
          <line x1="138" y1="98" x2="149" y2="86" stroke="#8a5a32" stroke-width="1.5"/>
          <line x1="143" y1="106" x2="155" y2="92" stroke="#8a5a32" stroke-width="1.5"/>
        </g>`;
    } else if (aksiId === "poles") {
      toolLayer = `
        <!-- Kain Poles memutar + kilau mengilap -->
        <g class="tool-polish">
          <path d="M138 112 C130 96 154 84 170 96 C184 106 176 128 158 126 C146 128 140 120 138 112 Z" fill="#fef9c3" stroke="#2b1a0e" stroke-width="2.2"/>
          <path d="M148 104 Q158 112 166 104" fill="none" stroke="#ca8a04" stroke-width="1.8" stroke-linecap="round"/>
        </g>`;
    } else {
      toolLayer = `
        <!-- Kuas Cat / Pernis menyapu warna -->
        <g class="tool-paint">
          <line x1="198" y1="44" x2="156" y2="92" stroke="#2b1a0e" stroke-width="7.5" stroke-linecap="round"/>
          <line x1="198" y1="44" x2="156" y2="92" stroke="#b45309" stroke-width="4.5" stroke-linecap="round"/>
          <rect x="148" y="86" width="13" height="9" transform="rotate(-48 154 90)" fill="#cbd5e1" stroke="#2b1a0e" stroke-width="1.8"/>
          <path d="M149 91 L132 106 Q138 116 148 112 L157 98 Z" fill="#e76f51" stroke="#2b1a0e" stroke-width="2"/>
        </g>`;
    }

    // Awan debu & kilau bintang
    const puffsAndSparks =
      resKualitas === "gagal"
        ? `
        <g class="dust-puff-1">
          <path d="M96 86 C86 86 84 72 95 69 C98 58 116 58 120 68 C130 68 132 84 120 86 Z" fill="#78716c" stroke="#2b1a0e" stroke-width="2"/>
        </g>
        <text x="128" y="64" font-size="18">💥</text>`
        : `
        <g class="dust-puff-1">
          <path d="M108 66 C100 66 99 55 107 53 C109 45 123 45 126 52 C133 53 133 65 125 66 Z" fill="rgba(251,245,232,0.88)" stroke="#6e5a44" stroke-width="1.5"/>
        </g>
        <g class="dust-puff-2">
          <path d="M134 124 C128 124 127 116 133 114 C135 108 145 108 148 114 C153 115 153 123 147 124 Z" fill="rgba(251,245,232,0.85)" stroke="#6e5a44" stroke-width="1.4"/>
        </g>
        <text x="58" y="88" font-size="15" fill="#fde047" stroke="#854d0e" stroke-width="0.6" class="spark-twinkle-1">✦</text>
        <text x="144" y="42" font-size="13" fill="#fde047" stroke="#854d0e" stroke-width="0.6" class="spark-twinkle-2">✦</text>
        <text x="116" y="156" font-size="16" fill="#fde047" stroke="#854d0e" stroke-width="0.6" class="spark-twinkle-3">✦</text>`;

    return `<svg viewBox="0 0 260 200" class="proses-fx-svg" aria-hidden="true">${puffsAndSparks}${toolLayer}</svg>`;
  }

  function canRunResto(item, aksi) {
    if (!item || !aksi) return { ok: false, reason: "Pilih aksi perbaikan." };
    if (item.kondisi >= 100) return { ok: false, reason: "Kondisi barang sudah 100% sempurna!" };
    if (state.energi < aksi.waktu) return { ok: false, reason: `Energi kurang (butuh ⚡${aksi.waktu}).` };
    if (state.uang < aksi.biaya) return { ok: false, reason: `Uang kurang (butuh ${E.formatRp(aksi.biaya)}).` };
    return { ok: true, reason: "" };
  }

  function startRepairSwing(zona) {
    stopRepairLoop();
    repairAnim.running = true;
    repairAnim.lastTs = performance.now();

    const step = (ts) => {
      if (!repairAnim.running) return;
      const dt = Math.min(0.05, (ts - repairAnim.lastTs) / 1000);
      repairAnim.lastTs = ts;

      repairAnim.pos += repairAnim.dir * zona.speed * dt;
      if (repairAnim.pos >= 97) {
        repairAnim.pos = 97;
        repairAnim.dir = -1;
      } else if (repairAnim.pos <= 3) {
        repairAnim.pos = 3;
        repairAnim.dir = 1;
      }

      const needle = $("repairNeedle");
      if (needle) needle.style.left = `${repairAnim.pos}%`;
      repairAnim.rafId = requestAnimationFrame(step);
    };

    repairAnim.rafId = requestAnimationFrame(step);
  }

  function openBengkelOverlay({ autoStart = true } = {}) {
    if (!state.stok.length) {
      showOverlay(`
        <div class="comic-card card-md shop-modal">
          <div class="shop-head">
            <h2 class="shop-title">🛠️ Meja Bengkel &amp; Stok (0/${E.kapStok(state)})</h2>
            <button class="shop-close-btn" id="btnCloseOverlay">✕ Tutup</button>
          </div>
          <div class="shop-body">
            <div class="shop-intro-box">
              <div class="shop-intro-ico">🛠️</div>
              <p class="mystery-desc">Stok gudang masih kosong. Jalan ke kiri menuju <b>Pasar Subuh</b> atau <b>Garage Sale</b> untuk berburu barang antik!</p>
            </div>
          </div>
        </div>`, "bengkel");
      $("btnCloseOverlay").onclick = closeOverlay;
      return;
    }

    // Pastikan item aktif valid
    let item = state.stok.find((i) => i.uid === bengkelItemUid);
    if (!item) {
      item = state.stok[0];
      bengkelItemUid = item.uid;
      repairAnim.lastResult = null;
    }
    if (!D.AKSI_RESTORASI[bengkelAksiId]) bengkelAksiId = "bersihkan";

    const aksi = D.AKSI_RESTORASI[bengkelAksiId];
    const t = D.TEMPLATE_MAP[item.templateId];
    const est = E.estimasiNilai(item, state);
    const hasPatina = item.atributTerungkap.includes("patina");
    const zona = E.hitungZonaRestorasi(state, item, bengkelAksiId);
    const check = canRunResto(item, aksi);

    // Tab pemilih barang jika stok > 1
    const tabsHtml = state.stok.length > 1
      ? `<div class="bengkel-tabs">${state.stok
          .map((it) => {
            const tt = D.TEMPLATE_MAP[it.templateId];
            return `<button class="bengkel-tab ${it.uid === item.uid ? "active" : ""}" data-pick-bengkel="${it.uid}">
              ${tt.ikon} ${esc(tt.nama)} (${it.kondisi}%)
            </button>`;
          })
          .join("")}</div>`
      : "";

    const actionStackHtml = Object.entries(D.AKSI_RESTORASI)
      .map(([id, a]) => {
        const isSel = id === bengkelAksiId;
        const warn = a.hapusPatina && hasPatina;
        return `
          <button class="bengkel-act-btn ${isSel ? "active-aksi" : ""} ${warn ? "patina-warn" : ""}"
            data-select-aksi="${id}" title="${esc(a.ket)}" ${item.kondisi >= 100 ? "disabled" : ""}>
            <span>${a.ikon}</span>
            <span>${esc(a.nama)} (⚡ ${a.waktu}, ${formatShortRp(a.biaya)})</span>
          </button>`;
      })
      .join("");

    // Gradien 5 segmen zona timing bar: merah | kuning | hijau | kuning | merah
    const trackBg = `linear-gradient(90deg,
      #de5448 0% ${zona.yellowMin}%,
      #f2bd4b ${zona.yellowMin}% ${zona.greenMin}%,
      #5cc87d ${zona.greenMin}% ${zona.greenMax}%,
      #f2bd4b ${zona.greenMax}% ${zona.yellowMax}%,
      #de5448 ${zona.yellowMax}% 100%)`;

    const willSwing = autoStart && check.ok;
    if (willSwing) {
      repairAnim.pos = 12 + Math.random() * 76;
      repairAnim.dir = Math.random() < 0.5 ? 1 : -1;
    }

    let noteHtml = `💡 Hentikan jarum di zona hijau!`;
    if (!check.ok) {
      noteHtml = `ℹ️ ${esc(check.reason)}`;
    } else if (t.rapuh) {
      noteHtml = `⚠️ Barang Rapuh: Zona hijau sempit!`;
    } else if (aksi.hapusPatina && hasPatina) {
      noteHtml = `⚠️ ${esc(aksi.nama)} menghapus Patina Asli!`;
    }

    const resObj = repairAnim.lastResult;
    const resultHtml = resObj
      ? `<div class="repair-result-pill ${resObj.kualitas}">${esc(resObj.badgeText)}</div>`
      : `<div class="repair-result-placeholder"></div>`;

    const stopBtnText = willSwing
      ? `✋ Hentikan! (Spasi)`
      : check.ok
      ? `▶ Mulai ${esc(aksi.nama)} (Spasi)`
      : item.kondisi >= 100
      ? `✓ Kondisi 100%`
      : `Energi / Uang Kurang`;

    // Status & kelas animasi untuk kolom kanan (Proses Kerja)
    const stageCls = willSwing
      ? "is-working"
      : resObj
      ? `res-${resObj.kualitas}`
      : "";
    const spinnerCls = willSwing
      ? "spinning"
      : resObj
      ? resObj.kualitas === "gagal"
        ? "done-fail"
        : "done-ok"
      : "";
    const prosesStatusTxt = willSwing
      ? `Sedang Diperbaiki...`
      : resObj
      ? resObj.kualitas === "sempurna"
        ? "Selesai Sempurna! ✨"
        : resObj.kualitas === "cukup"
        ? "Selesai Diperbaiki 👍"
        : "Perbaikan Meleset! 💥"
      : item.kondisi >= 100
      ? "Barang Mulus 100%! ✨"
      : `Siap: ${aksi.nama}`;

    showOverlay(`
      <div class="comic-card card-bengkel shop-modal">
        <div class="shop-head">
          <h2 class="shop-title">🛠️ Meja Bengkel &amp; Stok (${state.stok.length}/${E.kapStok(state)})</h2>
          <button class="shop-close-btn" id="btnCloseOverlay">✕ Tutup</button>
        </div>
        <div class="shop-body">
          ${tabsHtml}
          <div class="bengkel-split">
            <!-- Kolom 1: Barang & Tindakan -->
            <div class="bengkel-item-card">
              <div class="bengkel-panel-banner">Barang &amp; Tindakan</div>
              <div class="bengkel-item-inner">
                <div class="bengkel-item-row">
                  <div class="bengkel-thumb-frame">${Art.itemTransparentSvg(t, "bench-item-svg", item.kondisi)}</div>
                  <div style="flex:1;min-width:0">
                    <div class="shop-item-head">
                      <div class="shop-item-name" style="font-size:0.95rem">${esc(t.nama)}</div>
                      ${rarityBadge(t.rarity)}
                    </div>
                    <div class="muted" style="margin-top:2px">Modal: ${E.formatRp(item.hargaBeli)}${t.rapuh ? ` • <span style="color:#b45309;font-weight:700">⚠️ Rapuh</span>` : ""}</div>
                    <div class="muted">Est: ${E.formatRp(est.min)}–${E.formatRp(est.maks)}</div>
                    <div class="muted" style="color:var(--ok);font-weight:800">Maks Jual: ${E.formatRp(E.batasHargaJualMaks(item))}</div>
                  </div>
                </div>
                <div class="muted" style="margin-top:2px;display:flex;align-items:center;gap:6px">🔧 Kondisi: <b>${item.kondisi}%</b> ${kondisiBadge(item.kondisi)}</div>
                <div class="bengkel-cond-bar"><div class="bengkel-cond-fill" style="width:${item.kondisi}%"></div></div>
                ${hasPatina ? `<div class="muted" style="color:var(--danger);font-weight:700">⚠️ Ada Patina Asli: Poles / Repaint menghapusnya!</div>` : ""}
                <div class="bengkel-action-stack">
                  ${actionStackHtml}
                  <button class="bengkel-act-btn inspect-cta" id="btnInspectStok"><span>🔍</span><span>Inspeksi Lanjutan</span></button>
                </div>
              </div>
            </div>

            <!-- Kolom 2: Mekanik Perbaikan -->
            <div class="bengkel-mech-card">
              <div class="bengkel-col-title">🔧 Mekanik Perbaikan</div>
              <div class="bengkel-orn-divider"></div>
              <div class="bengkel-mech-body">
                <div class="repair-bar-stage">
                  <div class="repair-track-outer">
                    <div class="repair-track-inner" style="background:${trackBg}"></div>
                  </div>
                  <div class="repair-brackets" style="left:${zona.greenMin}%;width:${zona.greenWidth}%">
                    <span class="repair-br-side"></span>
                    <span class="repair-spark">🎯</span>
                    <span class="repair-br-side"></span>
                  </div>
                  <svg viewBox="0 0 24 22" class="repair-needle" id="repairNeedle" style="left:${repairAnim.pos}%">
                    <polygon points="2,2 22,2 12,20" fill="#d9d2c5" stroke="#4a3520" stroke-width="2.2" stroke-linejoin="round"/>
                  </svg>
                </div>
                <div class="repair-target-lbl">Target Sempurna ✨</div>

                <button class="repair-stop-btn" id="btnRepairStop" ${!check.ok ? "disabled" : ""}>
                  ${stopBtnText}
                </button>
                <div class="repair-note">${noteHtml}</div>
                ${resultHtml}
              </div>
            </div>

            <!-- Kolom 3: Proses Kerja (Animasi Perbaikan di Meja Kayu) -->
            <div class="bengkel-proses-card">
              <div class="proses-head">
                ${PROSES_HEAD_ICON}
                <div class="proses-head-txt">
                  <b>Proses Kerja</b>
                  <span>Animasi Perbaikan (${esc(aksi.nama)})</span>
                </div>
              </div>
              <div class="proses-stage ${stageCls}" id="prosesStage">
                ${WORKBENCH_BG_SVG}
                <div class="proses-item-wrap">
                  <div class="proses-item-shadow"></div>
                  ${Art.itemTransparentSvg(t, "bench-item-svg", item.kondisi)}
                </div>
                ${buildProsesFxSvg(bengkelAksiId, resObj?.kualitas)}
              </div>
              <div class="proses-footer">
                <div class="proses-ind-row">
                  ${PUFF_LEFT_SVG.replace("__CLS__", willSwing ? "anim" : "")}
                  <div class="proses-spinner ${spinnerCls}"></div>
                  ${PUFF_RIGHT_SVG.replace("__CLS__", willSwing ? "anim" : "")}
                </div>
                <div class="proses-status-txt">${esc(prosesStatusTxt)}</div>
              </div>
            </div>
          </div>
        </div>
      </div>`, "bengkel");

    $("btnCloseOverlay").onclick = closeOverlay;

    if (willSwing) {
      startRepairSwing(zona);
    }

    $("overlay").querySelectorAll("[data-pick-bengkel]").forEach((b) => {
      b.onclick = () => {
        bengkelItemUid = b.dataset.pickBengkel;
        repairAnim.lastResult = null;
        openBengkelOverlay({ autoStart: true });
      };
    });

    $("overlay").querySelectorAll("[data-select-aksi]").forEach((b) => {
      b.onclick = () => {
        const picked = b.dataset.selectAksi;
        bengkelAksiId = picked;
        repairAnim.lastResult = null;
        const c = canRunResto(item, D.AKSI_RESTORASI[picked]);
        if (!c.ok) showToast(c.reason);
        openBengkelOverlay({ autoStart: c.ok });
      };
    });

    $("btnInspectStok").onclick = () => {
      lastInspectMsg = "";
      openStokInspectOverlay(item);
    };

    $("btnRepairStop").onclick = () => {
      if (!repairAnim.running) {
        // Mulai ayunan baru untuk aksi yang sama
        repairAnim.lastResult = null;
        openBengkelOverlay({ autoStart: true });
        return;
      }
      // Hentikan jarum & evaluasi posisi
      const stoppedPos = repairAnim.pos;
      stopRepairLoop();
      const kualitas = E.evaluasiPosisiRestorasi(zona, stoppedPos);
      const res = E.restorasi(state, item.uid, bengkelAksiId, kualitas);
      if (res.ok) {
        repairAnim.lastResult = { badgeText: res.badgeText, kualitas: res.kualitas };
      }
      showToast(res.pesan);
      E.saveGame(state);
      render();
      repairAnim.pos = stoppedPos;
      openBengkelOverlay({ autoStart: false });
    };
  }

  function openStokInspectOverlay(item) {
    showOverlay(buildInspectCardHtml(item));
    $("btnCloseOverlay").onclick = openBengkelOverlay;
    wireInspectControls(item, {
      onRerender: () => openStokInspectOverlay(item),
      onLore: (lore) => openLoreOverlay(lore.lore, lore.itemUid),
    });
  }

  // --- 3. Etalase & Pembeli (Gaya Lemari Kayu Antik) ---
  function openRenameWarungOverlay() {
    const curNama = String(state.namaWarung || "").trim() || "Etalase Kamu";
    showOverlay(`
      <div class="comic-card card-md shop-modal" style="width:min(440px,94vw)">
        <div class="shop-head">
          <h2 class="shop-title">✏️ Ganti Nama Warung</h2>
          <button class="shop-close-btn" id="btnRenameCancelTop">✕ Tutup</button>
        </div>
        <div class="shop-body">
          <form id="renameWarungForm" style="display:flex;flex-direction:column;gap:10px">
            <label for="inpNamaWarung" style="font-size:0.86rem;font-weight:800;color:#3b2410">
              Nama Warung / Etalase Baru (2–24 karakter):
            </label>
            <input
              type="text"
              id="inpNamaWarung"
              class="et-rename-input"
              maxlength="24"
              value="${esc(curNama)}"
              placeholder="Contoh: Warung Antik Jaya"
              autocomplete="off"
              required
            />
            <div id="renameWarungMsg" class="dm-feedback err" style="display:none"></div>
            <div style="font-size:0.75rem;color:#6e5235">
              Nama ini akan tampil di papan warung pasar, peta mini, tombol interaksi, dan judul etalase.
            </div>
            <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:4px">
              <button type="button" class="btn-sm" id="btnRenameCancel">Batal</button>
              <button type="submit" class="btn-sm primary">💾 Simpan Nama</button>
            </div>
          </form>
        </div>
      </div>`, "etalase-rename");

    const inp = $("inpNamaWarung");
    if (inp) {
      inp.focus();
      inp.select();
    }
    const back = () => openEtalaseOverlay();
    $("btnRenameCancelTop").onclick = back;
    $("btnRenameCancel").onclick = back;
    $("renameWarungForm").onsubmit = (e) => {
      e.preventDefault();
      const res = E.ubahNamaWarung(state, inp?.value || "");
      if (!res.ok) {
        const msg = $("renameWarungMsg");
        if (msg) {
          msg.textContent = res.pesan;
          msg.style.display = "block";
        }
        return;
      }
      showToast(res.pesan);
      openEtalaseOverlay();
    };
  }

  function openUbahNamaPasarOverlay() {
    const curPasar = String(state.namaPasar || "").trim();
    showOverlay(`
      <div class="comic-card card-md shop-modal" style="width:min(440px,94vw)">
        <div class="shop-head">
          <h2 class="shop-title">🏷️ Ganti Nama Pasar</h2>
          <button class="shop-close-btn" id="btnPasarCancelTop">✕ Tutup</button>
        </div>
        <div class="shop-body">
          <form id="renamePasarForm" style="display:flex;flex-direction:column;gap:10px">
            <label for="inpNamaPasar" style="font-size:0.86rem;font-weight:800;color:#3b2410">
              Nama Pasar di Header Atas (maks. 28 karakter):
            </label>
            <input
              type="text"
              id="inpNamaPasar"
              class="et-rename-input"
              maxlength="28"
              value="${esc(curPasar)}"
              placeholder="SIMULATOR PASAR LOAK"
              autocomplete="off"
            />
            <div id="renamePasarMsg" class="dm-feedback err" style="display:none"></div>
            <div style="font-size:0.75rem;color:#6e5235">
              Kosongkan lalu klik <b>Simpan</b> (atau klik <b>Default</b>) jika ingin tetap memakai <b>SIMULATOR PASAR LOAK</b>.
            </div>
            <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:4px">
              <button type="button" class="btn-sm" id="btnPasarDefault">↺ Default</button>
              <button type="button" class="btn-sm" id="btnPasarCancel">Batal</button>
              <button type="submit" class="btn-sm primary">💾 Simpan</button>
            </div>
          </form>
        </div>
      </div>`, "pasar-rename");

    const inp = $("inpNamaPasar");
    if (inp) {
      inp.focus();
      inp.select();
    }
    const close = () => closeOverlay();
    $("btnPasarCancelTop").onclick = close;
    $("btnPasarCancel").onclick = close;
    $("btnPasarDefault").onclick = () => {
      const res = E.ubahNamaPasar(state, "");
      renderTopBar();
      closeOverlay();
      showToast(res.pesan);
    };
    $("renamePasarForm").onsubmit = (e) => {
      e.preventDefault();
      const res = E.ubahNamaPasar(state, inp?.value || "");
      if (!res.ok) {
        const msg = $("renamePasarMsg");
        if (msg) {
          msg.textContent = res.pesan;
          msg.style.display = "block";
        }
        return;
      }
      renderTopBar();
      closeOverlay();
      showToast(res.pesan);
    };
  }

  function openEtalaseOverlay() {
    const tutup = E.isTutupMalam(state);
    const kap = E.kapEtalase(state);
    const isBuka = !tutup && (state.sore.sudahBuka || state.etalase.length > 0);
    const pendingByUid = Object.fromEntries(state.sore.tawaranPending.map((t) => [t.slotUid, t]));

    // Render seluruh slot (terisi + kosong)
    const shelfSlots = [];
    for (let i = 0; i < kap; i++) {
      const slot = state.etalase[i];
      if (slot) {
        const t = D.TEMPLATE_MAP[slot.item.templateId];
        const r = D.RARITY[t.rarity] || D.RARITY.umum;
        const tw = pendingByUid[slot.item.uid];
        const condCls = slot.item.kondisi < 35 ? "low" : slot.item.kondisi < 70 ? "mid" : "";
        shelfSlots.push(`
          <div class="et-card">
            <span class="et-seal" style="background:${r.warna}">${esc(r.nama)}</span>
            <div class="et-card-name">${t.ikon} ${esc(t.nama)}</div>
            <div class="et-card-mid">
              <div class="et-thumb">${Art.itemIllustration(t, slot.item.kondisi)}</div>
              <div class="et-card-stats">
                <div class="et-cond-txt">Kondisi: ${slot.item.kondisi}% ${kondisiBadge(slot.item.kondisi)}</div>
                <div class="bar-wrap"><div class="bar-fill ${condCls}" style="width:${slot.item.kondisi}%"></div></div>
                <div class="et-price-tag">Harga:<br>${E.formatRp(slot.harga)}</div>
              </div>
            </div>
            ${
              tw
                ? `<button class="et-wood-btn offer" data-open-offer="${tw.id}">${tw.tipe === "tanya" ? "🙋 Bertanya" : "💬 Menawar"} (${formatShortRp(tw.hargaTawar)})</button>`
                : `<button class="et-wood-btn" data-tarik="${slot.item.uid}" ${tutup ? "disabled" : ""}>↩ Tarik ke Stok</button>`
            }
          </div>`);
      } else {
        shelfSlots.push(`
          <button class="et-empty-slot" data-focus-stok="1" ${tutup ? "disabled" : ""}>
            <span class="et-plus">+</span>
            <span class="et-empty-lbl">PAJANG BARANG</span>
            <div class="et-ledge"></div>
          </button>`);
      }
    }

    const stokHtml = state.stok.length
      ? state.stok
          .map((item) => {
            const t = D.TEMPLATE_MAP[item.templateId];
            const est = E.estimasiNilai(item, state);
            const maksJual = E.batasHargaJualMaks(item);
            const saran = Math.min(maksJual, Math.max(est.tengah, item.hargaBeli + 20000));
            return `
            <div class="et-stok-mini">
              <div class="sub-head">
                <span class="sub-title-sm" style="font-size:0.8rem">${t.ikon} ${esc(t.nama)}</span>
                ${rarityBadge(t.rarity)}
              </div>
              <div class="muted" style="font-size:0.72rem">Modal ${formatShortRp(item.hargaBeli)} • Pasaran: <b>${E.formatRp(maksJual)}</b> <span style="opacity:.85">(+Rp10rb = -2 Rep)</span></div>
              <div class="custom-offer">
                <input type="number" id="harga_${item.uid}" value="0" placeholder="0" step="1000" min="0" />
                <button class="btn-sm" type="button" data-max-harga="${item.uid}" data-max-val="${maksJual}" title="Isi harga wajar maksimal tanpa penalti reputasi (${E.formatRp(maksJual)})" ${tutup ? "disabled" : ""}>Max</button>
                <button class="btn-sm primary" data-pajang="${item.uid}" ${tutup ? "disabled" : ""}>Pajang</button>
              </div>
            </div>`;
          })
          .join("")
      : `<div class="et-burlap-empty">Tidak ada barang di stok saat ini.<br>Berburu barang baru di Pasar Subuh!</div>`;

    const formatLogLine = (l) =>
      esc(l)
        .replace("(Orang Kaya)", `<span class="eco-pill" style="background:#fde68a;color:#92400e">💎 Orang Kaya</span>`)
        .replace("(Menengah)", `<span class="eco-pill" style="background:#dbeafe;color:#1d4ed8">💵 Menengah</span>`)
        .replace("(Miskin)", `<span class="eco-pill" style="background:#e5e7eb;color:#4b5563">🪙 Miskin</span>`);

    const logHtml = state.sore.log.length
      ? state.sore.log
          .map((l) => {
            const cls = l.includes("✅") ? "sold" : l.includes("💬") || l.includes("🙋") ? "offer" : "";
            return `<li class="${cls}">${formatLogLine(l)}</li>`;
          })
          .join("")
      : `<li style="color:#6e5a44;font-style:italic">Belum ada pelanggan yang mampir hari ini. Klik tombol "Panggil Pelanggan" di atas!</li>`;

    showOverlay(`
      <div class="et-cabinet">
        <span class="et-corner et-c-tl"></span>
        <span class="et-corner et-c-tr"></span>
        <span class="et-corner et-c-bl"></span>
        <span class="et-corner et-c-br"></span>

        <div class="et-header">
          <div class="et-title-group">
            <span class="et-shop-ico">🏪</span>
            <div>
              <div class="et-title-row">
                <h2 class="et-title">${esc((String(state.namaWarung || "").trim() || "Etalase Kamu").toUpperCase())} (${state.etalase.length} / ${kap})</h2>
                <button type="button" class="et-rename-btn" id="btnRenameWarung" title="Ganti nama warung">✏️ Ubah Nama</button>
              </div>
              <div class="et-subtitle">Pasar Loak Barang Antik Sidomulyo</div>
            </div>
            <span class="et-status ${isBuka ? "" : "closed"}"><span class="dot"></span> ${isBuka ? "BUKA" : "TUTUP"}</span>
          </div>
          <button class="et-close" id="btnCloseOverlay">✕ TUTUP</button>
        </div>

        <div class="et-body">
          <div class="et-cta-wrap">
            <div class="et-brass-rail"></div>
            <button class="et-call-btn" id="btnBukaLapak" ${tutup || !state.etalase.length || getCallCooldownSec() > 0 ? "disabled" : ""}>
              ${
                tutup
                  ? `🌙 ETALASE TUTUP (${E.formatJam(E.jamTutupMaks(state))} WIB)`
                  : getCallCooldownSec() > 0
                  ? `⏳ JEDA SPAM (${getCallCooldownSec()} dtk)`
                  : "📣 PANGGIL PELANGGAN"
              }
            </button>
            <div class="et-ribbon">
              ${
                tutup
                  ? "Sudah malam! Pergi ke Kasir & Tidur untuk evaluasi dan lanjut besok pukul 06:00 WIB."
                  : `Pelanggan bisa datang sendiri secara acak, atau klik Panggil Pelanggan! (Spam 3× = jeda 10 dtk)`
              }
            </div>
          </div>

          <div class="et-sec-title">✨ BARANG DI ETALASE</div>
          <div class="et-shelf-grid">${shelfSlots.join("")}</div>

          <div class="et-bottom">
            <div class="et-crate" id="etCrate">
              <div class="et-crate-head">📦 PAJANG DARI STOK (${state.stok.length})</div>
              <div class="et-burlap" id="etBurlap">${stokHtml}</div>
            </div>
            <div class="et-notebook">
              <div class="et-nb-head">📋 AKTIVITAS PELANGGAN HARI INI</div>
              <ul class="et-nb-list">${logHtml}</ul>
            </div>
          </div>
        </div>
      </div>`, "etalase");

    $("btnCloseOverlay").onclick = closeOverlay;
    if ($("btnRenameWarung")) {
      $("btnRenameWarung").onclick = () => openRenameWarungOverlay();
    }

    const syncCallCooldownBtn = () => {
      const btn = $("btnBukaLapak");
      if (!btn || activeOverlayKind !== "etalase") {
        stopCallCooldownTimer();
        return;
      }
      if (E.isTutupMalam(state)) {
        stopCallCooldownTimer();
        return;
      }
      const sec = getCallCooldownSec();
      if (sec > 0) {
        btn.disabled = true;
        btn.textContent = `⏳ JEDA SPAM (${sec} dtk)`;
      } else {
        stopCallCooldownTimer();
        btn.disabled = !state.etalase.length;
        btn.textContent = "📣 PANGGIL PELANGGAN";
      }
    };

    if (getCallCooldownSec() > 0) {
      callCooldownTimer = setInterval(syncCallCooldownBtn, 250);
    }

    $("btnBukaLapak").onclick = () => {
      const remSec = getCallCooldownSec();
      if (remSec > 0) {
        showToast(`⏳ Tunggu ${remSec} detik sebelum memanggil pelanggan lagi!`);
        return;
      }
      const res = E.panggilPelanggan(state);
      const now = Date.now();
      let toastMsg = res.pesan;

      if (res.ok) {
        callSpamTimestamps = callSpamTimestamps.filter((ts) => now - ts <= 6000);
        callSpamTimestamps.push(now);
        if (callSpamTimestamps.length >= 3) {
          callCooldownUntil = now + 10000;
          callSpamTimestamps = [];
          toastMsg = `${res.pesan} | ⏳ Spam 3× terdeteksi — jeda 10 detik.`;
        }
      }

      showToast(toastMsg);
      state.fase = "sore";
      E.saveGame(state);
      render();
      if (res.ok) {
        world.spawnShoppers(res.jumlahPengunjung || 4, res.pengunjungStatuses || []);
        openEtalaseOverlay();
      }
    };
    $("overlay").querySelectorAll("[data-focus-stok]").forEach((b) => {
      b.onclick = () => {
        if (!state.stok.length) {
          showToast("Stok kosong — berburu dulu di Pasar Subuh!");
          return;
        }
        $("etCrate")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        const firstInput = $("etBurlap")?.querySelector("input");
        if (firstInput) firstInput.focus();
      };
    });
    $("overlay").querySelectorAll("[data-max-harga]").forEach((b) => {
      b.onclick = () => {
        const inp = $("harga_" + b.dataset.maxHarga);
        if (inp) {
          inp.value = b.dataset.maxVal;
          inp.focus();
        }
      };
    });
    $("overlay").querySelectorAll("[data-pajang]").forEach((b) => {
      b.onclick = () => {
        const uid = b.dataset.pajang;
        const res = E.taruhEtalase(state, uid, $("harga_" + uid).value);
        showToast(res.pesan);
        E.saveGame(state);
        renderTopBar();
        openEtalaseOverlay();
      };
    });
    $("overlay").querySelectorAll("[data-tarik]").forEach((b) => {
      b.onclick = () => {
        const res = E.tarikEtalase(state, b.dataset.tarik);
        showToast(res.pesan);
        E.saveGame(state);
        renderTopBar();
        openEtalaseOverlay();
      };
    });
    $("overlay").querySelectorAll("[data-open-offer]").forEach((b) => {
      b.onclick = () => openBuyerOfferDualOverlay(b.dataset.openOffer);
    });
  }

  // Dual-Panel Menjawab Tawaran Pembeli (Sore) — PERSIS Pak Budi (Kolektor) di referensi!
  function openBuyerOfferDualOverlay(tawaranId) {
    const tw = state.sore.tawaranPending.find((x) => x.id === tawaranId);
    const slot = tw && state.etalase.find((s) => s.item.uid === tw.slotUid);
    if (!tw || !slot) return openEtalaseOverlay();

    const style = tw.statusId === "kaya" || tw.pembeli.includes("Kolektor Senior") ? "collector" : tw.pembeli.includes("Turis") ? "woman" : "seller";
    const namaTampil = tw.pembeli === "Kolektor Senior" ? "Pak Budi (Kolektor)" : tw.pembeli;
    const st = D.STATUS_EKONOMI[tw.statusId] || D.STATUS_EKONOMI.menengah;
    const sabarMaks = tw.kesabaranMaks ?? 4;
    const sabar = tw.kesabaran ?? sabarMaks;
    const sabarPct = Math.round((sabar / sabarMaks) * 100);
    const buyerMood = sabarPct >= 75
      ? { ico: "😊", label: "Tertarik", cls: "mood-ok" }
      : sabarPct >= 50
      ? { ico: "🙂", label: "Pertimbangkan", cls: "mood-warm" }
      : sabarPct >= 25
      ? { ico: "😐", label: "Agak Ragu", cls: "mood-mid" }
      : { ico: "😠", label: "Hampir Pergi!", cls: "mood-angry" };
    const speech = tw.speech || `Barang menarik ini, Mas. Kalau <b>${E.formatRp(tw.hargaTawar)}</b> boleh saya ambil?`;
    const maksJual = E.batasHargaJualMaks(slot.item);
    const defaultCounter = Math.max(tw.hargaPasang, tw.hargaTawar);
    const punyaLore = !!slot.item.loreTerbuka;

    showOverlay(`
      <div class="dual-layout">
        ${buildInspectCardHtml(slot.item, { interactive: false })}
        <div class="npc-panel">
          <div class="npc-portrait-wrap">
            ${Art.npcPortrait(style, namaTampil)}
            <span class="npc-mood-float ${buyerMood.cls}" title="Suasana hati pembeli">${buyerMood.ico}</span>
          </div>
          <div class="npc-nameplate">
            ${esc(namaTampil)}
            <span class="eco-pill" style="background:${st.bg};color:${st.warna}">${esc(st.badge)}</span>
          </div>
          <div class="npc-box">
            <div class="npc-mood-pill ${buyerMood.cls}">${buyerMood.ico} Suasana hati: <b>${buyerMood.label}</b></div>
            <p class="npc-speech">${speech}</p>
            <div class="muted" style="display:flex;justify-content:space-between;margin-bottom:4px;gap:6px;flex-wrap:wrap">
              <span>Pasang: <b>${E.formatRp(tw.hargaPasang)}</b> • Pasaran: <b>${formatShortRp(maksJual)}</b></span>
              <span>Kesabaran: <b>${sabarPct}%</b></span>
            </div>
            <div class="bar-wrap" style="margin-bottom:10px">
              <div class="bar-fill ${sabarPct < 35 ? "low" : sabarPct < 65 ? "mid" : ""}" style="width:${sabarPct}%"></div>
            </div>
            <div class="choice-stack">
              <button class="choice-btn primary" id="btnTerimaOffer">[${E.formatRp(tw.hargaTawar)}] Lepas</button>
              <button class="choice-btn" id="btnCerita" ${tw.sudahCerita ? "disabled" : ""}>[🗣️ ${punyaLore ? "Ceritakan Sejarah (+Reputasi)" : "Promosikan Keunggulan (+Rep)"}]</button>
              ${tw.hargaTawar < tw.hargaPasang ? `<button class="choice-btn" id="btnTahanHarga" ${tw.sudahTegas ? "disabled" : ""}>[🔒 Harga Pas (${E.formatRp(tw.hargaPasang)})]</button>` : ""}
              <button class="choice-btn" id="btnBonusRapi" ${tw.sudahBonus ? "disabled" : ""}>[🎁 Bungkus Rapi (Rp2.000, +/- Sabar)]</button>
              <div class="custom-offer" style="margin-top:2px">
                <input type="number" id="inputCounter" value="${defaultCounter}" step="1000" min="1000" aria-label="Harga tawar balik" />
                <button class="btn-sm primary" id="btnCounterCustom">Tawar</button>
              </div>
              <button class="choice-btn danger" id="btnTolakOffer">[Tolak Penawaran]</button>
            </div>
          </div>
        </div>
      </div>`);

    $("btnCloseOverlay").onclick = openEtalaseOverlay;
    const handleAfter = (res) => {
      showToast(res.pesan);
      E.saveGame(state, E.getActiveSlot(), { immediate: res.status === "terjual" });
      render();
      if (res.status === "terjual" || res.status === "pergi" || res.status === "tolak") {
        openEtalaseOverlay();
      } else {
        openBuyerOfferDualOverlay(tw.id);
      }
    };
    $("btnCounterCustom").onclick = () => handleAfter(E.tawarBalikPembeli(state, tw.id, $("inputCounter").value));
    $("btnTerimaOffer").onclick = () => handleAfter(E.terimaTawaranPembeli(state, tw.id));
    $("btnCerita").onclick = () => handleAfter(E.ceritakanBarang(state, tw.id));
    if ($("btnTahanHarga")) $("btnTahanHarga").onclick = () => handleAfter(E.tahanHarga(state, tw.id));
    $("btnBonusRapi").onclick = () => handleAfter(E.beriBonusKecil(state, tw.id));
    $("btnTolakOffer").onclick = () => handleAfter(E.tolakTawaranPembeli(state, tw.id));
  }

  // --- 4. Kasir, Evaluasi Malam, Utang, Upgrade & Lanjut Hari ---
  function openKasirOverlay() {
    const r = state.ringkasanHari || {};
    const daftarTerjual = Array.isArray(r.daftarTerjual) ? r.daftarTerjual : [];
    const totalMasuk = Number(r.pemasukan) || 0;
    const biayaBeli = Number(r.biayaBeli) || 0;
    const biayaRestorasi = Number(r.biayaRestorasi) || 0;
    const cicilanDibayar = Number(r.cicilanDibayar) || 0;
    const untungBersih = totalMasuk - biayaBeli - biayaRestorasi - cicilanDibayar;

    const curLv = Math.max(1, Math.floor(Number(state.level) || 1));
    const curXp = Math.max(0, Math.floor(Number(state.xp) || 0));
    const xpNeed = E.xpUntukLevel(curLv);
    const stars = "⭐".repeat(Math.min(5, curLv));
    const xpGain = Number(r.xpGain) || 0;

    const sisaHari = E.sisaHariJatuhTempo(state);
    const tercicil = state.cicilanPeriodeIni || 0;
    const targetCicil = Math.min(state.utang, D.CONFIG.JUMLAH_CICILAN);
    const denda = D.CONFIG.DENDA_UTANG || D.CONFIG.JUMLAH_CICILAN;
    const butuhDarurat = state.uang < 35000 && state.stok.length === 0 && state.etalase.length === 0;
    const jamBukaBesok = E.formatJam(D.CONFIG.JAM_BUKA_MENIT);

    const soldHtml = daftarTerjual.length
      ? daftarTerjual
          .map((it) => {
            const tpl = D.TEMPLATE_MAP[it.templateId];
            const thumb = tpl ? Art.itemTransparentSvg(tpl, "bench-item-svg", it.kondisi) : `<span style="font-size:1.3rem">📦</span>`;
            const untung = Number(it.untung) || 0;
            return `
              <div class="eval-sold-item">
                <div class="eval-sold-left">
                  <div class="eval-sold-thumb">${thumb}</div>
                  <div style="min-width:0">
                    <div class="eval-sold-name">${esc(it.nama)}</div>
                    <div class="eval-sold-sub">Modal: ${formatShortRp(it.hargaBeli || 0)} → Untung:</div>
                  </div>
                </div>
                <div class="eval-sold-right">
                  <div class="eval-sold-price">${E.formatRp(it.hargaJual || 0)}</div>
                  <div class="eval-sold-profit ${untung < 0 ? "neg" : ""}">${untung >= 0 ? "+" : ""}${E.formatRp(untung)}</div>
                </div>
              </div>`;
          })
          .join("")
      : `<div class="muted" style="text-align:center;padding:12px 6px;font-size:0.8rem">Belum ada barang yang terjual hari ini. Besok coba berburu &amp; panggil pelanggan di Etalase!</div>`;

    const upCards = D.UPGRADES.map((u) => {
      const lvl = state.upgrades[u.id] || 0;
      const harga = E.hargaUpgrade(state, u.id);
      const max = lvl >= u.maks;
      const iconSvg = (Art.UPGRADE_SVG && Art.UPGRADE_SVG[u.id]) || `<span style="font-size:1.8rem">${u.ikon}</span>`;
      const btnLabel = max ? "Maksimum" : u.id === "lidah_emas" ? "[Buka Skill]" : "[Beli Upgrade]";
      return `
        <div class="eval-up-card">
          <div class="eval-up-top">
            <div class="eval-up-ico">${iconSvg}</div>
            <div style="min-width:0">
              <div class="eval-up-title">${esc(u.nama)} <span class="muted" style="font-weight:700">(Lv.${lvl}/${u.maks})</span></div>
              <div class="eval-up-desc">${esc(u.ket)}</div>
            </div>
          </div>
          <div class="eval-up-cost">Biaya: <b>${max ? "LUNAS" : E.formatRp(harga)}</b></div>
          <button class="eval-buy-btn" data-up="${u.id}" ${max || state.uang < harga ? "disabled" : ""}>${btnLabel}</button>
        </div>`;
    }).join("");

    const lunas = Boolean(state.utangLunas || state.utang <= 0);
    const defaultCicil = Math.max(10000, Math.min(state.uang, state.utang, Math.max(50000, targetCicil - tercicil)));

    showOverlay(`
      <div class="eval-scene">
        <svg class="eval-lights-svg" viewBox="0 0 500 56" fill="none" aria-hidden="true">
          <path d="M0 10 Q130 50 260 22 Q385 0 500 32" stroke="#2c241b" stroke-width="2.5"/>
          <g fill="#fde047">
            <circle cx="52" cy="24" r="6" opacity="0.28"/><circle cx="52" cy="24" r="3.5"/>
            <circle cx="122" cy="36" r="7" opacity="0.3"/><circle cx="122" cy="36" r="3.8"/>
            <circle cx="195" cy="32" r="6" opacity="0.28"/><circle cx="195" cy="32" r="3.5"/>
            <circle cx="272" cy="20" r="7" opacity="0.3"/><circle cx="272" cy="20" r="3.8"/>
            <circle cx="348" cy="14" r="6" opacity="0.28"/><circle cx="348" cy="14" r="3.5"/>
            <circle cx="426" cy="20" r="7" opacity="0.3"/><circle cx="426" cy="20" r="3.8"/>
          </g>
        </svg>

        <div class="eval-top-row">
          <div class="eval-hanging-sign">
            <h2 class="eval-sign-title">🌙 EVALUASI MALAM — AKHIR HARI ${state.hari}</h2>
            <div class="eval-sign-sub">Pasar Loak Barang Antik Sidomulyo • Bersiap Menuju Hari ${state.hari + 1}</div>
          </div>
          <div class="eval-top-right">
            <div class="eval-status-pill">
              <span>Kas: <b style="color:var(--ok)">${E.formatRp(state.uang)}</b></span>
              <span class="sep">|</span>
              <span>Utang: <b style="color:${lunas ? "var(--ok)" : "var(--danger)"}">${lunas ? "LUNAS ✓" : E.formatRp(state.utang)}</b></span>
              <span class="sep">|</span>
              <span>Level ${curLv} ${stars} <span style="color:var(--ok)">(${curXp}/${xpNeed} XP${xpGain > 0 ? `, +${xpGain}` : ""})</span></span>
            </div>
            <button class="eval-back-btn" id="btnCloseOverlay" title="Kembali ke pasar">✕ Pasar</button>
          </div>
        </div>

        <div class="eval-boards">
          <div class="eval-wood-board">
            <div class="eval-board-plaque">📊 LAPORAN PENJUALAN HARI ${state.hari}</div>
            <div class="eval-paper">
              <div class="eval-sec-lbl">Barang Terjual (${daftarTerjual.length}):</div>
              <div class="eval-sold-list">${soldHtml}</div>

              <div class="eval-summary-rows">
                <div class="eval-sum-row"><span>Total Pendapatan:</span><span>${E.formatRp(totalMasuk)}</span></div>
                ${biayaBeli > 0 ? `<div class="eval-sum-row"><span>Modal Beli Barang:</span><span style="color:var(--danger)">-${E.formatRp(biayaBeli)}</span></div>` : ""}
                <div class="eval-sum-row"><span>Biaya Restorasi:</span><span style="color:var(--danger)">-${E.formatRp(biayaRestorasi)}</span></div>
                <div class="eval-sum-row"><span>Cicilan Utang Warisan:</span><span style="color:var(--danger)">-${E.formatRp(cicilanDibayar)}</span></div>
              </div>

              ${
                lunas
                  ? `<div class="eval-debt-box" style="background:#e7f6ec;border-color:#2f855a">
                      <div class="eval-debt-meta" style="color:#1c5b37;text-align:center">
                        ✅ <b>Utang Warisan LUNAS ✓</b> — Bebas bunga &amp; cicilan! Kumpulkan uang sebanyak-banyaknya untuk Season 2.
                      </div>
                    </div>`
                  : `<div class="eval-debt-box">
                      <div class="eval-debt-meta">
                        🏦 Tenggat Utang: <b style="color:${sisaHari <= 2 ? "var(--danger)" : "inherit"}">${sisaHari} hari lagi</b> (tercicil <b>${formatShortRp(tercicil)}</b>/${formatShortRp(targetCicil)}; lewat ${D.CONFIG.INTERVAL_CICILAN} hari <b>+${formatShortRp(denda)}</b> • tunggakan ${state.gagalCicilan || 0}/${D.CONFIG.MAKS_GAGAL_CICILAN})
                      </div>
                      <div class="custom-offer">
                        <input type="number" id="inputCicil" value="${defaultCicil}" step="50000" min="10000" />
                        <button class="btn-sm primary" id="btnBayarUtang" ${state.uang <= 0 || state.utang <= 0 ? "disabled" : ""}>Bayar</button>
                      </div>
                      ${
                        butuhDarurat
                          ? `<button class="choice-btn" id="btnPinjamDarurat" style="padding:6px 10px;font-size:0.78rem">🪙 Pinjam Modal Darurat (+Rp150.000 Uang, +Rp200.000 Utang)</button>`
                          : ""
                      }
                    </div>`
              }

              <div class="eval-net-stamp ${untungBersih < 0 ? "neg" : ""}">
                UNTUNG BERSIH HARI INI: ${untungBersih >= 0 ? "+" : ""}${E.formatRp(untungBersih)} ${untungBersih >= 0 ? "🎉" : "⚠️"}
              </div>
              <div class="eval-energy-note">
                ⚡ Energi dipulihkan: ${E.energiMaks(state)}/${E.energiMaks(state)} untuk besok pagi!
                ${state.sore.tawaranPending.length ? `<div style="color:var(--danger);margin-top:3px">⚠️ Masih ada ${state.sore.tawaranPending.length} tawaran pembeli belum dijawab di Etalase!</div>` : ""}
              </div>
            </div>
          </div>

          <div class="eval-wood-board">
            <div class="eval-board-plaque">🛠️ REKOMENDASI UPGRADE &amp; FITUR</div>
            <div class="eval-up-sheet">
              <div class="eval-up-caption">Tingkatkan Lapak &amp; Skill untuk Hari ${state.hari + 1}</div>
              <div class="eval-up-grid">${upCards}</div>
            </div>
          </div>
        </div>

        <div class="eval-footer">
          <div class="eval-target-pill">
            🎯 Target Hari ${state.hari + 1}: Berburu Barang di Pasar Subuh (${jamBukaBesok} WIB)${lunas ? " • Kumpulkan Kekayaan Season 1" : ` • Tenggat Utang ${sisaHari} Hari`}
          </div>
          <button class="eval-next-btn" id="btnLanjutHari">
            <span>
              <span class="eval-next-main">LANJUT KE HARI ${state.hari + 1}</span>
              <span class="eval-next-sub">(Mulai Pagi ${jamBukaBesok} WIB)</span>
            </span>
            <span class="eval-next-arrow">➡</span>
          </button>
        </div>
      </div>`, "eval");

    $("btnCloseOverlay").onclick = closeOverlay;
    if ($("btnBayarUtang")) {
      $("btnBayarUtang").onclick = () => {
        const res = E.bayarUtang(state, $("inputCicil").value);
        showToast(res.pesan);
        E.saveGame(state, E.getActiveSlot(), { immediate: Boolean(res.ok) });
        render();
        if (res.ok) {
          const milestone = checkDebtMilestones();
          if (milestone !== "paid_off") openKasirOverlay();
        } else {
          openKasirOverlay();
        }
      };
    }
    if ($("btnPinjamDarurat")) {
      $("btnPinjamDarurat").onclick = () => {
        const res = E.pinjamDarurat(state);
        showToast(res.pesan);
        E.saveGame(state, E.getActiveSlot(), { immediate: Boolean(res.ok) });
        render();
        openKasirOverlay();
      };
    }
    $("overlay").querySelectorAll("[data-up]").forEach((b) => {
      b.onclick = () => {
        const res = E.beliUpgrade(state, b.dataset.up);
        showToast(res.pesan);
        E.saveGame(state, E.getActiveSlot(), { immediate: Boolean(res.ok) });
        render();
        openKasirOverlay();
      };
    });
    $("btnLanjutHari").onclick = () => {
      const res = E.lanjutHari(state);
      showToast(res.pesan);
      closeOverlay();
      world.resetPosition();
      world.spawnAmbientWalkers();
      render();
      if (res.sanksiPenagih) openSanksiPenagihOverlay(res.sanksiPenagih);
    };
  }

  // --- 5. Lore, Tren, Katalog, Ending ---
  function openLoreOverlay(lore, itemUid) {
    const btns = lore.pilihan
      .map((p, idx) => `<button class="choice-btn ${idx === 0 ? "primary" : ""}" data-lore-idx="${idx}">[${esc(p.teks)}]</button>`)
      .join("");
    showOverlay(`
      <div class="comic-card card-md">
        <div class="comic-head centered">
          <span class="sub-title">TEMUAN SEJARAH</span>
          <h2>📜 ${esc(lore.judul)}</h2>
        </div>
        <div class="comic-body">
          <p class="npc-speech">${esc(lore.teks)}</p>
          <div class="choice-stack">${btns}</div>
        </div>
      </div>`);
    $("overlay").querySelectorAll("[data-lore-idx]").forEach((b) => {
      b.onclick = () => {
        const res = E.pilihLore(state, lore.id, itemUid, Number(b.dataset.loreIdx));
        showToast(res.pesan);
        E.saveGame(state);
        closeOverlay();
        render();
      };
    });
  }

  function openTrenOverlay() {
    const ev = state.pasar.event || D.EVENTS[0];
    const rows = Object.entries(D.KATEGORI)
      .map(([k, def]) => {
        const pct = Math.round(((state.pasar.tren[k] ?? 1) - 1) * 100);
        const col = pct >= 10 ? "var(--ok)" : pct <= -10 ? "var(--danger)" : "var(--ink)";
        return `<div class="stat-row"><span>${def.ikon} ${esc(def.nama)}</span><b style="color:${col}">${pct > 0 ? "+" : ""}${pct}%</b></div>`;
      })
      .join("");
    const skills = Object.entries(state.skill)
      .map(([k, v]) => `<div class="stat-row"><span style="text-transform:capitalize">${esc(k)}</span><b>${v}</b></div>`)
      .join("");
    showOverlay(`
      <div class="comic-card card-md">
        <div class="comic-head">
          <h3>📈 Tren Pasar & Skill</h3>
          <button class="btn-sm" id="btnCloseOverlay">Tutup</button>
        </div>
        <div class="comic-body">
          <div class="alert"><b>${ev.ikon} ${esc(ev.nama)}:</b> ${esc(ev.ket)}</div>
          <h4 style="margin:6px 0">Tren Harga Kategori</h4>${rows}
          <h4 style="margin:12px 0 6px">Skill Kamu</h4>${skills}
          <h4 style="margin:12px 0 4px">Catatan Terbaru</h4>
          <ul class="log-list">${state.log.slice(0, 8).map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
        </div>
      </div>`);
    $("btnCloseOverlay").onclick = closeOverlay;
  }

  // --- Katalog Koleksi & Tab Pencapaian (Achievement) ---
  let activeKatalogTab = "katalog";

  function formatAchProgress(a) {
    if (a.format === "rupiah") return `${E.formatRp(a.progres)} / ${E.formatRp(a.target)}`;
    return `${a.progres}/${a.target}`;
  }

  function openKatalogOverlay(tab = activeKatalogTab) {
    activeKatalogTab = tab === "pencapaian" ? "pencapaian" : "katalog";
    cekAchievements();
    const isAch = activeKatalogTab === "pencapaian";
    const foundCount = Object.keys(state.katalog || {}).length;
    const totalTpl = D.TEMPLATES.length;
    const achData = E.getDaftarAchievements(state);

    let bodyHtml = "";
    if (!isAch) {
      const items = D.TEMPLATES.map((t) => {
        const found = !!state.katalog[t.id];
        const r = D.RARITY[t.rarity] || D.RARITY.umum;
        return `<div class="katalog-item ${found ? "" : "locked"}">
          <div style="height:54px;display:flex;align-items:center;justify-content:center">${
            found ? Art.itemTransparentSvg(t, "bench-item-svg") : `<span style="font-size:1.5rem">${t.ikon}</span>`
          }</div>
          <div style="font-weight:800;font-size:0.82rem;margin-top:2px">${found ? esc(t.nama) : "???"}</div>
          <div class="muted" style="font-size:0.74rem;color:${found ? r.warna : "inherit"};font-weight:${found ? "700" : "500"}">${
            found ? `${esc(r.nama)} (${t.era})` : `Belum ditemukan • ${esc(r.nama)}`
          }</div>
        </div>`;
      }).join("");
      bodyHtml = `<div class="grid-3">${items}</div>`;
    } else {
      const sections = [
        { key: "koleksi", judul: "📚 Katalog Koleksi (62 Barang)" },
        { key: "usaha", judul: "🏪 Jualan & Restorasi" },
        { key: "kekayaan", judul: "💰 Kekayaan & Utang" },
      ];
      bodyHtml = sections.map((sec) => {
        const rows = achData.list.filter((a) => a.kategori === sec.key);
        if (!rows.length) return "";
        const cards = rows.map((a) => {
          const barCls = a.unlocked ? "is-done" : a.progres > 0 ? "is-prog" : "";
          const stateCls = a.claimed ? "is-claimed" : a.bisaKlaim ? "is-ready" : "";
          let rightHtml = "";
          if (a.bisaKlaim) {
            rightHtml = `<button type="button" class="ach-btn-claim" data-ach-id="${esc(a.id)}">Klaim Hadiah</button>`;
          } else if (a.claimed) {
            rightHtml = `<span class="ach-pill-done">✓ Selesai</span>`;
          } else if (a.format === "bool") {
            rightHtml = `<span class="ach-pill-lock">🔒 Terkunci</span>`;
          } else if (a.progres > 0 && a.format === "count") {
            rightHtml = `<span class="ach-pill-prog">${a.progres}/${a.target}</span>`;
          } else {
            rightHtml = `<span class="ach-pill-lock">Belum Tercapai</span>`;
          }
          const icoDisp = (!a.unlocked && a.format === "bool") ? "🔒" : a.ikon;
          return `
            <div class="ach-card ${stateCls}">
              <div class="ach-ico-box">${icoDisp}</div>
              <div class="ach-info">
                <div class="ach-name">${esc(a.nama)}</div>
                <div class="ach-desc">${esc(a.ket)}</div>
              </div>
              <div class="ach-prog-col">
                <div class="ach-prog-txt">${formatAchProgress(a)}</div>
                <div class="ach-bar-track"><div class="ach-bar-fill ${barCls}" style="width:${a.persen}%"></div></div>
              </div>
              <div class="ach-reward-pill">💰 +${E.formatRp(a.hadiahUang)}</div>
              <div class="ach-act">${rightHtml}</div>
            </div>`;
        }).join("");
        return `
          <div class="ach-sec">
            <div class="ach-sec-title">${sec.judul}</div>
            <div class="ach-list">${cards}</div>
          </div>`;
      }).join("");
    }

    showOverlay(`
      <div class="comic-card ach-modal">
        <div class="ach-head">
          <div class="ach-head-left">
            <span class="ach-head-ico">${isAch ? "🏆" : "📚"}</span>
            <h2 class="ach-title">${isAch ? `Pencapaian (${achData.unlockedCount}/${achData.total})` : `Katalog Koleksi (${foundCount}/${totalTpl})`}</h2>
            ${achData.readyCount > 0 ? `<span class="ach-head-dot" title="${achData.readyCount} hadiah siap diklaim"></span>` : ""}
          </div>
          <button type="button" class="misi-close-btn" id="btnCloseOverlay">✕ Tutup</button>
        </div>
        <div class="ach-tabs-bar">
          <button type="button" class="ach-tab ${!isAch ? "active" : ""}" id="tabKatKoleksi">
            📖 Katalog Koleksi (${foundCount}/${totalTpl})
          </button>
          <button type="button" class="ach-tab ${isAch ? "active" : ""}" id="tabKatPencapaian">
            🏆 Pencapaian${achData.readyCount > 0 ? `<span class="ach-tab-badge">${achData.readyCount}</span>` : ""}
          </button>
        </div>
        <div class="ach-body">${bodyHtml}</div>
      </div>`, "katalog");

    $("btnCloseOverlay").onclick = closeOverlay;
    $("tabKatKoleksi").onclick = () => openKatalogOverlay("katalog");
    $("tabKatPencapaian").onclick = () => openKatalogOverlay("pencapaian");
    $("overlay").querySelectorAll("[data-ach-id]").forEach((btn) => {
      btn.onclick = () => {
        const res = E.klaimAchievement(state, btn.dataset.achId);
        showToast(res.pesan);
        render();
        openKatalogOverlay("pencapaian");
      };
    });
  }

  function openEndingOverlay() {
    const menang = state.statusAkhir === "menang";
    showOverlay(`
      <div class="comic-card card-md">
        <div class="comic-head centered">
          <h2>${menang ? "🏆 Utang Warisan Lunas!" : "💔 Lapak Bangkrut"}</h2>
        </div>
        <div class="comic-body" style="text-align:center">
          <p>${
            menang
              ? `Selamat! Kamu melunasi seluruh utang dalam <b>${state.hari} hari</b> dengan reputasi <b>${state.reputasi}</b> dan <b>${Object.keys(state.katalog).length}/${D.TEMPLATES.length}</b> koleksi katalog.`
              : `Kamu gagal membayar cicilan ${D.CONFIG.MAKS_GAGAL_CICILAN} kali. Coba strategi baru!`
          }</p>
          <button class="choice-btn primary" id="btnMainLagi">Main Lagi dari Awal</button>
        </div>
      </div>`);
    $("btnMainLagi").onclick = () => {
      state = E.resetGame();
      closeOverlay();
      world.resetPosition();
      world.spawnAmbientWalkers();
      render();
    };
  }

  // --- 6. Akun Pemain (Supabase Auth + PostgreSQL), Menu Utama & 3 Slot Cloud ---
  function formatSavedAt(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function hasValidAccountSession() {
    if (isLocalAdminAllowed && isAdminSession) return true;
    return Boolean(DB?.isAuthenticated?.());
  }

  function enterGame(newState, { isNew = false, slotNum = E.getActiveSlot() } = {}) {
    if (!hasValidAccountSession()) {
      showToast("🔒 Wajib Login akun terlebih dahulu untuk bermain!");
      openMainMenuOverlay();
      return;
    }
    state = newState;
    E.ensureDiamond(state);
    lastShownMinute = -1;
    questDismissed = false;
    achUnlockGuard = false;
    inGameSession = true;
    world.resetPosition();
    world.spawnAmbientWalkers();
    closeOverlay();
    if (isNew && CURRENT_SESSION_VERSION) {
      state.lastRewardedVersion = CURRENT_SESSION_VERSION;
      E.saveGame(state, slotNum, { immediate: true });
    } else if (!isNew) {
      tryGrantUpdateBonus();
    }
    render();
    showToast(isNew ? `Memulai permainan baru di Slot ${slotNum}!` : `Slot ${slotNum} dimuat dari Supabase (Hari #${state.hari}).`);
    if (isNew) {
      const sudahTut = DB?.isAuthenticated() ? !!DB.getUser()?.tutorial_done : guestTutorialDone;
      if (!sudahTut) openTutorialOverlay(0);
    } else {
      // Pengecekan 1x aman setelah load game untuk milestone utang & unlock Season 2
      checkDebtMilestones();
    }
  }

  function openAccountProfileOverlay() {
    if (!DB.isAuthenticated()) {
      openAuthOverlay("login", { returnTo: inGameSession ? "game" : "menu" });
      return;
    }
    const snap = DB.getSnapshot();
    const user = snap.user;
    const pid = user?.player_id || "-";
    const syncLabel =
      snap.syncState === "saving"
        ? "⏳ Menyimpan ke Supabase..."
        : snap.syncState === "error"
        ? "⚠️ Gagal sinkronisasi terakhir"
        : "☁️ Tersimpan di Cloud Supabase";

    showOverlay(`
      <div class="comic-card auth-wood-modal">
        <div class="auth-wood-head">
          <div>
            <h2 class="auth-wood-title">👤 PROFIL AKUN SUPABASE</h2>
            <div class="auth-wood-sub">Data Akun, Toko &amp; Diamond Tersimpan Online</div>
          </div>
          <button type="button" class="misi-close-btn" id="btnCloseOverlay">✕ Tutup</button>
        </div>
        <div class="comic-body">
          <div class="acc-profile-box">
            <div class="acc-profile-row">
              <span class="muted">Username</span>
              <b>@${esc(user.username)}</b>
            </div>
            <div class="acc-profile-row">
              <span class="muted">Email</span>
              <b>${esc(user.email || "-")}</b>
            </div>
            <div class="acc-profile-row">
              <span class="muted">Player ID (Saweria)</span>
              <span style="display:inline-flex;align-items:center;gap:6px">
                <code class="dm-pid-code" style="padding:3px 8px;font-size:0.86rem">${esc(pid)}</code>
                <button type="button" class="dm-btn-copy" id="btnAccCopyPid" style="padding:4px 9px;font-size:0.74rem">📋 Salin</button>
              </span>
            </div>
            <div class="acc-profile-row">
              <span class="muted">Saldo Diamond</span>
              <b style="color:#0369a1">💎 ${(user.diamond ?? 0).toLocaleString("id-ID")} DM</b>
            </div>
            <div class="acc-profile-row">
              <span class="muted">Progres Aktif</span>
              <b>Hari #${state.hari} • ${E.formatRp(state.uang)}</b>
            </div>
            <div class="acc-profile-row">
              <span class="muted">Status Cloud</span>
              <b style="color:var(--ok)">${syncLabel}</b>
            </div>
          </div>

          <div class="choice-stack">
            <button type="button" class="choice-btn primary" id="btnAccGoDiamond">💎 Buka Toko Diamond</button>
            <button type="button" class="choice-btn" id="btnAccSyncNow">☁️ Simpan &amp; Sinkronkan Sekarang</button>
            <button type="button" class="choice-btn" id="btnAccSlots">💾 Kelola Save Slot Cloud (3 Slot)</button>
            <button type="button" class="choice-btn danger" id="btnAccLogout">🚪 Keluar Akun (Logout)</button>
          </div>
        </div>
      </div>`, "account");

    $("btnCloseOverlay").onclick = () => (inGameSession ? closeOverlay() : openMainMenuOverlay());
    $("btnAccCopyPid").onclick = () => copyPlayerId({ silent: false });
    $("btnAccGoDiamond").onclick = () => openDiamondOverlay("topup");
    $("btnAccSyncNow").onclick = async () => {
      const btn = $("btnAccSyncNow");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "⏳ Menyinkronkan ke Supabase...";
      }
      await E.saveGame(state, E.getActiveSlot(), { immediate: true });
      await cekDiamondSaweria({ manual: false });
      await DB.refreshProfileBalance();
      E.ensureDiamond(state);
      renderTopBar();
      showToast("☁️ Data akun & Diamond berhasil disinkronkan dengan Supabase!");
      openAccountProfileOverlay();
    };
    $("btnAccSlots").onclick = async () => {
      await E.saveGame(state, E.getActiveSlot(), { immediate: true });
      openSlotsOverlay({ mode: inGameSession ? "save" : "load", fromMenu: !inGameSession });
    };
    $("btnAccLogout").onclick = async () => {
      await DB.logout();
      state = E.createInitialState();
      E.setActiveSlot(1);
      inGameSession = false;
      lastShownMinute = -1;
      questDismissed = false;
      renderTopBar();
      showToast("Berhasil keluar dari akun.");
      openMainMenuOverlay();
    };
  }

  function openAuthOverlay(tab = "login", { returnTo = null, feedback = null } = {}) {
    const isReg = tab === "register";
    const snap = DB.getSnapshot();
    const backTarget = returnTo || (inGameSession ? "game" : "menu");
    const hasGuestProg = (inGameSession || DB.isMeaningfulState?.(state)) && !DB.isAuthenticated();

    const statusBanner = !snap.configReady
      ? (window.location?.protocol === "file:"
          ? ""
          : `<div class="db-banner offline">⚠️ <b>Konfigurasi Supabase:</b> ${esc(snap.dbMessage)}</div>`)
      : hasGuestProg
      ? `<div class="db-banner">☁️ <b>Sinkronisasi Otomatis:</b> Progres yang sedang kamu mainkan di browser ini akan otomatis dipindahkan ke database Supabase setelah ${isReg ? "mendaftar" : "masuk"}!</div>`
      : `<div class="db-banner">☁️ <b>Cloud Database Supabase:</b> Seluruh akun, progres toko, dan saldo Diamond disimpan aman secara online lintas perangkat.</div>`;

    const backBtnLabel =
      backTarget === "diamond"
        ? "← Kembali ke Toko Diamond"
        : backTarget === "game"
        ? "← Kembali ke Permainan"
        : "← Kembali ke Menu Utama";

    showOverlay(`
      <div class="comic-card auth-wood-modal">
        <div class="auth-wood-head">
          <div>
            <h2 class="auth-wood-title">${isReg ? "✨ DAFTAR AKUN BARU" : "🔑 MASUK AKUN PEMAIN"}</h2>
            <div class="auth-wood-sub">Simulator Pasar Loak • Supabase Cloud Auth</div>
          </div>
          ${inGameSession || backTarget === "diamond" ? `<button type="button" class="misi-close-btn" id="btnAuthCloseTop">✕ Tutup</button>` : ""}
        </div>
        <div class="comic-body">
          ${statusBanner}
          <div class="auth-tabs">
            <button type="button" class="auth-tab ${!isReg ? "active" : ""}" id="tabLogin">🔑 Masuk Akun</button>
            <button type="button" class="auth-tab ${isReg ? "active" : ""}" id="tabRegister">✨ Daftar Baru</button>
          </div>

          ${feedback ? `<div class="dm-feedback ${feedback.ok ? "ok" : "err"}" style="margin-bottom:10px">${esc(feedback.text)}</div>` : `<div id="authInlineMsg" class="dm-feedback err" style="display:none;margin-bottom:10px"></div>`}

          <form class="auth-form" id="authForm">
            ${
              isReg
                ? `<div class="auth-field">
                    <label for="inpUser">Username Unik</label>
                    <input class="auth-input" id="inpUser" type="text" minlength="3" maxlength="24" placeholder="contoh: budi_antik" autocomplete="username" required />
                  </div>`
                : ""
            }
            <div class="auth-field">
              <label for="inpEmail">Email</label>
              <input class="auth-input" id="inpEmail" type="email" maxlength="120" placeholder="contoh: juragan@email.com" autocomplete="email" required />
            </div>
            <div class="auth-field">
              <label for="inpPass">Password</label>
              <input class="auth-input" id="inpPass" type="password" minlength="6" placeholder="Minimal 6 karakter" autocomplete="${isReg ? "new-password" : "current-password"}" required />
            </div>
            ${
              isReg
                ? `<div class="auth-field">
                    <label for="inpWarung">Nama Warung / Lapak (opsional)</label>
                    <input class="auth-input" id="inpWarung" type="text" maxlength="24" placeholder="contoh: Lapak Antik Pak Budi" />
                  </div>`
                : ""
            }
            <button type="submit" class="choice-btn primary" id="btnAuthSubmit">
              ${isReg ? "✨ Daftar & Buat Player ID (PL-XXXXXX)" : "🔑 Masuk ke Akun Cloud"}
            </button>
          </form>

          <hr style="border:none;border-top:1.5px dashed #c8b28e;margin:12px 0" />
          <button type="button" class="choice-btn" id="btnPlayGuest">
            ${backBtnLabel}
          </button>
        </div>
      </div>`, "auth");

    const goBack = () => {
      if (backTarget === "diamond") openDiamondOverlay("topup");
      else if (backTarget === "game" && inGameSession) closeOverlay();
      else openMainMenuOverlay();
    };

    if ($("btnAuthCloseTop")) $("btnAuthCloseTop").onclick = goBack;
    $("tabLogin").onclick = () => openAuthOverlay("login", { returnTo: backTarget });
    $("tabRegister").onclick = () => openAuthOverlay("register", { returnTo: backTarget });
    $("btnPlayGuest").onclick = goBack;

    $("authForm").onsubmit = async (e) => {
      e.preventDefault();
      const email = $("inpEmail")?.value.trim() || "";
      const password = $("inpPass")?.value || "";
      const username = $("inpUser") ? $("inpUser").value.trim() : "";
      const nama_warung = $("inpWarung") ? $("inpWarung").value.trim() : "";
      const btn = $("btnAuthSubmit");
      btn.disabled = true;
      btn.textContent = "⏳ Menghubungi Supabase...";

      const guestCandidate = (inGameSession || DB.isMeaningfulState?.(state)) ? state : null;
      const res = isReg
        ? await DB.register({ username, email, password, nama_warung, guestState: guestCandidate })
        : await DB.login({ email, password, guestState: guestCandidate });

      if (res?.ok) {
        if (res.needsEmailConfirm) {
          showToast(res.pesan);
          openAuthOverlay("login", {
            returnTo: backTarget,
            feedback: { ok: true, text: res.pesan },
          });
          return;
        }

        showToast(res.pesan || "Berhasil masuk!");
        // Muat progres (`money`, `diamond`, `day`, & `company_data`) langsung dari database Supabase
        const slotToLoad = res.activeSlot || DB.getLastSlot() || 1;
        const loaded = await DB.loadSlot(slotToLoad);
        if (loaded.ok && loaded.state) {
          state = loaded.state;
          E.setActiveSlot(slotToLoad);
        } else {
          state = E.startNewInSlot(1);
        }
        E.ensureDiamond(state);
        lastShownMinute = -1;
        questDismissed = false;
        render();

        // Sinkronkan saldo Diamond terbaru dari server
        cekDiamondSaweria({ manual: false });

        if (backTarget === "diamond") {
          inGameSession = true;
          achUnlockGuard = false;
          openDiamondOverlay("topup");
        } else if (backTarget === "game" || inGameSession || res.migrated) {
          enterGame(state, { isNew: !loaded.ok, slotNum: E.getActiveSlot() });
        } else {
          openMainMenuOverlay();
        }
      } else {
        const errMsg = res?.pesan || "Gagal memproses autentikasi Supabase.";
        showToast(errMsg);
        const msgBox = $("authInlineMsg");
        if (msgBox) {
          msgBox.textContent = errMsg;
          msgBox.style.display = "block";
        }
        btn.disabled = false;
        btn.textContent = isReg ? "✨ Daftar & Buat Player ID (PL-XXXXXX)" : "🔑 Masuk ke Akun Cloud";
      }
    };
  }

  function openMainMenuOverlay() {
    const snap = DB.getSnapshot();
    const isAuth = DB.isAuthenticated();
    const user = DB.getUser();
    const slots = E.getSlotList();
    const lastSlot = E.getLastSlot();
    const lastInfo = lastSlot ? slots.find((s) => s.slot === lastSlot)?.summary : null;
    const anySaved = slots.some((s) => !s.empty);

    const accBanner = isAuth
      ? `<div class="db-banner">☁️ <b>@${esc(user.username)}</b> • ID: <b>${esc(user.player_id || "-")}</b> • 💎 <b>${(user.diamond ?? 0).toLocaleString("id-ID")} DM</b><br><span style="font-weight:600">Seluruh data toko &amp; progres tersimpan otomatis di Cloud Supabase.</span></div>`
      : !snap.configReady
      ? (window.location?.protocol === "file:"
          ? ""
          : `<div class="db-banner offline">⏳ <b>Status Cloud:</b> ${esc(snap.dbMessage)}</div>`)
      : `<div class="db-banner offline">🔑 <b>Belum Login:</b> Masuk atau Daftar akun Supabase agar progres toko &amp; saldo Diamond tersimpan online di database.</div>`;

    showOverlay(`
      <div class="comic-card menu-card">
        <div class="comic-head centered">
          <span class="sub-title">MENU UTAMA</span>
          <h2>SIMULATOR PASAR LOAK</h2>
        </div>
        <div class="comic-body">
          <div class="menu-logo">
            <span class="emoji">🏺</span>
            <b>Pasar Barang Antik Sidomulyo</b>
            <p>Berburu, inspeksi, restorasi, dan lunasi utang warisan!</p>
          </div>
          ${accBanner}
          <div class="choice-stack">
            ${
              !isAuth
                ? `<button class="choice-btn primary" id="btnMenuLogin">
                    🔑 Daftar / Login Akun (Supabase)
                    <span class="choice-sub">Wajib agar progres game &amp; Diamond tersimpan online</span>
                  </button>`
                : ""
            }
            <button class="choice-btn ${isAuth ? "primary" : ""}" id="btnMenuContinue" ${!lastInfo ? "disabled" : ""}>
              ▶ Lanjutkan Game Cloud
              <span class="choice-sub">${
                lastInfo
                  ? `Slot ${lastSlot} • Hari #${lastInfo.hari} (${E.formatJam(lastInfo.waktuMenit)} WIB) • ${E.formatRp(lastInfo.uang)}`
                  : isAuth
                  ? "Belum ada data save tersimpan di akun ini"
                  : "Login terlebih dahulu untuk memuat save dari Cloud"
              }</span>
            </button>
            ${
              isAuth
                ? `<button class="choice-btn" id="btnMenuLoad">
                    📂 Pilih Slot Cloud (3 Slot)
                    <span class="choice-sub">${anySaved ? "Pilih atau hapus salah satu dari 3 slot di Supabase" : "Semua slot masih kosong"}</span>
                  </button>`
                : ""
            }
            <button class="choice-btn" id="btnMenuNew" ${!isAuth ? "disabled" : ""}>
              ✨ Mulai Game Baru di Cloud
              <span class="choice-sub">${isAuth ? "Pilih slot untuk memulai dari Hari #1" : "Wajib login akun Supabase terlebih dahulu"}</span>
            </button>
            ${
              !isAuth
                ? `<button class="choice-btn primary" id="btnMenuGoogle">
                    🔐 Masuk dengan Google
                    <span class="choice-sub">Login aman tanpa Mode Tamu — progres tersimpan di Supabase</span>
                  </button>`
                : ""
            }
            ${
              isLocalAdminAllowed
                ? `<button class="choice-btn" id="btnMenuAdminTest">
                    🛠️ Masuk Mode Uji Coba Admin
                    <span class="choice-sub">Khusus lokal (tersembunyi di publik) — langsung buka Panel Admin Uji Coba</span>
                  </button>`
                : ""
            }
            ${
              isAuth
                ? `<button class="choice-btn" id="btnMenuProfile">👤 Profil Akun &amp; Player ID (${esc(user.player_id || "-")})</button>
                   <button class="choice-btn danger" id="btnMenuLogout">🚪 Ganti Akun / Logout (@${esc(user.username)})</button>`
                : ""
            }
          </div>
        </div>
      </div>`, "menu");

    if ($("btnMenuContinue")) {
      $("btnMenuContinue").onclick = async () => {
        if (!lastSlot || !isAuth) return;
        $("btnMenuContinue").disabled = true;
        const res = await DB.loadSlot(lastSlot);
        if (res.ok) enterGame(res.state, { isNew: false, slotNum: lastSlot });
        else {
          showToast(res.pesan);
          openMainMenuOverlay();
        }
      };
    }
    if ($("btnMenuLoad")) {
      $("btnMenuLoad").onclick = () => openSlotsOverlay({ mode: "load", fromMenu: true });
    }
    $("btnMenuNew").onclick = () => {
      isAdminSession = false;
      if (isAuth) {
        openSlotsOverlay({ mode: "new", fromMenu: true });
      } else {
        showToast("🔒 Mode Tamu dinonaktifkan. Silakan Login akun terlebih dahulu!");
        openAuthOverlay("login", { returnTo: "menu" });
      }
    };
    if ($("btnMenuGoogle")) {
      $("btnMenuGoogle").onclick = async () => {
        const res = await DB.loginWithGoogle();
        if (!res.ok) showToast(res.pesan || "Gagal memulai login Google.");
      };
    }
    if ($("btnMenuAdminTest")) {
      $("btnMenuAdminTest").onclick = () => {
        isAdminSession = true;
        guestTutorialDone = true;
        enterGame(E.startNewInSlot(1), { isNew: true, slotNum: 1 });
        openAdminTestModal();
      };
    }
    if ($("btnMenuProfile")) {
      $("btnMenuProfile").onclick = () => openAccountProfileOverlay();
    }
    if ($("btnMenuLogout")) {
      $("btnMenuLogout").onclick = async () => {
        await DB.logout();
        state = E.createInitialState();
        E.setActiveSlot(1);
        inGameSession = false;
        lastShownMinute = -1;
        questDismissed = false;
        renderTopBar();
        showToast("Berhasil keluar dari akun.");
        openMainMenuOverlay();
      };
    }
    if ($("btnMenuLogin")) {
      $("btnMenuLogin").onclick = () => openAuthOverlay("login", { returnTo: "menu" });
    }
  }

  function openSlotsOverlay({ mode = "load", fromMenu = false } = {}) {
    const isAuth = DB.isAuthenticated();
    if (!isAuth) {
      showOverlay(`
        <div class="comic-card auth-wood-modal">
          <div class="auth-wood-head">
            <div>
              <h2 class="auth-wood-title">☁️ PENYIMPANAN CLOUD SUPABASE</h2>
              <div class="auth-wood-sub">Wajib Login untuk Menyimpan &amp; Memuat Slot</div>
            </div>
            <button type="button" class="misi-close-btn" id="btnGuestSlotClose">✕ Tutup</button>
          </div>
          <div class="comic-body">
            <div class="db-banner offline">
              🔒 Data pemain kini 100% disimpan di database <b>Supabase (PostgreSQL)</b> (tidak lagi di <code>localStorage</code>).<br>
              Silakan <b>Login</b> atau <b>Daftar</b> sekarang — seluruh progres yang sedang kamu mainkan akan langsung tersimpan otomatis ke akunmu!
            </div>
            <div class="choice-stack">
              <button type="button" class="choice-btn primary" id="btnGuestSlotLogin">🔑 Login / Daftar Akun Sekarang</button>
              ${!fromMenu ? `<button type="button" class="choice-btn" id="btnGoMainMenu">🏠 Kembali ke Menu Utama</button>` : ""}
            </div>
          </div>
        </div>`, fromMenu ? "slots-menu" : "slots");

      $("btnGuestSlotClose").onclick = () => (fromMenu ? openMainMenuOverlay() : closeOverlay());
      $("btnGuestSlotLogin").onclick = () => openAuthOverlay("login", { returnTo: fromMenu ? "menu" : "game" });
      if ($("btnGoMainMenu")) {
        $("btnGoMainMenu").onclick = () => {
          inGameSession = false;
          openMainMenuOverlay();
        };
      }
      return;
    }

    const user = DB.getUser();
    const slots = E.getSlotList();
    const curSlot = E.getActiveSlot();
    const storageTag = `☁️ @${user.username}`;
    const title =
      mode === "new" ? `✨ Pilih Slot Cloud Baru (${storageTag})`
      : mode === "save" ? `💾 Cloud Save / Load (${storageTag})`
      : `📂 Load Save Cloud (${storageTag})`;

    const cards = slots
      .map((s) => {
        const isCurrent = !fromMenu && !s.empty && s.slot === curSlot;
        let infoHtml = `<div class="slot-meta"><i>— Slot Cloud Kosong —</i></div>`;
        let btns = "";

        if (s.empty) {
          if (mode === "save") {
            btns = `<button class="btn-sm primary" data-slot-save="${s.slot}">☁️ Simpan di Sini</button>`;
          } else {
            btns = `<button class="btn-sm primary" data-slot-new="${s.slot}">Mulai Baru</button>`;
          }
        } else {
          const sum = s.summary;
          infoHtml = `
            <div class="slot-meta">
              Hari <b>#${sum.hari}</b> (${E.formatJam(sum.waktuMenit)} WIB) • Katalog <b>${sum.katalogCount}/${D.TEMPLATES.length}</b><br>
              Uang: <b>${E.formatRp(sum.uang)}</b> • Utang: ${E.formatRp(sum.utang)}
              ${sum.savedAt ? ` • <span style="opacity:.8">${formatSavedAt(sum.savedAt)}</span>` : ""}
            </div>`;
          if (mode === "new") {
            btns = `<button class="btn-sm danger" data-slot-overwrite="${s.slot}">Timpa &amp; Mulai Baru</button>`;
          } else if (mode === "save") {
            btns = `
              <button class="btn-sm primary" data-slot-save="${s.slot}">Simpan</button>
              <button class="btn-sm" data-slot-load="${s.slot}">Muat</button>
              <button class="btn-sm danger" data-slot-del="${s.slot}" title="Hapus slot">🗑️</button>`;
          } else {
            btns = `
              <button class="btn-sm primary" data-slot-load="${s.slot}">Muat</button>
              <button class="btn-sm danger" data-slot-del="${s.slot}" title="Hapus slot">🗑️</button>`;
          }
        }

        return `
          <div class="slot-card ${isCurrent ? "active-slot" : ""}">
            <div class="slot-info">
              <div class="slot-title">Slot ${s.slot} ${isCurrent ? `<span class="quest-badge">Aktif</span>` : ""}</div>
              ${infoHtml}
            </div>
            <div class="slot-actions">${btns}</div>
          </div>`;
      })
      .join("");

    showOverlay(`
      <div class="comic-card card-md">
        <div class="comic-head">
          <h3>${esc(title)}</h3>
          <button class="btn-sm" id="btnSlotsBack">${fromMenu ? "← Kembali" : "Tutup"}</button>
        </div>
        <div class="comic-body">
          <div class="slot-list">${cards}</div>
          ${!fromMenu ? `<button class="choice-btn" id="btnGoMainMenu" style="margin-top:12px">🏠 Kembali ke Menu Utama</button>` : ""}
        </div>
      </div>`, fromMenu ? "slots-menu" : "slots");

    $("btnSlotsBack").onclick = () => (fromMenu ? openMainMenuOverlay() : closeOverlay());
    if ($("btnGoMainMenu")) {
      $("btnGoMainMenu").onclick = async () => {
        await E.saveGame(state, curSlot, { immediate: true });
        inGameSession = false;
        openMainMenuOverlay();
      };
    }

    $("overlay").querySelectorAll("[data-slot-load]").forEach((b) => {
      b.onclick = async () => {
        const num = Number(b.dataset.slotLoad);
        b.disabled = true;
        const res = await DB.loadSlot(num);
        if (res.ok) enterGame(res.state, { isNew: false, slotNum: num });
        else {
          showToast(res.pesan);
          b.disabled = false;
        }
      };
    });
    $("overlay").querySelectorAll("[data-slot-new]").forEach((b) => {
      b.onclick = () => {
        const num = Number(b.dataset.slotNew);
        enterGame(E.startNewInSlot(num), { isNew: true, slotNum: num });
      };
    });
    $("overlay").querySelectorAll("[data-slot-overwrite]").forEach((b) => {
      b.onclick = () => {
        const num = Number(b.dataset.slotOverwrite);
        if (confirm(`Timpa data Cloud di Slot ${num} dan mulai baru dari Hari #1?`)) {
          enterGame(E.startNewInSlot(num), { isNew: true, slotNum: num });
        }
      };
    });
    $("overlay").querySelectorAll("[data-slot-save]").forEach((b) => {
      b.onclick = async () => {
        const num = Number(b.dataset.slotSave);
        const target = slots.find((x) => x.slot === num);
        if (target && !target.empty && num !== curSlot) {
          if (!confirm(`Timpa save Cloud lama di Slot ${num}?`)) return;
        }
        b.disabled = true;
        await E.saveGame(state, num, { immediate: true });
        showToast(`☁️ Tersimpan di Supabase untuk @${DB.getUser().username} (Slot ${num})!`);
        openSlotsOverlay({ mode: "save", fromMenu: false });
      };
    });
    $("overlay").querySelectorAll("[data-slot-del]").forEach((b) => {
      b.onclick = async () => {
        const num = Number(b.dataset.slotDel);
        if (confirm(`Hapus permanen save Cloud di Slot ${num}?`)) {
          b.disabled = true;
          await E.deleteSlot(num);
          showToast(`Slot ${num} dihapus dari Supabase.`);
          openSlotsOverlay({ mode, fromMenu });
        }
      };
    });
  }

  DB.onChange(() => {
    renderTopBar();
  });

  if (DB.onDiamondChange) {
    DB.onDiamondChange(({ balance, delta, source }) => {
      E.syncDiamondFromServer(
        state,
        balance,
        delta > 0 && source === "realtime" ? "Top-Up Saweria Realtime" : ""
      );
      if (delta > 0 && source === "realtime") {
        const msg = `🎉 Pembayaran diterima! +${delta} Diamond masuk ke akun Anda!`;
        lastTopupMsg = { ok: true, text: msg };
        showToast(msg);
      }
      renderTopBar();
      if (activeOverlayKind === "diamond") {
        openDiamondOverlay(activeDiamondTab, { skipAutoCheck: true });
      }
    });
  }

  function openSponsorAdOverlay() {
    const menit = D.CONFIG.AD_INTERVAL_MIN || 7;
    showOverlay(`
      <div class="comic-card card-md shop-modal" style="width:min(480px,94vw)">
        <div class="shop-head">
          <h2 class="shop-title">🎁 Bonus Sponsor</h2>
          <button class="shop-close-btn" id="btnCloseOverlay">✕ Tutup</button>
        </div>
        <div class="shop-body">
          <div class="shop-intro-box">
            <div class="shop-intro-ico">🎁</div>
            <p class="mystery-desc">Dukung <b>Simulator Pasar Loak</b> dengan mengunjungi iklan sponsor &amp; dapatkan bonus <b>+2 Energi</b>!</p>
            <button class="shop-cta-gold mystery-cta" id="btnOpenSponsorNow" style="max-width:360px">🎁 Buka Iklan &amp; Klaim +2 Energi</button>
            <button class="btn-sm" id="btnSkipSponsor" type="button" style="margin-top:4px">Nanti Saja (Muncul ${menit} Menit Lagi)</button>
          </div>
        </div>
      </div>`, "ad");
    const closeAd = () => {
      window.Loak.Ads?.resetAdTimer?.();
      closeOverlay();
    };
    $("btnCloseOverlay").onclick = closeAd;
    $("btnSkipSponsor").onclick = closeAd;
    $("btnOpenSponsorNow").onclick = () => {
      window.Loak.Ads?.openDirectAd?.();
      state.energi = Math.min(E.energiMaks(state) + 2, state.energi + 2);
      E.saveGame(state);
      renderTopBar();
      closeOverlay();
      showToast("🎁 Terima kasih! Kamu mendapat +2 Energi bonus.");
    };
  }

  // --- Menu Misi Harian & Mingguan ---
  let activeMisiTab = "harian";

  function formatMisiReward(def) {
    const parts = [];
    if (def.hadiahUang > 0) parts.push(`+${E.formatRp(def.hadiahUang)}`);
    if (def.hadiahXp > 0) parts.push(`+${def.hadiahXp} XP`);
    if (def.hadiahRep > 0) parts.push(`+${def.hadiahRep} Reputasi`);
    return parts.join(" • ");
  }

  function formatMisiProgress(m, compact = false) {
    if (m.format === "rupiah") {
      if (compact) return `${E.formatRp(m.progres)} / ${E.formatRp(m.target)}`;
      return `${E.formatRp(m.progres)} / ${E.formatRp(m.target)}${m.selesai ? (m.diklaim ? " (Diklaim)" : " (Selesai)") : ""}`;
    }
    if (compact) return `${m.progres}/${m.target}${m.selesai ? (m.diklaim ? " ✓" : " (Selesai)") : ""}`;
    return `${m.progres}/${m.target}${m.selesai ? (m.diklaim ? " (Diklaim)" : " (Selesai)") : ""}`;
  }

  function renderMisiCard(m, tipe) {
    const barCls = m.selesai ? "is-done" : m.progres > 0 ? "is-prog" : "";
    let btnHtml = `<button type="button" class="misi-btn running" disabled>Berjalan</button>`;
    if (m.bisaKlaim) {
      btnHtml = `<button type="button" class="misi-btn claim" data-misi-tipe="${tipe}" data-misi-id="${esc(m.id)}">Klaim</button>`;
    } else if (m.diklaim) {
      btnHtml = `<button type="button" class="misi-btn claimed" disabled>Diklaim ✓</button>`;
    }
    return `
      <div class="misi-card ${m.diklaim ? "is-claimed" : m.bisaKlaim ? "is-ready" : ""}">
        <div class="misi-card-main">
          <div class="misi-card-title"><span class="misi-card-ico">${m.ikon}</span><span>${esc(m.judul)}</span></div>
          <div class="misi-prog-row">
            <div class="misi-bar-track"><div class="misi-bar-fill ${barCls}" style="width:${m.persen}%"></div></div>
            <span class="misi-prog-txt">${formatMisiProgress(m)}</span>
          </div>
          <div class="misi-reward">Hadiah: <b class="misi-reward-val">${esc(formatMisiReward(m))}</b></div>
        </div>
        <div class="misi-card-act">${btnHtml}</div>
      </div>`;
  }

  function openMisiOverlay(tab = activeMisiTab) {
    activeMisiTab = tab === "mingguan" ? "mingguan" : "harian";
    const data = E.getDaftarMisi(state);
    const isHarian = activeMisiTab === "harian";

    const clipboardSvg = `<svg class="misi-clip-svg" viewBox="0 0 64 72" aria-hidden="true">
      <rect x="7" y="11" width="50" height="56" rx="7" fill="#a8703b" stroke="#3c200b" stroke-width="3"/>
      <rect x="13" y="17" width="38" height="44" rx="3" fill="#fcf3dc" stroke="#6c451e" stroke-width="2"/>
      <rect x="21" y="4" width="22" height="12" rx="4" fill="#d9c6a3" stroke="#3c200b" stroke-width="2.5"/>
      <circle cx="32" cy="9" r="2.2" fill="#593514"/>
      <path d="M19 29l3.5 3.5 6.5-6.5" fill="none" stroke="#4ba336" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="31" y1="29" x2="45" y2="29" stroke="#9e8563" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M19 41l3.5 3.5 6.5-6.5" fill="none" stroke="#4ba336" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <line x1="31" y1="41" x2="45" y2="41" stroke="#9e8563" stroke-width="2.8" stroke-linecap="round"/>
      <circle cx="23" cy="52" r="2.2" fill="#a8906e"/>
      <line x1="31" y1="52" x2="45" y2="52" stroke="#9e8563" stroke-width="2.8" stroke-linecap="round"/>
    </svg>`;

    const listHtml = isHarian
      ? data.harian.map((m) => renderMisiCard(m, "harian")).join("")
      : data.mingguan.map((m) => renderMisiCard(m, "mingguan")).join("");

    const previewItems = data.mingguan.slice(0, 2);
    const previewHtml = isHarian ? `
      <div class="misi-divider"><span class="misi-divider-orn">❧ ✦ ☙</span></div>
      <div class="misi-preview-head">
        <span>📅 Pratinjau Misi Mingguan (Minggu ${data.minggu})</span>
        <button type="button" class="misi-preview-link" id="btnMisiSeeWeekly">Lihat Semua →</button>
      </div>
      <div class="misi-preview-grid">
        ${previewItems.map((m) => {
          const barCls = m.selesai ? "is-done" : m.progres > 0 ? "is-prog" : "";
          return `
            <div class="misi-mini-card ${m.bisaKlaim ? "is-ready" : ""}" data-open-weekly="1" title="Klik untuk membuka tab Misi Mingguan">
              <div class="misi-mini-title"><span>${m.ikon}</span> ${esc(m.judul)}</div>
              <div class="misi-prog-row compact">
                <div class="misi-bar-track"><div class="misi-bar-fill ${barCls}" style="width:${m.persen}%"></div></div>
                <span class="misi-prog-txt">${formatMisiProgress(m, true)}</span>
              </div>
              <div class="misi-reward">Hadiah: <b class="misi-reward-val">${esc(formatMisiReward(m))}</b>${m.bisaKlaim ? ` <span class="misi-mini-claim">• Siap Klaim!</span>` : ""}</div>
            </div>`;
        }).join("")}
      </div>` : `
      <div class="misi-weekly-note">
        ℹ️ Misi mingguan akan direset otomatis saat memasuki minggu berikutnya (setelah Hari ${data.hariResetMingguan}).
      </div>`;

    showOverlay(`
      <div class="comic-card misi-modal">
        <div class="misi-head">
          <div class="misi-head-left">
            ${clipboardSvg}
            <h2 class="misi-title">MISI HARIAN &amp; MINGGUAN</h2>
          </div>
          <button type="button" class="misi-close-btn" id="btnCloseOverlay">✕ Tutup</button>
        </div>
        <div class="misi-body">
          <div class="misi-tabs">
            <button type="button" class="misi-tab ${isHarian ? "active" : ""}" id="tabMisiHarian">
              Misi Harian (Reset: ${data.jamResetHarian})${data.siapKlaimHarian > 0 ? `<span class="misi-tab-badge">${data.siapKlaimHarian}</span>` : ""}
            </button>
            <button type="button" class="misi-tab ${!isHarian ? "active" : ""}" id="tabMisiMingguan">
              Misi Mingguan (Reset: Hari ${data.hariResetMingguan})${data.siapKlaimMingguan > 0 ? `<span class="misi-tab-badge">${data.siapKlaimMingguan}</span>` : ""}
            </button>
          </div>
          <div class="misi-list">
            ${listHtml}
          </div>
          ${previewHtml}
        </div>
      </div>`, "misi");

    $("btnCloseOverlay").onclick = closeOverlay;
    $("tabMisiHarian").onclick = () => openMisiOverlay("harian");
    $("tabMisiMingguan").onclick = () => openMisiOverlay("mingguan");
    if ($("btnMisiSeeWeekly")) {
      $("btnMisiSeeWeekly").onclick = () => openMisiOverlay("mingguan");
    }
    $("overlay").querySelectorAll("[data-open-weekly]").forEach((el) => {
      el.onclick = () => openMisiOverlay("mingguan");
    });
    $("overlay").querySelectorAll("[data-misi-id]").forEach((btn) => {
      btn.onclick = () => {
        const res = E.klaimMisi(state, btn.dataset.misiTipe, btn.dataset.misiId);
        showToast(res.pesan);
        render();
        openMisiOverlay(activeMisiTab);
      };
    });
  }

  // --- Toko Diamond, Top-Up Saweria (Wajib Login Supabase), Redeem & Tukar Diamond ---
  const SAWERIA_DEFAULT_URL = "https://saweria.co/Sidoarjo";
  let activeDiamondTab = "topup";
  let lastRedeemMsg = null; // { ok: boolean, text: string }
  let lastTopupMsg = null;  // { ok: boolean, text: string }
  let diamondPollTimer = null;
  let diamondClaimBusy = false;

  const DIAMOND_GEM_SVG = `<svg class="dm-gem-svg" viewBox="0 0 24 24" aria-hidden="true">
    <polygon points="12,21 2,9 6,4 18,4 22,9" fill="#38bdf8" stroke="#0c4a6e" stroke-width="1.8" stroke-linejoin="round"/>
    <polygon points="12,21 7,9 17,9" fill="#0ea5e9"/>
    <polygon points="6,4 12,4 7,9 2,9" fill="#bae6fd"/>
    <polygon points="12,4 18,4 22,9 17,9" fill="#7dd3fc"/>
    <polygon points="12,4 7,9 17,9" fill="#e0f2fe"/>
  </svg>`;

  function getPlayerId() {
    if (!DB?.isAuthenticated?.()) return null;
    return DB.getPlayerId() || null;
  }

  async function copyPlayerId({ silent = false } = {}) {
    const pid = getPlayerId();
    if (!pid) {
      if (!silent) {
        showToast("Silakan Login terlebih dahulu untuk melihat dan menyalin Player ID Anda.");
      }
      return false;
    }
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(pid);
        ok = true;
      }
    } catch (_) {}
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = pid;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        ta.remove();
      } catch (_) {}
    }
    if (!silent) {
      showToast(ok ? `📋 ID Pemain ${pid} disalin! Tempel di kolom PESAN Saweria.` : `ID Pemain kamu: ${pid}`);
    }
    return ok;
  }

  function stopDiamondPoll() {
    if (diamondPollTimer) {
      clearInterval(diamondPollTimer);
      diamondPollTimer = null;
    }
  }

  function startDiamondPoll() {
    if (diamondPollTimer) return;
    if (!DB?.isAuthenticated?.()) return;
    if (window.location?.protocol === "file:") return;
    diamondPollTimer = setInterval(() => {
      if (activeOverlayKind !== "diamond" || !DB?.isAuthenticated?.()) {
        stopDiamondPoll();
        return;
      }
      cekDiamondSaweria({ manual: false });
    }, 6000);
  }

  async function cekDiamondSaweria({ manual = false } = {}) {
    if (!DB?.isAuthenticated?.()) return 0;
    if (diamondClaimBusy) return 0;
    if (window.location?.protocol === "file:") {
      if (manual) {
        lastTopupMsg = {
          ok: false,
          text: "ℹ️ Sinkronisasi pembayaran Saweria aktif saat game dijalankan di Vercel (https://).",
        };
        if (activeOverlayKind === "diamond") openDiamondOverlay(activeDiamondTab, { skipAutoCheck: true });
      }
      return 0;
    }

    const playerId = getPlayerId();
    if (!playerId) return 0;
    diamondClaimBusy = true;
    try {
      const resp = await fetch(`/api/claim-diamond?playerId=${encodeURIComponent(playerId)}`, {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const data = await resp.json().catch(() => ({}));
      const prevBal = Math.max(0, Math.floor(Number(state.diamond) || 0));

      if (resp.ok && data?.success) {
        const serverBal =
          typeof data.balance === "number" && Number.isFinite(data.balance)
            ? Math.max(0, Math.floor(data.balance))
            : null;
        const newly = Math.max(0, Math.floor(Number(data.newlyCredited ?? data.diamond) || 0));

        if (serverBal !== null) {
          await DB.refreshProfileBalance();
          E.syncDiamondFromServer(
            state,
            serverBal,
            newly > 0 ? `Top-Up Saweria (${playerId})` : ""
          );
        }

        const gained = newly > 0 ? newly : (serverBal !== null && serverBal > prevBal ? serverBal - prevBal : 0);
        if (gained > 0) {
          const msg = `🎉 Pembayaran diterima! +${gained} Diamond masuk ke akun @${DB.getUser()?.username} (Saldo: ${state.diamond} DM)!`;
          lastTopupMsg = { ok: true, text: msg };
          showToast(msg);
          render();
          if (activeOverlayKind === "diamond") openDiamondOverlay(activeDiamondTab, { skipAutoCheck: true });
          return gained;
        }
      }

      if (manual) {
        if (data?.configured === false) {
          lastTopupMsg = {
            ok: false,
            text: "⚠️ SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di Vercel Environment Variables.",
          };
        } else {
          lastTopupMsg = {
            ok: true,
            text: `✅ Saldo tersinkron (${state.diamond.toLocaleString("id-ID")} DM). Belum ada pembayaran Saweria baru untuk ID ${playerId}.`,
          };
        }
        renderTopBar();
        if (activeOverlayKind === "diamond") openDiamondOverlay(activeDiamondTab, { skipAutoCheck: true });
      }
    } catch (_) {
      if (manual) {
        lastTopupMsg = {
          ok: false,
          text: "⚠️ Tidak bisa terhubung ke server pengecekan pembayaran saat ini.",
        };
        if (activeOverlayKind === "diamond") openDiamondOverlay(activeDiamondTab, { skipAutoCheck: true });
      }
    } finally {
      diamondClaimBusy = false;
    }
    return 0;
  }

  async function beliPaketDiamond(paketId) {
    // Proteksi Wajib Login sebelum membeli Diamond
    if (!DB?.isAuthenticated?.()) {
      showToast("Silakan Login atau Daftar akun terlebih dahulu untuk membeli Diamond agar Diamond masuk ke akun Anda.");
      openAuthOverlay("login", { returnTo: "diamond" });
      return;
    }

    const paket = (D.PAKET_DIAMOND || []).find((p) => p.paketId === paketId);
    if (!paket) {
      showToast("Paket Diamond tidak ditemukan.");
      return;
    }

    const saweriaUrl = D.CONFIG.SAWERIA_URL || SAWERIA_DEFAULT_URL;
    const pid = getPlayerId();
    if (!pid) {
      showToast("Player ID akun belum tersedia. Coba muat ulang profil akun Anda.");
      return;
    }

    // Salin ID pemain dari database ke clipboard lalu buka Saweria di tab baru
    copyPlayerId({ silent: true });
    window.open(saweriaUrl, "_blank", "noopener,noreferrer");

    const bonusTxt = paket.bonus > 0 ? ` (${paket.diamond} + ${paket.bonus} Bonus)` : "";
    lastTopupMsg = {
      ok: true,
      text: `📋 ID ${pid} otomatis disalin! Pilih nominal ${E.formatRp(paket.harga)} di Saweria untuk ${paket.total} Diamond${bonusTxt}, lalu TEMPEL ${pid} di kolom PESAN.`,
    };
    showToast(`🔗 Saweria dibuka! ID ${pid} disalin — tempel di kolom PESAN Saweria.`);
    startDiamondPoll();
    if (activeOverlayKind === "diamond") openDiamondOverlay(activeDiamondTab, { skipAutoCheck: true });
  }
  window.beliPaketDiamond = beliPaketDiamond;

  function openDiamondOverlay(tab = activeDiamondTab, { skipAutoCheck = false } = {}) {
    E.ensureDiamond(state);
    activeDiamondTab = tab === "tukar" ? "tukar" : "topup";
    const isTopup = activeDiamondTab === "topup";
    const isAuth = Boolean(DB?.isAuthenticated?.());
    const playerId = isAuth ? (getPlayerId() || "-") : "";
    const uname = isAuth ? `@${DB.getUser()?.username}` : "";
    const adTarget = Math.max(1, Number(D.CONFIG.IKLAN_PER_DIAMOND) || 5);
    const adCount = Math.min(adTarget, Math.max(0, state.iklanDiamondCount || 0));
    const adPct = Math.round((adCount / adTarget) * 100);

    const paketsHtml = (D.PAKET_DIAMOND || []).map((p) => `
      <div class="dm-pkg-card ${p.badge ? "is-featured" : ""}">
        ${p.badge ? `<span class="dm-pkg-badge">${esc(p.badge)}</span>` : ""}
        <div class="dm-pkg-ico">${p.ikon}</div>
        <div class="dm-pkg-name">${esc(p.nama)}</div>
        <div class="dm-pkg-amount">
          <b>${p.total}</b>${p.bonus > 0 ? `<span class="dm-pkg-bonus">${p.diamond} + ${p.bonus} Bonus</span>` : ""}
          <span class="dm-pkg-unit">Diamond (${E.formatRp(p.harga)})</span>
        </div>
        <div class="dm-pkg-desc">${esc(p.ket)}</div>
        ${
          isAuth
            ? `<button type="button" class="dm-btn-buy" data-paket-id="${esc(p.paketId)}">
                Beli • ${E.formatRp(p.harga)}
              </button>`
            : `<button type="button" class="dm-btn-buy is-locked" disabled title="Silakan Login terlebih dahulu untuk membeli Diamond">
                🔒 Wajib Login • ${E.formatRp(p.harga)}
              </button>`
        }
      </div>`).join("");

    const stokRusak = state.stok.filter((i) => i.kondisi < 100);
    const exchangeHtml = (D.TUKAR_DIAMOND || []).map((it) => {
      const cukup = state.diamond >= it.biaya;
      const isRestorasi = it.id === "percepat_restorasi";
      const isEnergi = it.id === "isi_energi";
      const energiPenuh = isEnergi && state.energi >= E.energiMaks(state);
      const noRestorasiItem = isRestorasi && stokRusak.length === 0;
      const selectHtml = isRestorasi && stokRusak.length > 0
        ? `<select class="dm-item-select" id="selDmRestorasi" aria-label="Pilih barang untuk restorasi instan">
            ${stokRusak.map((s) => {
              const nm = D.TEMPLATE_MAP[s.templateId]?.nama || "Barang";
              return `<option value="${esc(s.uid)}">${esc(nm)} (${s.kondisi}%)</option>`;
            }).join("")}
          </select>`
        : "";
      const noteTxt = !isAuth
        ? `<div class="dm-ex-warn">Login akun terlebih dahulu untuk menukar saldo Diamond.</div>`
        : energiPenuh
        ? `<div class="dm-ex-warn">Energi sudah penuh (${state.energi}/${E.energiMaks(state)}).</div>`
        : noRestorasiItem
        ? `<div class="dm-ex-warn">Belum ada barang di stok dengan kondisi &lt; 100%.</div>`
        : "";

      return `
        <div class="dm-ex-card">
          <div class="dm-ex-ico">${it.ikon}</div>
          <div class="dm-ex-main">
            <div class="dm-ex-title">${esc(it.nama)}</div>
            <div class="dm-ex-desc">${esc(it.ket)}</div>
            ${selectHtml}
            ${noteTxt}
          </div>
          <div class="dm-ex-act">
            <div class="dm-ex-cost">${DIAMOND_GEM_SVG}<span>${it.biaya}</span></div>
            <button type="button" class="dm-btn-ex" data-tukar-id="${esc(it.id)}" ${!isAuth || !cukup || energiPenuh || noRestorasiItem ? "disabled" : ""}>
              Tukar
            </button>
          </div>
        </div>`;
    }).join("");

    const topIdentityOrGateHtml = isAuth
      ? `
        <div class="dm-pid-box">
          <div class="dm-pid-info">
            <div class="dm-pid-label">🆔 ID Pemain Akun Kamu${uname ? ` <span class="dm-pid-user">(${esc(uname)})</span>` : ""}:</div>
            <div class="dm-pid-hint">Tempel ID ini pada kolom <b>PESAN</b> di Saweria agar Diamond langsung masuk otomatis ke akun Supabase Anda!</div>
          </div>
          <div class="dm-pid-actions">
            <code class="dm-pid-code" id="txtPlayerId">${esc(playerId)}</code>
            <button type="button" class="dm-btn-copy" id="btnCopyPlayerId">📋 Salin ID</button>
            <button type="button" class="dm-btn-check" id="btnCheckSaweria" title="Sinkronkan saldo Diamond dari Supabase">🔄 Cek Saldo</button>
          </div>
        </div>`
      : `
        <div class="dm-auth-gate">
          <div class="dm-auth-gate-main">
            <span class="dm-auth-gate-ico">🔒</span>
            <div class="dm-auth-gate-txt">
              Silakan Login atau Daftar akun terlebih dahulu untuk membeli Diamond agar Diamond masuk ke akun Anda.
            </div>
          </div>
          <button type="button" class="dm-btn-login-now" id="btnDiamondLoginNow">🔑 Login Sekarang</button>
        </div>`;

    const bodyHtml = isTopup
      ? `
        ${topIdentityOrGateHtml}
        ${lastTopupMsg ? `<div class="dm-feedback ${lastTopupMsg.ok ? "ok" : "err"}" style="margin-bottom:10px">${esc(lastTopupMsg.text)}</div>` : ""}
        <div class="dm-pkg-grid">${paketsHtml}</div>
        <div class="dm-sec-divider"><span>📺 Diamond Gratis dari Iklan</span></div>
        <div class="dm-ad-box">
          <div class="dm-ad-main">
            <div class="dm-ad-title">Tonton ${adTarget} Iklan = <b>+1 Diamond</b> ${DIAMOND_GEM_SVG}</div>
            <div class="dm-ad-prog-row">
              <div class="dm-ad-track"><div class="dm-ad-fill" style="width:${adPct}%"></div></div>
              <span class="dm-ad-cnt">${adCount}/${adTarget} Iklan</span>
            </div>
            <div class="dm-ad-hint">${
              isAuth
                ? `Tonton iklan sponsor untuk mengisi progres. Saat mencapai ${adTarget}/${adTarget}, +1 Diamond langsung tersimpan di akun Supabase Anda!`
                : `Login akun terlebih dahulu agar bonus +1 Diamond dari iklan masuk ke akun Anda.`
            }</div>
          </div>
          <button type="button" class="dm-btn-ad" id="btnWatchDiamondAd">
            ${isAuth ? `🎬 Tonton Iklan (+1/${adTarget})` : `🔑 Login & Tonton Iklan`}
          </button>
        </div>
        <div class="dm-sec-divider"><span>🎁 Kode Redeem</span></div>
        <div class="dm-redeem-box">
          <form class="dm-redeem-row" id="dmRedeemForm">
            <input type="text" class="dm-redeem-input" id="inpRedeemCode" placeholder="${isAuth ? "Masukkan kode redeem..." : "Login dahulu untuk tukar kode redeem..."}" maxlength="32" autocomplete="off" ${!isAuth ? "disabled" : ""} />
            <button type="submit" class="dm-btn-redeem" id="btnRedeemSubmit">${isAuth ? "Tukar" : "🔑 Login"}</button>
          </form>
          ${lastRedeemMsg ? `<div class="dm-feedback ${lastRedeemMsg.ok ? "ok" : "err"}" id="dmRedeemMsg">${esc(lastRedeemMsg.text)}</div>` : ""}
          <div class="dm-redeem-hint-row">
            <span class="dm-redeem-hint">Belum punya kode redeem? Tanya langsung ke admin untuk mendapatkan kode terbaru.</span>
            <button type="button" class="dm-btn-chat" id="btnOpenChatAdmin">💬 Chat Admin</button>
          </div>
        </div>`
      : `
        ${!isAuth ? topIdentityOrGateHtml : ""}
        <div class="dm-ex-list">${exchangeHtml}</div>
        <div class="dm-ex-foot">Saldo akun kamu saat ini: <b>${state.diamond.toLocaleString("id-ID")} Diamond</b>. Semua penukaran langsung tersimpan di Cloud Supabase.</div>`;

    showOverlay(`
      <div class="comic-card dm-modal">
        <div class="dm-head">
          <div class="dm-head-left">
            <span class="dm-head-gem">${DIAMOND_GEM_SVG}</span>
            <h2 class="dm-title">TOKO DIAMOND</h2>
          </div>
          <div class="dm-head-right">
            <span class="dm-bal-pill">${DIAMOND_GEM_SVG}<b>${state.diamond.toLocaleString("id-ID")}</b></span>
            <button type="button" class="misi-close-btn" id="btnCloseOverlay">✕ Tutup</button>
          </div>
        </div>
        <div class="dm-body">
          <div class="dm-tabs">
            <button type="button" class="dm-tab ${isTopup ? "active" : ""}" id="tabDmTopup">
              💎 Top-Up &amp; Redeem
            </button>
            <button type="button" class="dm-tab ${!isTopup ? "active" : ""}" id="tabDmTukar">
              🔄 Tukar Diamond
            </button>
          </div>
          ${bodyHtml}
        </div>
      </div>`, "diamond");

    $("btnCloseOverlay").onclick = () => {
      lastRedeemMsg = null;
      lastTopupMsg = null;
      closeOverlay();
    };
    $("tabDmTopup").onclick = () => openDiamondOverlay("topup", { skipAutoCheck: true });
    $("tabDmTukar").onclick = () => openDiamondOverlay("tukar", { skipAutoCheck: true });

    if ($("btnDiamondLoginNow")) {
      $("btnDiamondLoginNow").onclick = () => openAuthOverlay("login", { returnTo: "diamond" });
    }
    if ($("btnCopyPlayerId")) {
      $("btnCopyPlayerId").onclick = () => copyPlayerId({ silent: false });
    }
    if ($("btnCheckSaweria")) {
      $("btnCheckSaweria").onclick = () => cekDiamondSaweria({ manual: true });
    }

    $("overlay").querySelectorAll("[data-paket-id]").forEach((btn) => {
      btn.onclick = () => beliPaketDiamond(btn.dataset.paketId);
    });

    if (isAuth) {
      startDiamondPoll();
      if (!skipAutoCheck) {
        cekDiamondSaweria({ manual: false });
      }
    }

    if ($("btnWatchDiamondAd")) {
      $("btnWatchDiamondAd").onclick = async () => {
        if (!DB?.isAuthenticated?.()) {
          openAuthOverlay("login", { returnTo: "diamond" });
          return;
        }
        const adBtn = $("btnWatchDiamondAd");
        if (adBtn) adBtn.disabled = true;
        window.Loak.Ads?.openDirectAd?.();
        const res = await E.tontonIklanDiamond(state);
        showToast(res.pesan);
        render();
        openDiamondOverlay("topup", { skipAutoCheck: true });
      };
    }

    if ($("dmRedeemForm")) {
      $("dmRedeemForm").onsubmit = async (e) => {
        e.preventDefault();
        if (!DB?.isAuthenticated?.()) {
          openAuthOverlay("login", { returnTo: "diamond" });
          return;
        }
        const val = $("inpRedeemCode")?.value || "";
        const subBtn = $("btnRedeemSubmit");
        if (subBtn) {
          subBtn.disabled = true;
          subBtn.textContent = "⏳...";
        }
        const res = await E.redeemKode(state, val);
        lastRedeemMsg = { ok: res.ok, text: res.pesan };
        showToast(res.pesan);
        render();
        openDiamondOverlay("topup", { skipAutoCheck: true });
      };
    }

    if ($("btnOpenChatAdmin")) {
      $("btnOpenChatAdmin").onclick = () => openChatAdminOverlay({ fromDiamond: true });
    }

    $("overlay").querySelectorAll("[data-tukar-id]").forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.dataset.tukarId;
        const targetUid = id === "percepat_restorasi" ? ($("selDmRestorasi")?.value || null) : null;
        btn.disabled = true;
        const res = await E.tukarDiamond(state, id, targetUid);
        showToast(res.pesan);
        render();
        if (res.ok && res.bukaPasar) {
          closeOverlay();
          openSumberOverlay("pasar_subuh");
          return;
        }
        openDiamondOverlay("tukar", { skipAutoCheck: true });
      };
    });
  }

  // --- Modal Chat Admin (riwayat sesi saat ini, tanpa menyimpan data pemain di localStorage) ---
  let adminChatSession = null;

  function loadAdminChat() {
    if (Array.isArray(adminChatSession) && adminChatSession.length > 0) return adminChatSession;
    adminChatSession = [
      {
        from: "admin",
        text: "Halo Juragan! 👋 Ada yang bisa dibantu? Silakan tanya soal kode redeem terbaru, kendala top-up Diamond, atau saran untuk Pasar Loak Sidomulyo.",
        ts: Date.now(),
      },
    ];
    return adminChatSession;
  }

  function saveAdminChat(msgs) {
    adminChatSession = msgs.slice(-40);
  }

  function formatChatTime(ts) {
    const d = new Date(ts || Date.now());
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  function buildAdminReply(text) {
    const low = String(text || "").toLowerCase();
    const waDigits = String(D.CONFIG.ADMIN_WA || "").replace(/\D/g, "");
    const extraKontak = waDigits
      ? " Kamu juga bisa lanjutkan lewat tombol WhatsApp Admin di bawah agar dibalas lebih cepat!"
      : D.CONFIG.ADMIN_CHAT_URL
      ? " Kamu juga bisa lanjutkan lewat tautan Kontak Admin di bawah."
      : " Klik tombol Salin Pesan di bawah bila ingin mengirimkannya langsung ke admin.";

    if (low.includes("redeem") || low.includes("kode") || low.includes("promo")) {
      return `Terima kasih sudah bertanya! Kode redeem dibagikan langsung oleh admin saat event atau melalui balasan resmi.${extraKontak}`;
    }
    if (low.includes("top") || low.includes("bayar") || low.includes("diamond") || low.includes("midtrans")) {
      return `Pesan kendala top-up Diamond kamu sudah dicatat. Sertakan nama akun/slot dan waktu transaksi saat menghubungi admin agar segera dicek.${extraKontak}`;
    }
    if (low.includes("bug") || low.includes("error") || low.includes("rusak") || low.includes("saran")) {
      return `Terima kasih atas laporan/sarannya! Tim admin sangat menghargai masukanmu untuk pengembangan Pasar Loak Sidomulyo.${extraKontak}`;
    }
    return `Pesanmu sudah diterima dan tersimpan di riwayat chat ini.${extraKontak}`;
  }

  function openChatAdminOverlay({ fromDiamond = false } = {}) {
    const adminName = D.CONFIG.ADMIN_NAME || "Admin Pasar Loak";
    const waDigits = String(D.CONFIG.ADMIN_WA || "").replace(/\D/g, "");
    const extUrl = String(D.CONFIG.ADMIN_CHAT_URL || "").trim();
    const msgs = loadAdminChat();
    const playerTag = DB?.isAuthenticated?.()
      ? `@${DB.getUser()?.username}`
      : `Slot ${E.getActiveSlot()} (Hari ${state.hari})`;

    const lastUserMsg = [...msgs].reverse().find((m) => m.from === "user");
    const draftWaText = lastUserMsg
      ? `Halo ${adminName}, saya ${playerTag} dari Simulator Pasar Loak.\n${lastUserMsg.text}`
      : `Halo ${adminName}, saya ${playerTag} dari Simulator Pasar Loak. Saya ingin bertanya tentang kode redeem terbaru.`;

    const bubblesHtml = msgs.map((m) => `
      <div class="chat-msg ${m.from === "user" ? "is-user" : "is-admin"}">
        <div class="chat-bubble">
          <div class="chat-text">${esc(m.text)}</div>
          <div class="chat-meta">${m.from === "user" ? "Kamu" : esc(adminName)} • ${formatChatTime(m.ts)}</div>
        </div>
      </div>`).join("");

    const waBtnHtml = waDigits
      ? `<a class="chat-ext-btn is-wa" href="https://wa.me/${waDigits}?text=${encodeURIComponent(draftWaText)}" target="_blank" rel="noopener noreferrer">📱 Lanjut ke WhatsApp Admin</a>`
      : extUrl
      ? `<a class="chat-ext-btn is-link" href="${esc(extUrl)}" target="_blank" rel="noopener noreferrer">💬 Hubungi Admin</a>`
      : `<button type="button" class="chat-ext-btn is-copy" id="btnCopyChatMsg">📋 Salin Pesan Terakhir</button>`;

    showOverlay(`
      <div class="comic-card chat-modal">
        <div class="chat-head">
          <div class="chat-head-left">
            <span class="chat-avatar">🧑‍💼</span>
            <div>
              <h2 class="chat-title">${esc(adminName)}</h2>
              <div class="chat-sub"><span class="chat-online-dot"></span> Siap membantu • ${esc(playerTag)}</div>
            </div>
          </div>
          <div class="chat-head-right">
            ${fromDiamond ? `<button type="button" class="chat-back-btn" id="btnChatBack">← Toko</button>` : ""}
            <button type="button" class="misi-close-btn" id="btnCloseOverlay">✕ Tutup</button>
          </div>
        </div>
        <div class="chat-body">
          <div class="chat-quick-row">
            <button type="button" class="chat-quick-btn" data-quick="Halo Admin, boleh minta info kode redeem terbaru?">🎁 Tanya Kode Redeem</button>
            <button type="button" class="chat-quick-btn" data-quick="Halo Admin, saya mengalami kendala saat top-up Diamond.">💎 Kendala Top-Up</button>
            <button type="button" class="chat-quick-btn" data-quick="Halo Admin, saya ingin lapor bug atau memberi saran.">🐞 Lapor Bug / Saran</button>
          </div>
          <div class="chat-thread" id="chatThread">${bubblesHtml}</div>
          <form class="chat-input-row" id="chatAdminForm">
            <input type="text" class="chat-input" id="inpChatMsg" placeholder="Tulis pesan untuk admin..." maxlength="300" autocomplete="off" />
            <button type="submit" class="chat-send-btn">Kirim</button>
          </form>
          <div class="chat-foot-actions">
            ${waBtnHtml}
            <button type="button" class="chat-clear-btn" id="btnClearChat" title="Bersihkan riwayat chat">🗑️ Bersihkan</button>
          </div>
        </div>
      </div>`, "chat-admin");

    const thread = $("chatThread");
    if (thread) thread.scrollTop = thread.scrollHeight;

    const sendMsg = (raw) => {
      const text = String(raw || "").trim();
      if (!text) return;
      const list = loadAdminChat();
      list.push({ from: "user", text, ts: Date.now() });
      list.push({ from: "admin", text: buildAdminReply(text), ts: Date.now() + 1 });
      saveAdminChat(list);
      openChatAdminOverlay({ fromDiamond });
    };

    $("btnCloseOverlay").onclick = closeOverlay;
    if ($("btnChatBack")) $("btnChatBack").onclick = () => openDiamondOverlay("topup");

    $("chatAdminForm").onsubmit = (e) => {
      e.preventDefault();
      sendMsg($("inpChatMsg")?.value);
    };

    $("overlay").querySelectorAll("[data-quick]").forEach((btn) => {
      btn.onclick = () => {
        const inp = $("inpChatMsg");
        if (inp) {
          inp.value = btn.dataset.quick;
          inp.focus();
        }
      };
    });

    if ($("btnCopyChatMsg")) {
      $("btnCopyChatMsg").onclick = async () => {
        try {
          await navigator.clipboard.writeText(draftWaText);
          showToast("📋 Pesan berhasil disalin! Silakan kirimkan ke admin.");
        } catch (_) {
          showToast("Gagal menyalin otomatis. Silakan salin pesan manual dari kolom chat.");
        }
      };
    }

    if ($("btnClearChat")) {
      $("btnClearChat").onclick = () => {
        adminChatSession = null;
        openChatAdminOverlay({ fromDiamond });
      };
    }
  }

  if ($("btnAccount")) {
    $("btnAccount").onclick = () => {
      if (DB?.isAuthenticated?.()) openAccountProfileOverlay();
      else openAuthOverlay("login", { returnTo: inGameSession ? "game" : "menu" });
    };
  }

  if ($("btnMisi")) {
    $("btnMisi").onclick = () => openMisiOverlay("harian");
  }

  if ($("btnSponsorAd")) {
    $("btnSponsorAd").onclick = () => {
      window.Loak.Ads?.openDirectAd?.();
      if (!state.ringkasanHari.bonusIklanDipakai) {
        state.ringkasanHari.bonusIklanDipakai = true;
        state.energi = Math.min(E.energiMaks(state) + 2, state.energi + 2);
        E.saveGame(state);
        renderTopBar();
        showToast("🎁 Terima kasih mendukung game! Kamu mendapat +2 Energi hari ini.");
      } else {
        showToast("🎁 Terima kasih sudah mengunjungi sponsor!");
      }
    };
  }
  $("btnHelp").onclick = () => openTutorialOverlay(0);
  function openGuestSaveWarningModal() {
    closeStoryModal();
    const wrap = document.createElement("div");
    wrap.className = "story-modal-backdrop darto-backdrop";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-labelledby", "guestSaveWarnTitle");
    wrap.innerHTML = `
      <div class="darto-dialog-card">
        <div class="darto-dialog-head">
          <div class="darto-head-title" id="guestSaveWarnTitle">💾 SIMPAN DATA &amp; LOGIN AKUN</div>
          <button type="button" class="s2-close-x" id="btnCloseGuestWarnX" aria-label="Tutup">✕ Tutup</button>
        </div>
        <div class="s2-parchment-body" style="gap:10px">
          <div class="darto-badge" style="align-self:flex-start">⚠️ Peringatan Mode Tamu</div>
          <p class="darto-speech-txt" style="margin:0">
            Jika kamu belum login ke akun terlebih dahulu, <b>data permainan berisiko hilang saat game di-update</b> atau cache browser dibersihkan.
          </p>
          <p class="darto-speech-txt" style="margin:0;color:#5c3416;font-size:0.86rem">
            Disarankan untuk <b>Login / Daftar akun</b> terlebih dahulu agar seluruh progres toko, barang, dan saldo Diamond tersimpan aman di Cloud Supabase!
          </p>
        </div>
        <div class="s2-wood-foot" style="gap:8px;flex-wrap:wrap">
          <button type="button" class="s2-cta-btn" id="btnGuestWarnLogin" style="flex:1;min-width:170px">🔑 Login / Daftar Akun</button>
          <button type="button" class="adm-btn" id="btnGuestWarnSkip" style="padding:10px 14px">Lanjut Tanpa Login</button>
        </div>
      </div>`;

    document.body.appendChild(wrap);
    storyModalEl = wrap;
    storyModalOpen = true;
    syncTouchPadVisibility();

    wrap.addEventListener("click", (e) => {
      if (e.target === wrap) closeStoryModal();
    });
    wrap.querySelector("#btnCloseGuestWarnX").onclick = closeStoryModal;
    wrap.querySelector("#btnGuestWarnLogin").onclick = () => {
      closeStoryModal();
      openAuthOverlay("login", { returnTo: "game" });
    };
    wrap.querySelector("#btnGuestWarnSkip").onclick = () => {
      closeStoryModal();
      openSlotsOverlay({ mode: "save", fromMenu: false });
    };
  }

  $("btnSlots").onclick = async () => {
    if (!DB?.isAuthenticated?.()) {
      openGuestSaveWarningModal();
      return;
    }
    await E.saveGame(state, E.getActiveSlot(), { immediate: true });
    openSlotsOverlay({ mode: "save", fromMenu: false });
  };
  let santaVisitEl = null;
  let santaClaimInFlight = false;
  let santaWatcherTimer = null;

  function hasClaimedSantaOnce() {
    return Boolean(state && (state.santaGiftClaimed === true || (Number(state.santaGiftLastDay) || 0) > 0));
  }

  function spawnSantaVisit({ force = false } = {}) {
    if (santaVisitEl || !inGameSession || !state) return;
    const isDec = new Date().getMonth() === 11;
    if (!force && !isDec) return;
    if (!force && hasClaimedSantaOnce()) return;

    const host = document.querySelector(".stage-wrap") || document.body;
    const el = document.createElement("div");
    el.className = "santa-visit-wrap is-walking-in";
    el.id = "santaVisit";
    el.innerHTML = `
      <div class="santa-gift-card" role="dialog" aria-label="Hadiah Natal dari Santa Claus">
        <div class="santa-card-top">
          <div class="santa-medallion">
            <img src="assets/santa_claus.jpg" alt="Santa Claus" class="santa-medallion-img" />
          </div>
          <div>
            <div class="santa-gift-title">Ho Ho Ho! Hadiah Natal!</div>
            <div class="santa-gift-sub">Santa datang 1× khusus untukmu!</div>
          </div>
        </div>
        <div class="santa-gift-rewards">
          <span>💰 <b>+Rp10.000</b></span>
          <span>💎 <b>+1 Diamond</b></span>
        </div>
        <button type="button" class="santa-claim-btn" id="btnClaimSanta">🎁 Terima Hadiah</button>
      </div>
      <div class="santa-figure" aria-hidden="true">
        <svg viewBox="0 0 64 82" class="santa-walk-svg">
          <ellipse cx="32" cy="75" rx="18" ry="5" fill="rgba(22,10,4,0.38)"/>
          <!-- Karung hadiah di punggung -->
          <path d="M40 30 Q58 26 57 48 Q56 59 42 56 Z" fill="#9c6f3e" stroke="#3b2310" stroke-width="2.4"/>
          <rect x="46" y="21" width="9" height="9" rx="1.5" fill="#facc15" stroke="#3b2310" stroke-width="1.8" transform="rotate(10 50 25)"/>
          <rect x="42" y="18" width="5" height="11" rx="2.5" fill="#fffdf8" stroke="#3b2310" stroke-width="1.6" transform="rotate(-18 44 23)"/>
          <path d="M41 21 L45 25" stroke="#dc2626" stroke-width="2"/>
          <!-- Sepatu & kaki -->
          <rect x="22" y="55" width="8" height="18" rx="3.5" fill="#2b1e16" stroke="#1f140d" stroke-width="2.2" class="santa-leg-a"/>
          <rect x="33" y="55" width="8" height="18" rx="3.5" fill="#2b1e16" stroke="#1f140d" stroke-width="2.2" class="santa-leg-b"/>
          <!-- Badan mantel merah -->
          <rect x="17" y="30" width="29" height="28" rx="11" fill="#cc2929" stroke="#3b1d12" stroke-width="2.5"/>
          <rect x="28.5" y="31" width="6" height="26" fill="#fffdf8"/>
          <rect x="16" y="45" width="31" height="5.5" rx="2" fill="#2b1e16" stroke="#1f140d" stroke-width="1.5"/>
          <rect x="27" y="44" width="9" height="7.5" rx="1.5" fill="#facc15" stroke="#5c3a08" stroke-width="1.6"/>
          <rect x="16" y="53" width="31" height="5.5" rx="3" fill="#fffdf8" stroke="#3b1d12" stroke-width="1.6"/>
          <!-- Lengan & kado -->
          <rect x="9" y="34" width="9" height="15" rx="4.5" fill="#b82222" stroke="#3b1d12" stroke-width="2.2" class="santa-arm-a"/>
          <rect x="4" y="29" width="10" height="10" rx="2" fill="#f59e0b" stroke="#3b1d12" stroke-width="1.8"/>
          <rect x="8" y="29" width="2" height="10" fill="#dc2626"/>
          <rect x="4" y="33" width="10" height="2" fill="#dc2626"/>
          <!-- Kepala & jenggot putih -->
          <circle cx="31.5" cy="19" r="11" fill="#f2c4a0" stroke="#3b1d12" stroke-width="2.4"/>
          <path d="M21 20 Q20 38 31.5 39 Q43 38 42 20 Q36 27 31.5 24 Q27 27 21 20 Z" fill="#fffdf8" stroke="#3b1d12" stroke-width="2"/>
          <circle cx="27.5" cy="17.5" r="1.4" fill="#2b1b12"/>
          <circle cx="34.5" cy="17.5" r="1.4" fill="#2b1b12"/>
          <circle cx="31" cy="20.5" r="2.2" fill="#e07a6a"/>
          <!-- Topi Santa -->
          <path d="M20 14 Q28 -2 46 11 L43 16 Z" fill="#cc2929" stroke="#3b1d12" stroke-width="2.2"/>
          <rect x="19" y="11" width="25" height="5.5" rx="3" fill="#fffdf8" stroke="#3b1d12" stroke-width="2"/>
          <circle cx="46" cy="13" r="4" fill="#fffdf8" stroke="#3b1d12" stroke-width="1.8"/>
        </svg>
      </div>`;

    host.appendChild(el);
    santaVisitEl = el;
    // Animasi berjalan pelan menuju pemain lalu berhenti sambil melambai
    requestAnimationFrame(() => el.classList.add("is-arrived"));
    setTimeout(() => {
      if (santaVisitEl === el) el.classList.remove("is-walking-in");
    }, 2800);

    const dismissSanta = () => {
      if (!santaVisitEl) return;
      const node = santaVisitEl;
      node.classList.remove("is-arrived");
      node.classList.add("is-leaving");
      santaVisitEl = null;
      setTimeout(() => {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 1400);
    };

    const claimBtn = el.querySelector("#btnClaimSanta");
    if (claimBtn) {
      claimBtn.onclick = async () => {
        if (santaClaimInFlight) return;
        santaClaimInFlight = true;
        claimBtn.disabled = true;
        claimBtn.textContent = "⏳ Mengambil hadiah...";

        try {
          if (!force && hasClaimedSantaOnce()) {
            showToast("🎅 Hadiah Santa hanya datang 1 kali dan sudah kamu terima!");
            dismissSanta();
            return;
          }

          state.uang = (Number(state.uang) || 0) + 10000;
          if (state.ringkasanHari) {
            state.ringkasanHari.pemasukan = (state.ringkasanHari.pemasukan || 0) + 10000;
          }
          state.santaGiftLastDay = Math.max(1, Math.floor(Number(state.hari) || 1));
          state.santaGiftClaimed = true;

          // Sinkronkan +1 Diamond ke Supabase jika sudah login akun
          if (DB?.isAuthenticated?.() && typeof DB.adjustDiamond === "function") {
            const dRes = await DB.adjustDiamond(1, "hadiah_natal_santa");
            if (dRes?.ok && typeof dRes.diamond === "number") {
              state.diamond = dRes.diamond;
            } else {
              state.diamond = (Number(state.diamond) || 0) + 1;
            }
          } else {
            state.diamond = (Number(state.diamond) || 0) + 1;
          }

          await E.saveGame(state, E.getActiveSlot(), { immediate: true });
          renderTopBar();
          if (stage2SceneEl) renderStage2Scene();
          showToast("🎅 Ho Ho Ho! Santa memberi +Rp10.000 & +1 💎 Diamond!");
        } finally {
          santaClaimInFlight = false;
          dismissSanta();
        }
      };
    }
  }

  function startSantaWatcher() {
    if (santaWatcherTimer) return;
    let inGameSec = 0;
    santaWatcherTimer = setInterval(() => {
      if (!inGameSession || !state) { inGameSec = 0; return; }
      if (new Date().getMonth() !== 11) return;
      if (overlayOpen || storyModalOpen || santaVisitEl) return;
      if (hasClaimedSantaOnce()) return;
      inGameSec += 1;
      if (inGameSec >= 12) {
        inGameSec = 0;
        spawnSantaVisit();
      }
    }, 1000);
  }
  startSantaWatcher();

  function startSeason2LiveWatcher() {
    if (s2LiveWatcherTimer) return;
    const check = () => {
      if (!inGameSession || s2AutoBroadcastTriggered) return;
      if (!isSeason2PremiereLive()) return;
      if (isSeason2TeaserWatched()) {
        s2AutoBroadcastTriggered = true;
        return;
      }
      // Jangan memotong dialog story yang sudah terbuka (modal teaser punya timer transisi sendiri)
      if (storyModalOpen) return;
      s2AutoBroadcastTriggered = true;
      renderTopBar();
      showToast("🔴 Tayang Perdana Season 2 dimulai sekarang!");
      openSeason2TeaserModal({ autoPlay: true });
    };
    s2LiveWatcherTimer = setInterval(check, 1000);
  }
  startSeason2LiveWatcher();

  $("btnTren").onclick = openTrenOverlay;
  $("btnKatalog").onclick = () => openKatalogOverlay("katalog");
  if ($("btnSeason2Event")) $("btnSeason2Event").onclick = () => openSeason2TeaserModal();
  if (isLocalAdminAllowed) {
    if ($("btnAdminTest")) {
      $("btnAdminTest").classList.remove("hidden");
      $("btnAdminTest").onclick = openAdminTestModal;
    }
    if ($("mmAdminTestItem")) $("mmAdminTestItem").classList.remove("hidden");
  }
  $("btnReset").onclick = () => {
    const slotNum = E.getActiveSlot();
    if (confirm(`Ulangi permainan di Slot ${slotNum} dari Hari #1?`)) {
      state = E.resetGame();
      lastShownMinute = -1;
      questDismissed = false;
      closeOverlay();
      world.resetPosition();
      world.spawnAmbientWalkers();
      showToast(`Slot ${slotNum} direset.`);
      render();
      openTutorialOverlay(0);
    }
  };

  // Dropdown Menu Navbar khusus HP
  function closeMobileMenu() {
    const dd = $("mobileDropdown");
    const btn = $("btnMobileMenu");
    if (dd) dd.classList.add("hidden");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }
  function toggleMobileMenu() {
    const dd = $("mobileDropdown");
    const btn = $("btnMobileMenu");
    if (!dd || !btn) return;
    const willOpen = dd.classList.contains("hidden");
    dd.classList.toggle("hidden", !willOpen);
    btn.setAttribute("aria-expanded", willOpen ? "true" : "false");
  }
  if ($("btnMobileMenu")) {
    $("btnMobileMenu").onclick = (e) => {
      e.stopPropagation();
      toggleMobileMenu();
    };
  }
  if ($("mobileDropdown")) {
    $("mobileDropdown").querySelectorAll("[data-proxy]").forEach((item) => {
      item.onclick = () => {
        const targetId = item.dataset.proxy;
        closeMobileMenu();
        const targetBtn = $(targetId);
        if (targetBtn) targetBtn.click();
      };
    });
  }
  document.addEventListener("click", (e) => {
    const wrap = $("mobileMenuWrap");
    if (wrap && !wrap.contains(e.target)) closeMobileMenu();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMobileMenu();
  });

  render();

  // --- Deteksi Update Otomatis (version.json) & Bonus Kompensasi +Rp30.000 ---
  let CURRENT_SESSION_VERSION = null;
  let inGameSession = false;
  let forceUpdateShown = false;
  let updateToastTimer = null;

  function showUpdateToast(msg) {
    const el = $("updateToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    requestAnimationFrame(() => el.classList.add("show"));
    clearTimeout(updateToastTimer);
    updateToastTimer = setTimeout(() => {
      el.classList.remove("show");
      setTimeout(() => el.classList.add("hidden"), 280);
    }, 4500);
  }

  function showForceUpdateModal() {
    if (forceUpdateShown) return;
    forceUpdateShown = true;
    const overlay = $("forceUpdateOverlay");
    if (!overlay) return;
    overlay.classList.remove("hidden");
    const btn = $("btnForceReload");
    if (btn) {
      btn.onclick = async () => {
        btn.disabled = true;
        btn.textContent = "⏳ Menyimpan progres sebelum memuat ulang...";
        try {
          if (inGameSession && state && DB?.isAuthenticated?.()) {
            await E.saveGame(state, E.getActiveSlot(), { immediate: true });
            if (typeof DB.flushPendingSave === "function") await DB.flushPendingSave();
          }
        } catch (_) {}
        location.href = location.pathname + "?v=" + Date.now();
      };
    }
  }

  function tryGrantUpdateBonus() {
    if (!inGameSession || !CURRENT_SESSION_VERSION || !E.berikanBonusUpdate) return;
    const res = E.berikanBonusUpdate(state, CURRENT_SESSION_VERSION);
    if (res?.rewarded) {
      renderTopBar();
      showUpdateToast("🎉 Update Selesai! Bonus kompensasi +Rp30.000 telah ditambahkan.");
    }
  }

  async function fetchBuildVersion() {
    if (window.location?.protocol === "file:") return null;
    try {
      const resp = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
      if (!resp.ok) return null;
      const data = await resp.json().catch(() => null);
      const ver = String(data?.version || "").trim();
      return ver || null;
    } catch (_) {
      return null;
    }
  }

  async function checkForGameUpdate() {
    if (forceUpdateShown) return;
    const latest = await fetchBuildVersion();
    if (!latest) return;
    if (!CURRENT_SESSION_VERSION) {
      CURRENT_SESSION_VERSION = latest;
      tryGrantUpdateBonus();
      return;
    }
    if (latest !== CURRENT_SESSION_VERSION) {
      showForceUpdateModal();
    }
  }

  // Mulai pengecekan versi awal, berkala tiap 1 menit, dan saat tab aktif kembali
  checkForGameUpdate();
  setInterval(checkForGameUpdate, 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkForGameUpdate();
  });

  // Muat sesi Supabase Auth & profil dari PostgreSQL, lalu perbarui Menu Utama & saldo Diamond
  renderTopBar();
  openMainMenuOverlay();
  DB.checkStatus().then(async () => {
    E.ensureDiamond(state);
    renderTopBar();
    if (activeOverlayKind === "menu") {
      openMainMenuOverlay();
    }
    if (DB.isAuthenticated()) {
      await cekDiamondSaweria({ manual: false });
    }
  });
})();
