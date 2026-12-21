/**
 * SIMULATOR PASAR LOAK — SUPABASE ADMIN DIAMOND STORE (api/_diamond-store.js)
 * ---------------------------------------------------------------------------
 * Modul server-only (prefix `_` tidak diekspos sebagai route publik oleh Vercel).
 * Menggunakan SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY untuk:
 *   1. Menambahkan Diamond langsung ke tabel `profiles` berdasarkan `player_id` (PL-XXXXXX)
 *      dan mencatat transaksi secara idempoten di tabel `pending_diamonds`.
 *   2. Menyinkronkan & membaca saldo `diamond` terbaru dari tabel `profiles`.
 */

const { createClient } = require("@supabase/supabase-js");

let cachedAdmin = null;

function getSupabaseAdminConfig() {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ""
  ).trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceRoleKey) return null;
  return { url, serviceRoleKey };
}

function getSupabaseAdmin() {
  const cfg = getSupabaseAdminConfig();
  if (!cfg) {
    const err = new Error(
      "SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di Vercel Environment Variables."
    );
    err.code = "STORE_NOT_CONFIGURED";
    throw err;
  }
  if (!cachedAdmin) {
    cachedAdmin = createClient(cfg.url, cfg.serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return cachedAdmin;
}

/**
 * Menambahkan Diamond langsung ke tabel `profiles` berdasarkan `player_id` (PL-XXXXXX)
 * dan mencatat log transaksi anti-duplikat di `pending_diamonds`.
 */
async function creditSaweriaDiamond(playerId, diamondJumlah, meta = {}) {
  const pid = String(playerId || "").trim().toUpperCase();
  const amount = Math.floor(Number(diamondJumlah) || 0);
  const txId = meta.txId ? String(meta.txId).trim() : null;
  const amountRaw = Math.floor(Number(meta.amountRaw) || 0);
  const donatorName = meta.donatorName ? String(meta.donatorName).slice(0, 100) : "Anonim";
  const message = meta.message ? String(meta.message).slice(0, 300) : "";

  if (!pid || amount <= 0) {
    throw new Error("Parameter playerId atau jumlah Diamond tidak valid.");
  }

  const supabase = getSupabaseAdmin();

  // Jalur utama: panggil RPC atomik di PostgreSQL (supabase_schema.sql)
  const rpcRes = await supabase.rpc("credit_saweria_diamond", {
    p_player_id: pid,
    p_diamond: amount,
    p_tx_id: txId,
    p_amount_raw: amountRaw,
    p_donator_name: donatorName,
    p_message: message,
  });

  if (!rpcRes.error && rpcRes.data) {
    const d = rpcRes.data;
    return {
      added: !d.duplicate,
      duplicate: Boolean(d.duplicate),
      profileFound: Boolean(d.profile_found),
      credited: Number(d.credited) || 0,
      balance: d.balance !== null && d.balance !== undefined ? Number(d.balance) : null,
      backend: "supabase-rpc",
    };
  }

  // Fallback jika fungsi RPC belum dibuat (hanya tabel profiles & pending_diamonds):
  if (txId) {
    const { data: existingTx } = await supabase
      .from("pending_diamonds")
      .select("id")
      .eq("tx_id", txId)
      .maybeSingle();
    if (existingTx) {
      const { data: curProf } = await supabase
        .from("profiles")
        .select("diamond")
        .eq("player_id", pid)
        .maybeSingle();
      return {
        added: false,
        duplicate: true,
        profileFound: Boolean(curProf),
        credited: 0,
        balance: curProf ? Number(curProf.diamond) || 0 : null,
        backend: "supabase-table",
      };
    }
  }

  const { data: profile, error: profErr } = await supabase
    .from("profiles")
    .select("id, diamond")
    .eq("player_id", pid)
    .maybeSingle();

  if (profErr) {
    throw new Error(`Gagal mencari profil ${pid}: ${profErr.message}`);
  }

  let newBalance = null;
  let creditedToProfile = false;

  if (profile) {
    newBalance = Math.max(0, (Number(profile.diamond) || 0) + amount);
    const { data: updated, error: updErr } = await supabase
      .from("profiles")
      .update({
        diamond: newBalance,
        updated_at: new Date().toISOString(),
      })
      .eq("id", profile.id)
      .select("diamond")
      .single();

    if (updErr) {
      throw new Error(`Gagal mengupdate saldo Diamond profil ${pid}: ${updErr.message}`);
    }
    newBalance = Number(updated?.diamond ?? newBalance);
    creditedToProfile = true;
  }

  const { error: insErr } = await supabase.from("pending_diamonds").insert({
    tx_id: txId || null,
    player_id: pid,
    amount_raw: amountRaw,
    diamond: amount,
    donator_name: donatorName,
    message,
    credited_to_profile: creditedToProfile,
    notified: false,
    claimed_at: creditedToProfile ? new Date().toISOString() : null,
  });

  if (insErr && insErr.code === "23505") {
    return {
      added: false,
      duplicate: true,
      profileFound: Boolean(profile),
      credited: 0,
      balance: newBalance,
      backend: "supabase-table",
    };
  }

  return {
    added: true,
    duplicate: false,
    profileFound: creditedToProfile,
    credited: amount,
    balance: newBalance,
    backend: "supabase-table",
  };
}

/**
 * Menyinkronkan antrean `pending_diamonds` (jika ada) dan mengembalikan
 * saldo `diamond` terkini langsung dari tabel `profiles` di Supabase.
 */
async function syncAndClaimDiamonds(playerId) {
  const pid = String(playerId || "").trim().toUpperCase();
  const supabase = getSupabaseAdmin();

  const rpcRes = await supabase.rpc("sync_and_claim_diamonds", {
    p_player_id: pid,
  });

  if (!rpcRes.error && rpcRes.data) {
    const d = rpcRes.data;
    return {
      found: Boolean(d.found),
      playerId: pid,
      balance: Math.max(0, Math.floor(Number(d.balance) || 0)),
      newlyCredited: Math.max(0, Math.floor(Number(d.newly_credited) || 0)),
      backend: "supabase-rpc",
    };
  }

  // Fallback query langsung ke tabel
  const { data: profile, error: profErr } = await supabase
    .from("profiles")
    .select("id, diamond")
    .eq("player_id", pid)
    .maybeSingle();

  if (profErr) {
    throw new Error(`Gagal membaca profil ${pid}: ${profErr.message}`);
  }
  if (!profile) {
    return { found: false, playerId: pid, balance: 0, newlyCredited: 0, backend: "supabase-table" };
  }

  let currentBalance = Math.max(0, Math.floor(Number(profile.diamond) || 0));

  const { data: uncreditedRows } = await supabase
    .from("pending_diamonds")
    .select("id, diamond")
    .eq("player_id", pid)
    .eq("credited_to_profile", false);

  if (Array.isArray(uncreditedRows) && uncreditedRows.length > 0) {
    const addSum = uncreditedRows.reduce((acc, r) => acc + Math.max(0, Number(r.diamond) || 0), 0);
    const ids = uncreditedRows.map((r) => r.id);
    await supabase
      .from("pending_diamonds")
      .update({ credited_to_profile: true, claimed_at: new Date().toISOString() })
      .in("id", ids);

    if (addSum > 0) {
      currentBalance += addSum;
      const { data: upd } = await supabase
        .from("profiles")
        .update({ diamond: currentBalance, updated_at: new Date().toISOString() })
        .eq("id", profile.id)
        .select("diamond")
        .single();
      if (upd) currentBalance = Math.max(0, Math.floor(Number(upd.diamond) || 0));
    }
  }

  const { data: unnotifiedRows } = await supabase
    .from("pending_diamonds")
    .select("id, diamond")
    .eq("player_id", pid)
    .eq("credited_to_profile", true)
    .eq("notified", false);

  let newlyCredited = 0;
  if (Array.isArray(unnotifiedRows) && unnotifiedRows.length > 0) {
    newlyCredited = unnotifiedRows.reduce((acc, r) => acc + Math.max(0, Number(r.diamond) || 0), 0);
    const ids = unnotifiedRows.map((r) => r.id);
    await supabase
      .from("pending_diamonds")
      .update({ notified: true })
      .in("id", ids);
  }

  return {
    found: true,
    playerId: pid,
    balance: currentBalance,
    newlyCredited,
    backend: "supabase-table",
  };
}

module.exports = {
  getSupabaseAdminConfig,
  getSupabaseAdmin,
  creditSaweriaDiamond,
  syncAndClaimDiamonds,
};
