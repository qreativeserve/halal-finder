-- ============================================================================
-- DRAFT MIGRATION 01 (PHASE 1.9): Profiles & Contributor Privacy (1A)
-- STATUS: PROPOSAL ONLY — DO NOT AUTO-EXECUTE
-- ============================================================================
-- PRE-MIGRATION CAPTURE REQUIRED (ROLLBACK BLOCKED UNTIL CAPTURED):
--   1. Functions, attributes & ACLs (owner, prosecdef, proconfig/search_path, proacl, body):
--      SELECT p.proname, pg_get_userbyid(p.proowner) AS owner, p.prosecdef,
--             p.proconfig, p.proacl, pg_get_functiondef(p.oid)
--      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--      WHERE (n.nspname = 'public' AND p.proname IN ('is_admin', 'protect_profile_role', 'handle_new_user'))
--         OR (n.nspname = 'auth' AND p.proname = 'handle_new_user');
--   2. Triggers on public.profiles AND auth.users (pg_trigger + pg_get_triggerdef):
--      SELECT tn.nspname AS table_schema, c.relname AS table_name, t.tgname,
--             t.tgtype, t.tgenabled, pg_get_triggerdef(t.oid, true) AS trigger_def
--      FROM pg_trigger t
--      JOIN pg_class c ON c.oid = t.tgrelid
--      JOIN pg_namespace tn ON tn.oid = c.relnamespace
--      WHERE NOT t.tgisinternal
--        AND ((tn.nspname = 'public' AND c.relname = 'profiles')
--          OR (tn.nspname = 'auth' AND c.relname = 'users'));
--   3. Policies (incl. permissive, cmd, roles, qual, with_check), table ACL & column ACL:
--      SELECT policyname, permissive, cmd, roles, qual, with_check FROM pg_policies
--      WHERE schemaname = 'public' AND tablename = 'profiles';
--      SELECT c.relname, c.relacl
--      FROM pg_class c
--      JOIN pg_namespace n ON n.oid = c.relnamespace
--      WHERE n.nspname = 'public'
--        AND c.relname = 'profiles';
--      SELECT attname, attacl FROM pg_attribute a
--      JOIN pg_class c ON c.oid = a.attrelid
--      JOIN pg_namespace n ON n.oid = c.relnamespace
--      WHERE n.nspname = 'public' AND c.relname = 'profiles' AND a.attnum > 0;
--   4. Column inventory (verify whether saved_spot_ids or other optional columns exist):
--      SELECT column_name, data_type FROM information_schema.columns
--      WHERE table_schema = 'public' AND table_name = 'profiles'
--      ORDER BY ordinal_position;
-- ============================================================================
-- NOTE ON handle_new_user():
--   Do NOT modify handle_new_user() without its actual captured definition.
--   Keep its owner, SECURITY DEFINER status, search_path (proconfig), and
--   auth.users trigger relationship as explicit staging prerequisites.
-- ============================================================================

BEGIN;

-- 0. Preflight policy check before any modifications
--    NOTE: Verifies count = 5 and known names, AND blocks execution via
--    v_policy_contents_verified until permissive/cmd/roles/qual/with_check
--    are compared against the captured baseline (never assume contents from names).
DO $$
DECLARE
  v_policy_contents_verified CONSTANT boolean := false;
  v_policy_count integer;
  v_unexpected text;
BEGIN
  IF NOT v_policy_contents_verified THEN
    RAISE EXCEPTION 'M01 BLOCKED: Capture pg_policies (policyname, permissive, cmd, roles, qual, with_check) on public.profiles and verify baseline contents before executing.';
  END IF;

  SELECT count(*)
  INTO v_policy_count
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'profiles';

  IF v_policy_count <> 5 THEN
    RAISE EXCEPTION
      'M01: Expected 5 known policies before reconciliation, found %',
      v_policy_count;
  END IF;

  SELECT string_agg(policyname, ', ')
  INTO v_unexpected
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'profiles'
    AND policyname NOT IN (
      'Public profiles are viewable by everyone',
      'Public can view contributor profiles',
      'Public can view contributor profiles; users view own',
      'Users can insert own profile',
      'Users can update own profile'
    );

  IF v_unexpected IS NOT NULL THEN
    RAISE EXCEPTION
      'M01: Unexpected profiles policies: %',
      v_unexpected;
  END IF;
