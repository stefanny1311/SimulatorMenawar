/**
 * SIMULATOR PASAR LOAK — EVENT TURUN SALJU DESEMBER / NATAL (js/snow.js)
 * ---------------------------------------------------------------------
 * Efek partikel salju lembut non-blocking (pointer-events: none) yang
 * tampil otomatis pada bulan Desember di Stage 1 (Pasar Loak Sidomulyo)
 * maupun Stage 2 (Balai Lelang Pusat Kota).
 */
(() => {
  const isDecember = new Date().getMonth() === 11;
  if (!isDecember) return;

  function initSnow() {
    document.body.classList.add("xmas-theme");
    const host = document.querySelector(".stage-wrap");
    if (!host || document.getElementById("snowCanvas")) return;

    const canvas = document.createElement("canvas");
    canvas.id = "snowCanvas";
    canvas.className = "snow-overlay-canvas";
    canvas.setAttribute("aria-hidden", "true");
    host.appendChild(canvas);

    const ctx = canvas.getContext("2d");
    let w = 0;
    let h = 0;
    let dpr = 1;
    let flakes = [];
    let rafId = null;

    function createFlake(randomY = true) {
      const r = 1.2 + Math.random() * 2.8;
      return {
        x: Math.random() * Math.max(1, w),
        y: randomY ? Math.random() * Math.max(1, h) : -10,
        r,
        vy: 22 + r * 14 + Math.random() * 14,
        vx: -8 + Math.random() * 16,
        swayAmp: 0.4 + Math.random() * 1.1,
        swayPhase: Math.random() * Math.PI * 2,
        swaySpeed: 1.0 + Math.random() * 1.4,
        alpha: 0.35 + Math.random() * 0.55,
      };
    }

    function resize() {
      const rect = host.getBoundingClientRect();
      w = Math.max(1, Math.round(rect.width));
      h = Math.max(1, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = w < 520 ? 38 : 72;
      if (flakes.length < targetCount) {
        while (flakes.length < targetCount) flakes.push(createFlake(true));
      } else if (flakes.length > targetCount) {
        flakes.length = targetCount;
      }
    }

    let last = performance.now();
    function tick(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.swayPhase += f.swaySpeed * dt;
        f.x += (f.vx + Math.sin(f.swayPhase) * f.swayAmp * 14) * dt;
        f.y += f.vy * dt;

        if (f.y > h + 10) {
          flakes[i] = createFlake(false);
          continue;
        }
        if (f.x < -12) f.x = w + 10;
        else if (f.x > w + 12) f.x = -10;

        ctx.globalAlpha = f.alpha;
        ctx.fillStyle = "#fffdf8";
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(tick);
    }

    resize();
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(resize).observe(host);
    } else {
      window.addEventListener("resize", resize);
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      } else if (!rafId) {
        last = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    });

    rafId = requestAnimationFrame(tick);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSnow);
  } else {
    initSnow();
  }
})();
