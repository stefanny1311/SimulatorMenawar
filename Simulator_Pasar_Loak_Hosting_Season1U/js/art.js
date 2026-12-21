/**
 * SIMULATOR PASAR LOAK - ILUSTRASI SVG LIGNE-CLAIRE (art.js)
 * ------------------------------------------------------------------
 * Menyediakan:
 * - Ikon 4 alat inspeksi
 * - Fallback potret penjual (seller)
 * - Ilustrasi unik bergaya ligne-claire untuk SEMUA 20 barang antik
 *   (bisa dirender sebagai HTML maupun Image transparan di kanvas 2.5D)
 */
window.Loak = window.Loak || {};

window.Loak.Art = (() => {
  const TOOL_SVG = {
    kaca_pembesar: `<svg viewBox="0 0 64 64" width="46" height="46" aria-hidden="true">
      <line x1="38" y1="38" x2="54" y2="54" stroke="#3b2c1e" stroke-width="8" stroke-linecap="round"/>
      <line x1="38" y1="38" x2="54" y2="54" stroke="#8a5a32" stroke-width="4.5" stroke-linecap="round"/>
      <circle cx="27" cy="27" r="15" fill="#d8ecf2" stroke="#3b2c1e" stroke-width="3.2"/>
      <path d="M19 21 A10 10 0 0 1 31 16" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>
    </svg>`,
    lampu_uv: `<svg viewBox="0 0 64 64" width="46" height="46" aria-hidden="true">
      <g transform="rotate(-40 32 32)">
        <rect x="26" y="22" width="12" height="28" rx="4" fill="#6b5b7b" stroke="#3b2c1e" stroke-width="2.8"/>
        <path d="M21 14 L43 14 L38 24 L26 24 Z" fill="#9b72cf" stroke="#3b2c1e" stroke-width="2.8"/>
        <ellipse cx="32" cy="14" rx="10" ry="3.5" fill="#e0aaff" stroke="#3b2c1e" stroke-width="2"/>
        <circle cx="32" cy="34" r="2.2" fill="#f2d096"/>
      </g>
    </svg>`,
    magnet: `<svg viewBox="0 0 64 64" width="46" height="46" aria-hidden="true">
      <path d="M18 14 V34 A14 14 0 0 0 46 34 V14 H36 V34 A4 4 0 0 1 28 34 V14 Z" fill="#c94a38" stroke="#3b2c1e" stroke-width="2.8" stroke-linejoin="round"/>
      <rect x="18" y="14" width="10" height="8" fill="#d9d4c7" stroke="#3b2c1e" stroke-width="2.5"/>
      <rect x="36" y="14" width="10" height="8" fill="#d9d4c7" stroke="#3b2c1e" stroke-width="2.5"/>
    </svg>`,
    buku_katalog: `<svg viewBox="0 0 64 64" width="46" height="46" aria-hidden="true">
      <rect x="16" y="10" width="32" height="42" rx="3" fill="#8a5a32" stroke="#3b2c1e" stroke-width="2.8"/>
      <rect x="16" y="10" width="7" height="42" rx="2" fill="#633e1f" stroke="#3b2c1e" stroke-width="2.5"/>
      <rect x="27" y="18" width="15" height="9" rx="1.5" fill="#f5ebd6" stroke="#3b2c1e" stroke-width="2"/>
      <path d="M36 52 L36 59 L40 56 L44 59 L44 52 Z" fill="#b42318" stroke="#3b2c1e" stroke-width="1.6"/>
    </svg>`,
  };

  const UPGRADE_SVG = {
    etalase: `<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
      <polygon points="8,24 40,14 56,22 24,32" fill="#c8965a" stroke="#3b2c1e" stroke-width="2.6" stroke-linejoin="round"/>
      <line x1="16" y1="29" x2="44" y2="54" stroke="#7c522d" stroke-width="4" stroke-linecap="round"/>
      <line x1="46" y1="25" x2="18" y2="54" stroke="#8d6338" stroke-width="4" stroke-linecap="round"/>
      <line x1="16" y1="29" x2="44" y2="54" stroke="#3b2c1e" stroke-width="1.6"/>
      <line x1="46" y1="25" x2="18" y2="54" stroke="#3b2c1e" stroke-width="1.6"/>
    </svg>`,
    lampu_tenda: `<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
      <path d="M24 16 Q32 4 40 16" fill="none" stroke="#3b2c1e" stroke-width="2.4"/>
      <ellipse cx="32" cy="17" rx="11" ry="4" fill="#c99c4e" stroke="#3b2c1e" stroke-width="2.4"/>
      <rect x="23" y="21" width="18" height="22" rx="6" fill="#fef08a" stroke="#3b2c1e" stroke-width="2.4"/>
      <path d="M32 26 Q36 33 32 38 Q28 33 32 26 Z" fill="#ea580c"/>
      <path d="M20 43 L44 43 L47 54 Q32 58 17 54 Z" fill="#b07f3b" stroke="#3b2c1e" stroke-width="2.6"/>
    </svg>`,
    bengkel: `<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
      <rect x="14" y="46" width="36" height="8" rx="2" fill="#6b7280" stroke="#3b2c1e" stroke-width="2.4"/>
      <path d="M24 46 L28 30 L38 30 L42 46 Z" fill="#9ca3af" stroke="#3b2c1e" stroke-width="2.4"/>
      <circle cx="28" cy="26" r="14" fill="#cbd5e1" stroke="#3b2c1e" stroke-width="2.6"/>
      <circle cx="28" cy="26" r="5" fill="#7c522d" stroke="#3b2c1e" stroke-width="2.2"/>
    </svg>`,
    lidah_emas: `<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
      <path d="M10 48 C10 34 18 28 24 28 C20 26 16 20 18 14 C20 8 28 8 30 14 L30 28" fill="#e6b98a" stroke="#3b2c1e" stroke-width="2.4"/>
      <rect x="34" y="10" width="22" height="14" rx="6" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="2"/>
      <circle cx="41" cy="17" r="1.6" fill="#3b2c1e"/><circle cx="48" cy="17" r="1.6" fill="#3b2c1e"/>
      <ellipse cx="44" cy="48" rx="10" ry="4" fill="#eab308" stroke="#3b2c1e" stroke-width="2"/>
      <ellipse cx="44" cy="42" rx="10" ry="4" fill="#facc15" stroke="#3b2c1e" stroke-width="2"/>
      <ellipse cx="44" cy="36" rx="10" ry="4" fill="#fde047" stroke="#3b2c1e" stroke-width="2"/>
    </svg>`,
    energi: `<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
      <path d="M44 26 C54 26 54 42 44 42" fill="none" stroke="#3b2c1e" stroke-width="4" stroke-linecap="round"/>
      <rect x="16" y="22" width="28" height="28" rx="6" fill="#f5ebd6" stroke="#3b2c1e" stroke-width="2.6"/>
      <ellipse cx="30" cy="24" rx="14" ry="4" fill="#6f4518" stroke="#3b2c1e" stroke-width="2"/>
      <path d="M25 14 Q27 9 25 6 M34 15 Q36 10 34 7" fill="none" stroke="#9a8265" stroke-width="2" stroke-linecap="round"/>
    </svg>`,
    stok: `<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
      <rect x="12" y="18" width="40" height="34" rx="4" fill="#b8844c" stroke="#3b2c1e" stroke-width="2.6"/>
      <line x1="12" y1="30" x2="52" y2="30" stroke="#3b2c1e" stroke-width="2"/>
      <line x1="12" y1="41" x2="52" y2="41" stroke="#3b2c1e" stroke-width="2"/>
      <line x1="18" y1="18" x2="46" y2="52" stroke="#8a5a2b" stroke-width="3"/>
    </svg>`,
    inspeksi: `<svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true">
      <circle cx="28" cy="28" r="15" fill="#bae6fd" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="28" cy="28" r="10" fill="#e0f2fe" stroke="#3b2c1e" stroke-width="1.6"/>
      <line x1="39" y1="39" x2="53" y2="53" stroke="#8a5a32" stroke-width="6" stroke-linecap="round"/>
      <line x1="39" y1="39" x2="53" y2="53" stroke="#3b2c1e" stroke-width="2" stroke-linecap="round"/>
    </svg>`,
  };

  const SELLER_SVG = `<svg viewBox="0 0 220 220" class="npc-svg" aria-hidden="true">
    <rect width="220" height="220" fill="#fbf5e8"/>
    <path d="M35 220 C40 155 72 140 110 140 C148 140 180 155 185 220 Z" fill="#f0e4cc" stroke="#3b2c1e" stroke-width="4"/>
    <path d="M52 220 L65 144 L92 148 L88 220 Z M168 220 L155 144 L128 148 L132 220 Z" fill="#4f6d44" stroke="#3b2c1e" stroke-width="3.5"/>
    <rect x="96" y="120" width="28" height="26" rx="8" fill="#d89e68" stroke="#3b2c1e" stroke-width="3.5"/>
    <ellipse cx="110" cy="90" rx="38" ry="42" fill="#e0a974" stroke="#3b2c1e" stroke-width="4"/>
    <path d="M72 80 C72 44 148 44 148 80 Z" fill="#7f4f24" stroke="#3b2c1e" stroke-width="4"/>
    <path d="M62 80 Q110 66 164 82 Q110 88 62 80 Z" fill="#633c18" stroke="#3b2c1e" stroke-width="3.5"/>
    <circle cx="96" cy="92" r="3.5" fill="#2b1f14"/>
    <circle cx="124" cy="92" r="3.5" fill="#2b1f14"/>
    <path d="M97 109 Q110 119 123 109" fill="none" stroke="#3b2c1e" stroke-width="3.5" stroke-linecap="round"/>
  </svg>`;

  // Ilustrasi transparan (viewBox 0 0 200 160) untuk tiap template barang
  const ITEM_SHAPES = {
    radio_tabung: `
      <rect x="30" y="34" width="140" height="96" rx="14" fill="#8b5a2b" stroke="#3b2c1e" stroke-width="4.5"/>
      <rect x="42" y="46" width="84" height="54" rx="6" fill="#d9c39e" stroke="#3b2c1e" stroke-width="3.2"/>
      <line x1="42" y1="60" x2="126" y2="60" stroke="#7a5b38" stroke-width="2.5"/>
      <line x1="42" y1="73" x2="126" y2="73" stroke="#7a5b38" stroke-width="2.5"/>
      <line x1="42" y1="86" x2="126" y2="86" stroke="#7a5b38" stroke-width="2.5"/>
      <rect x="134" y="46" width="24" height="44" rx="4" fill="#f3e5c3" stroke="#3b2c1e" stroke-width="3"/>
      <line x1="146" y1="50" x2="146" y2="86" stroke="#b42318" stroke-width="2.5"/>
      <circle cx="62" cy="114" r="8" fill="#d4a359" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="146" cy="114" r="8" fill="#d4a359" stroke="#3b2c1e" stroke-width="3"/>`,

    mesin_ketik: `
      <rect x="58" y="28" width="84" height="42" rx="3" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="3.5"/>
      <line x1="70" y1="42" x2="130" y2="42" stroke="#8a7a64" stroke-width="2.5"/>
      <line x1="70" y1="52" x2="118" y2="52" stroke="#8a7a64" stroke-width="2.5"/>
      <rect x="38" y="56" width="124" height="18" rx="6" fill="#4f5d54" stroke="#3b2c1e" stroke-width="4"/>
      <path d="M40 72 L160 72 L170 128 Q170 136 160 136 L40 136 Q30 136 30 128 Z" fill="#6f8275" stroke="#3b2c1e" stroke-width="4.5"/>
      <rect x="44" y="88" width="112" height="36" rx="6" fill="#3a453e" stroke="#3b2c1e" stroke-width="3"/>
      <g fill="#f5ebd6" stroke="#3b2c1e" stroke-width="1.8">
        <circle cx="58" cy="100" r="5"/><circle cx="72" cy="100" r="5"/><circle cx="86" cy="100" r="5"/><circle cx="100" cy="100" r="5"/><circle cx="114" cy="100" r="5"/><circle cx="128" cy="100" r="5"/><circle cx="142" cy="100" r="5"/>
        <circle cx="65" cy="113" r="5"/><circle cx="79" cy="113" r="5"/><circle cx="93" cy="113" r="5"/><circle cx="107" cy="113" r="5"/><circle cx="121" cy="113" r="5"/><circle cx="135" cy="113" r="5"/>
      </g>`,

    cangkir_keramik: `
      <path d="M56 80 C30 76 28 52 50 54 C60 55 62 66 64 70" fill="#e8dfd0" stroke="#3b2c1e" stroke-width="4" stroke-linejoin="round"/>
      <path d="M138 66 C168 62 172 108 136 108" fill="none" stroke="#3b2c1e" stroke-width="9" stroke-linecap="round"/>
      <path d="M138 66 C168 62 172 108 136 108" fill="none" stroke="#e8dfd0" stroke-width="4" stroke-linecap="round"/>
      <ellipse cx="100" cy="96" rx="46" ry="38" fill="#f5efe2" stroke="#3b2c1e" stroke-width="4.5"/>
      <ellipse cx="100" cy="58" rx="28" ry="10" fill="#c95b48" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="100" cy="46" r="7" fill="#d4a359" stroke="#3b2c1e" stroke-width="3.5"/>
      <circle cx="100" cy="98" r="10" fill="#c95b48" stroke="#3b2c1e" stroke-width="2.5"/>
      <circle cx="88" cy="92" r="5" fill="#4f772d"/><circle cx="112" cy="102" r="5" fill="#4f772d"/>`,

    lukisan_pemandangan: `
      <rect x="34" y="24" width="132" height="108" rx="6" fill="#8b5a2b" stroke="#3b2c1e" stroke-width="4.5"/>
      <rect x="44" y="34" width="112" height="88" fill="#d4a359" stroke="#3b2c1e" stroke-width="2.5"/>
      <rect x="50" y="40" width="100" height="76" fill="#e9d8b4" stroke="#3b2c1e" stroke-width="2.5"/>
      <circle cx="122" cy="62" r="10" fill="#e07a3f"/>
      <path d="M50 100 L82 66 L108 92 L128 74 L150 100 L150 116 L50 116 Z" fill="#52796f" stroke="#3b2c1e" stroke-width="2.5"/>
      <path d="M50 104 Q95 96 150 106 L150 116 L50 116 Z" fill="#84a98c"/>`,

    telepon_putar: `
      <path d="M40 128 L52 72 L148 72 L160 128 Z" fill="#a83228" stroke="#3b2c1e" stroke-width="4.5" stroke-linejoin="round"/>
      <rect x="36" y="122" width="128" height="14" rx="5" fill="#7d221b" stroke="#3b2c1e" stroke-width="4"/>
      <path d="M36 58 Q100 22 164 58 L156 74 Q100 44 44 74 Z" fill="#b83b30" stroke="#3b2c1e" stroke-width="4.5"/>
      <ellipse cx="42" cy="64" rx="14" ry="11" fill="#8f2920" stroke="#3b2c1e" stroke-width="4"/>
      <ellipse cx="158" cy="64" rx="14" ry="11" fill="#8f2920" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="100" cy="98" r="22" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="3.5"/>
      <circle cx="100" cy="98" r="9" fill="#d4a359" stroke="#3b2c1e" stroke-width="2.5"/>`,

    kamera_kodak: `
      <rect x="36" y="48" width="128" height="80" rx="10" fill="#2f2d2a" stroke="#3b2c1e" stroke-width="4.5"/>
      <rect x="64" y="34" width="44" height="16" rx="4" fill="#c9bfa8" stroke="#3b2c1e" stroke-width="4"/>
      <rect x="36" y="48" width="128" height="22" rx="6" fill="#c9bfa8" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="100" cy="94" r="28" fill="#d4c7a9" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="100" cy="94" r="19" fill="#264653" stroke="#3b2c1e" stroke-width="3.5"/>
      <circle cx="93" cy="87" r="6" fill="#9ecae1"/>`,

    kamera_saku: `
      <rect x="44" y="54" width="112" height="72" rx="10" fill="#4a4e54" stroke="#3b2c1e" stroke-width="4.5"/>
      <rect x="122" y="62" width="24" height="14" rx="3" fill="#f3e5c3" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="92" cy="92" r="24" fill="#c9bfa8" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="92" cy="92" r="15" fill="#1d3557" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="87" cy="87" r="4.5" fill="#a8dadc"/>`,

    jam_beker: `
      <circle cx="64" cy="48" r="16" fill="#d4a359" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="136" cy="48" r="16" fill="#d4a359" stroke="#3b2c1e" stroke-width="4"/>
      <line x1="68" y1="124" x2="58" y2="138" stroke="#3b2c1e" stroke-width="7" stroke-linecap="round"/>
      <line x1="132" y1="124" x2="142" y2="138" stroke="#3b2c1e" stroke-width="7" stroke-linecap="round"/>
      <circle cx="100" cy="88" r="42" fill="#457b9d" stroke="#3b2c1e" stroke-width="4.5"/>
      <circle cx="100" cy="88" r="32" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="3.5"/>
      <line x1="100" y1="88" x2="100" y2="66" stroke="#3b2c1e" stroke-width="4" stroke-linecap="round"/>
      <line x1="100" y1="88" x2="118" y2="94" stroke="#b42318" stroke-width="3.2" stroke-linecap="round"/>`,

    jam_dinding_kayu: `
      <path d="M58 34 Q100 10 142 34 L142 134 Q100 148 58 134 Z" fill="#7f4f24" stroke="#3b2c1e" stroke-width="4.5"/>
      <circle cx="100" cy="60" r="24" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="3.5"/>
      <line x1="100" y1="60" x2="100" y2="44" stroke="#3b2c1e" stroke-width="3.5" stroke-linecap="round"/>
      <line x1="100" y1="60" x2="112" y2="64" stroke="#3b2c1e" stroke-width="3" stroke-linecap="round"/>
      <rect x="78" y="92" width="44" height="36" rx="4" fill="#3b2615" stroke="#3b2c1e" stroke-width="3"/>
      <line x1="100" y1="92" x2="100" y2="116" stroke="#d4a359" stroke-width="3"/>
      <circle cx="100" cy="118" r="8" fill="#e0b868" stroke="#3b2c1e" stroke-width="2.5"/>`,

    jam_saku_perak: `
      <circle cx="100" cy="30" r="10" fill="none" stroke="#3b2c1e" stroke-width="5"/>
      <rect x="92" y="38" width="16" height="10" rx="3" fill="#cbd5e1" stroke="#3b2c1e" stroke-width="3.5"/>
      <circle cx="100" cy="92" r="44" fill="#cbd5e1" stroke="#3b2c1e" stroke-width="4.5"/>
      <circle cx="100" cy="92" r="34" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="3"/>
      <line x1="100" y1="92" x2="100" y2="68" stroke="#3b2c1e" stroke-width="3.8" stroke-linecap="round"/>
      <line x1="100" y1="92" x2="118" y2="86" stroke="#3b2c1e" stroke-width="3" stroke-linecap="round"/>`,

    lampu_petromaks: `
      <path d="M72 48 Q100 12 128 48" fill="none" stroke="#3b2c1e" stroke-width="4"/>
      <ellipse cx="100" cy="50" rx="30" ry="10" fill="#d4a359" stroke="#3b2c1e" stroke-width="4"/>
      <rect x="78" y="58" width="44" height="44" rx="10" fill="#fef3c7" stroke="#3b2c1e" stroke-width="3.8"/>
      <path d="M100 68 Q108 82 100 92 Q92 82 100 68 Z" fill="#f59e0b"/>
      <path d="M68 102 L132 102 L140 132 Q100 140 60 132 Z" fill="#b8843b" stroke="#3b2c1e" stroke-width="4.5"/>`,

    setrika_arang: `
      <path d="M66 56 L132 56" stroke="#6f4518" stroke-width="11" stroke-linecap="round"/>
      <path d="M66 56 L132 56" stroke="#3b2c1e" stroke-width="3" stroke-linecap="round"/>
      <line x1="74" y1="56" x2="74" y2="80" stroke="#3b2c1e" stroke-width="5"/>
      <line x1="126" y1="56" x2="126" y2="80" stroke="#3b2c1e" stroke-width="5"/>
      <path d="M36 126 Q42 82 96 78 L156 78 L156 126 Z" fill="#4a4e54" stroke="#3b2c1e" stroke-width="4.5" stroke-linejoin="round"/>
      <circle cx="84" cy="104" r="5" fill="#d97736"/><circle cx="104" cy="104" r="5" fill="#d97736"/><circle cx="124" cy="104" r="5" fill="#d97736"/>`,

    gelas_kaleng: `
      <path d="M134 62 C160 62 160 108 134 108" fill="none" stroke="#3b2c1e" stroke-width="10" stroke-linecap="round"/>
      <path d="M134 62 C160 62 160 108 134 108" fill="none" stroke="#52796f" stroke-width="4.5" stroke-linecap="round"/>
      <rect x="58" y="46" width="78" height="86" rx="8" fill="#6b9080" stroke="#3b2c1e" stroke-width="4.5"/>
      <ellipse cx="97" cy="48" rx="39" ry="8" fill="#e6f2ec" stroke="#3b2c1e" stroke-width="4"/>`,

    kaleng_biskuit: `
      <rect x="42" y="46" width="116" height="84" rx="10" fill="#c94a38" stroke="#3b2c1e" stroke-width="4.5"/>
      <rect x="38" y="40" width="124" height="18" rx="6" fill="#d4a359" stroke="#3b2c1e" stroke-width="4"/>
      <ellipse cx="100" cy="92" rx="38" ry="22" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="100" cy="92" r="10" fill="#d97736"/>`,

    kaset_pop: `
      <rect x="34" y="46" width="132" height="84" rx="8" fill="#3a3d42" stroke="#3b2c1e" stroke-width="4.5"/>
      <rect x="46" y="56" width="108" height="44" rx="4" fill="#f4a261" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="76" cy="78" r="11" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="124" cy="78" r="11" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="3"/>
      <path d="M58 130 L68 112 L132 112 L142 130 Z" fill="#52565c" stroke="#3b2c1e" stroke-width="3"/>`,

    walkman_kaset: `
      <rect x="54" y="30" width="92" height="106" rx="10" fill="#3d5a80" stroke="#3b2c1e" stroke-width="4.5"/>
      <rect x="66" y="44" width="68" height="48" rx="5" fill="#e0fbfc" stroke="#3b2c1e" stroke-width="3.2"/>
      <circle cx="86" cy="68" r="8" fill="#293241"/><circle cx="114" cy="68" r="8" fill="#293241"/>
      <rect x="66" y="102" width="68" height="20" rx="4" fill="#c9bfa8" stroke="#3b2c1e" stroke-width="3"/>`,

    sepeda_onthel: `
      <circle cx="76" cy="96" r="28" fill="#c9bfa8" stroke="#3b2c1e" stroke-width="4.5"/>
      <circle cx="76" cy="96" r="10" fill="#8d6338" stroke="#3b2c1e" stroke-width="3"/>
      <path d="M114 70 L152 62 L152 110 L114 102 Z" fill="#4f5d54" stroke="#3b2c1e" stroke-width="4"/>
      <ellipse cx="152" cy="86" rx="10" ry="22" fill="#fef3c7" stroke="#3b2c1e" stroke-width="3.8"/>`,

    piringan_dangdut: `
      <rect x="34" y="34" width="84" height="92" rx="4" fill="#d97736" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="122" cy="80" r="46" fill="#26262a" stroke="#3b2c1e" stroke-width="4.5"/>
      <circle cx="122" cy="80" r="16" fill="#e9c46a" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="122" cy="80" r="4.5" fill="#26262a"/>`,

    vinyl_band_lokal: `
      <rect x="32" y="32" width="86" height="94" rx="4" fill="#457b9d" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="75" cy="79" r="22" fill="#f4a261" stroke="#3b2c1e" stroke-width="2.5"/>
      <circle cx="124" cy="79" r="46" fill="#1f1f23" stroke="#3b2c1e" stroke-width="4.5"/>
      <circle cx="124" cy="79" r="16" fill="#c94a38" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="124" cy="79" r="4.5" fill="#fbf5e8"/>`,

    keris_pusaka_mini: `
      <path d="M36 42 L116 32 L164 46 L154 128 L76 136 L28 122 Z" fill="#efe0bd" stroke="#3b2c1e" stroke-width="4"/>
      <path d="M52 72 Q88 54 134 90" fill="none" stroke="#8a5a32" stroke-width="3" stroke-dasharray="6 5"/>
      <circle cx="104" cy="84" r="30" fill="#d4a359" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="104" cy="84" r="22" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="2.5"/>
      <polygon points="104,64 110,84 104,104 98,84" fill="#b42318" stroke="#3b2c1e" stroke-width="1.8"/>`,

    guci_keramik_biru: `
      <ellipse cx="100" cy="134" rx="34" ry="7" fill="#cbd5e1" stroke="#3b2c1e" stroke-width="3.5"/>
      <path d="M74 34 L126 34 L118 52 C146 66 148 112 124 132 L76 132 C52 112 54 66 82 52 Z" fill="#f8fafc" stroke="#3b2c1e" stroke-width="4.5" stroke-linejoin="round"/>
      <ellipse cx="100" cy="34" rx="28" ry="6" fill="#e2e8f0" stroke="#3b2c1e" stroke-width="3.5"/>
      <path d="M68 78 Q100 66 132 78 Q100 94 68 78 Z" fill="#2563eb" opacity="0.85"/>
      <circle cx="100" cy="98" r="14" fill="none" stroke="#1d4ed8" stroke-width="3.5"/>
      <path d="M78 52 L122 52 M72 118 L128 118" stroke="#1d4ed8" stroke-width="3"/>`,

    kamera_tlr: `
      <rect x="62" y="28" width="76" height="106" rx="8" fill="#2b2d30" stroke="#3b2c1e" stroke-width="4.5"/>
      <path d="M68 28 L76 16 L124 16 L132 28 Z" fill="#6b7280" stroke="#3b2c1e" stroke-width="3.5"/>
      <circle cx="100" cy="56" r="17" fill="#d4c7a9" stroke="#3b2c1e" stroke-width="3.5"/>
      <circle cx="100" cy="56" r="11" fill="#1e3a5f" stroke="#3b2c1e" stroke-width="2.5"/>
      <circle cx="100" cy="98" r="21" fill="#d4c7a9" stroke="#3b2c1e" stroke-width="3.8"/>
      <circle cx="100" cy="98" r="14" fill="#1d3557" stroke="#3b2c1e" stroke-width="2.8"/>
      <circle cx="95" cy="93" r="4" fill="#a8dadc"/>
      <circle cx="144" cy="94" r="7" fill="#c99c4e" stroke="#3b2c1e" stroke-width="3"/>`,

    gramofon_kuningan: `
      <rect x="46" y="102" width="92" height="32" rx="5" fill="#7f4f24" stroke="#3b2c1e" stroke-width="4.5"/>
      <ellipse cx="92" cy="100" rx="34" ry="7" fill="#1f2937" stroke="#3b2c1e" stroke-width="3"/>
      <path d="M122 104 Q146 96 138 68" fill="none" stroke="#9ca3af" stroke-width="5" stroke-linecap="round"/>
      <path d="M136 68 C126 52 96 30 66 22 C54 38 60 68 78 78 C98 76 122 72 136 68 Z" fill="#eab308" stroke="#3b2c1e" stroke-width="4.2" stroke-linejoin="round"/>
      <ellipse cx="69" cy="50" rx="12" ry="26" transform="rotate(-14 69 50)" fill="#ca8a04" stroke="#3b2c1e" stroke-width="3.5"/>`,

    jam_mantel_eropa: `
      <path d="M44 132 L54 120 L146 120 L156 132 Z" fill="#78350f" stroke="#3b2c1e" stroke-width="4"/>
      <path d="M56 120 L62 46 Q100 14 138 46 L144 120 Z" fill="#b45309" stroke="#3b2c1e" stroke-width="4.5"/>
      <circle cx="100" cy="24" r="7" fill="#facc15" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="100" cy="74" r="28" fill="#fef3c7" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="100" cy="74" r="22" fill="#fffbeb" stroke="#d97706" stroke-width="2"/>
      <line x1="100" y1="74" x2="100" y2="57" stroke="#3b2c1e" stroke-width="3.5" stroke-linecap="round"/>
      <line x1="100" y1="74" x2="114" y2="79" stroke="#b42318" stroke-width="3" stroke-linecap="round"/>`,

    proyektor_bioskop: `
      <circle cx="68" cy="44" r="24" fill="#94a3b8" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="68" cy="44" r="7" fill="#334155" stroke="#3b2c1e" stroke-width="2.5"/>
      <circle cx="122" cy="48" r="20" fill="#94a3b8" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="122" cy="48" r="6" fill="#334155" stroke="#3b2c1e" stroke-width="2.5"/>
      <rect x="58" y="68" width="74" height="52" rx="7" fill="#475569" stroke="#3b2c1e" stroke-width="4.5"/>
      <path d="M132 82 L162 74 L162 104 L132 96 Z" fill="#cbd5e1" stroke="#3b2c1e" stroke-width="4"/>
      <rect x="50" y="120" width="90" height="12" rx="4" fill="#334155" stroke="#3b2c1e" stroke-width="3.5"/>`,

    wayang_emas_kuno: `
      <line x1="100" y1="22" x2="100" y2="142" stroke="#78350f" stroke-width="5" stroke-linecap="round"/>
      <path d="M100 26 C124 30 136 52 122 72 L134 98 L114 122 L86 122 L66 98 L78 72 C64 52 76 30 100 26 Z" fill="#eab308" stroke="#3b2c1e" stroke-width="4.2" stroke-linejoin="round"/>
      <path d="M84 48 Q100 34 118 48 Q100 62 84 48 Z" fill="#b42318" stroke="#3b2c1e" stroke-width="2.5"/>
      <circle cx="100" cy="84" r="12" fill="#fef08a" stroke="#3b2c1e" stroke-width="2.5"/>`,

    // ================= ILUSTRASI BARU: UMUM – LANGKA (BARANG LOAK SEHARI-HARI) =================
    komik_bekas: `
      <polygon points="36,104 128,88 164,116 70,134" fill="#e76f51" stroke="#3b2c1e" stroke-width="4" stroke-linejoin="round"/>
      <polygon points="36,104 36,114 70,142 164,124 164,116 70,134" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="3.5" stroke-linejoin="round"/>
      <polygon points="44,82 136,68 160,94 68,110" fill="#2a9d8f" stroke="#3b2c1e" stroke-width="4" stroke-linejoin="round"/>
      <polygon points="44,82 44,92 68,118 160,102 160,94 68,110" fill="#f5ebd6" stroke="#3b2c1e" stroke-width="3.5" stroke-linejoin="round"/>
      <polygon points="50,58 134,44 156,70 72,84" fill="#e9c46a" stroke="#3b2c1e" stroke-width="4" stroke-linejoin="round"/>
      <rect x="74" y="56" width="44" height="14" rx="2" transform="rotate(-9 96 63)" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="2.5"/>`,

    sandal_kulit: `
      <ellipse cx="76" cy="86" rx="24" ry="48" transform="rotate(-10 76 86)" fill="#9c6644" stroke="#3b2c1e" stroke-width="4.2"/>
      <path d="M53 76 Q76 62 98 74 M55 96 Q77 84 99 94" fill="none" stroke="#582f0e" stroke-width="9" stroke-linecap="round"/>
      <ellipse cx="128" cy="86" rx="24" ry="48" transform="rotate(10 128 86)" fill="#9c6644" stroke="#3b2c1e" stroke-width="4.2"/>
      <path d="M105 74 Q128 62 151 76 M103 94 Q126 84 149 96" fill="none" stroke="#582f0e" stroke-width="9" stroke-linecap="round"/>`,

    senter_besi: `
      <g transform="rotate(-22 100 82)">
        <rect x="36" y="68" width="88" height="28" rx="6" fill="#94a3b8" stroke="#3b2c1e" stroke-width="4.2"/>
        <polygon points="124,68 154,54 154,110 124,96" fill="#cbd5e1" stroke="#3b2c1e" stroke-width="4.2" stroke-linejoin="round"/>
        <ellipse cx="154" cy="82" rx="7" ry="28" fill="#fef08a" stroke="#3b2c1e" stroke-width="3.5"/>
        <rect x="74" y="61" width="18" height="8" rx="3" fill="#dc2626" stroke="#3b2c1e" stroke-width="2.5"/>
      </g>`,

    mainan_mobil: `
      <path d="M32 104 L42 78 L66 74 L84 52 L132 52 L152 74 L170 80 L170 106 Z" fill="#e63946" stroke="#3b2c1e" stroke-width="4.5" stroke-linejoin="round"/>
      <polygon points="88,58 106,58 106,74 74,74" fill="#bae6fd" stroke="#3b2c1e" stroke-width="3"/>
      <polygon points="112,58 128,58 142,74 112,74" fill="#bae6fd" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="66" cy="108" r="17" fill="#1f2937" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="66" cy="108" r="7" fill="#e5e7eb"/>
      <circle cx="140" cy="108" r="17" fill="#1f2937" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="140" cy="108" r="7" fill="#e5e7eb"/>`,

    celengan_ayam: `
      <ellipse cx="98" cy="96" rx="44" ry="34" fill="#d97736" stroke="#3b2c1e" stroke-width="4.5"/>
      <circle cx="134" cy="64" r="20" fill="#d97736" stroke="#3b2c1e" stroke-width="4.2"/>
      <path d="M126 44 C128 30 140 32 140 44 C146 34 154 40 148 50" fill="#dc2626" stroke="#3b2c1e" stroke-width="3"/>
      <polygon points="154,62 168,67 154,72" fill="#facc15" stroke="#3b2c1e" stroke-width="3"/>
      <path d="M56 84 C36 62 34 96 54 106" fill="#b45309" stroke="#3b2c1e" stroke-width="4"/>
      <rect x="84" y="66" width="24" height="5" rx="2" fill="#2b1a0e"/>
      <circle cx="138" cy="62" r="3" fill="#2b1a0e"/>`,

    raket_badminton: `
      <g transform="rotate(-32 100 80)">
        <ellipse cx="100" cy="52" rx="32" ry="40" fill="none" stroke="#2563eb" stroke-width="6"/>
        <ellipse cx="100" cy="52" rx="32" ry="40" fill="rgba(255,255,255,0.35)" stroke="#3b2c1e" stroke-width="2.5"/>
        <path d="M82 22 V82 M94 14 V90 M106 14 V90 M118 22 V82 M72 38 H128 M70 52 H130 M72 66 H128" stroke="#64748b" stroke-width="1.5"/>
        <line x1="100" y1="92" x2="100" y2="124" stroke="#3b2c1e" stroke-width="5"/>
        <rect x="94" y="122" width="12" height="30" rx="3" fill="#1e293b" stroke="#3b2c1e" stroke-width="3"/>
      </g>`,

    rantang_enamel: `
      <path d="M64 36 V126 M136 36 V126" stroke="#3b2c1e" stroke-width="5" stroke-linecap="round"/>
      <path d="M64 36 Q100 18 136 36" fill="none" stroke="#3b2c1e" stroke-width="5"/>
      <rect x="68" y="48" width="64" height="24" rx="4" fill="#fef3c7" stroke="#3b2c1e" stroke-width="3.8"/>
      <rect x="68" y="74" width="64" height="24" rx="4" fill="#84a98c" stroke="#3b2c1e" stroke-width="3.8"/>
      <rect x="68" y="100" width="64" height="26" rx="4" fill="#e76f51" stroke="#3b2c1e" stroke-width="3.8"/>
      <rect x="74" y="40" width="52" height="8" rx="3" fill="#d4a359" stroke="#3b2c1e" stroke-width="3"/>`,

    kipas_meja: `
      <path d="M72 134 L86 106 L114 106 L128 134 Z" fill="#3b82f6" stroke="#3b2c1e" stroke-width="4" stroke-linejoin="round"/>
      <circle cx="100" cy="68" r="42" fill="#e0f2fe" stroke="#3b2c1e" stroke-width="4.2"/>
      <path d="M100 68 C86 38 114 38 100 68 C130 54 130 82 100 68 C114 98 86 98 100 68 C70 82 70 54 100 68 Z" fill="#2563eb" stroke="#3b2c1e" stroke-width="2.5"/>
      <circle cx="100" cy="68" r="10" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="3"/>`,

    termos_jadul: `
      <rect x="72" y="42" width="52" height="94" rx="10" fill="#e63946" stroke="#3b2c1e" stroke-width="4.2"/>
      <path d="M76 24 L120 24 L124 42 L72 42 Z" fill="#cbd5e1" stroke="#3b2c1e" stroke-width="3.8" stroke-linejoin="round"/>
      <path d="M124 58 C144 58 144 104 124 104" fill="none" stroke="#3b2c1e" stroke-width="6" stroke-linecap="round"/>
      <circle cx="98" cy="88" r="16" fill="#fef3c7" stroke="#3b2c1e" stroke-width="2.5"/>
      <circle cx="98" cy="88" r="7" fill="#e76f51"/>`,

    blender_kaca: `
      <path d="M68 96 L132 96 L140 136 L60 136 Z" fill="#f5ebd6" stroke="#3b2c1e" stroke-width="4.2" stroke-linejoin="round"/>
      <circle cx="100" cy="116" r="10" fill="#64748b" stroke="#3b2c1e" stroke-width="3"/>
      <path d="M70 34 L130 34 L124 96 L76 96 Z" fill="#dbeafe" stroke="#3b2c1e" stroke-width="4"/>
      <path d="M130 44 C150 44 148 82 126 82" fill="none" stroke="#3b2c1e" stroke-width="5"/>
      <rect x="66" y="24" width="68" height="10" rx="4" fill="#334155" stroke="#3b2c1e" stroke-width="3.5"/>`,

    timbangan_dapur: `
      <ellipse cx="100" cy="36" rx="48" ry="12" fill="#cbd5e1" stroke="#3b2c1e" stroke-width="4"/>
      <rect x="92" y="46" width="16" height="12" fill="#64748b" stroke="#3b2c1e" stroke-width="3"/>
      <path d="M62 134 L72 58 L128 58 L138 134 Z" fill="#2a9d8f" stroke="#3b2c1e" stroke-width="4.5" stroke-linejoin="round"/>
      <circle cx="100" cy="96" r="24" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="3.5"/>
      <line x1="100" y1="96" x2="112" y2="82" stroke="#dc2626" stroke-width="3" stroke-linecap="round"/>`,

    sepatu_kulit: `
      <path d="M52 38 L94 38 L98 88 L152 102 Q162 110 158 124 L48 124 L48 64 Z" fill="#7f4f24" stroke="#3b2c1e" stroke-width="4.5" stroke-linejoin="round"/>
      <rect x="46" y="122" width="114" height="12" rx="4" fill="#2b1a0e" stroke="#3b2c1e" stroke-width="3"/>
      <path d="M90 52 L102 52 M92 66 L104 66 M94 80 L108 80" stroke="#fef3c7" stroke-width="3" stroke-linecap="round"/>`,

    koper_kulit: `
      <path d="M82 40 V28 Q100 22 118 28 V40" fill="none" stroke="#3b2c1e" stroke-width="5" stroke-linecap="round"/>
      <rect x="34" y="40" width="132" height="92" rx="10" fill="#8d5b34" stroke="#3b2c1e" stroke-width="4.5"/>
      <rect x="56" y="40" width="12" height="92" fill="#d4a359" stroke="#3b2c1e" stroke-width="3"/>
      <rect x="132" y="40" width="12" height="92" fill="#d4a359" stroke="#3b2c1e" stroke-width="3"/>
      <rect x="92" y="76" width="16" height="14" rx="3" fill="#facc15" stroke="#3b2c1e" stroke-width="2.5"/>`,

    jaket_kulit: `
      <path d="M66 32 L86 24 L114 24 L134 32 L166 78 L146 92 L132 64 L132 132 L68 132 L68 64 L54 92 L34 78 Z" fill="#3a2e28" stroke="#3b2c1e" stroke-width="4.2" stroke-linejoin="round"/>
      <polygon points="86,24 100,56 76,48" fill="#5c473d" stroke="#3b2c1e" stroke-width="2.5"/>
      <polygon points="114,24 100,56 124,48" fill="#5c473d" stroke="#3b2c1e" stroke-width="2.5"/>
      <line x1="100" y1="56" x2="100" y2="132" stroke="#cbd5e1" stroke-width="3"/>`,

    gitar_akustik: `
      <g transform="rotate(-34 100 82)">
        <rect x="94" y="12" width="12" height="62" fill="#582f0e" stroke="#3b2c1e" stroke-width="3.2"/>
        <path d="M100 66 C76 66 72 90 84 100 C66 112 70 144 100 144 C130 144 134 112 116 100 C128 90 124 66 100 66 Z" fill="#d97736" stroke="#3b2c1e" stroke-width="4.2"/>
        <circle cx="100" cy="104" r="12" fill="#2b1a0e" stroke="#fbf5e8" stroke-width="2.5"/>
        <rect x="88" y="124" width="24" height="6" rx="2" fill="#3b2c1e"/>
      </g>`,

    konsol_retro: `
      <rect x="34" y="48" width="132" height="58" rx="8" fill="#cbd5e1" stroke="#3b2c1e" stroke-width="4.5"/>
      <rect x="44" y="48" width="70" height="24" fill="#94a3b8" stroke="#3b2c1e" stroke-width="3"/>
      <rect x="44" y="84" width="112" height="12" fill="#334155"/>
      <rect x="64" y="114" width="72" height="24" rx="6" fill="#e2e8f0" stroke="#3b2c1e" stroke-width="3.5"/>
      <path d="M78 126 H90 M84 120 V132" stroke="#1e293b" stroke-width="3.5" stroke-linecap="round"/>
      <circle cx="116" cy="126" r="4.5" fill="#dc2626"/><circle cx="126" cy="126" r="4.5" fill="#dc2626"/>`,

    speaker_kayu: `
      <rect x="34" y="32" width="58" height="100" rx="6" fill="#8b5a2b" stroke="#3b2c1e" stroke-width="4.2"/>
      <circle cx="63" cy="56" r="12" fill="#1f2937" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="63" cy="98" r="20" fill="#374151" stroke="#3b2c1e" stroke-width="3.5"/>
      <circle cx="63" cy="98" r="7" fill="#9ca3af"/>
      <rect x="108" y="32" width="58" height="100" rx="6" fill="#8b5a2b" stroke="#3b2c1e" stroke-width="4.2"/>
      <circle cx="137" cy="56" r="12" fill="#1f2937" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="137" cy="98" r="20" fill="#374151" stroke="#3b2c1e" stroke-width="3.5"/>
      <circle cx="137" cy="98" r="7" fill="#9ca3af"/>`,

    lampu_belajar: `
      <ellipse cx="100" cy="132" rx="34" ry="8" fill="#d4a359" stroke="#3b2c1e" stroke-width="4"/>
      <path d="M100 124 V74 Q100 54 114 54" fill="none" stroke="#b45309" stroke-width="6" stroke-linecap="round"/>
      <path d="M58 58 Q100 24 142 58 Z" fill="#15803d" stroke="#3b2c1e" stroke-width="4.2" stroke-linejoin="round"/>
      <ellipse cx="100" cy="58" rx="42" ry="7" fill="#fef08a" stroke="#3b2c1e" stroke-width="3"/>`,

    teropong_lapangan: `
      <rect x="44" y="44" width="38" height="78" rx="8" fill="#334155" stroke="#3b2c1e" stroke-width="4.2"/>
      <rect x="118" y="44" width="38" height="78" rx="8" fill="#334155" stroke="#3b2c1e" stroke-width="4.2"/>
      <rect x="82" y="66" width="36" height="22" rx="4" fill="#475569" stroke="#3b2c1e" stroke-width="3.8"/>
      <circle cx="63" cy="118" r="15" fill="#38bdf8" stroke="#3b2c1e" stroke-width="3.5"/>
      <circle cx="137" cy="118" r="15" fill="#38bdf8" stroke="#3b2c1e" stroke-width="3.5"/>`,

    tv_tabung_mini: `
      <line x1="84" y1="38" x2="64" y2="16" stroke="#3b2c1e" stroke-width="3.5" stroke-linecap="round"/>
      <line x1="112" y1="38" x2="136" y2="16" stroke="#3b2c1e" stroke-width="3.5" stroke-linecap="round"/>
      <rect x="36" y="38" width="128" height="94" rx="10" fill="#64748b" stroke="#3b2c1e" stroke-width="4.5"/>
      <rect x="48" y="50" width="82" height="68" rx="8" fill="#bae6fd" stroke="#3b2c1e" stroke-width="3.5"/>
      <circle cx="146" cy="64" r="7" fill="#cbd5e1" stroke="#3b2c1e" stroke-width="2.5"/>
      <circle cx="146" cy="86" r="7" fill="#cbd5e1" stroke="#3b2c1e" stroke-width="2.5"/>`,

    mesin_jahit: `
      <rect x="34" y="118" width="132" height="16" rx="4" fill="#8b5a2b" stroke="#3b2c1e" stroke-width="4"/>
      <path d="M52 118 V92 H68 V64 Q68 44 92 44 H136 Q148 44 148 62 V118 H124 V70 H82 V118 Z" fill="#1f2937" stroke="#3b2c1e" stroke-width="4.2" stroke-linejoin="round"/>
      <circle cx="152" cy="76" r="18" fill="none" stroke="#d4a359" stroke-width="5"/>
      <line x1="60" y1="92" x2="60" y2="114" stroke="#cbd5e1" stroke-width="3"/>`,

    catur_jati: `
      <polygon points="34,98 72,56 154,56 168,98" fill="#d9b382" stroke="#3b2c1e" stroke-width="4.2" stroke-linejoin="round"/>
      <polygon points="34,98 168,98 168,112 34,112" fill="#7f4f24" stroke="#3b2c1e" stroke-width="3.8"/>
      <path d="M54 76 H158 M44 88 H164 M84 56 L68 98 M108 56 L102 98 M132 56 L138 98" stroke="#582f0e" stroke-width="2.2"/>
      <path d="M84 74 L88 46 L96 46 L100 74 Z" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="92" cy="40" r="7" fill="#fbf5e8" stroke="#3b2c1e" stroke-width="3"/>
      <path d="M118 82 L122 54 L130 54 L134 82 Z" fill="#2b1a0e" stroke="#3b2c1e" stroke-width="2.5"/>
      <circle cx="126" cy="48" r="7" fill="#2b1a0e"/>`,

    // ================= ILUSTRASI BARU: EPIK & LEGENDARIS (BARANG ANTIK SESUAI REFERENSI GAMBAR) =================
    tempat_lilin_kuningan: `
      <!-- Tempat Lilin Kuningan Tinggi Berulir (persis contoh gambar kiri atas) -->
      <ellipse cx="100" cy="134" rx="44" ry="12" fill="#b78834" stroke="#3b2c1e" stroke-width="4"/>
      <path d="M58 132 C64 114 82 112 88 98 L93 52 L107 52 L112 98 C118 112 136 114 142 132 Z" fill="#d9a94b" stroke="#3b2c1e" stroke-width="4" stroke-linejoin="round"/>
      <ellipse cx="100" cy="74" rx="11" ry="5" fill="#eab308" stroke="#3b2c1e" stroke-width="2.8"/>
      <ellipse cx="100" cy="96" rx="13" ry="5" fill="#eab308" stroke="#3b2c1e" stroke-width="2.8"/>
      <path d="M82 30 L118 30 L111 52 L89 52 Z" fill="#e5b857" stroke="#3b2c1e" stroke-width="3.8" stroke-linejoin="round"/>
      <ellipse cx="100" cy="28" rx="22" ry="6" fill="#f3cf7a" stroke="#3b2c1e" stroke-width="3.6"/>
      <ellipse cx="100" cy="28" rx="9" ry="2.6" fill="#4a3519"/>`,

    nampan_perak_ukir: `
      <!-- Nampan Perak Ukir Bundar dengan Gagang Berlekuk (persis contoh gambar tengah atas) -->
      <path d="M46 66 C26 52 24 88 44 94 M154 66 C174 52 176 88 156 94" fill="none" stroke="#3b2c1e" stroke-width="8" stroke-linecap="round"/>
      <path d="M46 66 C26 52 24 88 44 94 M154 66 C174 52 176 88 156 94" fill="none" stroke="#c8beb0" stroke-width="3.5" stroke-linecap="round"/>
      <circle cx="100" cy="80" r="56" fill="#b8aca0" stroke="#3b2c1e" stroke-width="4.2"/>
      <circle cx="100" cy="80" r="51" fill="none" stroke="#5b4f43" stroke-width="2.5" stroke-dasharray="3 4"/>
      <circle cx="100" cy="80" r="39" fill="#cfc5b7" stroke="#5b4f43" stroke-width="3"/>
      <circle cx="100" cy="80" r="24" fill="none" stroke="#85786a" stroke-width="2" stroke-dasharray="6 4"/>`,

    sendok_garpu_perak: `
      <!-- Sendok & Garpu Perak Antik Menyilang (persis contoh gambar kanan atas) -->
      <g stroke="#3b2c1e" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
        <!-- Sendok menyilang dari kanan atas ke kiri bawah -->
        <path d="M134 46 L68 128 L78 134 L140 50 Z" fill="#c7bdb0"/>
        <ellipse cx="146" cy="34" rx="13" ry="20" transform="rotate(38 146 34)" fill="#dbd2c5"/>
        <!-- Garpu menyilang dari kiri atas ke kanan bawah -->
        <path d="M64 48 L124 134 L134 128 L70 44 Z" fill="#d1c7ba"/>
        <path d="M52 20 L62 36 M58 17 L67 33 M64 15 L72 31 M70 13 L77 29" stroke="#3b2c1e" stroke-width="2.8"/>
        <path d="M59 34 L77 27 L72 46 L63 48 Z" fill="#dbd2c5"/>
      </g>`,

    gilingan_kopi_antik: `
      <!-- Penggiling Kopi Engkol Kayu & Besi (persis contoh gambar kiri bawah) -->
      <polygon points="56,88 144,88 152,96 48,96" fill="#5c3a21" stroke="#3b2c1e" stroke-width="3.6" stroke-linejoin="round"/>
      <rect x="56" y="96" width="88" height="42" fill="#8b5a2b" stroke="#3b2c1e" stroke-width="4.2"/>
      <rect x="74" y="108" width="52" height="22" rx="2" fill="#a98458" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="100" cy="119" r="5" fill="#e5e7eb" stroke="#3b2c1e" stroke-width="2.5"/>
      <path d="M76 62 C76 82 124 82 124 62 Z" fill="#52525b" stroke="#3b2c1e" stroke-width="3.8"/>
      <ellipse cx="100" cy="62" rx="24" ry="6" fill="#71717a" stroke="#3b2c1e" stroke-width="3"/>
      <line x1="100" y1="42" x2="100" y2="62" stroke="#27272a" stroke-width="5" stroke-linecap="round"/>
      <path d="M100 44 H154 V34" fill="none" stroke="#27272a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <ellipse cx="154" cy="28" rx="8" ry="6" fill="#451a03" stroke="#3b2c1e" stroke-width="2.8"/>`,

    kitab_kulit_kuno: `
      <!-- Kitab Tebal Bersampul Kulit Tua (persis contoh gambar tengah bawah) -->
      <polygon points="56,34 92,22 146,28 112,42" fill="#dfd0b0" stroke="#3b2c1e" stroke-width="3.8" stroke-linejoin="round"/>
      <polygon points="56,34 86,44 86,140 56,126" fill="#e8dab8" stroke="#3b2c1e" stroke-width="3.8" stroke-linejoin="round"/>
      <line x1="64" y1="44" x2="64" y2="128" stroke="#a8956e" stroke-width="1.8"/>
      <line x1="72" y1="46" x2="72" y2="132" stroke="#a8956e" stroke-width="1.8"/>
      <line x1="79" y1="48" x2="79" y2="136" stroke="#a8956e" stroke-width="1.8"/>
      <polygon points="86,44 146,28 146,124 86,140" fill="#3a2c24" stroke="#231710" stroke-width="4.2" stroke-linejoin="round"/>
      <polygon points="94,52 138,40 138,116 94,128" fill="none" stroke="#8c6f4d" stroke-width="2" stroke-dasharray="5 3"/>`,

    kursi_ukir_viktoria: `
      <!-- Kursi Sofa Ukir Viktoria Motif Bunga (persis contoh gambar kanan bawah) -->
      <path d="M64 114 L58 138 M136 114 L142 138 M84 120 L82 144 M124 118 L128 136" stroke="#9a5b1e" stroke-width="6" stroke-linecap="round"/>
      <path d="M78 36 C78 18 144 16 146 44 L138 96 L78 92 Z" fill="#f7f1e3" stroke="#a16207" stroke-width="5.5" stroke-linejoin="round"/>
      <path d="M52 88 C52 74 78 72 86 76 L136 82 C144 84 142 112 128 116 L60 114 C48 112 48 96 52 88 Z" fill="#fbf7ed" stroke="#a16207" stroke-width="5" stroke-linejoin="round"/>
      <!-- Motif bunga antik merah & daun hijau -->
      <g fill="#be123c">
        <circle cx="98" cy="48" r="4"/><circle cx="122" cy="44" r="4.5"/><circle cx="110" cy="68" r="4"/>
        <circle cx="128" cy="66" r="3.8"/><circle cx="76" cy="94" r="4.2"/><circle cx="104" cy="96" r="4.5"/><circle cx="124" cy="98" r="3.8"/>
      </g>
      <g fill="#15803d">
        <circle cx="103" cy="51" r="2.5"/><circle cx="117" cy="47" r="2.5"/><circle cx="106" cy="71" r="2.5"/>
        <circle cx="81" cy="97" r="2.5"/><circle cx="109" cy="99" r="2.5"/>
      </g>`,

    cermin_perak_antik: `
      <ellipse cx="100" cy="60" rx="34" ry="42" fill="#cbd5e1" stroke="#3b2c1e" stroke-width="4.5"/>
      <ellipse cx="100" cy="60" rx="25" ry="33" fill="#e0f2fe" stroke="#64748b" stroke-width="2.8"/>
      <path d="M88 74 L112 42" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>
      <path d="M93 102 L89 138 Q100 146 111 138 L107 102 Z" fill="#cbd5e1" stroke="#3b2c1e" stroke-width="4"/>`,

    lonceng_meja_kuningan: `
      <rect x="88" y="18" width="24" height="10" rx="4" fill="#78350f" stroke="#3b2c1e" stroke-width="3.5"/>
      <rect x="95" y="28" width="10" height="22" fill="#78350f" stroke="#3b2c1e" stroke-width="3.5"/>
      <path d="M68 58 Q100 42 132 58 L146 118 L54 118 Z" fill="#eab308" stroke="#3b2c1e" stroke-width="4.5" stroke-linejoin="round"/>
      <ellipse cx="100" cy="118" rx="46" ry="9" fill="#ca8a04" stroke="#3b2c1e" stroke-width="4"/>
      <circle cx="100" cy="126" r="8" fill="#a16207" stroke="#3b2c1e" stroke-width="3"/>`,

    teko_perak_kolonial: `
      <path d="M58 84 C34 74 34 46 56 48" fill="none" stroke="#3b2c1e" stroke-width="8" stroke-linecap="round"/>
      <path d="M58 84 C34 74 34 46 56 48" fill="none" stroke="#cbd5e1" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M134 62 C164 56 164 108 132 108" fill="none" stroke="#3b2c1e" stroke-width="8" stroke-linecap="round"/>
      <path d="M134 62 C164 56 164 108 132 108" fill="none" stroke="#cbd5e1" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M74 132 L126 132 L138 86 C138 56 118 46 100 46 C82 46 62 56 62 86 Z" fill="#d6d3d1" stroke="#3b2c1e" stroke-width="4.2" stroke-linejoin="round"/>
      <path d="M84 46 Q100 22 116 46 Z" fill="#e7e5e4" stroke="#3b2c1e" stroke-width="3.6"/>
      <circle cx="100" cy="24" r="6" fill="#d6d3d1" stroke="#3b2c1e" stroke-width="3"/>`,

    uang_kuno_voc: `
      <rect x="34" y="42" width="132" height="86" rx="8" fill="#5c3a21" stroke="#3b2c1e" stroke-width="4.5"/>
      <rect x="44" y="52" width="112" height="66" rx="4" fill="#7f1d1d" stroke="#3b2c1e" stroke-width="3"/>
      <circle cx="72" cy="85" r="18" fill="#eab308" stroke="#3b2c1e" stroke-width="3.5"/>
      <circle cx="122" cy="85" r="20" fill="#cbd5e1" stroke="#3b2c1e" stroke-width="3.5"/>
      <text x="72" y="89" text-anchor="middle" font-size="10" font-weight="900" fill="#451a03">VOC</text>
      <text x="122" y="89" text-anchor="middle" font-size="10" font-weight="900" fill="#1e293b">1790</text>`,

    teropong_kapten: `
      <g transform="rotate(-24 100 80)">
        <rect x="26" y="72" width="44" height="16" rx="3" fill="#d97706" stroke="#3b2c1e" stroke-width="3.8"/>
        <rect x="68" y="68" width="48" height="24" rx="3" fill="#78350f" stroke="#3b2c1e" stroke-width="4"/>
        <rect x="114" y="63" width="54" height="34" rx="4" fill="#eab308" stroke="#3b2c1e" stroke-width="4.2"/>
        <ellipse cx="168" cy="80" rx="6" ry="17" fill="#bae6fd" stroke="#3b2c1e" stroke-width="3.5"/>
      </g>`,

    globe_kuningan_tua: `
      <ellipse cx="100" cy="136" rx="34" ry="8" fill="#8b5a2b" stroke="#3b2c1e" stroke-width="4"/>
      <line x1="100" y1="114" x2="100" y2="132" stroke="#b45309" stroke-width="6"/>
      <path d="M100 22 A48 48 0 0 1 100 118" fill="none" stroke="#d97706" stroke-width="6"/>
      <circle cx="96" cy="70" r="38" fill="#dfd0b0" stroke="#3b2c1e" stroke-width="4"/>
      <path d="M74 56 Q90 46 102 60 Q94 76 78 72 Z M104 72 Q122 68 122 88 Q108 98 102 84 Z" fill="#84a98c" stroke="#52796f" stroke-width="2"/>`,

    kotak_musik_emas: `
      <rect x="34" y="72" width="132" height="58" rx="6" fill="#7c2d12" stroke="#3b2c1e" stroke-width="4.5"/>
      <polygon points="34,72 52,32 162,32 166,72" fill="#9a3412" stroke="#3b2c1e" stroke-width="4.2" stroke-linejoin="round"/>
      <rect x="52" y="78" width="96" height="24" rx="3" fill="#fef3c7" stroke="#3b2c1e" stroke-width="3"/>
      <rect x="64" y="84" width="46" height="12" rx="4" fill="#eab308" stroke="#3b2c1e" stroke-width="2.5"/>
      <line x1="116" y1="84" x2="138" y2="84" stroke="#64748b" stroke-width="3"/>
      <line x1="116" y1="90" x2="138" y2="90" stroke="#64748b" stroke-width="3"/>`,

    keris_pamor_sepuh: `
      <g transform="rotate(-28 100 82)">
        <!-- Warangka kayu ukir & bilah keris berkelok (luk) -->
        <path d="M38 72 C38 52 76 50 86 68 L82 94 C64 98 38 92 38 72 Z" fill="#78350f" stroke="#3b2c1e" stroke-width="4"/>
        <rect x="14" y="68" width="26" height="14" rx="5" fill="#451a03" stroke="#3b2c1e" stroke-width="3.8"/>
        <path d="M84 72 Q98 62 112 74 Q126 84 140 72 Q154 64 174 74 Q154 80 140 84 Q126 94 112 84 Q98 74 84 84 Z" fill="#94a3b8" stroke="#3b2c1e" stroke-width="3.5" stroke-linejoin="round"/>
      </g>`,
  };

  function getShape(template) {
    return ITEM_SHAPES[template?.id] || ITEM_SHAPES.gelas_kaleng;
  }

  function kondisiTier(kondisi) {
    if (typeof kondisi !== "number" || Number.isNaN(kondisi)) return "normal";
    if (kondisi < 45) return "rusak";
    if (kondisi < 80) return "menengah";
    return "bagus";
  }

  function conditionOverlaySvg(kondisi) {
    const tier = kondisiTier(kondisi);
    if (tier === "rusak") {
      return `
        <g class="cond-fx cond-fx-rusak" pointer-events="none">
          <!-- Bercak karat & kotoran -->
          <ellipse cx="76" cy="96" rx="16" ry="9" fill="#6b3e1b" opacity="0.42"/>
          <ellipse cx="128" cy="72" rx="13" ry="8" fill="#5c3518" opacity="0.38"/>
          <circle cx="94" cy="112" r="6" fill="#7c4720" opacity="0.4"/>
          <circle cx="116" cy="108" r="5" fill="#4b321d" opacity="0.35"/>
          <!-- Garis retakan tajam -->
          <path d="M68 58 L84 78 L78 96 L92 114" fill="none" stroke="#24140a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M84 78 L98 84" fill="none" stroke="#24140a" stroke-width="1.8" stroke-linecap="round"/>
          <path d="M134 54 L122 72 L130 88 L118 106" fill="none" stroke="#24140a" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M122 72 L110 76" fill="none" stroke="#24140a" stroke-width="1.6" stroke-linecap="round"/>
          <!-- Serpihan & debu kusam -->
          <polygon points="56,124 62,120 65,127" fill="#5c3d22" opacity="0.7"/>
          <polygon points="142,122 149,119 147,127" fill="#5c3d22" opacity="0.65"/>
        </g>`;
    }
    if (tier === "menengah") {
      return `
        <g class="cond-fx cond-fx-menengah" pointer-events="none">
          <!-- Goresan halus & sedikit debu -->
          <path d="M74 74 L90 84 M118 68 L130 78 M86 106 L102 102" fill="none" stroke="#4a3723" stroke-width="1.6" stroke-linecap="round" opacity="0.5"/>
          <circle cx="70" cy="104" r="3" fill="#8b7355" opacity="0.45"/>
          <circle cx="134" cy="96" r="3.5" fill="#8b7355" opacity="0.4"/>
          <circle cx="112" cy="54" r="2.5" fill="#8b7355" opacity="0.4"/>
        </g>`;
    }
    if (tier === "bagus") {
      return `
        <g class="cond-fx cond-fx-bagus" pointer-events="none">
          <!-- Kilau cahaya mengilap -->
          <path d="M58 118 L126 42 L140 42 L72 118 Z" fill="#ffffff" opacity="0.24"/>
          <!-- Bintang kilau emas & putih -->
          <path d="M148 34 L151 43 L160 46 L151 49 L148 58 L145 49 L136 46 L145 43 Z" fill="#fde047" stroke="#b47514" stroke-width="1.2"/>
          <path d="M52 46 L54 52 L60 54 L54 56 L52 62 L50 56 L44 54 L50 52 Z" fill="#fffbeb" stroke="#d4942a" stroke-width="1"/>
          <path d="M156 104 L158 109 L163 111 L158 113 L156 118 L154 113 L149 111 L154 109 Z" fill="#fde047" stroke="#b47514" stroke-width="1"/>
        </g>`;
    }
    return "";
  }

  function itemIllustration(template, kondisi = null) {
    const D = window.Loak.DATA;
    const tier = kondisiTier(kondisi);
    const tierCls = tier !== "normal" ? ` cond-${tier}` : "";
    const overlay = conditionOverlaySvg(kondisi);
    const imgUrl = D.ITEM_IMAGES?.[template.id];
    if (imgUrl) {
      return `<div class="inspect-img-wrap${tierCls}">
        <img src="${imgUrl}" alt="${template.nama}" class="inspect-img" draggable="false" />
        ${overlay ? `<svg viewBox="0 0 200 160" class="inspect-cond-overlay" aria-hidden="true">${overlay}</svg>` : ""}
      </div>`;
    }
    return `<svg viewBox="0 0 200 160" class="inspect-svg${tierCls}" aria-hidden="true">
      <rect width="200" height="160" fill="#f5ebd6"/>
      ${getShape(template)}
      ${overlay}
    </svg>`;
  }

  function itemTransparentSvg(template, cls = "bench-item-svg", kondisi = null) {
    const tier = kondisiTier(kondisi);
    const tierCls = tier !== "normal" ? ` cond-${tier}` : "";
    return `<svg viewBox="0 0 200 160" class="${cls}${tierCls}" aria-hidden="true">
      ${getShape(template)}
      ${conditionOverlaySvg(kondisi)}
    </svg>`;
  }

  // Cache Image transparan (tanpa kotak latar) untuk digambar langsung di atas meja Etalase kanvas 2.5D
  const canvasImgCache = {};
  function getCanvasItemImage(template) {
    if (!template || typeof Image === "undefined") return null;
    if (canvasImgCache[template.id]) return canvasImgCache[template.id];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 160">${getShape(template)}</svg>`;
    const img = new Image();
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    canvasImgCache[template.id] = img;
    return img;
  }

  function npcPortrait(styleKey, alt) {
    const D = window.Loak.DATA;
    const url = D.NPC_IMAGES?.[styleKey];
    if (url) return `<img src="${url}" alt="${alt}" class="npc-img" draggable="false" />`;
    return SELLER_SVG;
  }

  // Ilustrasi Kotak Misteri Gudang Pailit (gaya ligne-claire dengan pita tali & kilau bintang)
  const MYSTERY_BOX_SVG = `
    <svg viewBox="0 0 220 180" class="mystery-box-svg" aria-hidden="true">
      <defs>
        <radialGradient id="mboxGlow" cx="50%" cy="52%" r="48%">
          <stop offset="0%" stop-color="#fde68a" stop-opacity="0.72"/>
          <stop offset="65%" stop-color="#fcd34d" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#fcd34d" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <circle cx="110" cy="92" r="82" fill="url(#mboxGlow)"/>
      <ellipse cx="112" cy="154" rx="56" ry="12" fill="rgba(90,57,30,0.18)"/>
      <!-- Sisi Kiri Kotak -->
      <polygon points="56,64 114,88 114,152 56,126" fill="#dfb37b" stroke="#4a2e16" stroke-width="3" stroke-linejoin="round"/>
      <!-- Sisi Kanan Kotak -->
      <polygon points="114,88 166,64 166,126 114,152" fill="#c7955c" stroke="#4a2e16" stroke-width="3" stroke-linejoin="round"/>
      <!-- Tutup Atas Kotak -->
      <polygon points="52,60 110,36 170,60 114,86" fill="#edd09c" stroke="#4a2e16" stroke-width="3" stroke-linejoin="round"/>
      <polygon points="52,60 114,86 114,96 52,70" fill="#d9aa6e" stroke="#4a2e16" stroke-width="2.6" stroke-linejoin="round"/>
      <polygon points="114,86 170,60 170,70 114,96" fill="#bd8b52" stroke="#4a2e16" stroke-width="2.6" stroke-linejoin="round"/>
      <!-- Tali Pita -->
      <path d="M82,48 L142,74 L142,138" fill="none" stroke="#f5e3be" stroke-width="7" stroke-linejoin="round"/>
      <path d="M82,48 L142,74 L142,138" fill="none" stroke="#5b3a1c" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M138,48 L84,74 L84,138" fill="none" stroke="#f5e3be" stroke-width="7" stroke-linejoin="round"/>
      <path d="M138,48 L84,74 L84,138" fill="none" stroke="#5b3a1c" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Simpul Pita Atas -->
      <ellipse cx="97" cy="48" rx="14" ry="8" transform="rotate(-22 97 48)" fill="#f3dfb6" stroke="#4a2e16" stroke-width="2.5"/>
      <ellipse cx="124" cy="48" rx="14" ry="8" transform="rotate(22 124 48)" fill="#e8cc99" stroke="#4a2e16" stroke-width="2.5"/>
      <circle cx="110" cy="54" r="6" fill="#f5e3be" stroke="#4a2e16" stroke-width="2.4"/>
      <!-- Label Lakban MISTERI -->
      <g transform="rotate(-14 82 104)">
        <rect x="61" y="94" width="44" height="19" rx="2" fill="#f7ebd0" stroke="#5b3a1c" stroke-width="2"/>
        <text x="83" y="107" text-anchor="middle" font-family="sans-serif" font-size="9.5" font-weight="900" fill="#4a2e16">MISTERI</text>
      </g>
      <!-- Tanda Tanya di Sisi Kanan -->
      <text x="151" y="114" text-anchor="middle" font-family="sans-serif" font-size="30" font-weight="900" fill="#5c391b">?</text>
      <!-- Ikon Panah Atas Kecil -->
      <rect x="119" y="128" width="16" height="14" rx="2" fill="none" stroke="#5c391b" stroke-width="1.6"/>
      <path d="M124,139 V132 M122,134 L124,131 L126,134 M130,139 V132 M128,134 L130,131 L132,134" stroke="#5c391b" stroke-width="1.5" fill="none" stroke-linecap="round"/>
      <!-- Kilau Bintang Emas -->
      <path d="M174,30 L177,40 L187,43 L177,46 L174,56 L171,46 L161,43 L171,40 Z" fill="#fde047" stroke="#b47514" stroke-width="1.4"/>
      <path d="M40,104 L42,111 L49,113 L42,115 L40,122 L38,115 L31,113 L38,111 Z" fill="#fde047" stroke="#b47514" stroke-width="1.3"/>
      <path d="M62,24 L64,30 L70,32 L64,34 L62,40 L60,34 L54,32 L60,30 Z" fill="#fffbeb" stroke="#d4942a" stroke-width="1"/>
      <path d="M180,118 L182,123 L187,125 L182,127 L180,132 L178,127 L173,125 L178,123 Z" fill="#fffbeb" stroke="#d4942a" stroke-width="1"/>
    </svg>`;

  return { TOOL_SVG, UPGRADE_SVG, MYSTERY_BOX_SVG, kondisiTier, itemIllustration, itemTransparentSvg, getCanvasItemImage, npcPortrait };
})();
