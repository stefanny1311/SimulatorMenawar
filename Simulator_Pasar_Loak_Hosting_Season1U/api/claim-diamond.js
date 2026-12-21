/**
 * SIMULATOR PASAR LOAK — SINKRONISASI & KLAIM DIAMOND SUPABASE (api/claim-diamond.js)
 * -----------------------------------------------------------------------------------
 * Menerima HTTP GET /api/claim-diamond?playerId=PL-XXXXXX
 * - Menyinkronkan antrean `pending_diamonds` (bila ada transaksi yang masuk sebelum
 *   profil siap) langsung ke `profiles.diamond` di Supabase secara atomik.
 * - Mengembalikan saldo `balance` terbaru dari tabel `profiles` serta `newlyCredited`
 *   (jumlah Diamond baru dari Saweria yang belum pernah dinotifikasikan ke UI).
 */

const { syncAndClaimDiamonds } = require("./_diamond-store");

let emitMetric = () => {};
try {
  const vf = require("@vercel/functions");
  if (typeof vf.metric === "function") emitMetric = vf.metric;
} catch (_) {}

const PLAYER_ID_VALID = /^PL-[A-Z0-9]{6}$/i;

module.exports = async (req, res) => {
  const startedAt = performance.now();
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, max-age=0");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "GET") {
    return res.status(405).json({ success: false, diamond: 0, error: "Method not allowed. Gunakan GET." });
  }

  const rawId = String(req.query?.playerId || "").trim().toUpperCase();
  if (!PLAYER_ID_VALID.test(rawId)) {
    return res.status(400).json({
      success: false,
      diamond: 0,
      error: "Parameter playerId tidak valid (format: PL-XXXXXX).",
    });
  }

  try {
    const result = await syncAndClaimDiamonds(rawId);
    emitMetric("diamond_claim.checked", 1, {
      outcome: result.newlyCredited > 0 ? "credited" : "no_new",
    });

    return res.status(200).json({
      success: true,
      configured: true,
      found: result.found,
      playerId: rawId,
      balance: result.balance,
      newlyCredited: result.newlyCredited,
      // `diamond` dipertahankan sebagai jumlah baru yang masuk agar kompatibel dengan toast klaim
      diamond: result.newlyCredited,
    });
  } catch (err) {
    if (err?.code === "STORE_NOT_CONFIGURED") {
      emitMetric("diamond_claim.checked", 1, { outcome: "unconfigured" });
      return res.status(200).json({
        success: true,
        playerId: rawId,
        balance: null,
        newlyCredited: 0,
        diamond: 0,
        configured: false,
      });
    }
    emitMetric("diamond_claim.checked", 1, { outcome: "error" });
    console.error("[claim-diamond] Error:", err);
    return res.status(500).json({
      success: false,
      diamond: 0,
      error: err?.message || "Gagal memeriksa saldo Diamond dari Supabase.",
    });
  } finally {
    emitMetric("diamond_claim.duration_ms", performance.now() - startedAt);
  }
};
