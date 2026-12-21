/**
 * SIMULATOR PASAR LOAK - PEMUAT IKLAN GOOGLE ADSENSE (ads.js)
 * ------------------------------------------------------------------
 * Memuat unit iklan Google AdSense (ca-pub-4626501946259699) secara aman.
 * - Mendukung Auto Ads dari <head> maupun unit banner di #adBar.
 * - Dibungkus try/catch agar game tetap berjalan mulus meskipun pemain
 *   sedang offline, di localhost, atau memakai AdBlocker.
 * - Jika kamu sudah membuat Ad Unit Slot ID (10 digit) di dashboard AdSense,
 *   cukup isi CONFIG.ADSENSE_SLOT_ID di js/data.js.
 */
window.Loak = window.Loak || {};

window.Loak.Ads = (() => {
  const CLIENT_ID = "ca-pub-4626501946259699";

  function init() {
    const bar = document.getElementById("adBar");
    const slotHost = document.getElementById("adSlotHost");
    const closeBtn = document.getElementById("btnCloseAdBar");
    const placeholder = document.getElementById("adPlaceholder");
    if (!bar || !slotHost) return;

    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        bar.classList.add("hidden");
        // Sesuaikan ulang ukuran kanvas 2.5D setelah bar iklan ditutup
        window.dispatchEvent(new Event("resize"));
      });
    }

    const cfg = window.Loak.DATA?.CONFIG || {};
    const slotId = String(cfg.ADSENSE_SLOT_ID || "").trim();

    // Buat elemen <ins class="adsbygoogle"> secara dinamis
    const ins = document.createElement("ins");
    ins.className = "adsbygoogle";
    ins.style.display = "block";
    ins.style.width = "100%";
    ins.style.height = "56px";
    ins.setAttribute("data-ad-client", cfg.ADSENSE_CLIENT || CLIENT_ID);
    if (slotId) {
      ins.setAttribute("data-ad-slot", slotId);
    }
    ins.setAttribute("data-ad-format", "horizontal");
    ins.setAttribute("data-full-width-responsive", "true");
    slotHost.appendChild(ins);

    // Sembunyikan teks placeholder begitu iframe iklan dari Google muncul
    const obs = new MutationObserver(() => {
      const status = ins.getAttribute("data-ad-status");
      if (status === "filled" || ins.querySelector("iframe")) {
        if (placeholder) placeholder.style.display = "none";
      }
    });
    obs.observe(ins, { attributes: true, childList: true, subtree: true });

    // Request pemuatan iklan setelah layout memiliki lebar > 0
    requestAnimationFrame(() => {
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch (_) {
        // Aman diabaikan pada file://, localhost, atau bila diblokir ekstensi
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  const DIRECT_AD_FALLBACK = "https://acidic-deal.com/DiSmf5";
  const POPUP_SCRIPT_FALLBACK = "https://bauval.org/14/4df68f468c1f32056176984055a76b3a";
  const LAST_AD_KEY = "loak_last_ad_at";
  let popupTimerId = null;
  let popupFiredThisCycle = false;

  function getIntervalMs() {
    const min = Number(window.Loak.DATA?.CONFIG?.AD_INTERVAL_MIN) || 7;
    return Math.max(1, min) * 60 * 1000;
  }

  let lastAdAt = (() => {
    try {
      const saved = Number(sessionStorage.getItem(LAST_AD_KEY));
      if (saved > 0) return saved;
      const now = Date.now();
      sessionStorage.setItem(LAST_AD_KEY, String(now));
      return now;
    } catch (_) {
      return Date.now();
    }
  })();

  function triggerPopupAdScript(force = false) {
    if (!force && popupFiredThisCycle) return false;
    if (window.location?.protocol === "file:") return false;
    const baseUrl = window.Loak.DATA?.CONFIG?.POPUP_AD_SCRIPT_URL || POPUP_SCRIPT_FALLBACK;
    if (!baseUrl || typeof document === "undefined" || !document.head) return false;
    try {
      const prev = document.getElementById("loakPopupAdScript");
      if (prev) prev.remove();
      const s = document.createElement("script");
      s.id = "loakPopupAdScript";
      s.setAttribute("data-cfasync", "false");
      s.async = true;
      s.src = `${baseUrl}?t=${Date.now()}`;
      document.head.appendChild(s);
      popupFiredThisCycle = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  function scheduleNextPopup() {
    if (popupTimerId) {
      clearTimeout(popupTimerId);
      popupTimerId = null;
    }
    const delay = Math.max(1000, msUntilNextAd());
    popupTimerId = setTimeout(() => {
      if (!popupFiredThisCycle) {
        triggerPopupAdScript();
      }
      // Jangan reset lastAdAt di sini agar UI (openSponsorAdOverlay) tetap tahu
      // bahwa iklan 7 menit sudah waktunya tampil saat pemain kembali ke peta.
    }, delay);
  }

  function resetAdTimer() {
    lastAdAt = Date.now();
    popupFiredThisCycle = false;
    try { sessionStorage.setItem(LAST_AD_KEY, String(lastAdAt)); } catch (_) {}
    scheduleNextPopup();
  }

  function isAdDue() {
    return Date.now() - lastAdAt >= getIntervalMs();
  }

  function msUntilNextAd() {
    return Math.max(0, getIntervalMs() - (Date.now() - lastAdAt));
  }

  function openDirectAd() {
    const url = window.Loak.DATA?.CONFIG?.DIRECT_AD_URL || DIRECT_AD_FALLBACK;
    resetAdTimer();
    try {
      window.open(url, "_blank", "noopener,noreferrer");
      return true;
    } catch (_) {
      return false;
    }
  }

  // Mulai jadwal iklan pop-up pertama 7 menit dari sekarang
  scheduleNextPopup();

  return { CLIENT_ID, init, openDirectAd, triggerPopupAdScript, resetAdTimer, isAdDue, msUntilNextAd, getIntervalMs };
})();
