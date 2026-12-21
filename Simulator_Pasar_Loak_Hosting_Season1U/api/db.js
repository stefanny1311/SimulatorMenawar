/**
 * SIMULATOR PASAR LOAK — VERCEL SERVERLESS CLOUD DATABASE API (api/db.js)
 * ------------------------------------------------------------------------
 * Mendukung PostgreSQL cloud apa pun (Vercel Postgres, Neon, Supabase):
 * cukup set env var DATABASE_URL (atau POSTGRES_URL) di dashboard Vercel.
 *
 * Fitur:
 * - Auto-create tabel `users` & `game_saves` saat pertama kali diakses.
 * - Hash password aman (Node built-in scrypt + salt acak).
 * - Session login aman via signed HttpOnly cookie (HMAC-SHA256)
 *   sehingga sinkron lintas HP & Laptop tanpa server session memory.
 * - Endpoint kompatibel penuh dengan api/index.php (PHP + MySQL XAMPP).
 */

const crypto = require("crypto");
const { Pool } = require("pg");

const COOKIE_NAME = "loak_session";
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 hari

let pool = null;
let schemaReady = false;
let schemaPromise = null;

function getConnString() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.SUPABASE_DB_URL ||
    ""
  ).trim();
}

function getSessionSecret() {
  const custom = (process.env.SESSION_SECRET || "").trim();
  if (custom.length >= 16) return custom;
  const dbUrl = getConnString();
  if (dbUrl) {
    return crypto.createHash("sha256").update("loak-sidomulyo-v1:" + dbUrl).digest("hex");
  }
  return "loak-dev-fallback-secret-change-in-prod";
}

function getPool() {
  if (pool) return pool;
  const connectionString = getConnString();
  if (!connectionString) return null;
  const isLocal = /localhost|127\.0\.0\.1/.test(connectionString);
  pool = new Pool({
    connectionString,
    max: 3,
    idleTimeoutMillis: 15000,
    connectionTimeoutMillis: 8000,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });
  return pool;
}

async function ensureSchema(db) {
  if (schemaReady) return;
  if (schemaPromise) return schemaPromise;
  schemaPromise = (async () => {
    await db.query(`
      CREATE TABLE IF NOT EXISTS users (
        id            BIGSERIAL PRIMARY KEY,
        username      VARCHAR(30)  NOT NULL UNIQUE,
        nama_lengkap  VARCHAR(80)  NOT NULL DEFAULT '',
        password_hash VARCHAR(255) NOT NULL,
        last_slot     SMALLINT     DEFAULT NULL,
        tutorial_done BOOLEAN      NOT NULL DEFAULT FALSE,
        created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
        last_login_at TIMESTAMPTZ  DEFAULT NULL
      );
    `);
    await db.query(`
      CREATE TABLE IF NOT EXISTS game_saves (
        id            BIGSERIAL PRIMARY KEY,
        user_id       BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        slot_number   SMALLINT    NOT NULL CHECK (slot_number BETWEEN 1 AND 3),
        hari          INT         NOT NULL DEFAULT 1,
        waktu_menit   INT         NOT NULL DEFAULT 360,
        uang          BIGINT      NOT NULL DEFAULT 500000,
        utang         BIGINT      NOT NULL DEFAULT 10000000,
        reputasi      INT         NOT NULL DEFAULT 10,
        katalog_count INT         NOT NULL DEFAULT 0,
        status_akhir  VARCHAR(20) DEFAULT NULL,
        state_json    JSONB       NOT NULL,
        saved_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, slot_number)
      );
    `);
    schemaReady = true;
  })();
  try {
    await schemaPromise;
  } catch (err) {
    schemaPromise = null;
    throw err;
  }
}

