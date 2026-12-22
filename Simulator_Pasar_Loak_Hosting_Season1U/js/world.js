/**
 * SIMULATOR PASAR LOAK - DUNIA 2.5D SIDE-SCROLLING (world.js)
 * ------------------------------------------------------------------
 * Jalan pasar loak ilustrasi penuh layar (bergaya ligne-claire hangat)
 * di mana pemain bisa berjalan bebas ke kiri/kanan & sedikit maju/mundur
 * dengan WASD, tombol panah, klik/tap, atau D-pad, lalu menekan [E]
 * di depan tiap lapak untuk berinteraksi.
 */
window.Loak = window.Loak || {};

window.Loak.World = (() => {
  const WORLD_W = 2820;
  const IS_CHRISTMAS = new Date().getMonth() === 11;

  const STATIONS = [
    { id: "pasar_subuh",   type: "sumber",   label: "Pasar Subuh",    sub: "Berburu (⚡1)",   x: 260,  tarp: "#3b6e8c", stripe: "#f5ebd6", icon: "🌅", npcStyle: "seller" },
    { id: "garage_sale",   type: "sumber",   label: "Garage Sale",    sub: "Berburu (⚡1)",   x: 640,  tarp: "#b85d3b", stripe: "#f9edd7", icon: "🏡", npcStyle: "woman" },
    { id: "gudang_pailit", type: "sumber",   label: "Gudang Pailit",  sub: "Kotak Misteri",   x: 1020, tarp: "#6d5b4b", stripe: "#e6dcc5", icon: "📦", npcStyle: "seller" },
    { id: "etalase",       type: "etalase",  label: "Etalase Kamu",   sub: "Pajang & Jual",   x: 1400, tarp: "#2f6653", stripe: "#f2d096", icon: "🏪", npcStyle: null },
    { id: "bengkel",       type: "bengkel",  label: "Meja Bengkel",   sub: "Restorasi & Stok",x: 1780, tarp: "#8a5a32", stripe: "#f1dfc2", icon: "🔧", npcStyle: null },
    { id: "pengepul",      type: "sumber",   label: "Pengepul Darto", sub: "Tiket Rp25rb",    x: 2140, tarp: "#3d5575", stripe: "#e6eff5", icon: "🚚", npcStyle: "collector" },
    { id: "kasir",         type: "kasir",    label: "Kasir & Tidur",  sub: "Evaluasi & Utang",x: 2440, tarp: "#5a4e69", stripe: "#f4ece4", icon: "📒", npcStyle: null },
    { id: "pusat_kota",    type: "signpost", label: "Pusat Kota",     sub: "(Terkunci)",      x: 2700, tarp: "#9a6324", stripe: "#f6e5c3", icon: "🏙️", npcStyle: null },
  ];

  // Filter cahaya lembut sesuai 5 fase waktu
  const TIME_TINTS = {
    subuh: "rgba(92, 118, 172, 0.22)",
    pagi:  "rgba(255, 224, 168, 0.08)",
    siang: "rgba(255, 248, 220, 0.02)",
    sore:  "rgba(235, 138, 62, 0.18)",
    malam: "rgba(24, 34, 68, 0.42)",
  };

  function create(canvas, { getState, isPaused, onInteract, onTick }) {
    const ctx = canvas.getContext("2d");

    let viewW = window.innerWidth;
    let viewH = Math.max(240, window.innerHeight - 54);
    let curDpr = Math.min(window.devicePixelRatio || 1, 2);

    // Muat gambar latar belakang pasar + cache offscreen (normal + mirror) agar sambungan tidak nge-glitch
    let bgLoaded = false;
    let bgPatternCanvas = null;
    let bgPairW = 0;

    function rebuildBgCache() {
      if (!bgLoaded || !bgImg.naturalWidth || !viewH) return;
      // Potong 2px tepi kiri/kanan JPEG agar tidak ada garis tipis di sambungan
      const trim = 2;
      const srcW = Math.max(1, bgImg.naturalWidth - trim * 2);
      const srcH = bgImg.naturalHeight;
      const tileH = Math.max(1, Math.round(viewH));
      const tileW = Math.max(1, Math.round((srcW / srcH) * tileH));
      bgPairW = tileW * 2;

      const off = document.createElement("canvas");
      off.width = bgPairW;
      off.height = tileH;
      const octx = off.getContext("2d");
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = "high";

      // Tile kiri (normal)
      octx.drawImage(bgImg, trim, 0, srcW, srcH, 0, 0, tileW, tileH);
      // Tile kanan (mirror mulus, tepi kanan bertemu tepi kanan pada piksel bulat yang sama)
      octx.save();
      octx.translate(bgPairW, 0);
      octx.scale(-1, 1);
      octx.drawImage(bgImg, trim, 0, srcW, srcH, 0, 0, tileW, tileH);
      octx.restore();

      bgPatternCanvas = off;
    }

    const bgImg = new Image();
    bgImg.onload = () => {
      bgLoaded = true;
      rebuildBgCache();
    };
    bgImg.src = "assets/market_bg.jpg";
    if (bgImg.complete && bgImg.naturalWidth > 0) {
      bgLoaded = true;
    }

    const player = {
      x: 420,
      normY: 0.45, // 0 = pinggir lapak (belakang), 1 = depan jalan
      speedX: 310,
      speedY: 1.05,
      facing: 1,   // 1 = kanan, -1 = kiri
      moving: false,
      stepPhase: 0,
      target: null,         // { x, normY }
      pendingStation: null, // station yang akan dibuka begitu sampai
    };

    let camX = 0;
    let nearestStation = null;
    let time = 0;
    let lastTs = performance.now();

    const keys = {};
    const dpad = { up: false, down: false, left: false, right: false };

    // Partikel debu langkah kaki
    const dusts = [];

    // Partikel hujan
    const raindrops = Array.from({ length: 85 }, () => ({
      x: Math.random() * 1600,
      y: Math.random() * 900,
      len: 12 + Math.random() * 12,
      speed: 440 + Math.random() * 200,
    }));

    // NPC pembeli/pejalan kaki dengan status ekonomi (kaya / menengah / miskin)
    const STATUS_PALETTES = {
      kaya:     { shirt: "#6f4518", pants: "#1f1d1a", hat: "#1b1917", skin: "#d9a066", isPeci: true },
      menengah: { shirt: "#3d5a80", pants: "#2b2d42", hat: "#8d6338", skin: "#e0ac7c", isCap: true },
      miskin:   { shirt: "#8d8274", pants: "#57534e", hat: "#a89f91", skin: "#c68642", isCap: true },
    };
    const STATUS_LIST = ["miskin", "menengah", "kaya", "menengah", "miskin", "menengah"];

    let walkers = [];
    function spawnAmbientWalkers() {
      walkers = Array.from({ length: 6 }, (_, i) => {
        const stId = STATUS_LIST[i % STATUS_LIST.length];
        return {
          x: 200 + i * 420,
          normY: 0.15 + Math.random() * 0.7,
          tx: 150 + Math.random() * (WORLD_W - 300),
          speed: 45 + Math.random() * 35,
          facing: Math.random() < 0.5 ? 1 : -1,
          step: Math.random() * Math.PI * 2,
          wait: Math.random() * 2,
          mode: "wander",
          bubble: "",
          statusId: stId,
          pal: { ...STATUS_PALETTES[stId], isKerudung: i % 3 === 1 && stId !== "kaya" },
        };
      });
    }

    function spawnShoppers(count, statuses = []) {
      const etalase = STATIONS.find((s) => s.id === "etalase");
      const bubbles = ["Bagus nih!", "Berapa, Mas?", "Unik sekali!", "Barang antik!", "Cek dulu..."];
      const extra = Math.min(walkers.length, Math.max(2, count));
      for (let i = 0; i < extra; i++) {
        const w = walkers[i % walkers.length];
        const stId = statuses[i] || w.statusId || "menengah";
        w.statusId = stId;
        w.pal = { ...STATUS_PALETTES[stId], isKerudung: i % 3 === 1 && stId !== "kaya" };
        w.mode = "shop";
        w.tx = etalase.x - 95 + Math.random() * 190;
        w.normY = 0.12 + Math.random() * 0.35;
        w.speed = 105 + Math.random() * 35;
        w.wait = 6 + Math.random() * 4;
        w.bubble = stId === "kaya" ? "Wah, koleksi!" : stId === "miskin" ? "Ada yang murah?" : bubbles[i % bubbles.length];
      }
    }

    function resize() {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const nextW = Math.max(320, Math.round(rect.width));
      const nextH = Math.max(240, Math.round(rect.height));
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetBufW = Math.round(nextW * nextDpr);
      const targetBufH = Math.round(nextH * nextDpr);
      if (nextW === viewW && nextH === viewH && nextDpr === curDpr && canvas.width === targetBufW && canvas.height === targetBufH) {
        return;
      }
      viewW = nextW;
      viewH = nextH;
      curDpr = nextDpr;
      canvas.width = targetBufW;
      canvas.height = targetBufH;
      ctx.setTransform(curDpr, 0, 0, curDpr, 0, 0);
      rebuildBgCache();
    }
    resize();
    window.addEventListener("resize", resize);
    if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
      new ResizeObserver(() => resize()).observe(canvas.parentElement);
    }

    // Konversi koordinat Y walkable (pas di atas jalan tanah/paving market_bg.jpg)
    const roadTop = () => viewH * 0.785;
    const roadBot = () => viewH * 0.895;
    const normToScreenY = (ny) => roadTop() + ny * (roadBot() - roadTop());
    const depthScale = (ny) => (0.92 + ny * 0.22) * Math.max(0.72, Math.min(1.18, viewH / 600));

    // Input Keyboard
    window.addEventListener("keydown", (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", " ", "e"].includes(k)) {
        if (!isPaused()) e.preventDefault();
      }
      if ((k === "e" || k === " ") && !isPaused() && nearestStation) {
        triggerInteract(nearestStation);
        return;
      }
      keys[k] = true;
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        player.target = null;
        player.pendingStation = null;
      }
    });

    window.addEventListener("keyup", (e) => {
      keys[e.key.toLowerCase()] = false;
    });

    window.addEventListener("blur", () => {
      Object.keys(keys).forEach((k) => (keys[k] = false));
      dpad.up = dpad.down = dpad.left = dpad.right = false;
    });

    // Klik / Tap & Tahan-Geser (ramah layar sentuh HP) pada kanvas
    let pointerDragging = false;
    let sleepArrowRect = null;

    function updatePointerTarget(clientX, clientY, checkStallTap) {
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const wx = sx + camX;

      if (checkStallTap && sleepArrowRect) {
        const a = sleepArrowRect;
        if (sx >= a.x && sx <= a.x + a.w && sy >= a.y && sy <= a.y + a.h) {
          pointerDragging = false;
          walkToStation("kasir", true);
          return;
        }
      }

      if (checkStallTap) {
        const clicked = STATIONS.find(
          (s) => Math.abs(wx - s.x) < (s.id === "etalase" ? 132 : s.type === "signpost" ? 88 : 105) && sy >= viewH * 0.28 && sy <= roadTop() + 30
        );
        if (clicked) {
          pointerDragging = false;
          walkToStation(clicked.id, true);
          return;
        }
      }

      const ny = Math.max(0, Math.min(1, (sy - roadTop()) / Math.max(1, roadBot() - roadTop())));
      player.target = { x: Math.max(70, Math.min(WORLD_W - 70, wx)), normY: ny };
      player.pendingStation = null;
    }

    canvas.addEventListener("pointerdown", (e) => {
      if (isPaused()) return;
      pointerDragging = true;
      updatePointerTarget(e.clientX, e.clientY, true);
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!pointerDragging || isPaused()) return;
      updatePointerTarget(e.clientX, e.clientY, false);
    });

    const stopPointerDrag = () => { pointerDragging = false; };
    window.addEventListener("pointerup", stopPointerDrag);
    window.addEventListener("pointercancel", stopPointerDrag);

    function walkToStation(stationId, autoOpen = false) {
      const s = STATIONS.find((st) => st.id === stationId);
      if (!s) return;
      if (Math.abs(player.x - s.x) < 68 && player.normY < 0.55) {
        if (autoOpen) triggerInteract(s);
        return;
      }
      player.target = { x: s.x, normY: 0.22 };
      player.pendingStation = autoOpen ? s : null;
    }

    function triggerInteract(station) {
      player.target = null;
      player.pendingStation = null;
      Object.keys(keys).forEach((k) => (keys[k] = false));
      onInteract(station);
    }

    function updatePlayer(dt) {
      let mx = 0;
      let my = 0;
      if (keys["a"] || keys["arrowleft"] || dpad.left) mx -= 1;
      if (keys["d"] || keys["arrowright"] || dpad.right) mx += 1;
      if (keys["w"] || keys["arrowup"] || dpad.up) my -= 1;
      if (keys["s"] || keys["arrowdown"] || dpad.down) my += 1;

      let autoStepX = null;
      let autoStepY = null;
      if (mx === 0 && my === 0 && player.target) {
        const dx = player.target.x - player.x;
        const dy = player.target.normY - player.normY;
        const maxSX = player.speedX * dt;
        const maxSY = player.speedY * 0.85 * dt;
        if (Math.abs(dx) <= maxSX + 2 && Math.abs(dy) <= maxSY + 0.02) {
          player.x = player.target.x;
          player.normY = player.target.normY;
          const st = player.pendingStation;
          player.target = null;
          player.pendingStation = null;
          if (st) triggerInteract(st);
        } else {
          // Batasi langkah agar tidak overshoot atau bergetar bolak-balik di titik tujuan
          autoStepX = Math.sign(dx) * Math.min(Math.abs(dx), maxSX);
          autoStepY = Math.sign(dy) * Math.min(Math.abs(dy), maxSY);
          if (Math.abs(dx) > 1) mx = Math.sign(dx);
          if (Math.abs(dy) > 0.005) my = Math.sign(dy);
        }
      }

      if (mx !== 0 || my !== 0) {
        const stepX = autoStepX !== null ? autoStepX : mx * player.speedX * dt;
        const stepY = autoStepY !== null ? autoStepY : my * player.speedY * dt;
        player.x = Math.max(60, Math.min(WORLD_W - 60, player.x + stepX));
        player.normY = Math.max(0, Math.min(1, player.normY + stepY));
        if (Math.abs(stepX) > 0.5) player.facing = Math.sign(stepX);
        player.moving = true;
        const prevSin = Math.sin(player.stepPhase);
        player.stepPhase += dt * 11;
        // Debu kecil tiap langkah
        if (prevSin < 0 && Math.sin(player.stepPhase) >= 0 && dusts.length < 18) {
          dusts.push({ x: player.x - player.facing * 8, normY: player.normY, life: 0.45, r: 4 + Math.random() * 3 });
        }
      } else {
        player.moving = false;
      }

      // Kamera halus mengikuti pemain
      const maxCam = Math.max(0, WORLD_W - viewW);
      const targetCam = Math.max(0, Math.min(maxCam, player.x - viewW * 0.5));
      camX += (targetCam - camX) * Math.min(1, dt * 7);

      // Stasiun terdekat
      nearestStation = null;
      let best = 105;
      for (const s of STATIONS) {
        const d = Math.abs(player.x - s.x);
        if (d < best && player.normY < 0.72) {
          best = d;
          nearestStation = s;
        }
      }
    }

    function updateWalkers(dt) {
      for (const w of walkers) {
        const dx = w.tx - w.x;
        if (Math.abs(dx) < 10) {
          w.wait -= dt;
          if (w.wait <= 0) {
            w.mode = "wander";
            w.bubble = "";
            w.speed = 45 + Math.random() * 35;
            w.tx = 120 + Math.random() * (WORLD_W - 240);
            w.normY = 0.12 + Math.random() * 0.72;
            w.wait = 1.5 + Math.random() * 3;
          }
        } else {
          w.facing = Math.sign(dx);
          w.x += w.facing * w.speed * dt;
          w.step += dt * (w.speed * 0.12);
        }
      }
      for (let i = dusts.length - 1; i >= 0; i--) {
        dusts[i].life -= dt;
        dusts[i].r += dt * 7;
        if (dusts[i].life <= 0) dusts.splice(i, 1);
      }
    }

    // --- Helper Gambar Ligne-Claire ---
    function drawBackground(renderCamX) {
      if (bgLoaded && !bgPatternCanvas) rebuildBgCache();
      // Bersihkan seluruh buffer kanvas terlebih dahulu agar tidak pernah ada jejak gambar (smearing)
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();

      // Langit / dasar hangat fallback
      const grad = ctx.createLinearGradient(0, 0, 0, viewH);
      grad.addColorStop(0, "#f5e3c3");
      grad.addColorStop(0.55, "#e6cfa8");
      grad.addColorStop(0.68, "#d7be96");
      grad.addColorStop(1, "#c4a77d");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, viewW, viewH);

      if (bgPatternCanvas && bgPairW > 0) {
        // Gambar dari cache offscreen dengan koordinat piksel bulat agar sambungan tidak berkedip
        const startX = -(((renderCamX % bgPairW) + bgPairW) % bgPairW);
        for (let dx = startX; dx < viewW; dx += bgPairW) {
          ctx.drawImage(bgPatternCanvas, Math.floor(dx), 0, bgPairW, Math.ceil(viewH));
        }
      }

      // Sedikit vignette lembut di tepi bawah agar pill navigasi terbaca jelas
      const rg = ctx.createLinearGradient(0, viewH * 0.88, 0, viewH);
      rg.addColorStop(0, "rgba(45, 32, 18, 0)");
      rg.addColorStop(1, "rgba(45, 32, 18, 0.28)");
      ctx.fillStyle = rg;
      ctx.fillRect(0, viewH * 0.88, viewW, viewH * 0.12);
    }

    function drawStations(state, renderCamX) {
      const D = window.Loak.DATA;
      const curbY = Math.round(roadTop() - 4);
      const signY = Math.round(viewH * 0.365);

      for (const s of STATIONS) {
        const sx = Math.round(s.x - renderCamX);
        if (sx < -220 || sx > viewW + 220) continue;

        const isNear = nearestStation?.id === s.id;

        // Papan Penunjuk Arah Pusat Kota di ujung kanan map (tidak menghalangi jalan)
        if (s.type === "signpost") {
          const unlocked = Boolean(state.season2TeaserUnlocked || (state.utang ?? 1) <= 0);
          const nowMs = Date.now();
          const premiereMs = Date.UTC(new Date().getFullYear(), 11, 22, 10, 0, 0); // 22 Des 17.00 WIB
          const isLiveNow = nowMs >= premiereMs;
          const remHours = Math.max(0, Math.ceil((premiereMs - nowMs) / 3600000));
          const subLabel = isLiveNow
            ? (state.season2TeaserWatched ? "(Selesai Ditonton)" : "(Live • 1× Putar)")
            : `(${remHours}j lagi)`;
          ctx.save();
          // Penanda lembut di tepi jalan
          ctx.fillStyle = isNear ? "rgba(242, 208, 150, 0.42)" : "rgba(251, 245, 232, 0.14)";
          ctx.strokeStyle = isNear ? "#d97706" : "rgba(59, 44, 30, 0.24)";
          ctx.lineWidth = isNear ? 2.2 : 1.1;
          ctx.beginPath();
          ctx.ellipse(sx, curbY + 10, isNear ? 42 : 30, isNear ? 9 : 7, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Bayangan tiang di trotoar
          ctx.fillStyle = "rgba(38, 25, 14, 0.3)";
          ctx.beginPath();
          ctx.ellipse(sx, curbY - 2, 22, 6, 0, 0, Math.PI * 2);
          ctx.fill();

          // Pondasi batu kecil
          ctx.fillStyle = "#8c8275";
          ctx.strokeStyle = "#3b2c1e";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.roundRect(sx - 14, curbY - 12, 28, 11, 4);
          ctx.fill();
          ctx.stroke();

          // Tiang kayu vertikal
          const postTop = curbY - 118;
          const postGrad = ctx.createLinearGradient(sx - 6, postTop, sx + 6, postTop);
          postGrad.addColorStop(0, "#8c582b");
          postGrad.addColorStop(0.5, "#6b3f1c");
          postGrad.addColorStop(1, "#4e2c11");
          ctx.fillStyle = postGrad;
          ctx.strokeStyle = "#2f1b0c";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(sx - 6, postTop, 12, 108, [4, 4, 1, 1]);
          ctx.fill();
          ctx.stroke();

          // Paku/tutup kuningan di pucuk tiang
          ctx.fillStyle = unlocked ? "#f5c451" : "#c89d54";
          ctx.beginPath();
          ctx.arc(sx, postTop - 2, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Papan panah kayu menunjuk ke kanan
          const boardY = postTop + 16;
          ctx.fillStyle = unlocked ? "#7c4a1d" : "#5e432b";
          ctx.strokeStyle = "#2b190b";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(sx - 34, boardY);
          ctx.lineTo(sx + 28, boardY);
          ctx.lineTo(sx + 44, boardY + 13);
          ctx.lineTo(sx + 28, boardY + 26);
          ctx.lineTo(sx - 34, boardY + 26);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Garis panah kecil di papan kayu
          ctx.fillStyle = unlocked ? "#fde68a" : "#d6c5ae";
          ctx.font = "bold 10.5px Segoe UI, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(unlocked ? "KOTA ➔" : "🔒 KOTA", sx + 2, boardY + 17);

          // Label ringkas di atas papan (rapi di layar HP 400px-412px)
          const lblW = 122;
          const lblH = 38;
          const lblY = postTop - 48;
          ctx.fillStyle = unlocked
            ? (isNear ? "#fde68a" : "rgba(255, 246, 214, 0.96)")
            : (isNear ? "#f2d096" : "rgba(235, 226, 210, 0.92)");
          ctx.strokeStyle = unlocked ? "#b45309" : (isNear ? "#2b1f14" : "#3b2c1e");
          ctx.lineWidth = isNear || unlocked ? 2.4 : 1.8;
          ctx.beginPath();
          ctx.roundRect(sx - lblW / 2, lblY, lblW, lblH, 9);
          ctx.fill();
          ctx.stroke();

          // Aksen warna tipis di kiri label
          ctx.fillStyle = unlocked ? "#d97706" : "#7c7267";
          ctx.beginPath();
          ctx.roundRect(sx - lblW / 2 + 5, lblY + 6, 5, 26, 2.5);
          ctx.fill();

          ctx.fillStyle = unlocked ? "#2b1606" : "#4a3e33";
          ctx.font = "bold 11.5px Segoe UI, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(isLiveNow ? "🏙️ Info Kota" : "🎬 Teaser S2", sx + 3, lblY + 17, 108);
          ctx.fillStyle = isLiveNow ? "#b45309" : "#92400e";
          ctx.font = "bold 9.5px Segoe UI, sans-serif";
          ctx.fillText(subLabel, sx + 3, lblY + 30.5, 108);

          // Prompt interaksi [E] saat dekat
          if (isNear && !isPaused()) {
            const bounce = Math.sin(time * 6) * 2.5;
            ctx.fillStyle = "#2b1f14";
            ctx.beginPath();
            ctx.roundRect(sx - 66, lblY - 30 + bounce, 132, 24, 8);
            ctx.fill();
            ctx.fillStyle = "#f9dc9c";
            ctx.font = "bold 11px Segoe UI, sans-serif";
            ctx.fillText("[E] Info Kota S2", sx, lblY - 14 + bounce, 124);
          }

          ctx.restore();
          continue;
        }

        // Penanda tikar/karpet lembut di depan lapak pada jalan
        ctx.fillStyle = isNear ? "rgba(242, 208, 150, 0.45)" : "rgba(251, 245, 232, 0.18)";
        ctx.strokeStyle = isNear ? "#d97706" : "rgba(59, 44, 30, 0.28)";
        ctx.lineWidth = isNear ? 2.5 : 1.2;
        ctx.beginPath();
        ctx.ellipse(sx, curbY + 12, isNear ? 58 : 44, isNear ? 12 : 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Khusus Etalase Kamu: lapak bambu & meja kayu bergaya ligne-claire dengan barang pajangan asli
        if (s.id === "etalase") {
          ctx.save();
          const Art = window.Loak.Art;
          const slots = state.etalase.slice(0, 6);
          const stallW = 248;
          const left = sx - stallW / 2;
          const tableY = curbY - 62;
          const roofY = signY + 46;
          const poleH = curbY - roofY;

          // Bayangan meja di tanah
          ctx.fillStyle = "rgba(38, 25, 14, 0.28)";
          ctx.beginPath();
          ctx.ellipse(sx, curbY + 4, stallW * 0.54, 10, 0, 0, Math.PI * 2);
          ctx.fill();

          // Tirai/dinding belakang tipis agar barang pajangan sangat jelas & menutupi sambungan latar
          ctx.fillStyle = "rgba(92, 62, 36, 0.58)";
          ctx.strokeStyle = "#3b2c1e";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.roundRect(left + 12, roofY + 18, stallW - 24, poleH - 18, 3);
          ctx.fill();
          ctx.stroke();

          // Rak kayu gantung di dinding belakang
          ctx.fillStyle = "#8d6338";
          ctx.fillRect(left + 28, roofY + 56, stallW - 56, 7);
          ctx.strokeRect(left + 28, roofY + 56, stallW - 56, 7);

          // Tiang bambu kiri & kanan (beruas)
          const drawBamboo = (bx) => {
            ctx.fillStyle = "#c49a5c";
            ctx.strokeStyle = "#3b2c1e";
            ctx.lineWidth = 2;
            ctx.fillRect(bx, roofY, 9, poleH + 2);
            ctx.strokeRect(bx, roofY, 9, poleH + 2);
            ctx.strokeStyle = "#6e4e26";
            ctx.lineWidth = 1.5;
            for (let ny = roofY + 26; ny < curbY - 12; ny += 30) {
              ctx.beginPath();
              ctx.moveTo(bx, ny);
              ctx.lineTo(bx + 9, ny);
              ctx.stroke();
            }
          };
          drawBamboo(left + 6);
          drawBamboo(left + stallW - 15);

          // Badan meja kayu & peti di bawahnya
          ctx.fillStyle = "#7c522d";
          ctx.strokeStyle = "#3b2c1e";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(left + 14, tableY + 8, stallW - 28, 54, 4);
          ctx.fill();
          ctx.stroke();

          // Peti kayu kecil di bawah meja
          ctx.fillStyle = "#a67b4b";
          ctx.fillRect(left + 28, tableY + 34, 52, 26);
          ctx.strokeRect(left + 28, tableY + 34, 52, 26);
          ctx.fillRect(left + 88, tableY + 38, 44, 22);
          ctx.strokeRect(left + 88, tableY + 38, 44, 22);
          ctx.fillRect(left + stallW - 78, tableY + 34, 50, 26);
          ctx.strokeRect(left + stallW - 78, tableY + 34, 50, 26);

          // Taplak kain biru-hijau menjuntai di atas meja (gaya pasar loak)
          ctx.fillStyle = "#3b6e8c";
          ctx.beginPath();
          ctx.roundRect(left + 8, tableY, stallW - 16, 26, [5, 5, 4, 4]);
          ctx.fill();
          ctx.stroke();
          // Permukaan atas meja yang lebih terang
          ctx.fillStyle = "#5289a8";
          ctx.beginPath();
          ctx.roundRect(left + 8, tableY, stallW - 16, 12, [5, 5, 1, 1]);
          ctx.fill();
          ctx.stroke();
          // Lis emas tipis di tepi taplak
          ctx.strokeStyle = "#e0b868";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(left + 10, tableY + 21);
          ctx.lineTo(left + stallW - 10, tableY + 21);
          ctx.stroke();

          // Gambar barang ASLI yang sedang dipajang di atas meja (plus label harga kecil!)
          if (slots.length) {
            const count = slots.length;
            const usableW = stallW - 36;
            const itemW = count <= 3 ? 62 : count === 4 ? 54 : 44;
            const itemH = Math.round(itemW * 0.8);
            const spacing = usableW / count;
            slots.forEach((slot, idx) => {
              const t = D.TEMPLATE_MAP[slot.item.templateId];
              const cx = left + 18 + spacing * (idx + 0.5);
              const iy = tableY + 6 - itemH;

              // Bayangan kecil barang di atas taplak
              ctx.fillStyle = "rgba(25, 18, 12, 0.28)";
              ctx.beginPath();
              ctx.ellipse(cx, tableY + 5, itemW * 0.36, 4.5, 0, 0, Math.PI * 2);
              ctx.fill();

              const img = Art?.getCanvasItemImage?.(t);
              if (img && img.complete && img.naturalWidth > 0) {
                ctx.drawImage(img, Math.round(cx - itemW / 2), Math.round(iy), itemW, itemH);
              } else {
                ctx.font = `${Math.round(itemW * 0.55)}px Segoe UI Emoji, sans-serif`;
                ctx.textAlign = "center";
                ctx.fillText(t?.ikon || "📦", cx, tableY - 4);
              }

              // Label harga kertas kecil di depan barang
              const hargaLbl = slot.harga >= 1000000
                ? `${(slot.harga / 1000000).toFixed(1)}jt`
                : `${Math.round(slot.harga / 1000)}rb`;
              ctx.fillStyle = "#fbf4e2";
              ctx.strokeStyle = "#3b2c1e";
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.roundRect(cx - 17, tableY + 7, 34, 12, 3);
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = "#2b1a0e";
              ctx.font = "bold 8px Segoe UI, sans-serif";
              ctx.textAlign = "center";
              ctx.fillText(hargaLbl, cx, tableY + 16);
            });
          } else {
            ctx.fillStyle = "rgba(251, 245, 232, 0.88)";
            ctx.strokeStyle = "#3b2c1e";
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.roundRect(sx - 68, tableY - 22, 136, 20, 6);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#5c4730";
            ctx.font = "italic 10px Segoe UI, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText("Kosong — tekan [E] pajang", sx, tableY - 9);
          }

          // Atap tenda belang hijau-krem milikmu
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(left - 6, roofY - 4, stallW + 12, 26, [8, 8, 3, 3]);
          ctx.fillStyle = "#2f6653";
          ctx.fill();
          ctx.clip();
          for (let bx = left - 6; bx < left + stallW + 12; bx += 28) {
            ctx.fillStyle = "#f2e5c6";
            ctx.fillRect(bx, roofY - 4, 14, 26);
          }
          ctx.restore();
          ctx.strokeStyle = isNear ? "#f59e0b" : "#3b2c1e";
          ctx.lineWidth = isNear ? 3 : 2.2;
          ctx.beginPath();
          ctx.roundRect(left - 6, roofY - 4, stallW + 12, 26, [8, 8, 3, 3]);
          ctx.stroke();

          // Plakat BUKA / TUTUP di kanan atas meja
          const open = !state.pasar.tutupMalam && (state.sore.sudahBuka || state.etalase.length > 0);
          ctx.fillStyle = open ? "#2f6f47" : "#7c3326";
          ctx.strokeStyle = "#e0b868";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(left + stallW - 60, tableY + 29, 52, 19, 5);
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = "#2b1a0e";
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = "#fff";
          ctx.font = "bold 9.5px Segoe UI, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(open ? "● BUKA" : "● TUTUP", left + stallW - 34, tableY + 41.5);

          // Dekorasi Natal pada Etalase Kamu (khusus Desember)
          if (IS_CHRISTMAS) {
            drawChristmasGarland(left - 2, roofY + 21, left + stallW + 2, 13, true, true, false);
            drawPoinsettiaPot(left - 14, curbY + 2);
            drawPoinsettiaPot(left + stallW + 14, curbY + 2);
          }

          // Notif tawaran pembeli
          if (state.sore.tawaranPending.length > 0) {
            const by = Math.sin(time * 6) * 3;
            ctx.fillStyle = "#b42318";
            ctx.strokeStyle = "#2b1a0e";
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.roundRect(sx - 56, signY - 62 + by, 112, 24, 8);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#fff";
            ctx.font = "bold 11px Segoe UI, sans-serif";
            ctx.fillText(`💬 ${state.sore.tawaranPending.length} Tawaran!`, sx, signY - 46 + by);
          }
          ctx.restore();
        }

        // Tali gantung tipis papan kayu
        ctx.strokeStyle = "#3b2c1e";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx - 52, signY - 10);
        ctx.lineTo(sx - 52, signY + 2);
        ctx.moveTo(sx + 52, signY - 10);
        ctx.lineTo(sx + 52, signY + 2);
        ctx.stroke();

        // Papan nama kayu gantung (gaya ligne-claire seperti gambar referensi)
        const minLv = s.type === "sumber" ? (D.SUMBER[s.id]?.minLevel || 1) : 1;
        const isLocked = s.type === "sumber" && (Math.floor(Number(state.level) || 1) < minLv);
        const isClosed = !isLocked && !!(state.pasar.tutupMalam && s.type === "sumber");
        const isSleepCall = !!(state.pasar.tutupMalam && s.id === "kasir");
        const pendingOffers = s.id === "etalase" ? (state.sore?.tawaranPending?.length || 0) : 0;
        ctx.fillStyle = isLocked || isClosed ? "rgba(218, 210, 196, 0.85)" : isNear || isSleepCall || pendingOffers > 0 ? "#f2d096" : "rgba(251, 245, 232, 0.94)";
        ctx.strokeStyle = isNear ? "#2b1f14" : "#3b2c1e";
        ctx.lineWidth = isNear ? 2.8 : 2;
        ctx.beginPath();
        ctx.roundRect(sx - 82, signY, 164, 40, 9);
        ctx.fill();
        ctx.stroke();

        // Aksen warna tipis di kiri papan
        ctx.fillStyle = isLocked || isClosed ? "#7c7267" : s.tarp;
        ctx.beginPath();
        ctx.roundRect(sx - 76, signY + 7, 6, 26, 3);
        ctx.fill();

        const labelTxt = s.id === "etalase" ? (String(state.namaWarung || "").trim() || s.label) : s.label;
        ctx.fillStyle = isLocked || isClosed ? "#5c5349" : "#2b1f14";
        ctx.font = "bold 12.5px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`${s.icon} ${labelTxt}`, sx + 4, signY + 18, 140);
        ctx.fillStyle = isLocked ? "#92400e" : isClosed ? "#a6261b" : isSleepCall ? "#236943" : pendingOffers > 0 ? "#b45309" : "#6e5a44";
        ctx.font = isLocked || isClosed || isSleepCall || pendingOffers > 0 ? "bold 10px Segoe UI, sans-serif" : "10.5px Segoe UI, sans-serif";
        ctx.fillText(
          isLocked ? `🔒 Terbuka Lv.${minLv}` : isClosed ? "🌙 TUTUP (Malam)" : isSleepCall ? "🌙 Waktunya Tidur!" : pendingOffers > 0 ? `🛎️ ${pendingOffers} Pembeli Menunggu!` : s.sub,
          sx + 4,
          signY + 32
        );

        // Prompt interaksi [E] saat dekat
        if (isNear && !isPaused()) {
          const bounce = Math.sin(time * 6) * 2.5;
          ctx.fillStyle = "#2b1f14";
          ctx.beginPath();
          ctx.roundRect(sx - 74, signY - 34 + bounce, 148, 25, 8);
          ctx.fill();
          ctx.fillStyle = "#f9dc9c";
          ctx.font = "bold 11.5px Segoe UI, sans-serif";
          ctx.fillText(`[E] Buka ${labelTxt}`, sx, signY - 17.5 + bounce, 140);
        }

        // Dekorasi Natal (Garland, Pita Merah, Lampu Hangat, Kaos Kaki & Poinsettia) di tiap lapak
        if (IS_CHRISTMAS && s.id !== "etalase") {
          drawChristmasGarland(sx - 98, signY + 62, sx + 98, 12, true, true, s.id === "pasar_subuh" || s.id === "garage_sale");
          if (s.id === "pasar_subuh" || s.id === "gudang_pailit" || s.id === "pengepul") {
            drawPoinsettiaPot(sx - 92, curbY + 4);
          }
        }
      }
    }

    function drawChristmasBow(bx, by, sc = 1) {
      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(sc, sc);
      ctx.strokeStyle = "#4c0e0e";
      ctx.lineWidth = 1.2;
      ctx.fillStyle = "#c82323";
      // Ekor pita
      ctx.beginPath();
      ctx.moveTo(-2, 2); ctx.lineTo(-7, 13); ctx.lineTo(-2, 10); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(2, 2); ctx.lineTo(7, 13); ctx.lineTo(2, 10); ctx.closePath();
      ctx.fill(); ctx.stroke();
      // Sayap kiri & kanan
      ctx.beginPath();
      ctx.ellipse(-6, 0, 6.2, 4.2, -0.22, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(6, 0, 6.2, 4.2, 0.22, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      // Simpul tengah
      ctx.fillStyle = "#e03535";
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    function drawChristmasStocking(x, y) {
      ctx.save();
      ctx.translate(x, y);
      ctx.strokeStyle = "#3b1d12";
      ctx.lineWidth = 1.2;
      ctx.fillStyle = "#c82828";
      ctx.beginPath();
      ctx.roundRect(-4.5, 2, 9, 13, 2);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-4.5, 11, 13.5, 6.5, 3);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#fdf8ef";
      ctx.beginPath();
      ctx.roundRect(-5.5, 0, 11, 4.5, 2);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    function drawPoinsettiaPot(x, y) {
      ctx.save();
      ctx.translate(x, y);
      ctx.strokeStyle = "#3b2314";
      ctx.lineWidth = 1.3;
      // Pot terakota
      ctx.fillStyle = "#b45a36";
      ctx.beginPath();
      ctx.moveTo(-8, -11); ctx.lineTo(8, -11); ctx.lineTo(6, 0); ctx.lineTo(-6, 0); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#c96a42";
      ctx.fillRect(-9.5, -14, 19, 4);
      ctx.strokeRect(-9.5, -14, 19, 4);
      // Daun hijau
      ctx.fillStyle = "#2d6a41";
      for (const ang of [-1.0, -0.35, 0.35, 1.0]) {
        ctx.save();
        ctx.translate(0, -16);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.ellipse(0, -6, 4.2, 7.2, 0, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      // Kelopak merah poinsettia
      ctx.fillStyle = "#c92a2a";
      for (const ang of [-0.7, 0, 0.7, 1.5, -1.5]) {
        ctx.save();
        ctx.translate(0, -18);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.ellipse(0, -4.5, 3, 5.5, 0, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.arc(0, -18, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawChristmasGarland(x1, y, x2, sag, withLights, withBows, withStockings) {
      const mx = (x1 + x2) / 2;
      const my = y + sag;
      ctx.save();
      // Daun pinus hijau berlapis
      ctx.lineCap = "round";
      ctx.strokeStyle = "#1c4028";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.quadraticCurveTo(mx, my, x2, y);
      ctx.stroke();

      ctx.strokeStyle = "#2f6b41";
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.quadraticCurveTo(mx, my - 1, x2, y);
      ctx.stroke();

      // Lampu peri kuning hangat & bola ornamen kecil
      if (withLights) {
        const count = 9;
        for (let i = 1; i < count; i++) {
          const t = i / count;
          const u = 1 - t;
          const px = u * u * x1 + 2 * u * t * mx + t * t * x2;
          const py = u * u * y + 2 * u * t * my + t * t * y;
          const twinkle = 0.65 + 0.35 * Math.sin(time * 4 + i * 1.4);
          if (i % 2 === 0) {
            ctx.fillStyle = `rgba(255, 224, 130, ${0.42 * twinkle})`;
            ctx.beginPath();
            ctx.arc(px, py + 5, 6.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#fff3b0";
            ctx.beginPath();
            ctx.arc(px, py + 5, 2.5, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = i % 3 === 0 ? "#d63333" : "#f0b429";
            ctx.strokeStyle = "#3b1d12";
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.arc(px, py + 6, 3.3, 0, Math.PI * 2);
            ctx.fill(); ctx.stroke();
          }
        }
      }

      if (withStockings) {
        drawChristmasStocking(x1 + 12, y + 6);
        drawChristmasStocking(x2 - 12, y + 6);
      }

      if (withBows) {
        drawChristmasBow(x1 + 4, y + 1, 0.85);
        drawChristmasBow(mx, y + sag * 0.52, 0.95);
        drawChristmasBow(x2 - 4, y + 1, 0.85);
      }
      ctx.restore();
    }

    function drawBust(x, y, pal, bob) {
      ctx.save();
      ctx.translate(x, y + bob);
      ctx.strokeStyle = "#3b2c1e";
      ctx.lineWidth = 2;
      // Bahu
      ctx.fillStyle = pal.shirt;
      ctx.beginPath();
      ctx.roundRect(-14, -14, 28, 22, [8, 8, 0, 0]);
      ctx.fill();
      ctx.stroke();
      // Kepala
      ctx.fillStyle = pal.skin;
      ctx.beginPath();
      ctx.arc(0, -24, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Penutup kepala
      ctx.fillStyle = pal.hat;
      if (pal.isPeci) {
        ctx.beginPath();
        ctx.roundRect(-10, -37, 20, 10, [4, 4, 1, 1]);
        ctx.fill();
        ctx.stroke();
      } else if (pal.isKerudung) {
        ctx.beginPath();
        ctx.arc(0, -26, 11.5, Math.PI * 0.9, Math.PI * 2.1);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, -27, 11, Math.PI, 0);
        ctx.fill();
        ctx.stroke();
        ctx.fillRect(-13, -28, 26, 3.5);
      }
      // Mata
      ctx.fillStyle = "#2b1f14";
      ctx.fillRect(-4, -24, 2, 2.5);
      ctx.fillRect(2, -24, 2, 2.5);
      ctx.restore();
    }

    function drawCharacter(x, sy, sc, facing, moving, step, pal, isPlayer, bubble, statusId) {
      ctx.save();
      ctx.translate(x, sy);
      ctx.scale(sc, sc);

      // Bayangan di tanah
      ctx.fillStyle = "rgba(40, 28, 16, 0.25)";
      ctx.beginPath();
      ctx.ellipse(0, 2, 16, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      const swing = moving ? Math.sin(step) : 0;
      const bob = moving ? Math.abs(Math.cos(step)) * 3.5 : Math.sin(time * 2.5) * 0.8;

      ctx.save();
      ctx.scale(facing, 1);
      ctx.strokeStyle = "#3b2c1e";
      ctx.lineWidth = 2;
      ctx.lineCap = "round";

      // Kaki belakang & depan
      const legL = swing * 8;
      const legR = -swing * 8;
      ctx.fillStyle = pal.pants || "#4a3f35";
      ctx.beginPath();
      ctx.roundRect(-7 + legL, -22, 6.5, 22, 3);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(1 + legR, -22, 6.5, 22, 3);
      ctx.fill(); ctx.stroke();

      // Lengan belakang
      ctx.fillStyle = pal.shirt;
      ctx.beginPath();
      ctx.roundRect(-13 - swing * 5, -45 - bob, 6, 18, 3);
      ctx.fill(); ctx.stroke();

      // Badan (kemeja)
      ctx.fillStyle = pal.shirt;
      ctx.beginPath();
      ctx.roundRect(-11, -48 - bob, 22, 28, 6);
      ctx.fill(); ctx.stroke();

      // Tas selempang khusus pemain
      if (isPlayer) {
        ctx.strokeStyle = "#5c3a1e";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-8, -46 - bob);
        ctx.lineTo(9, -27 - bob);
        ctx.stroke();
        ctx.fillStyle = "#9c6644";
        ctx.strokeStyle = "#3b2c1e";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(-15, -31 - bob, 10, 10, 2);
        ctx.fill(); ctx.stroke();
      }

      // Lengan depan
      ctx.fillStyle = pal.shirt;
      ctx.strokeStyle = "#3b2c1e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(7 + swing * 5, -45 - bob, 6, 18, 3);
      ctx.fill(); ctx.stroke();

      // Kepala
      ctx.fillStyle = pal.skin || "#e2b285";
      ctx.beginPath();
      ctx.arc(0, -60 - bob, 11.5, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();

      // Mata (menghadap kanan relatif terhadap scale(facing, 1))
      ctx.fillStyle = "#2b1f14";
      ctx.fillRect(2, -61 - bob, 2.2, 2.8);
      ctx.fillRect(6.8, -61 - bob, 2.2, 2.8);
      // Senyum tipis
      ctx.beginPath();
      ctx.arc(5, -56.5 - bob, 2.2, 0.1, Math.PI - 0.1);
      ctx.stroke();

      // Topi / Peci / Kerudung (Topi Santa di bulan Desember untuk pemain & sebagian NPC)
      if (IS_CHRISTMAS && (isPlayer || !pal.isKerudung)) {
        ctx.fillStyle = "#c92a2a";
        ctx.beginPath();
        ctx.moveTo(-11.5, -63 - bob);
        ctx.quadraticCurveTo(-4, -84 - bob, 11, -70 - bob);
        ctx.lineTo(11.5, -63 - bob);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        // Lis bulu putih
        ctx.fillStyle = "#fffdf8";
        ctx.beginPath();
        ctx.roundRect(-12.5, -66.5 - bob, 25, 5.2, 3);
        ctx.fill(); ctx.stroke();
        // Pom-pom putih
        ctx.beginPath();
        ctx.arc(11.5, -69.5 - bob, 3.8, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      } else {
        ctx.fillStyle = pal.hat || "#8a4b20";
        if (pal.isPeci) {
          ctx.beginPath();
          ctx.roundRect(-11, -74 - bob, 22, 10, [4, 4, 1, 1]);
          ctx.fill(); ctx.stroke();
        } else if (pal.isKerudung) {
          ctx.beginPath();
          ctx.arc(-1, -61 - bob, 12.5, Math.PI * 0.75, Math.PI * 2.15);
          ctx.fill(); ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, -63 - bob, 12, Math.PI, 0);
          ctx.fill(); ctx.stroke();
          ctx.fillRect(-9, -64.5 - bob, 24, 3.8);
          ctx.strokeRect(-9, -64.5 - bob, 24, 3.8);
        }
      }

      ctx.restore();

      // Label kecil untuk pemain atau status ekonomi NPC
      if (isPlayer) {
        ctx.fillStyle = "#f2d096";
        ctx.strokeStyle = "#3b2c1e";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(-20, 7, 40, 15, 5);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#2b1f14";
        ctx.font = "bold 9px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("KAMU", 0, 17.5);
      } else if (statusId) {
        const st = window.Loak.DATA?.STATUS_EKONOMI?.[statusId];
        if (st) {
          ctx.font = "bold 8px Segoe UI, sans-serif";
          const tw = ctx.measureText(st.pendek).width + 10;
          ctx.fillStyle = st.bg;
          ctx.strokeStyle = "#3b2c1e";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(-tw / 2, 7, tw, 13.5, 4.5);
          ctx.fill(); ctx.stroke();
          ctx.fillStyle = st.warna;
          ctx.textAlign = "center";
          ctx.fillText(st.pendek, 0, 16.5);
        }
      }

      // Balon teks NPC pembeli
      if (bubble) {
        ctx.font = "bold 10px Segoe UI, sans-serif";
        const bw = ctx.measureText(bubble).width + 14;
        ctx.fillStyle = "#fbf5e8";
        ctx.strokeStyle = "#3b2c1e";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -98 - bob, bw, 20, 6);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#2b1f14";
        ctx.textAlign = "center";
        ctx.fillText(bubble, 0, -85 - bob);
      }

      ctx.restore();
    }

    function drawMinimap() {
      const compact = viewW < 620;
      const mw = Math.min(compact ? 340 : 620, viewW - 28);
      const topH = compact ? 0 : 24;
      const trackH = 22;
      const mx = (viewW - mw) / 2;
      const my = 10;
      const trackY = my + topH;

      // Cari stasiun terdekat untuk disorot pada label atas
      let nearest = STATIONS[0];
      let bestDist = Infinity;
      for (const s of STATIONS) {
        const d = Math.abs(player.x - s.x);
        if (d < bestDist) { bestDist = d; nearest = s; }
      }

      const rawWarung = String(getState()?.namaWarung || "").trim();
      const shortWarung = rawWarung && rawWarung !== "Etalase Kamu"
        ? (rawWarung.length > 13 ? rawWarung.slice(0, 12) + "…" : rawWarung)
        : "Lapakku";
      const shortLabels = {
        pasar_subuh: "Pasar Subuh",
        garage_sale: "Garage Sale",
        gudang_pailit: "Gudang",
        etalase: shortWarung,
        bengkel: "Bengkel",
        pengepul: "Pengepul",
        kasir: "Evaluasi",
        pusat_kota: getState()?.season2TeaserUnlocked ? "Info Kota" : "Kota",
      };

      ctx.save();

      // Pita Label Stasiun (desktop/tablet)
      if (!compact) {
        const padX = 16;
        const bx = mx + padX;
        const bw = mw - padX * 2;
        ctx.fillStyle = "rgba(250, 240, 215, 0.96)";
        ctx.strokeStyle = "#8a5c28";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx, my, bw, topH + 3, [8, 8, 0, 0]);
        ctx.fill();
        ctx.stroke();

        // Garis kilau emas di dalam pita label
        ctx.strokeStyle = "rgba(255, 250, 232, 0.85)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx + 4, my + 2);
        ctx.lineTo(bx + bw - 4, my + 2);
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const step = bw / STATIONS.length;
        STATIONS.forEach((s, i) => {
          const cx = bx + step * (i + 0.5);
          const isAct = s.id === nearest.id;
          ctx.font = isAct ? "800 11px 'Segoe UI', system-ui, sans-serif" : "600 10.5px 'Segoe UI', system-ui, sans-serif";
          ctx.fillStyle = isAct ? "#2b1606" : "#6b4f32";
          ctx.fillText(shortLabels[s.id] || s.nama, cx, my + topH / 2 + 1);
          if (i < STATIONS.length - 1) {
            ctx.fillStyle = "#b79563";
            ctx.fillText("•", bx + step * (i + 1), my + topH / 2 + 1);
          }
        });
      }

      // Bingkai Rel Kayu & Kuningan Bawah
      const woodGrad = ctx.createLinearGradient(mx, trackY, mx, trackY + trackH);
      woodGrad.addColorStop(0, "#7c4c25");
      woodGrad.addColorStop(0.5, "#5c3416");
      woodGrad.addColorStop(1, "#45250e");

      ctx.shadowColor = "rgba(28, 15, 5, 0.35)";
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = woodGrad;
      ctx.strokeStyle = "#d4a454";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(mx, trackY, mw, trackH, 11);
      ctx.fill();
      ctx.stroke();
      ctx.shadowColor = "transparent";

      ctx.strokeStyle = "#3b200e";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(mx - 1, trackY - 1, mw + 2, trackH + 2, 12);
      ctx.stroke();

      // Paku kuningan ujung kiri & kanan
      for (const rx of [mx + 9, mx + mw - 9]) {
        ctx.fillStyle = "#e6be70";
        ctx.strokeStyle = "#4d2c10";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(rx, trackY + trackH / 2, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Rel logam tengah
      const railL = mx + 22;
      const railR = mx + mw - 22;
      const railY = trackY + trackH / 2;
      ctx.strokeStyle = "#361d0b";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(railL, railY);
      ctx.lineTo(railR, railY);
      ctx.stroke();

      const plx = railL + (player.x / WORLD_W) * (railR - railL);
      const glow = ctx.createLinearGradient(plx - 45, railY, plx + 45, railY);
      glow.addColorStop(0, "rgba(245, 178, 66, 0)");
      glow.addColorStop(0.5, "rgba(251, 206, 98, 0.92)");
      glow.addColorStop(1, "rgba(245, 178, 66, 0)");
      ctx.strokeStyle = glow;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(Math.max(railL, plx - 45), railY);
      ctx.lineTo(Math.min(railR, plx + 45), railY);
      ctx.stroke();

      // Titik stasiun
      for (const s of STATIONS) {
        const px = railL + (s.x / WORLD_W) * (railR - railL);
        ctx.fillStyle = s.id === "etalase" ? "#4ca36d" : s.tarp;
        ctx.strokeStyle = "#2b1606";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, railY, s.id === "etalase" ? 4.8 : 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Penanda Pemain (Pin Kuningan + Tetesan)
      ctx.fillStyle = "#f7b84b";
      ctx.strokeStyle = "#3b200e";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(plx, railY, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Pin kecil menggantung di bawah titik pemain
      ctx.fillStyle = "#e6b050";
      ctx.beginPath();
      ctx.moveTo(plx, railY + 5);
      ctx.lineTo(plx + 3.5, railY + 14);
      ctx.arc(plx, railY + 14, 3.5, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    function drawAtmosphere(state, dt) {
      // Pencahayaan mengikuti jam waktu pasar (06:00–21:00 WIB)
      const m = state.waktuMenit ?? 360;
      let tint = "rgba(255, 248, 220, 0.02)";
      if (m < 450) { // 06:00–07:30 fajar sejuk
        const a = 0.22 * (1 - (m - 360) / 90);
        tint = `rgba(92, 118, 172, ${Math.max(0.03, a).toFixed(3)})`;
      } else if (m < 930) { // 07:30–15:30 terang
        tint = "rgba(255, 236, 190, 0.04)";
      } else if (m < 1110) { // 15:30–18:30 sore keemasan
        const t = (m - 930) / 180;
        tint = `rgba(235, 138, 62, ${(0.04 + t * 0.22).toFixed(3)})`;
      } else { // 18:30–21:00+ malam gelap hangat
        const t = Math.min(1, (m - 1110) / 150);
        tint = `rgba(20, 30, 64, ${(0.2 + t * 0.34).toFixed(3)})`;
      }
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, viewW, viewH);

      if (state.pasar.event?.id === "hujan") {
        ctx.strokeStyle = "rgba(180, 210, 255, 0.45)";
        ctx.lineWidth = 1.3;
        for (const r of raindrops) {
          r.y += r.speed * dt;
          r.x -= r.speed * 0.2 * dt;
          if (r.y > viewH) { r.y = -20; r.x = Math.random() * (viewW + 150); }
          ctx.beginPath();
          ctx.moveTo(r.x, r.y);
          ctx.lineTo(r.x - 4, r.y + r.len);
          ctx.stroke();
        }
      }
    }

    function loop(ts) {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      time += dt;

      // Sinkronkan ukuran kanvas & DPR jika jendela/zoom/DevTools berubah
      resize();
      ctx.setTransform(curDpr, 0, 0, curDpr, 0, 0);

      const state = getState();
      if (!isPaused()) updatePlayer(dt);
      if (onTick) onTick(dt);
      updateWalkers(dt);

      const renderCamX = Math.round(camX);

      drawBackground(renderCamX);
      drawStations(state, renderCamX);

      // Penanda target klik
      if (player.target && !isPaused()) {
        const tx = Math.round(player.target.x - renderCamX);
        const ty = Math.round(normToScreenY(player.target.normY));
        ctx.strokeStyle = "#3b2c1e";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(tx, ty, 10 + Math.sin(time * 8) * 3, 4.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Debu langkah
      for (const d of dusts) {
        ctx.fillStyle = `rgba(235, 220, 195, ${d.life * 1.4})`;
        ctx.beginPath();
        ctx.arc(Math.round(d.x - renderCamX), Math.round(normToScreenY(d.normY)), d.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Depth-sort pemain & NPC berdasarkan normY
      const actors = [
        ...walkers.map((w) => ({ kind: "npc", obj: w, y: w.normY })),
        { kind: "player", obj: player, y: player.normY },
      ].sort((a, b) => a.y - b.y);

      const playerPal = { shirt: "#2f6653", pants: "#e6d8be", hat: "#9c4a1a", skin: "#e2b285" };
      for (const a of actors) {
        const sx = Math.round(a.obj.x - renderCamX);
        if (sx < -80 || sx > viewW + 80) continue;
        const sy = normToScreenY(a.obj.normY);
        const sc = depthScale(a.obj.normY);
        if (a.kind === "player") {
          drawCharacter(sx, sy, sc, player.facing, player.moving, player.stepPhase, playerPal, true, "");
        } else {
          const w = a.obj;
          drawCharacter(sx, sy, sc, w.facing, Math.abs(w.tx - w.x) >= 10, w.step, w.pal, false, Math.abs(w.tx - w.x) < 12 ? w.bubble : "", w.statusId);
        }
      }

      // Penanda arah tidur (panah memantul ke kanan menuju Kasir & Tidur hanya saat sudah waktunya tidur / jam tutup malam)
      function drawSleepGuide(st, renderCamX) {
        sleepArrowRect = null;
        const needSleep = window.Loak.Engine ? window.Loak.Engine.isTutupMalam(st) : !!st.pasar?.tutupMalam;
        if (!needSleep) return;

        const kasir = STATIONS.find((s) => s.id === "kasir");
        if (!kasir) return;
        const kasirScreenX = Math.round(kasir.x - renderCamX);
        const bounce = Math.sin(time * 5.5) * 5;

        ctx.save();
        if (kasirScreenX > viewW - 75) {
          // Kasir masih di sebelah kanan layar -> tampilkan panah penunjuk yang bisa diklik!
          const bw = viewW < 500 ? 156 : 196;
          const bh = 38;
          const bx = Math.round(viewW - bw - 14 + bounce * 0.6);
          const by = Math.round(viewH * 0.48 - bh / 2);
          sleepArrowRect = { x: bx - 4, y: by - 4, w: bw + 8, h: bh + 8 };

          ctx.shadowColor = "rgba(250, 204, 21, 0.55)";
          ctx.shadowBlur = 12;
          const g = ctx.createLinearGradient(bx, by, bx, by + bh);
          g.addColorStop(0, "#fde68a");
          g.addColorStop(1, "#f59e0b");
          ctx.fillStyle = g;
          ctx.strokeStyle = "#451a03";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 12);
          ctx.fill();
          ctx.stroke();
          ctx.shadowColor = "transparent";

          ctx.fillStyle = "#3b1804";
          ctx.font = viewW < 500 ? "900 12px 'Segoe UI', sans-serif" : "900 13px 'Segoe UI', sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(viewW < 500 ? "🌙 Tidur di Kanan ➔" : "🌙 Kasir & Tidur di Kanan ➔", bx + bw / 2, by + bh / 2 + 0.5);
        } else {
          // Kasir sudah terlihat di layar -> sorot di atas papan Kasir & Tidur!
          const bw = 186;
          const bh = 28;
          const bx = Math.round(Math.max(10, Math.min(viewW - bw - 10, kasirScreenX - bw / 2)));
          const by = Math.round(viewH * 0.365 - 42 + bounce * 0.7);
          sleepArrowRect = { x: bx - 4, y: by - 4, w: bw + 8, h: bh + 8 };

          ctx.shadowColor = "rgba(250, 204, 21, 0.65)";
          ctx.shadowBlur = 12;
          ctx.fillStyle = "#fde047";
          ctx.strokeStyle = "#451a03";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 9);
          ctx.fill();
          ctx.stroke();
          ctx.shadowColor = "transparent";

          ctx.fillStyle = "#3b1804";
          ctx.font = "900 11.5px 'Segoe UI', sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("⬇ Klik / [E] Tidur di Sini ⬇", bx + bw / 2, by + bh / 2 + 0.5);
        }
        ctx.restore();
      }

      drawAtmosphere(state, dt);
      if (!isPaused()) {
        drawMinimap();
        drawSleepGuide(state, renderCamX);
      }

      requestAnimationFrame(loop);
    }

    spawnAmbientWalkers();
    requestAnimationFrame(loop);

    return {
      spawnShoppers,
      spawnAmbientWalkers,
      walkToStation,
      setDpad(dir, active) {
        dpad[dir] = active;
        if (active) {
          player.target = null;
          player.pendingStation = null;
        }
      },
      interactNearest() {
        if (!isPaused() && nearestStation) triggerInteract(nearestStation);
      },
      resetPosition() {
        player.x = 420;
        player.normY = 0.45;
        player.target = null;
        player.pendingStation = null;
      },
    };
  }

  return { create, STATIONS, WORLD_W };
})();
