-- ============================================================================
-- SIMULATOR PASAR LOAK — SUPABASE (POSTGRESQL) SCHEMA, TRIGGERS, RPC & RLS
-- ============================================================================
-- Cara pakai:
-- 1. Buka Supabase Dashboard -> SQL Editor -> New Query.
-- 2. Salin & tempel seluruh isi file ini, lalu klik tombol "Run".
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Helper: Generator Player ID Unik (Format: PL-XXXXXX)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_unique_player_id()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_chars CONSTANT TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code  TEXT;
  v_pid   TEXT;
  i       INT;
BEGIN
  LOOP
    v_code := '';
    FOR i IN 1..6 LOOP
      v_code := v_code || substr(v_chars, floor(random() * length(v_chars))::int + 1, 1);
    END LOOP;
    v_pid := 'PL-' || v_code;

    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.profiles WHERE player_id = v_pid
    );
  END LOOP;

  RETURN v_pid;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Tabel Utama: public.profiles
--    Menyimpan data akun, saldo Diamond, uang, hari, dan seluruh company_data
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id           UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  player_id    TEXT NOT NULL UNIQUE CHECK (player_id ~ '^PL-[A-Z0-9]{6}$'),
  username     TEXT NOT NULL UNIQUE,
  email        TEXT,
  diamond      INTEGER NOT NULL DEFAULT 10 CHECK (diamond >= 0),
  money        INTEGER NOT NULL DEFAULT 400000,
  day          INTEGER NOT NULL DEFAULT 1 CHECK (day >= 1),
  company_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_player_id ON public.profiles (player_id);
CREATE INDEX IF NOT EXISTS idx_profiles_username_lower ON public.profiles (LOWER(username));

-- ----------------------------------------------------------------------------
-- 3. Tabel Transaksi & Antrean Diamond Saweria: public.pending_diamonds
--    Mencatat setiap webhook Saweria secara idempoten (anti-duplikat tx_id)
--    sekaligus menampung Diamond sebelum/saat pemain login.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pending_diamonds (
  id                  BIGSERIAL PRIMARY KEY,
  tx_id               TEXT UNIQUE,
  player_id           TEXT NOT NULL,
  amount_raw          INTEGER NOT NULL DEFAULT 0,
  diamond             INTEGER NOT NULL CHECK (diamond > 0),
  donator_name        TEXT,
  message             TEXT,
  credited_to_profile BOOLEAN NOT NULL DEFAULT FALSE,
  notified            BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  claimed_at          TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_pending_diamonds_player_id ON public.pending_diamonds (player_id);

-- ----------------------------------------------------------------------------
-- 4. Trigger Proteksi & Timestamp Otomatis pada public.profiles
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_profiles_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.player_id IS NULL OR TRIM(NEW.player_id) = '' THEN
      NEW.player_id := public.generate_unique_player_id();
    ELSE
      NEW.player_id := UPPER(TRIM(NEW.player_id));
    END IF;
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := NOW();

    -- Cegah client biasa mengubah kolom sensitif (id, player_id, atau manipulasi langsung diamond)
    IF COALESCE((SELECT auth.jwt()->>'role'), '') IN ('authenticated', 'anon')
       AND COALESCE(current_setting('loak.trusted_rpc', true), '') <> '1' THEN
      NEW.id := OLD.id;
      NEW.player_id := OLD.player_id;
      IF NEW.diamond IS DISTINCT FROM OLD.diamond THEN
        RAISE EXCEPTION 'Perubahan saldo Diamond hanya dapat dilakukan melalui transaksi resmi server.';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_before_write ON public.profiles;
CREATE TRIGGER trg_profiles_before_write
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_profiles_before_write();

-- ----------------------------------------------------------------------------
-- 5. Trigger Otomatis Pembuatan Baris profiles Saat User Baru Daftar (Auth)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw_username TEXT;
  v_clean_base   TEXT;
  v_username     TEXT;
  v_player_id    TEXT;
  v_suffix       INT := 0;
BEGIN
  v_raw_username := TRIM(COALESCE(
    NEW.raw_user_meta_data->>'username',
    split_part(COALESCE(NEW.email, ''), '@', 1),
    'juragan'
  ));

  v_clean_base := regexp_replace(v_raw_username, '[^a-zA-Z0-9_]', '_', 'g');
  IF length(v_clean_base) < 3 THEN
    v_clean_base := 'juragan_' || substr(replace(NEW.id::text, '-', ''), 1, 5);
  END IF;
  v_clean_base := substr(v_clean_base, 1, 24);
  v_username := v_clean_base;

  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE LOWER(username) = LOWER(v_username)) LOOP
    v_suffix := v_suffix + 1;
    v_username := substr(v_clean_base, 1, 20) || '_' || floor(random() * 900 + 100)::int::text;
    EXIT WHEN v_suffix > 10;
  END LOOP;

  v_player_id := public.generate_unique_player_id();

  PERFORM set_config('loak.trusted_rpc', '1', true);

  INSERT INTO public.profiles (
    id,
    player_id,
    username,
    email,
    diamond,
    money,
    day,
    company_data,
    updated_at
  )
  VALUES (
    NEW.id,
    v_player_id,
    v_username,
    NEW.email,
    10,
    400000,
    1,
    '{}'::jsonb,
    NOW()
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- 6. Row Level Security (RLS) yang Aman
--    User hanya bisa membaca dan mengubah data miliknya sendiri.
-- ----------------------------------------------------------------------------
-- Pastikan tabel terekspos ke Data API untuk role terkait, lalu dibatasi ketat oleh RLS
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
GRANT SELECT ON public.pending_diamonds TO authenticated;
GRANT ALL ON public.pending_diamonds TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.pending_diamonds_id_seq TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pending_diamonds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS "pending_diamonds_select_own" ON public.pending_diamonds;
CREATE POLICY "pending_diamonds_select_own"
  ON public.pending_diamonds
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.player_id = pending_diamonds.player_id
    )
  );