// --- Password Hashing (scrypt, zero external deps) ---
function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(plain, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hex] = parts;
  const derived = crypto.scryptSync(plain, salt, 64);
  const expected = Buffer.from(hex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

// --- Signed Session Cookie ---
function signPayload(payloadObj) {
  const body = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = crypto.createHmac("sha256", getSessionSecret()).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!data || !data.uid || !data.exp || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch (_) {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers?.cookie || "";
  const out = {};
  header.split(";").forEach((pair) => {
    const idx = pair.indexOf("=");
    if (idx === -1) return;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  });
  return out;
}

function setSessionCookie(req, res, uid) {
  const token = signPayload({ uid: Number(uid), exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC });
  const isHttps =
    req.headers?.["x-forwarded-proto"] === "https" ||
    Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    `Path=/`,
    `HttpOnly`,
    `SameSite=Lax`,
    `Max-Age=${SESSION_TTL_SEC}`,
  ];
  if (isHttps) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

function clearSessionCookie(req, res) {
  const isHttps =
    req.headers?.["x-forwarded-proto"] === "https" ||
    Boolean(process.env.VERCEL);
  const parts = [`${COOKIE_NAME}=`, `Path=/`, `HttpOnly`, `SameSite=Lax`, `Max-Age=0`];
  if (isHttps) parts.push("Secure");
  res.setHeader("Set-Cookie", parts.join("; "));
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch (_) { return {}; }
  }
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) req.destroy();
    });
    req.on("end", () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (_) { resolve({}); }
    });
    req.on("error", () => resolve({}));
  });
}

async function getCurrentUser(db, req) {
  const cookies = parseCookies(req);
  const token = verifyToken(cookies[COOKIE_NAME]);
  if (!token) return null;
  const r = await db.query(
    `SELECT id, username, nama_lengkap, last_slot, tutorial_done FROM users WHERE id = $1 LIMIT 1`,
    [Number(token.uid)]
  );
  if (!r.rows.length) return null;
  const u = r.rows[0];
  return {
    id: Number(u.id),
    username: String(u.username),
    nama_lengkap: String(u.nama_lengkap || ""),
    last_slot: u.last_slot !== null && u.last_slot !== undefined ? Number(u.last_slot) : null,
    tutorial_done: Boolean(u.tutorial_done),
  };
}

async function fetchUserSlots(db, userId) {
  const r = await db.query(
    `SELECT slot_number, hari, waktu_menit, uang, utang, reputasi, katalog_count, status_akhir,
            (EXTRACT(EPOCH FROM saved_at) * 1000)::BIGINT AS saved_at_ms
     FROM game_saves
     WHERE user_id = $1 AND slot_number BETWEEN 1 AND 3`,
    [Number(userId)]
  );
  const bySlot = {};
  for (const row of r.rows) {
    bySlot[Number(row.slot_number)] = row;
  }
  const slots = [];
  for (let i = 1; i <= 3; i++) {
    const row = bySlot[i];
    if (row) {
      slots.push({
        slot: i,
        empty: false,
        summary: {
          hari: Number(row.hari),
          waktuMenit: Number(row.waktu_menit),
          uang: Number(row.uang),
          utang: Number(row.utang),
          reputasi: Number(row.reputasi),
          katalogCount: Number(row.katalog_count),
          statusAkhir: row.status_akhir || null,
          savedAt: Number(row.saved_at_ms),
        },
      });
    } else {
      slots.push({ slot: i, empty: true, summary: null });
    }
  }
  return slots;
}

function resolveLastSlot(slots, preferred) {
  if (preferred >= 1 && preferred <= 3) {
    if (slots.some((s) => s.slot === preferred && !s.empty)) return preferred;
  }
  const any = slots.find((s) => !s.empty);
  return any ? any.slot : null;
}