END;
$$;

-- 1. Helper function to check admin role safely
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, anon;

DO $$
DECLARE
  v_count integer;
  v_owner text;
  v_security_definer boolean;
  v_search_path text[];
  v_language text;
  v_return_type text;
  v_volatility text;
BEGIN
  SELECT count(*)
  INTO v_count
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'is_admin';

  IF v_count <> 1 THEN
    RAISE EXCEPTION
      'M01: Expected exactly one public.is_admin function, found %',
      v_count;
  END IF;

  SELECT
    pg_get_userbyid(p.proowner),
    p.prosecdef,
    p.proconfig,
    l.lanname,
    pg_get_function_result(p.oid),
    p.provolatile::text
  INTO
    v_owner,
    v_security_definer,
    v_search_path,
    v_language,
    v_return_type,
    v_volatility
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  JOIN pg_language l ON l.oid = p.prolang
  WHERE n.nspname = 'public'
    AND p.proname = 'is_admin'
    AND p.pronargs = 0;

  IF v_owner NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'M01: Unexpected is_admin owner: %', v_owner;
  END IF;

  IF v_security_definer IS DISTINCT FROM true
     OR v_language <> 'sql'
     OR v_return_type <> 'boolean'
     OR v_volatility <> 's' THEN
    RAISE EXCEPTION 'M01: Invalid is_admin function attributes';
  END IF;

  IF v_search_path IS NULL
     OR NOT ('search_path=public, pg_temp' = ANY(v_search_path)) THEN
    RAISE EXCEPTION 'M01: Unexpected is_admin search_path';
  END IF;
END;
$$;

-- 2. Harden protect_profile_role() as SECURITY INVOKER
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin', 'supabase_auth_admin', 'service_role') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.role := 'user';
    NEW.approved_spots_count := 0;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NOT public.is_admin() THEN
      IF NEW.role IS DISTINCT FROM OLD.role THEN
        RAISE EXCEPTION 'Permission denied: cannot modify profile role';
      END IF;
      IF NEW.approved_spots_count IS DISTINCT FROM OLD.approved_spots_count THEN
        RAISE EXCEPTION 'Permission denied: cannot modify approved_spots_count';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_role ON public.profiles;
DROP TRIGGER IF EXISTS protect_profile_role_trigger ON public.profiles;

CREATE TRIGGER trg_protect_profile_role
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_role();

-- 3. Complete table-level AND column-level ACL revocation across PUBLIC, anon, authenticated
--    IMPORTANT: In PostgreSQL, table-level REVOKE does NOT remove column-level (attacl)
--    grants. Both table-level and every column-level SELECT/UPDATE grant must be revoked.
REVOKE SELECT, UPDATE ON public.profiles FROM PUBLIC, anon, authenticated;

REVOKE SELECT (
  id,
  full_name,
  avatar_url,
  role,
  approved_spots_count,
  tip_methods,
  tip_qr_url,
  tip_method_label,
  tip_link,
  tip_message
) ON public.profiles FROM PUBLIC, anon, authenticated;

REVOKE UPDATE (
  id,
  full_name,
  avatar_url,
  role,
  approved_spots_count,
  tip_methods,
  tip_qr_url,
  tip_method_label,
  tip_link,
  tip_message
) ON public.profiles FROM PUBLIC, anon, authenticated;

-- Also revoke column-level SELECT/UPDATE on any additional or optional columns
-- (e.g. saved_spot_ids, tip_public, email, created_at, updated_at) dynamically.
DO $$
DECLARE
  v_col text;
BEGIN
  FOR v_col IN
    SELECT a.attname
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'profiles'
      AND a.attnum > 0
      AND NOT a.attisdropped
  LOOP
    EXECUTE format('REVOKE SELECT (%I) ON public.profiles FROM PUBLIC, anon, authenticated;', v_col);
    EXECUTE format('REVOKE UPDATE (%I) ON public.profiles FROM PUBLIC, anon, authenticated;', v_col);
  END LOOP;
END
$$;

-- Re-grant ONLY approved public-safe SELECT columns
GRANT SELECT (
  id,
  full_name,
  avatar_url,
  role,
  approved_spots_count
) ON public.profiles TO anon, authenticated;

