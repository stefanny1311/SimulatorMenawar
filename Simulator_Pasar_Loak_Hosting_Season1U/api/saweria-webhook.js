/**
 * SIMULATOR PASAR LOAK — SAWERIA WEBHOOK (api/saweria-webhook.js)
 * ------------------------------------------------------------------
 * Menerima HTTP POST dari menu Integration -> Webhook di Saweria, lalu
 * langsung menambahkan Diamond ke tabel `profiles` di Supabase berdasarkan
 * `player_id` (format `PL-XXXXXX`) menggunakan `SUPABASE_SERVICE_ROLE_KEY`.
 *
 * Paket Nominal Resmi:
 *   - Rp5.000  = 50 Diamond
 *   - Rp10.000 = 170 Diamond (100 + 70 Bonus)
 *   - Rp20.000 = 400 Diamond (200 + 200 Bonus)
 *   - Kelebihan nominal kelipatan Rp100 tetap dikonversi proporsional (Rp100 = 1 DM).
 *
 * Env Vars Wajib di Vercel Dashboard:
 *   - SUPABASE_URL
 *   - SUPABASE_SERVICE_ROLE_KEY
 *   - SAWERIA_WEBHOOK_SECRET (opsional, untuk validasi `?secret=...`)
 */

const { creditSaweriaDiamond } = require("./_diamond-store");

let emitMetric = () => {};
try {
  const vf = require("@vercel/functions");
  if (typeof vf.metric === "function") emitMetric = vf.metric;
} catch (_) {}

const PLAYER_ID_REGEX = /PL-[A-Z0-9]{6}/i;

function convertRupiahToDiamond(amountRaw) {
  let rem = Math.floor(Number(amountRaw) || 0);
  if (rem < 100) return 0;

  let total = 0;
  if (rem >= 20000) {
    const count20 = Math.floor(rem / 20000);
    total += count20 * 400;
    rem = rem % 20000;
  }
  if (rem >= 10000) {
    const count10 = Math.floor(rem / 10000);
    total += count10 * 170;
    rem = rem % 10000;
  }
  if (rem >= 5000) {
    const count5 = Math.floor(rem / 5000);
    total += count5 * 50;
    rem = rem % 5000;
  }
  if (rem >= 100) {
    total += Math.floor(rem / 100);
  }
  return total;
}

module.exports = async (req, res) => {
  const startedAt = performance.now();
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed. Gunakan POST." });
  }

  const expectedSecret = (process.env.SAWERIA_WEBHOOK_SECRET || "").trim();
  if (expectedSecret) {
    const provided = String(req.query?.secret || req.headers["x-webhook-secret"] || "").trim();
    if (provided !== expectedSecret) {
      emitMetric("saweria_webhook.processed", 1, { outcome: "unauthorized" });
      return res.status(401).json({ ok: false, error: "Webhook secret tidak cocok." });
    }
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch (_) {
      emitMetric("saweria_webhook.processed", 1, { outcome: "invalid_json" });
      return res.status(400).json({ ok: false, error: "Payload JSON tidak valid." });
    }
  }
  body = body || {};

  const amountRaw = Number(body.amount_raw ?? body.amount ?? 0);
  const message = String(body.message || "");
  const donatorName = String(body.donator_name || "Anonim");
  const txId = String(body.id || "").trim();

  const diamond = convertRupiahToDiamond(amountRaw);
  if (diamond <= 0) {
    emitMetric("saweria_webhook.processed", 1, { outcome: "ignored_amount" });
    return res.status(200).json({
      ok: true,
      ignored: true,
      reason: "Nominal di bawah Rp100.",
      amount_raw: amountRaw,
    });
  }

  const match = message.match(PLAYER_ID_REGEX);
  if (!match) {
    emitMetric("saweria_webhook.processed", 1, { outcome: "missing_player_id" });
    return res.status(200).json({
      ok: true,
      ignored: true,
      reason: "Player ID (format PL-XXXXXX) tidak ditemukan pada pesan Saweria.",
      message,
    });
  }

  const playerId = match[0].toUpperCase();

  try {
    const result = await creditSaweriaDiamond(playerId, diamond, {
      txId,
      amountRaw,
      donatorName,
      message,
    });

    emitMetric("saweria_webhook.processed", 1, {
      outcome: result.duplicate ? "duplicate" : result.profileFound ? "credited" : "queued_pending",
    });

    return res.status(200).json({
      ok: true,
      playerId,
      diamond: result.duplicate ? 0 : diamond,
      duplicate: Boolean(result.duplicate),
      profileFound: Boolean(result.profileFound),
      balance: result.balance,
      backend: result.backend,
    });
  } catch (err) {
    emitMetric("saweria_webhook.processed", 1, { outcome: "error" });
    console.error("[saweria-webhook] Error:", err);
    const status = err?.code === "STORE_NOT_CONFIGURED" ? 503 : 500;
    return res.status(status).json({
      ok: false,
      code: err?.code || "WEBHOOK_STORE_ERROR",
      error: err?.message || "Gagal menambahkan Diamond ke Supabase.",
    });
  } finally {
    emitMetric("saweria_webhook.duration_ms", performance.now() - startedAt);
  }
};