module.exports = async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  const action = String(url.searchParams.get("action") || "status");

  const db = getPool();
  if (!db) {
    return sendJson(res, 503, {
      ok: false,
      dbOnline: false,
      engine: "postgres",
      pesan:
        "Cloud Database belum terhubung di Vercel. Buka Dashboard Vercel → tab Storage → buat database Neon / Supabase Postgres agar variabel DATABASE_URL otomatis terpasang, lalu Redeploy. Sementara itu, kamu tetap bisa Main Mode Tamu & pindah save lewat Export/Import (.json).",
    });
  }

  try {
    await ensureSchema(db);
  } catch (err) {
    return sendJson(res, 503, {
      ok: false,
      dbOnline: false,
      engine: "postgres",
      pesan: "Gagal terhubung ke Cloud PostgreSQL. Periksa DATABASE_URL di Environment Variables Vercel.",
      detail: err.message,
    });
  }

  try {
    switch (action) {
      case "status": {
        const user = await getCurrentUser(db, req);
        const slots = user ? await fetchUserSlots(db, user.id) : [];
        if (user) user.last_slot = resolveLastSlot(slots, user.last_slot);
        return sendJson(res, 200, { ok: true, dbOnline: true, engine: "postgres", user, slots });
      }

      case "register": {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, pesan: "Gunakan POST." });
        const body = await readJsonBody(req);
        const username = String(body.username || "").trim();
        const nama = String(body.nama_lengkap || "").trim().slice(0, 80);
        const password = String(body.password || "");

        if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
          return sendJson(res, 400, {
            ok: false,
            pesan: "Username harus 3–30 karakter (huruf, angka, atau garis bawah _).",
          });
        }
        if (password.length < 4) {
          return sendJson(res, 400, { ok: false, pesan: "Password minimal 4 karakter." });
        }

        const cek = await db.query(`SELECT id FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1`, [username]);
        if (cek.rows.length) {
          return sendJson(res, 409, { ok: false, pesan: "Username sudah dipakai, silakan pilih yang lain." });
        }

        const hash = hashPassword(password);
        const ins = await db.query(
          `INSERT INTO users (username, nama_lengkap, password_hash, last_login_at)
           VALUES ($1, $2, $3, NOW())
           RETURNING id, username, nama_lengkap, last_slot, tutorial_done`,
          [username, nama || username, hash]
        );
        const u = ins.rows[0];
        setSessionCookie(req, res, u.id);
        const slots = await fetchUserSlots(db, u.id);
        return sendJson(res, 200, {
          ok: true,
          engine: "postgres",
          pesan: `Akun @${u.username} berhasil dibuat di Cloud!`,
          user: {
            id: Number(u.id),
            username: u.username,
            nama_lengkap: u.nama_lengkap || "",
            last_slot: null,
            tutorial_done: Boolean(u.tutorial_done),
          },
          slots,
        });
      }

      case "login": {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, pesan: "Gunakan POST." });
        const body = await readJsonBody(req);
        const username = String(body.username || "").trim();
        const password = String(body.password || "");

        if (!username || !password) {
          return sendJson(res, 400, { ok: false, pesan: "Masukkan username dan password." });
        }

        const r = await db.query(
          `SELECT id, username, nama_lengkap, password_hash, last_slot, tutorial_done
           FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1`,
          [username]
        );
        if (!r.rows.length || !verifyPassword(password, r.rows[0].password_hash)) {
          return sendJson(res, 401, { ok: false, pesan: "Username atau password salah." });
        }
        const u = r.rows[0];
        await db.query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [u.id]);
        setSessionCookie(req, res, u.id);
        const slots = await fetchUserSlots(db, u.id);
        const lastSlot = resolveLastSlot(slots, u.last_slot ? Number(u.last_slot) : null);
        return sendJson(res, 200, {
          ok: true,
          engine: "postgres",
          pesan: `Selamat datang kembali, @${u.username}!`,
          user: {
            id: Number(u.id),
            username: u.username,
            nama_lengkap: u.nama_lengkap || "",
            last_slot: lastSlot,
            tutorial_done: Boolean(u.tutorial_done),
          },
          slots,
        });
      }

      case "logout": {
        clearSessionCookie(req, res);
        return sendJson(res, 200, { ok: true, pesan: "Berhasil keluar dari akun." });
      }

      case "list_slots": {
        const user = await getCurrentUser(db, req);
        if (!user) return sendJson(res, 401, { ok: false, pesan: "Silakan login terlebih dahulu." });
        const slots = await fetchUserSlots(db, user.id);
        return sendJson(res, 200, { ok: true, slots, lastSlot: resolveLastSlot(slots, user.last_slot) });
      }

      case "load_slot": {
        const user = await getCurrentUser(db, req);
        if (!user) return sendJson(res, 401, { ok: false, pesan: "Silakan login terlebih dahulu." });
        const slot = Number(url.searchParams.get("slot") || 0);
        if (![1, 2, 3].includes(slot)) {
          return sendJson(res, 400, { ok: false, pesan: "Nomor slot harus 1 sampai 3." });
        }
        const r = await db.query(
          `SELECT state_json, (EXTRACT(EPOCH FROM saved_at) * 1000)::BIGINT AS saved_at_ms
           FROM game_saves WHERE user_id = $1 AND slot_number = $2 LIMIT 1`,
          [user.id, slot]
        );
        if (!r.rows.length) {
          return sendJson(res, 404, { ok: false, pesan: `Slot ${slot} masih kosong.` });
        }
        const state = r.rows[0].state_json;
        if (!state || typeof state !== "object") {
          return sendJson(res, 500, { ok: false, pesan: "Data save rusak atau tidak valid." });
        }
        state.savedAt = Number(r.rows[0].saved_at_ms);
        await db.query(`UPDATE users SET last_slot = $1 WHERE id = $2`, [slot, user.id]);
        return sendJson(res, 200, { ok: true, slot, state, pesan: `Slot ${slot} berhasil dimuat dari Cloud.` });
      }

      case "save_slot": {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, pesan: "Gunakan POST." });
        const user = await getCurrentUser(db, req);
        if (!user) return sendJson(res, 401, { ok: false, pesan: "Silakan login terlebih dahulu." });
        const body = await readJsonBody(req);
        const slot = Number(body.slot || 0);
        const state = body.state;
        if (![1, 2, 3].includes(slot) || !state || typeof state !== "object") {
          return sendJson(res, 400, { ok: false, pesan: "Data slot atau state permainan tidak valid." });
        }

        const hari = Math.max(1, Math.floor(Number(state.hari) || 1));
        const waktuMenit = Math.max(0, Math.min(1440, Math.floor(Number(state.waktuMenit) || 360)));
        const uang = Math.floor(Number(state.uang) || 0);
        const utang = Math.floor(Number(state.utang) || 0);
        const reputasi = Math.floor(Number(state.reputasi) || 0);
        const katalogCount = state.katalog && typeof state.katalog === "object" ? Object.keys(state.katalog).length : 0;
        const statusAkhir = typeof state.statusAkhir === "string" ? state.statusAkhir.slice(0, 20) : null;
        state.savedAt = Date.now();

        await db.query(
          `INSERT INTO game_saves
             (user_id, slot_number, hari, waktu_menit, uang, utang, reputasi, katalog_count, status_akhir, state_json, saved_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,NOW())
           ON CONFLICT (user_id, slot_number) DO UPDATE SET
             hari = EXCLUDED.hari,
             waktu_menit = EXCLUDED.waktu_menit,
             uang = EXCLUDED.uang,
             utang = EXCLUDED.utang,
             reputasi = EXCLUDED.reputasi,
             katalog_count = EXCLUDED.katalog_count,
             status_akhir = EXCLUDED.status_akhir,
             state_json = EXCLUDED.state_json,
             saved_at = NOW()`,
          [user.id, slot, hari, waktuMenit, uang, utang, reputasi, katalogCount, statusAkhir, JSON.stringify(state)]
        );
        await db.query(`UPDATE users SET last_slot = $1 WHERE id = $2`, [slot, user.id]);
        const slots = await fetchUserSlots(db, user.id);
        return sendJson(res, 200, { ok: true, slot, slots, pesan: `Slot ${slot} tersimpan di Cloud!` });
      }

      case "delete_slot": {
        if (req.method !== "POST") return sendJson(res, 405, { ok: false, pesan: "Gunakan POST." });
        const user = await getCurrentUser(db, req);
        if (!user) return sendJson(res, 401, { ok: false, pesan: "Silakan login terlebih dahulu." });
        const body = await readJsonBody(req);
        const slot = Number(body.slot || 0);
        if (![1, 2, 3].includes(slot)) {
          return sendJson(res, 400, { ok: false, pesan: "Nomor slot harus 1 sampai 3." });
        }
        await db.query(`DELETE FROM game_saves WHERE user_id = $1 AND slot_number = $2`, [user.id, slot]);
        const slots = await fetchUserSlots(db, user.id);
        const lastSlot = resolveLastSlot(slots, user.last_slot === slot ? null : user.last_slot);
        await db.query(`UPDATE users SET last_slot = $1 WHERE id = $2`, [lastSlot, user.id]);
        return sendJson(res, 200, { ok: true, slots, lastSlot, pesan: `Slot ${slot} dihapus dari Cloud.` });
      }

      case "set_tutorial": {
        const user = await getCurrentUser(db, req);
        if (!user) return sendJson(res, 401, { ok: false, pesan: "Belum login." });
        await db.query(`UPDATE users SET tutorial_done = TRUE WHERE id = $1`, [user.id]);
        return sendJson(res, 200, { ok: true });
      }

      default:
        return sendJson(res, 400, { ok: false, pesan: "Aksi tidak dikenal." });
    }
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      pesan: "Terjadi kesalahan pada server Cloud Database.",
      detail: err.message,
    });
  }
};
