/**
 * SIMULATOR PASAR LOAK — PEMUTAR TRAILER SINEMATIK SEASON 2 (js/teaser.js)
 * ------------------------------------------------------------------------
 * Memutar video teaser animasi 16:9 langsung di HTML5 Canvas dengan transisi
 * Ken Burns, partikel debu emas, teks sinematik, kontrol Play/Pause,
 * progress bar, serta opsional musik/chime vintage Web Audio.
 * Tidak membutuhkan file .mp4 eksternal agar selalu siap tayang di lokal & Vercel.
 */
window.Loak = window.Loak || {};

window.Loak.TeaserPlayer = (() => {
  const TOTAL_DUR = 22.0; // detik
  const SCENES = [
    {
      start: 0,
      end: 5.5,
      img: "assets/market_bg.jpg",
      kicker: "BABAK PERTAMA • SELESAI",
      title: "PASAR LOAK SIDOMULYO",
      sub: "Nama baikmu bersih. Kini saatnya melangkah lebih jauh...",
      zoomFrom: 1.04,
      zoomTo: 1.16,
      panXFrom: -14,
      panXTo: 14,
      panYFrom: 6,
      panYTo: -6,
    },
    {
      start: 5.5,
      end: 11.5,
      img: "assets/teaser_stage2.jpg",
      hideTextOverlay: true,
      kicker: "STAGE 2 • PUSAT KOTA",
      title: "RUKO & GALERI BARANG ANTIK",
      sub: "Lelang kota • Etalase kaca sultan • Kolektor khusus",
      zoomFrom: 1.0,
      zoomTo: 1.06,
      panXFrom: -4,
      panXTo: 4,
      panYFrom: 0,
      panYTo: 0,
    },
    {
      start: 11.5,
      end: 17.5,
      customScene: "stage3",
      kicker: "STAGE 3 • PINGGIRAN KOTA",
      title: "RENOVASI RUMAH IMPIAN",
      sub: "Bersihkan rumah tua • Barang antik gratis • Buff Energi permanen",
    },
    {
      start: 17.5,
      end: 22.0,
      img: "assets/logo.png",
      isFinale: true,
      kicker: "SIMULATOR PASAR LOAK",
      title: "SEASON 2 — SEGERA HADIR",
      sub: "Siapkan modal pindahanmu dari Pasar Loak Sidomulyo!",
    },
  ];

  function create(container, { autoPlay = false, onEnded = null } = {}) {
    container.innerHTML = `
      <div class="tp-wrap">
        <canvas class="tp-canvas" width="960" height="540" aria-label="Trailer Teaser Season 2"></canvas>
        <div class="tp-big-play" id="tpBigPlay" title="Putar Teaser">
          <span>▶</span>
        </div>
        <div class="tp-controls">
          <button type="button" class="tp-btn" id="tpPlayBtn" aria-label="Putar atau Jeda">▶</button>
          <div class="tp-bar-wrap" id="tpBarWrap" title="Geser posisi">
            <div class="tp-bar-fill" id="tpBarFill"></div>
          </div>
          <span class="tp-time" id="tpTime">00:00 / 00:22</span>
          <button type="button" class="tp-btn" id="tpAudioBtn" aria-label="Suara">🔊</button>
          <button type="button" class="tp-btn" id="tpFullBtn" aria-label="Layar Penuh" title="Layar Penuh">⛶</button>
        </div>
      </div>
    `;

    const wrap = container.querySelector(".tp-wrap");
    const canvas = container.querySelector(".tp-canvas");
    const ctx = canvas.getContext("2d");
    const bigPlay = container.querySelector("#tpBigPlay");
    const playBtn = container.querySelector("#tpPlayBtn");
    const barWrap = container.querySelector("#tpBarWrap");
    const barFill = container.querySelector("#tpBarFill");
    const timeEl = container.querySelector("#tpTime");
    const audioBtn = container.querySelector("#tpAudioBtn");
    const fullBtn = container.querySelector("#tpFullBtn");

    // Preload semua gambar scene
    const imgs = {};
    SCENES.forEach((sc) => {
      if (!sc.img) return;
      const im = new Image();
      im.src = sc.img;
      imgs[sc.img] = im;
    });

    // Partikel debu emas hangat
    const particles = Array.from({ length: 28 }, () => ({
      x: Math.random() * 960,
      y: Math.random() * 540,
      r: 1.2 + Math.random() * 2.6,
      vx: -6 + Math.random() * 14,
      vy: -8 - Math.random() * 14,
      alpha: 0.25 + Math.random() * 0.55,
    }));

    let playing = false;
    let elapsed = 0;
    let rafId = null;
    let lastTs = 0;
    let endedFired = false;
    let muted = false;
    let destroyed = false;

    // Audio vintage pentatonik lembut via Web Audio API (opsional)
    let audioCtx = null;
    let nextNoteAt = 0;
    const notes = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 392.0, 329.63];
    let noteIdx = 0;

    function playAmbientTick(nowSec) {
      if (muted || !playing) return;
      try {
        if (!audioCtx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          audioCtx = new AC();
        }
        if (audioCtx.state === "suspended") {
          audioCtx.resume().catch(() => {});
        }
        if (nowSec < nextNoteAt) return;
        nextNoteAt = nowSec + 1.15;

        const freq = notes[noteIdx % notes.length];
        noteIdx += 1;

        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.045, audioCtx.currentTime + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 1.1);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 1.15);
      } catch (_) {}
    }

    function fmtSec(s) {
      const n = Math.max(0, Math.floor(s));
      const m = Math.floor(n / 60);
      const r = n % 60;
      return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
    }

    function drawCoverImage(im, cx, cy, cw, ch, zoom, panX, panY) {
      if (!im || !im.complete || !im.naturalWidth) {
        const g = ctx.createLinearGradient(0, 0, cw, ch);
        g.addColorStop(0, "#3b2310");
        g.addColorStop(1, "#1a0e06");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, cw, ch);
        return;
      }
      const scale = Math.max(cw / im.naturalWidth, ch / im.naturalHeight) * zoom;
      const dw = im.naturalWidth * scale;
      const dh = im.naturalHeight * scale;
      const dx = (cw - dw) / 2 + panX;
      const dy = (ch - dh) / 2 + panY;
      ctx.drawImage(im, dx, dy, dw, dh);
    }

    function easeOutCubic(t) {
      return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
    }

    function drawStage2Scene(cw, ch, p) {
      // Langit sore keemasan Pusat Kota
      const sky = ctx.createLinearGradient(0, 0, 0, ch * 0.72);
      sky.addColorStop(0, "#1f2e4a");
      sky.addColorStop(0.52, "#46587a");
      sky.addColorStop(0.82, "#c68952");
      sky.addColorStop(1, "#f2c683");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, cw, ch);

      // Siluet gedung kota di belakang (parallax pelan)
      const pan = -18 + p * 36;
      ctx.fillStyle = "rgba(32, 42, 66, 0.72)";
      const towers = [
        [20, 120, 72, 240], [98, 90, 58, 270], [164, 150, 82, 210],
        [720, 130, 76, 230], [804, 85, 68, 275], [880, 140, 85, 220],
      ];
      towers.forEach(([x, y, w, h]) => ctx.fillRect(x + pan * 0.3, y, w, h));

      // Trotoar & jalan paving Pusat Kota
      ctx.fillStyle = "#5c4a3a";
      ctx.fillRect(0, 355, cw, 185);
      ctx.fillStyle = "#7a6450";
      ctx.fillRect(0, 342, cw, 18);

      // Bangunan utama: Ruko & Galeri Barang Antik 2 Lantai
      ctx.save();
      ctx.translate(cw / 2 + pan * 0.15, 0);
      const bx = -265;
      const bw = 530;

      // Dinding lantai 1 & 2 krem kolonial hangat
      ctx.fillStyle = "#f2e1be";
      ctx.strokeStyle = "#3b2310";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(bx, 98, bw, 250, [6, 6, 0, 0]);
      ctx.fill();
      ctx.stroke();

      // Atap genteng klasik / lis mahkota kayu
      ctx.fillStyle = "#6e3c1b";
      ctx.beginPath();
      ctx.roundRect(bx - 16, 82, bw + 32, 24, [8, 8, 2, 2]);
      ctx.fill();
      ctx.stroke();

      // Jendela lengkung lantai 2 (cahaya hangat)
      for (const wx of [-200, -68, 68, 200]) {
        ctx.fillStyle = "#ffdf91";
        ctx.strokeStyle = "#4d2b11";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(wx - 34, 126, 68, 66, [34, 34, 4, 4]);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(wx, 126);
        ctx.lineTo(wx, 192);
        ctx.moveTo(wx - 34, 160);
        ctx.lineTo(wx + 34, 160);
        ctx.stroke();
      }

      // Papan nama kayu & kuningan "GALERI ANTIK"
      ctx.fillStyle = "#4d2b12";
      ctx.strokeStyle = "#e6b85c";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-145, 202, 290, 34, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffe9ad";
      ctx.font = "900 16px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("✦ GALERI BARANG ANTIK ✦", 0, 224);

      // Etalase Kaca Sultan kiri & kanan dengan cahaya kuning hangat
      const drawShowcase = (cx, icons) => {
        const glow = ctx.createRadialGradient(cx, 292, 10, cx, 292, 95);
        glow.addColorStop(0, "rgba(255, 232, 162, 0.96)");
        glow.addColorStop(1, "rgba(196, 134, 52, 0.52)");
        ctx.fillStyle = glow;
        ctx.strokeStyle = "#42240d";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(cx - 88, 248, 176, 88, 6);
        ctx.fill();
        ctx.stroke();

        // Rak kaca & barang antik
        ctx.fillStyle = "#6b4322";
        ctx.fillRect(cx - 82, 294, 164, 5);
        ctx.font = "28px 'Segoe UI Emoji', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(icons[0], cx - 44, 286);
        ctx.fillText(icons[1], cx + 4, 286);
        ctx.fillText(icons[2], cx + 50, 286);
        ctx.fillText(icons[3], cx - 22, 328);
        ctx.fillText(icons[4], cx + 30, 328);
      };
      drawShowcase(-156, ["📻", "🏺", "⌚", "📷", "🪙"]);
      drawShowcase(156, ["🖼️", "🎻", "🕰️", "💿", "💎"]);

      // Pintu kayu & kaca tengah + karpet merah lelang
      ctx.fillStyle = "#5c3416";
      ctx.strokeStyle = "#2b1607";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-48, 246, 96, 102, [24, 24, 0, 0]);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffe39d";
      ctx.beginPath();
      ctx.roundRect(-34, 260, 68, 52, [18, 18, 2, 2]);
      ctx.fill();
      ctx.stroke();

      // Lampu jalan kuningan di kiri & kanan ruko
      for (const lx of [-315, 315]) {
        ctx.fillStyle = "#2f241c";
        ctx.fillRect(lx - 4, 198, 8, 150);
        const halo = ctx.createRadialGradient(lx, 196, 4, lx, 196, 56);
        halo.addColorStop(0, "rgba(255, 232, 152, 0.92)");
        halo.addColorStop(1, "rgba(255, 200, 96, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(lx, 196, 56, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff1b8";
        ctx.beginPath();
        ctx.arc(lx, 196, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawStage3Scene(cw, ch, p) {
      // Langit sore cerah pinggiran kota
      const sky = ctx.createLinearGradient(0, 0, 0, ch * 0.72);
      sky.addColorStop(0, "#4b7b9e");
      sky.addColorStop(0.55, "#8cb5b8");
      sky.addColorStop(1, "#f2d89d");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, cw, ch);

      const pan = 16 - p * 32;
      // Bukit hijau & pohon di kejauhan
      ctx.fillStyle = "#4d7049";
      ctx.beginPath();
      ctx.moveTo(0, 315);
      ctx.quadraticCurveTo(220 + pan * 0.3, 210, 480 + pan * 0.3, 290);
      ctx.quadraticCurveTo(760 + pan * 0.3, 205, cw, 300);
      ctx.lineTo(cw, ch);
      ctx.lineTo(0, ch);
      ctx.closePath();
      ctx.fill();

      // Halaman rumah & jalan tanah
      ctx.fillStyle = "#628246";
      ctx.fillRect(0, 330, cw, 210);
      ctx.fillStyle = "#b99a6f";
      ctx.beginPath();
      ctx.moveTo(cw / 2 - 58, 345);
      ctx.lineTo(cw / 2 + 58, 345);
      ctx.lineTo(cw / 2 + 125, ch);
      ctx.lineTo(cw / 2 - 125, ch);
      ctx.closePath();
      ctx.fill();

      // Rumah Impian (kiri masih renovasi, kanan sudah kinclong!)
      ctx.save();
      ctx.translate(cw / 2 + pan * 0.14, 0);

      // Badan rumah
      ctx.strokeStyle = "#3b2310";
      ctx.lineWidth = 3;
      // Sisi kiri (sedang direnovasi — krem tua)
      ctx.fillStyle = "#cfb489";
      ctx.fillRect(-235, 190, 235, 160);
      // Sisi kanan (sudah direnovasi — krem cerah hangat)
      ctx.fillStyle = "#f9edd0";
      ctx.fillRect(0, 190, 235, 160);
      ctx.strokeRect(-235, 190, 470, 160);

      // Atap genteng terakota Joglo/Limasan
      ctx.fillStyle = "#a85232";
      ctx.beginPath();
      ctx.moveTo(-275, 196);
      ctx.lineTo(-140, 108);
      ctx.lineTo(140, 108);
      ctx.lineTo(275, 196);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Garis pembatas sebelum -> sesudah yang berkilau lembut
      const glowW = 14 + Math.sin(p * Math.PI * 4) * 4;
      ctx.fillStyle = "rgba(255, 226, 128, 0.35)";
      ctx.fillRect(-glowW / 2, 106, glowW, 246);

      // Label kecil kiri/kanan di atas atap
      ctx.font = "800 13px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff1cf";
      ctx.fillText("SEBELUM: RUMAH TUA", -135, 96);
      ctx.fillStyle = "#bbf7d0";
      ctx.fillText("SESUDAH: RUMAH IMPIAN ✨", 135, 96);

      // Kiri: Peti barang antik & tangga kayu renovasi
      ctx.fillStyle = "#8a5c32";
      ctx.fillRect(-205, 294, 48, 42);
      ctx.strokeRect(-205, 294, 48, 42);
      ctx.fillRect(-162, 306, 42, 30);
      ctx.strokeRect(-162, 306, 42, 30);
      ctx.font = "28px 'Segoe UI Emoji', sans-serif";
      ctx.fillText("📦", -180, 286);
      ctx.fillText("🔨", -112, 260);
      ctx.fillText("🪜", -68, 305);

      // Kanan: Jendela hangat, pintu baru, tanaman & buff energi
      ctx.fillStyle = "#ffe59c";
      ctx.beginPath();
      ctx.roundRect(102, 222, 84, 58, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#6e3d1a";
      ctx.beginPath();
      ctx.roundRect(14, 236, 62, 114, [10, 10, 0, 0]);
      ctx.fill();
      ctx.stroke();
      ctx.font = "28px 'Segoe UI Emoji', sans-serif";
      ctx.fillText("🪴", 98, 344);
      ctx.fillText("🌿", 204, 344);
      ctx.fillText("⚡", 146, 206);

      ctx.restore();
    }
    function drawScene(sc, localT, dur, alpha) {
      const cw = 960;
      const ch = 540;
      const p = Math.max(0, Math.min(1, localT / dur));

      ctx.save();
      ctx.globalAlpha = alpha;

      if (sc.customScene === "stage3") {
        drawStage3Scene(cw, ch, p);
      } else if (sc.isFinale) {
        const bg = ctx.createRadialGradient(cw / 2, ch * 0.42, 40, cw / 2, ch / 2, 560);
        bg.addColorStop(0, "#6b3e19");
        bg.addColorStop(0.55, "#361d0b");
        bg.addColorStop(1, "#140a04");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, cw, ch);

        const logo = imgs[sc.img];
        if (logo && logo.complete && logo.naturalWidth) {
          const lp = easeOutCubic(Math.min(1, localT / 1.1));
          const sz = 148 + (1 - lp) * 28;
          ctx.save();
          ctx.globalAlpha = alpha * lp;
          ctx.shadowColor = "rgba(255, 204, 102, 0.45)";
          ctx.shadowBlur = 24;
          ctx.drawImage(logo, (cw - sz) / 2, 92, sz, sz);
          ctx.restore();
        }
      } else {
        const im = imgs[sc.img];
        const zoom = sc.zoomFrom + (sc.zoomTo - sc.zoomFrom) * p;
        const panX = sc.panXFrom + (sc.panXTo - sc.panXFrom) * p;
        const panY = sc.panYFrom + (sc.panYTo - sc.panYFrom) * p;
        drawCoverImage(im, 0, 0, cw, ch, zoom, panX, panY);
      }

      // Bingkai letterbox film tipis & vignette (dilewati jika teks sudah ada di gambar)
      if (!sc.hideTextOverlay) {
        const grad = ctx.createLinearGradient(0, ch * 0.36, 0, ch);
        grad.addColorStop(0, "rgba(18, 10, 4, 0)");
        grad.addColorStop(0.55, "rgba(18, 10, 4, 0.45)");
        grad.addColorStop(1, "rgba(18, 10, 4, 0.88)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, cw, ch);

        ctx.fillStyle = "rgba(12, 6, 2, 0.55)";
        ctx.fillRect(0, 0, cw, 26);

        // Animasi masuk teks
        const textIn = easeOutCubic(Math.min(1, Math.max(0, (localT - 0.15) / 0.85)));
        const yLift = (1 - textIn) * 18;
        const baseY = sc.isFinale ? 318 : 378;

        ctx.save();
        ctx.globalAlpha = alpha * textIn;
        ctx.textAlign = "center";

        // Kicker pill
        ctx.font = "800 16px 'Segoe UI', system-ui, sans-serif";
        const kw = ctx.measureText(sc.kicker).width + 32;
        const kx = (cw - kw) / 2;
        const ky = baseY - 54 + yLift;
        ctx.fillStyle = "rgba(217, 154, 48, 0.92)";
        ctx.strokeStyle = "#3c1f08";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(kx, ky, kw, 30, 15);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#2b1504";
        ctx.fillText(sc.kicker, cw / 2, ky + 20.5);

        // Judul besar
        ctx.font = sc.isFinale
          ? "900 48px 'Segoe UI', system-ui, sans-serif"
          : "900 42px 'Segoe UI', system-ui, sans-serif";
        ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 3;
        ctx.fillStyle = "#fff4d2";
        ctx.fillText(sc.title, cw / 2, baseY + 26 + yLift);

        // Subjudul
        ctx.font = "600 22px 'Segoe UI', system-ui, sans-serif";
        ctx.fillStyle = "#f2d69b";
        ctx.shadowBlur = 8;
        ctx.fillText(sc.sub, cw / 2, baseY + 64 + yLift);
        ctx.restore();
      }

      ctx.restore();
    }

    function renderFrame(dt) {
      const cw = 960;
      const ch = 540;
      ctx.clearRect(0, 0, cw, ch);

      const fadeDur = 0.7;
      for (let i = 0; i < SCENES.length; i++) {
        const sc = SCENES[i];
        const dur = sc.end - sc.start;
        if (elapsed >= sc.start && elapsed <= sc.end + fadeDur) {
          const localT = elapsed - sc.start;
          let alpha = 1;
          if (i > 0 && localT < fadeDur) alpha = Math.max(0, Math.min(1, localT / fadeDur));
          if (elapsed > sc.end && i < SCENES.length - 1) {
            alpha = Math.max(0, 1 - (elapsed - sc.end) / fadeDur);
          }
          drawScene(sc, localT, dur, alpha);
        }
      }

      // Partikel debu emas mengambang
      ctx.save();
      for (const pt of particles) {
        if (playing) {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          if (pt.y < -8) { pt.y = ch + 8; pt.x = Math.random() * cw; }
          if (pt.x < -8) pt.x = cw + 8;
          if (pt.x > cw + 8) pt.x = -8;
        }
        ctx.fillStyle = `rgba(255, 224, 148, ${pt.alpha})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Update UI controls
      const pct = Math.max(0, Math.min(100, (elapsed / TOTAL_DUR) * 100));
      barFill.style.width = `${pct}%`;
      timeEl.textContent = `${fmtSec(elapsed)} / ${fmtSec(TOTAL_DUR)}`;
    }

    function loop(ts) {
      if (destroyed) return;
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;

      if (playing) {
        elapsed += dt;
        playAmbientTick(ts / 1000);
        if (elapsed >= TOTAL_DUR) {
          elapsed = TOTAL_DUR;
          playing = false;
          syncButtons();
          renderFrame(dt);
          if (!endedFired) {
            endedFired = true;
            if (typeof onEnded === "function") onEnded();
          }
          return;
        }
      }

      renderFrame(dt);
      if (playing) {
        rafId = requestAnimationFrame(loop);
      }
    }

    function syncButtons() {
      playBtn.textContent = playing ? "⏸" : "▶";
      bigPlay.classList.toggle("is-hidden", playing);
      audioBtn.textContent = muted ? "🔇" : "🔊";
    }

    function play() {
      if (destroyed) return;
      if (elapsed >= TOTAL_DUR) {
        elapsed = 0;
        endedFired = false;
      }
      playing = true;
      lastTs = 0;
      syncButtons();
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(loop);
    }

    function pause() {
      playing = false;
      syncButtons();
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function togglePlay() {
      if (playing) pause();
      else play();
    }

    function destroy() {
      destroyed = true;
      pause();
      document.removeEventListener("fullscreenchange", syncFullBtn);
      document.removeEventListener("webkitfullscreenchange", syncFullBtn);
      if (document.fullscreenElement === wrap && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      wrap.classList.remove("is-fullscreen");
      if (audioCtx && typeof audioCtx.close === "function") {
        audioCtx.close().catch(() => {});
        audioCtx = null;
      }
    }

    bigPlay.onclick = play;
    playBtn.onclick = togglePlay;
    canvas.onclick = togglePlay;
    audioBtn.onclick = () => {
      muted = !muted;
      syncButtons();
    };
    const syncFullBtn = () => {
      const isFs =
        document.fullscreenElement === wrap ||
        document.webkitFullscreenElement === wrap ||
        wrap.classList.contains("is-fullscreen");
      fullBtn.textContent = isFs ? "🗗" : "⛶";
      fullBtn.title = isFs ? "Keluar Layar Penuh" : "Layar Penuh";
    };
    const toggleFullscreen = () => {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (fsEl === wrap) {
        if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        wrap.classList.remove("is-fullscreen");
        syncFullBtn();
        return;
      }
      if (wrap.classList.contains("is-fullscreen")) {
        wrap.classList.remove("is-fullscreen");
        syncFullBtn();
        return;
      }
      const req = wrap.requestFullscreen || wrap.webkitRequestFullscreen;
      if (req) {
        try {
          const pr = req.call(wrap);
          if (pr && typeof pr.catch === "function") {
            pr.catch(() => {
              wrap.classList.add("is-fullscreen");
              syncFullBtn();
            });
          }
        } catch (_) {
          wrap.classList.add("is-fullscreen");
        }
      } else {
        wrap.classList.add("is-fullscreen");
      }
      syncFullBtn();
    };
    fullBtn.onclick = toggleFullscreen;
    document.addEventListener("fullscreenchange", syncFullBtn);
    document.addEventListener("webkitfullscreenchange", syncFullBtn);
    barWrap.onclick = (e) => {
      const r = barWrap.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
      elapsed = ratio * TOTAL_DUR;
      endedFired = false;
      renderFrame(0.016);
    };

    // Frame awal langsung dirender agar tidak hitam kosong
    Object.values(imgs).forEach((im) => {
      im.onload = () => {
        if (!playing && !destroyed) renderFrame(0);
      };
    });
    renderFrame(0);
    syncButtons();
    if (autoPlay) {
      setTimeout(play, 120);
    }

    return { play, pause, destroy };
  }

  return { create, TOTAL_DUR };
})();
