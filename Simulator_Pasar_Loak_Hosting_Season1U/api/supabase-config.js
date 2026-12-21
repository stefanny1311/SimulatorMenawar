/**
 * SIMULATOR PASAR LOAK — PUBLIC SUPABASE CONFIG ENDPOINT (api/supabase-config.js)
 * -------------------------------------------------------------------------------
 * Mengirimkan konfigurasi publik Supabase (SUPABASE_URL & SUPABASE_ANON_KEY) ke
 * frontend browser agar game dapat menjalankan Supabase Auth, RLS query, dan
 * Realtime tanpa pernah menaruh SUPABASE_SERVICE_ROLE_KEY di sisi client.
 */

module.exports = async (req, res) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, max-age=0");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed. Gunakan GET." });
  }

  const supabaseUrl = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ""
  ).trim();

  const supabaseAnonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return res.status(200).json({
      ok: false,
      configured: false,
      error: "SUPABASE_URL dan SUPABASE_ANON_KEY belum diisi di Vercel Environment Variables.",
    });
  }

  return res.status(200).json({
    ok: true,
    configured: true,
    supabaseUrl,
    supabaseAnonKey,
  });
};