-- ----------------------------------------------------------------------------
-- 7. RPC Functions (Cek Username, Pakai/Bonus Diamond, Redeem, & Webhook)
-- ----------------------------------------------------------------------------

-- 7a. Cek ketersediaan username sebelum sign-up tanpa membuka data tabel profiles
CREATE OR REPLACE FUNCTION public.is_username_available(p_username TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := TRIM(COALESCE(p_username, ''));
BEGIN
  IF v_clean = '' THEN
    RETURN FALSE;
  END IF;
  RETURN NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE LOWER(username) = LOWER(v_clean)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.is_username_available(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_username_available(TEXT) TO anon, authenticated, service_role;

-- 7b. Tambah/Kurangi Diamond milik user yang sedang login secara atomik
--     (Mengizinkan penukaran/pengeluaran < 0, atau bonus +1 dari menonton 5 iklan)
CREATE OR REPLACE FUNCTION public.adjust_my_diamond(p_delta INTEGER, p_reason TEXT DEFAULT '')
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid     UUID := auth.uid();
  v_new_bal INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Silakan login terlebih dahulu.';
  END IF;

  IF p_delta IS NULL OR p_delta = 0 THEN
    SELECT diamond INTO v_new_bal FROM public.profiles WHERE id = v_uid;
    RETURN COALESCE(v_new_bal, 0);
  END IF;

  -- Batasi penambahan positif dari client maksimal +1 (reward 5 iklan)
  IF p_delta > 1 THEN
    RAISE EXCEPTION 'Penambahan Diamond tidak diizinkan dari client.';
  END IF;

  PERFORM set_config('loak.trusted_rpc', '1', true);

  UPDATE public.profiles
  SET diamond = diamond + p_delta,
      updated_at = NOW()
  WHERE id = v_uid
    AND (diamond + p_delta) >= 0
  RETURNING diamond INTO v_new_bal;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Saldo Diamond tidak mencukupi.';
  END IF;

  RETURN v_new_bal;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.adjust_my_diamond(INTEGER, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.adjust_my_diamond(INTEGER, TEXT) TO authenticated, service_role;

-- 7c. Redeem Kode Diamond di sisi database (1x per akun, aman dari manipulasi)
CREATE OR REPLACE FUNCTION public.redeem_diamond_code(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid        UUID := auth.uid();
  v_code       TEXT := UPPER(TRIM(COALESCE(p_code, '')));
  v_profile    public.profiles%ROWTYPE;
  v_used       JSONB;
  v_reward     INTEGER := 0;
  v_label      TEXT := '';
  v_only_user  TEXT := NULL;
  v_new_bal    INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'pesan', 'Silakan Login terlebih dahulu untuk menukar kode redeem.');
  END IF;

  IF v_code = '' THEN
    RETURN jsonb_build_object('ok', false, 'pesan', 'Masukkan kode redeem terlebih dahulu.');
  END IF;

  IF v_code = 'SIDOMULYO2026' THEN
    v_reward := 10;
    v_label := 'Bonus Komunitas Sidomulyo 2026';
  ELSIF v_code = 'AWALMAIN' THEN
    v_reward := 10;
    v_label := 'Hadiah Selamat Datang Pemain Baru';
  ELSIF v_code = 'STPN-84K9M' THEN
    v_reward := 50;
    v_label := 'Kompensasi Top-Up Rp5.000 (khusus @Setipin)';
    v_only_user := 'setipin';
  ELSE
    RETURN jsonb_build_object('ok', false, 'pesan', format('Kode "%s" tidak valid atau sudah kedaluwarsa.', v_code));
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'pesan', 'Profil akun tidak ditemukan.');
  END IF;

  IF v_only_user IS NOT NULL AND LOWER(v_profile.username) <> LOWER(v_only_user) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'pesan', format('Kode "%s" hanya berlaku untuk akun @%s.', v_code, v_only_user)
    );
  END IF;

  v_used := COALESCE(v_profile.company_data->'redeemed_codes', '[]'::jsonb);
  IF jsonb_typeof(v_used) <> 'array' THEN
    v_used := '[]'::jsonb;
  END IF;

  IF v_used ? v_code THEN
    RETURN jsonb_build_object('ok', false, 'pesan', format('Kode "%s" sudah pernah diklaim di akun ini.', v_code));
  END IF;

  v_used := v_used || to_jsonb(v_code);

  PERFORM set_config('loak.trusted_rpc', '1', true);

  UPDATE public.profiles
  SET diamond = diamond + v_reward,
      company_data = jsonb_set(COALESCE(company_data, '{}'::jsonb), '{redeemed_codes}', v_used, true),
      updated_at = NOW()
  WHERE id = v_uid
  RETURNING diamond INTO v_new_bal;

  RETURN jsonb_build_object(
    'ok', true,
    'kode', v_code,
    'diamondGain', v_reward,
    'diamond', v_new_bal,
    'label', v_label,
    'pesan', format('✅ Berhasil! Kode %s ditukar dengan +%s Diamond (%s).', v_code, v_reward, v_label)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.redeem_diamond_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_diamond_code(TEXT) TO authenticated, service_role;

-- 7d. Kredit Diamond dari Webhook Saweria (Hanya untuk service_role / server)
CREATE OR REPLACE FUNCTION public.credit_saweria_diamond(
  p_player_id    TEXT,
  p_diamond      INTEGER,
  p_tx_id        TEXT DEFAULT NULL,
  p_amount_raw   INTEGER DEFAULT 0,
  p_donator_name TEXT DEFAULT 'Anonim',
  p_message      TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pid        TEXT := UPPER(TRIM(COALESCE(p_player_id, '')));
  v_tx         TEXT := NULLIF(TRIM(COALESCE(p_tx_id, '')), '');
  v_profile_id UUID;
  v_new_bal    INTEGER := NULL;
  v_credited   BOOLEAN := FALSE;
BEGIN
  IF COALESCE((SELECT auth.jwt()->>'role'), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'Forbidden: service_role required.';
  END IF;

  IF v_pid = '' OR COALESCE(p_diamond, 0) <= 0 THEN
    RAISE EXCEPTION 'Parameter player_id atau jumlah diamond tidak valid.';
  END IF;

  -- Cek idempotensi berdasarkan tx_id Saweria agar tidak pernah dikreditkan 2x
  IF v_tx IS NOT NULL AND EXISTS (SELECT 1 FROM public.pending_diamonds WHERE tx_id = v_tx) THEN
    SELECT diamond INTO v_new_bal FROM public.profiles WHERE player_id = v_pid;
    RETURN jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'player_id', v_pid,
      'credited', 0,
      'balance', v_new_bal
    );
  END IF;

  PERFORM set_config('loak.trusted_rpc', '1', true);

  -- Langsung tambahkan Diamond ke tabel profiles jika player_id ditemukan
  UPDATE public.profiles
  SET diamond = diamond + p_diamond,
      updated_at = NOW()
  WHERE player_id = v_pid
  RETURNING id, diamond INTO v_profile_id, v_new_bal;

  IF FOUND THEN
    v_credited := TRUE;
  END IF;

  INSERT INTO public.pending_diamonds (
    tx_id,
    player_id,
    amount_raw,
    diamond,
    donator_name,
    message,
    credited_to_profile,
    notified,
    created_at,
    claimed_at
  )
  VALUES (
    v_tx,
    v_pid,
    COALESCE(p_amount_raw, 0),
    p_diamond,
    LEFT(COALESCE(p_donator_name, 'Anonim'), 100),
    LEFT(COALESCE(p_message, ''), 300),
    v_credited,
    FALSE,
    NOW(),
    CASE WHEN v_credited THEN NOW() ELSE NULL END
  );

  RETURN jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'player_id', v_pid,
    'profile_found', v_credited,
    'credited', p_diamond,
    'balance', v_new_bal
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.credit_saweria_diamond(TEXT, INTEGER, TEXT, INTEGER, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.credit_saweria_diamond(TEXT, INTEGER, TEXT, INTEGER, TEXT, TEXT) TO service_role;

-- 7e. Sinkronisasi & Klaim Pending Diamond untuk player_id
CREATE OR REPLACE FUNCTION public.sync_and_claim_diamonds(p_player_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pid            TEXT := UPPER(TRIM(COALESCE(p_player_id, '')));
  v_profile        public.profiles%ROWTYPE;
  v_uncredited_sum INTEGER := 0;
  v_unnotified_sum INTEGER := 0;
BEGIN
  IF COALESCE((SELECT auth.jwt()->>'role'), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    IF (SELECT auth.uid()) IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND player_id = v_pid
    ) THEN
      RAISE EXCEPTION 'Forbidden: tidak berhak mengakses player_id ini.';
    END IF;
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE player_id = v_pid
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'found', false,
      'player_id', v_pid,
      'balance', 0,
      'newly_credited', 0
    );
  END IF;

  PERFORM set_config('loak.trusted_rpc', '1', true);

  -- 1) Jika ada pending_diamonds yang belum masuk ke profiles.diamond, tambahkan sekarang
  WITH uncredited AS (
    UPDATE public.pending_diamonds
    SET credited_to_profile = TRUE,
        claimed_at = NOW()
    WHERE player_id = v_pid
      AND credited_to_profile = FALSE
    RETURNING diamond
  )
  SELECT COALESCE(SUM(diamond), 0)::INTEGER INTO v_uncredited_sum FROM uncredited;

  IF v_uncredited_sum > 0 THEN
    UPDATE public.profiles
    SET diamond = diamond + v_uncredited_sum,
        updated_at = NOW()
    WHERE id = v_profile.id
    RETURNING * INTO v_profile;
  END IF;

  -- 2) Tandai transaksi yang belum dinotifikasikan ke frontend agar toast muncul 1x
  WITH newly_seen AS (
    UPDATE public.pending_diamonds
    SET notified = TRUE,
        claimed_at = COALESCE(claimed_at, NOW())
    WHERE player_id = v_pid
      AND credited_to_profile = TRUE
      AND notified = FALSE
    RETURNING diamond
  )
  SELECT COALESCE(SUM(diamond), 0)::INTEGER INTO v_unnotified_sum FROM newly_seen;

  RETURN jsonb_build_object(
    'ok', true,
    'found', true,
    'player_id', v_pid,
    'balance', v_profile.diamond,
    'newly_credited', v_unnotified_sum
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sync_and_claim_diamonds(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_and_claim_diamonds(TEXT) TO authenticated, service_role;

-- 7f. Migrasi 1x Saldo Diamond dari Save localStorage Lama ke Supabase
CREATE OR REPLACE FUNCTION public.migrate_legacy_diamond(p_amount INTEGER)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid      UUID := auth.uid();
  v_profile  public.profiles%ROWTYPE;
  v_amt      INTEGER := LEAST(GREATEST(COALESCE(p_amount, 0), 0), 500);
  v_new_bal  INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'pesan', 'Silakan login terlebih dahulu.');
  END IF;

  IF v_amt <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'pesan', 'Tidak ada saldo Diamond lama untuk dimigrasikan.');
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'pesan', 'Profil tidak ditemukan.');
  END IF;

  IF COALESCE((v_profile.company_data->>'legacy_diamond_migrated')::boolean, false) THEN
    RETURN jsonb_build_object('ok', true, 'already_migrated', true, 'diamond', v_profile.diamond);
  END IF;

  PERFORM set_config('loak.trusted_rpc', '1', true);

  UPDATE public.profiles
  SET diamond = GREATEST(diamond, v_amt),
      company_data = jsonb_set(COALESCE(company_data, '{}'::jsonb), '{legacy_diamond_migrated}', 'true'::jsonb, true),
      updated_at = NOW()
  WHERE id = v_uid
  RETURNING diamond INTO v_new_bal;

  RETURN jsonb_build_object('ok', true, 'migrated', true, 'diamond', v_new_bal);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.migrate_legacy_diamond(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.migrate_legacy_diamond(INTEGER) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 8. Aktifkan Supabase Realtime untuk tabel public.profiles
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END;
$$;