-- Re-grant ONLY approved authenticated owner-editable UPDATE columns
-- (tip_public is granted in Migration 05 after ADD COLUMN; saved_spot_ids granted
--  conditionally below only if the optional column exists in public.profiles).
GRANT UPDATE (
  full_name,
  avatar_url,
  tip_methods,
  tip_qr_url,
  tip_method_label,
  tip_link,
  tip_message
) ON public.profiles TO authenticated;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'saved_spot_ids'
  ) THEN
    GRANT UPDATE (saved_spot_ids) ON public.profiles TO authenticated;
  END IF;
END
$$;

-- 4. Reconcile ALL existing policies on public.profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON public.profiles;
DROP POLICY IF EXISTS "Public can view contributor profiles" ON public.profiles;
DROP POLICY IF EXISTS "Public can view contributor profiles; users view own" ON public.profiles;

CREATE POLICY "Public can view contributor profiles; users view own"
  ON public.profiles
  FOR SELECT
  TO public
  USING (role IN ('contributor', 'admin') OR auth.uid() = id);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = id
    AND role = 'user'
    AND approved_spots_count = 0
  );

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 5. Effective privilege verification query (run after Migration 01 in staging):
--    Inspect BOTH attacl and has_column_privilege() — never relacl alone!
--    SELECT
--      a.attname,
--      a.attacl,
--      has_column_privilege('anon', 'public.profiles', a.attname, 'SELECT') AS anon_select,
--      has_column_privilege('authenticated', 'public.profiles', a.attname, 'SELECT') AS auth_select,
--      has_column_privilege('authenticated', 'public.profiles', a.attname, 'UPDATE') AS auth_update
--    FROM pg_attribute a
--    JOIN pg_class c ON c.oid = a.attrelid
--    JOIN pg_namespace n ON n.oid = c.relnamespace
--    WHERE n.nspname = 'public' AND c.relname = 'profiles' AND a.attnum > 0 AND NOT a.attisdropped
--    ORDER BY a.attnum;
--    Expected: payment columns have anon_select = false, auth_select = false;
--    role & approved_spots_count have auth_update = false.

COMMIT;

-- ============================================================================
-- COMPLETE ROLLBACK PLAN (01) — BLOCKED UNTIL PRE-MIGRATION CAPTURE EXISTS
-- ============================================================================
-- Executable cleanup of new Phase 1.9 objects & column grants
-- (run ONLY alongside captured restoration):
--   DROP TRIGGER IF EXISTS trg_protect_profile_role ON public.profiles;
--   DROP POLICY IF EXISTS "Public can view contributor profiles; users view own" ON public.profiles;
--   DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
--   DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
--   REVOKE SELECT (id, full_name, avatar_url, role, approved_spots_count)
--     ON public.profiles FROM anon, authenticated;
--   REVOKE UPDATE (full_name, avatar_url, tip_methods, tip_qr_url, tip_method_label, tip_link, tip_message)
--     ON public.profiles FROM authenticated;
--   -- If saved_spot_ids existed and was granted above:
--   -- REVOKE UPDATE (saved_spot_ids) ON public.profiles FROM authenticated;
--   REVOKE SELECT, UPDATE ON public.profiles FROM PUBLIC, anon, authenticated;
--
-- Capture-dependent restoration (replace with exact captured ACLs, policies, functions):
--   -- 1. Restore exact pre-migration SELECT & UPDATE grants on public.profiles from BOTH
--   --    pg_class.relacl AND pg_attribute.attacl captures.
--   -- 2. Recreate exact captured policies (permissive, cmd, roles, qual, with_check)
--   --    on public.profiles from pg_policies capture.
--   -- 3. Recreate exact captured protect_profile_role() (including original owner,
--   --    prosecdef, proconfig & proacl) and reattach its original trigger with exact
--   --    tgtype, tgenabled & pg_get_triggerdef() from pg_trigger capture.
--   -- 4. is_admin(): If pre-migration capture showed is_admin() ALREADY EXISTED,
--   --    DO NOT drop it; restore its exact captured definition, owner, prosecdef,
--   --    proconfig, and proacl. Only DROP FUNCTION IF EXISTS public.is_admin()
--   --    (after dependent policies are dropped) if capture proved it was newly created.
