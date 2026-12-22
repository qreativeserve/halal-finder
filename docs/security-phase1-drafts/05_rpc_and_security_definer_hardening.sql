-- ============================================================================
-- DRAFT MIGRATION 05 (PHASE 1.9 — REVISION 1L):
--   RPC, Owner Profile Access, Trigger Hardening & tip_public Privacy (1L)
-- STATUS: BLOCKED — NEEDS MORE EVIDENCE (M05-29 auth.users signup unverified)
-- TARGET ENVIRONMENT: SEPARATE STAGING PROJECT ONLY
--   NEVER execute against production project `anaranroarnwwbdcvssx`.
-- ============================================================================
--
-- ============================================================================
-- PRE-MIGRATION CAPTURE & EXISTENCE CHECKS (READ-ONLY — RUN FIRST)
-- ROLLBACK IS BLOCKED UNTIL ALL CAPTURES BELOW ARE SAVED.
-- ============================================================================
-- 1A. Column existence, exact types, nullability & defaults on public.profiles:
--     SELECT column_name, data_type, udt_name, is_nullable, column_default
--       FROM information_schema.columns
--       WHERE table_schema = 'public'
--         AND table_name = 'profiles'
--         AND column_name IN ('tip_public', 'saved_spot_ids', 'tip_methods', 'tip_qr_url', 'tip_link', 'tip_message')
--       ORDER BY column_name;
--
-- 1B. Table-level ACL on public.profiles (relacl + aclexplode):
--     SELECT
--       c.relname,
--       c.relacl IS NULL AS uses_default_table_acl,
--       x.grantee,
--       CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE r.rolname END AS grantee_name,
--       x.privilege_type,
--       x.is_grantable
--     FROM pg_class c
--     JOIN pg_namespace n ON n.oid = c.relnamespace
--     CROSS JOIN LATERAL aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) AS x
--     LEFT JOIN pg_roles r ON r.oid = x.grantee
--     WHERE n.nspname = 'public'
--       AND c.relname = 'profiles'
--     ORDER BY x.grantee, x.privilege_type;
--
-- 1C. Column-level ACLs on profiles.tip_public & profiles.saved_spot_ids:
--     SELECT
--       a.attname,
--       a.attacl IS NULL AS uses_default_col_acl,
--       x.grantee,
--       CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE r.rolname END AS grantee_name,
--       x.privilege_type,
--       x.is_grantable
--     FROM pg_attribute a
--     JOIN pg_class c ON c.oid = a.attrelid
--     JOIN pg_namespace n ON n.oid = c.relnamespace
--     LEFT JOIN LATERAL aclexplode(a.attacl) AS x ON true
--     LEFT JOIN pg_roles r ON r.oid = x.grantee
--     WHERE n.nspname = 'public'
--       AND c.relname = 'profiles'
--       AND a.attname IN ('tip_public', 'saved_spot_ids')
--       AND a.attnum > 0
--       AND NOT a.attisdropped
--     ORDER BY a.attname, x.grantee;
--
-- 1D. Relevant role memberships (PUBLIC, anon, authenticated, postgres, service_role):
--     SELECT
--       r.rolname AS role_name,
--       m.rolname AS member_name,
--       am.admin_option
--     FROM pg_auth_members am
--     JOIN pg_roles r ON r.oid = am.roleid
--     JOIN pg_roles m ON m.oid = am.member
--     WHERE r.rolname IN ('anon', 'authenticated', 'postgres', 'service_role', 'authenticator', 'supabase_admin')
--        OR m.rolname IN ('anon', 'authenticated', 'postgres', 'service_role', 'authenticator', 'supabase_admin')
--     ORDER BY r.rolname, m.rolname;
--
-- 2. Function existence, identity args, return signature, owner, security mode,
--    volatility, search_path, md5(prosrc) fingerprint & full definition:
--    SELECT
--      n.nspname AS schema_name,
--      p.proname,
--      p.oid,
--      l.lanname AS function_language,
--      p.pronargs,
--      pg_get_function_identity_arguments(p.oid) AS identity_args,
--      pg_get_function_result(p.oid) AS return_signature,
--      p.prosecdef AS is_security_definer,
--      p.provolatile AS volatility,
--      pg_get_userbyid(p.proowner) AS owner_role,
--      p.proconfig AS search_path_config,
--      md5(p.prosrc) AS prosrc_md5,
--      pg_get_functiondef(p.oid) AS function_definition
--    FROM pg_proc p
--    JOIN pg_namespace n ON n.oid = p.pronamespace
--    JOIN pg_language l ON l.oid = p.prolang
--    WHERE (n.nspname = 'public' AND p.proname IN (
--            'sanitize_contributor_qr_path',
--            'sanitize_public_payment_link',
--            'is_admin',
--            'get_my_profile_private',
--            'get_my_saved_spots',
--            'get_contributor_tip_info',
--            'get_top_contributors',
--            'protect_profile_role',
--            'sync_contributor_status',
--            'handle_new_user'
--          ))
--       OR (n.nspname = 'auth' AND p.proname = 'handle_new_user')
--    ORDER BY n.nspname, p.proname;
--
-- 3. Full ACL inspection via pg_proc.proacl & aclexplode() (public + auth schemas):
--    SELECT
--      n.nspname AS schema_name,
--      p.proname,
--      pg_get_function_identity_arguments(p.oid) AS identity_args,
--      pg_get_userbyid(p.proowner) AS owner_role,
--      p.proacl IS NULL AS uses_default_acl,
--      a.grantee,
--      CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE r.rolname END AS grantee_name,
--      a.privilege_type,
--      a.is_grantable
--    FROM pg_proc p
--    JOIN pg_namespace n ON n.oid = p.pronamespace
--    CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS a
--    LEFT JOIN pg_roles r ON r.oid = a.grantee
--    WHERE (n.nspname = 'public' AND p.proname IN (
--            'sanitize_contributor_qr_path',
--            'sanitize_public_payment_link',
--            'is_admin',
--            'get_my_profile_private',
--            'get_my_saved_spots',
--            'get_contributor_tip_info',
--            'get_top_contributors',
--            'protect_profile_role',
--            'sync_contributor_status',
--            'handle_new_user'
--          ))
--       OR (n.nspname = 'auth' AND p.proname = 'handle_new_user')
--    ORDER BY n.nspname, p.proname, a.grantee;
--
-- 4. Associated triggers via pg_trigger (exact tgtype, tgfoid, tgenabled) &
--    pg_get_triggerdef() (public.profiles, public.restaurants, auth.users):
--    SELECT
--      tn.nspname AS table_schema,
--      c.relname AS table_name,
--      t.tgname AS trigger_name,
--      t.tgtype,
--      fn.nspname AS function_schema,
--      fp.proname AS function_name,
--      t.tgfoid AS function_oid,
--      t.tgenabled AS trigger_enabled_status,
--      pg_get_triggerdef(t.oid, true) AS trigger_definition
--    FROM pg_trigger t
--    JOIN pg_class c ON c.oid = t.tgrelid
--    JOIN pg_namespace tn ON tn.oid = c.relnamespace
--    JOIN pg_proc fp ON fp.oid = t.tgfoid
--    JOIN pg_namespace fn ON fn.oid = fp.pronamespace
--    WHERE NOT t.tgisinternal
--      AND (
--        (tn.nspname = 'public' AND c.relname IN ('profiles', 'restaurants'))
--        OR (tn.nspname = 'auth' AND c.relname = 'users')
--      )
--    ORDER BY tn.nspname, c.relname, t.tgname;
--
-- 5. Staging data audit for existing tip_qr_url, tip_link & tip_methods formats:
--    SELECT
--      COUNT(*) FILTER (WHERE tip_qr_url IS NOT NULL) AS total_tip_qr_url,
--      COUNT(*) FILTER (WHERE tip_qr_url ~* '(\?|&)(token|signature|x-amz-[a-z-]+|expires)=') AS tokenized_qr_url_count,
--      COUNT(*) FILTER (WHERE tip_link LIKE '%?%') AS tip_link_with_query_count,
--      COUNT(*) FILTER (WHERE tip_methods::text ~* '(\?|&)(token|signature|x-amz-[a-z-]+|expires)=') AS tokenized_tip_methods_count
--    FROM public.profiles;
-- ============================================================================

BEGIN;

-- 0. Executable Preflight Checks (Fail-Fast Inside Explicit Transaction)
DO $$
DECLARE
  -- M05-29 BLOCKER: Keep FALSE until auth.users signup trigger & function
  -- definition are captured and verified in staging!
  v_auth_signup_verified CONSTANT boolean := false;
  v_auth_trg_count integer;
  v_auth_fn_ok boolean;

  v_tip_type text;
  v_tip_nullable text;
  v_tip_default text;
  v_saved_udt text;
  v_saved_nullable text;
  v_tip_methods_type text;
  v_is_admin_ok boolean;
  v_protect_oid oid;
  v_protect_ok boolean;
  v_protect_trg_count integer;
  v_protect_total_trgs integer;
  v_sync_oid oid;
  v_sync_ok boolean;
  v_sync_trg_count integer;
  v_sync_total_trgs integer;
  v_top_count integer;
  v_top_ok boolean;
  v_existing_new_count integer;
  v_expected_top_sig CONSTANT text :=
    'TABLE(user_id uuid, full_name text, avatar_url text, role text, approved_spots bigint, photo_reviews bigint, total_reviews bigint, points bigint, tip_qr_url text, tip_method_label text, tip_link text, tip_message text)';
BEGIN
  -- 0.0 M05-29 Real Execution Blocker for auth.users signup path
  --     Do NOT set v_auth_signup_verified := true until the full definition
  --     from pg_get_functiondef() has been manually inspected to prove that
  --     raw_user_meta_data cannot influence role, approved_spots_count, or tip_public.
  IF NOT v_auth_signup_verified THEN
    RAISE EXCEPTION 'BLOCKED (M05-29): auth.users signup trigger & function definition have not been verified from live capture. Capture Queries 2, 3, 4 first.';
  END IF;

  -- Exact tgtype = 5: ROW(1) + AFTER(0) + INSERT(4)
  SELECT COUNT(*), BOOL_AND(
    t.tgenabled IN ('O', 'A')
    AND t.tgtype = 5
    AND fp.prosecdef = true
    AND fp.proconfig IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM unnest(fp.proconfig) AS cfg
      WHERE regexp_replace(lower(cfg), '\s+', '', 'g') LIKE 'search_path=%'
    )
  )
    INTO v_auth_trg_count, v_auth_fn_ok
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace tn ON tn.oid = c.relnamespace
    JOIN pg_proc fp ON fp.oid = t.tgfoid
    WHERE NOT t.tgisinternal
      AND tn.nspname = 'auth'
      AND c.relname = 'users'
      AND (t.tgtype & 4) <> 0;

  IF v_auth_trg_count <> 1 OR NOT COALESCE(v_auth_fn_ok, false) THEN
    RAISE EXCEPTION 'Preflight failed (M05-29): expected exactly 1 enabled AFTER INSERT ROW (tgtype=5) signup trigger on auth.users with SECURITY DEFINER + search_path';
  END IF;

  -- 0.1 Strict column preflight for profiles.tip_public
  SELECT data_type, is_nullable, column_default
    INTO v_tip_type, v_tip_nullable, v_tip_default
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'tip_public';

  IF v_tip_type IS NOT NULL THEN
    IF v_tip_type IS DISTINCT FROM 'boolean'
       OR v_tip_nullable IS DISTINCT FROM 'NO'
       OR lower(trim(COALESCE(v_tip_default, ''))) NOT IN ('false', 'false::boolean') THEN
      RAISE EXCEPTION 'Preflight failed: existing profiles.tip_public incompatible (type=%, nullable=%, default=%)',
        v_tip_type, v_tip_nullable, v_tip_default;
    END IF;
  END IF;

  -- 0.2 Strict column preflight for profiles.saved_spot_ids & profiles.tip_methods
  SELECT udt_name, is_nullable
    INTO v_saved_udt, v_saved_nullable
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'saved_spot_ids';

  IF v_saved_udt IS NOT NULL AND v_saved_udt NOT IN ('_text', '_uuid', 'jsonb', 'json') THEN
    RAISE EXCEPTION 'Preflight failed: unsupported profiles.saved_spot_ids type (udt_name=%)', v_saved_udt;
  END IF;

  SELECT data_type
    INTO v_tip_methods_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'profiles'
      AND column_name = 'tip_methods';

  IF v_tip_methods_type IS DISTINCT FROM 'jsonb' THEN
    RAISE EXCEPTION 'Preflight failed: profiles.tip_methods must be jsonb (found %)', v_tip_methods_type;
  END IF;

  -- 0.3 Complete public.is_admin() contract & exact ACL check
  SELECT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_language l ON l.oid = p.prolang
    WHERE n.nspname = 'public'
      AND p.proname = 'is_admin'
      AND (
        SELECT COUNT(*) FROM pg_proc p2 JOIN pg_namespace n2 ON n2.oid = p2.pronamespace
        WHERE n2.nspname = 'public' AND p2.proname = 'is_admin'
      ) = 1
      AND l.lanname = 'sql'
      AND p.pronargs = 0
      AND p.proargtypes = ''::oidvector
      AND format_type(p.prorettype, NULL) = 'boolean'
      AND p.provolatile = 's'
      AND p.prosecdef = true
      AND pg_get_userbyid(p.proowner) IN ('postgres', 'supabase_admin')
      AND EXISTS (
        SELECT 1 FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS cfg
        WHERE regexp_replace(lower(cfg), '\s+', '', 'g') = 'search_path=public,pg_temp'
      )
      AND p.proacl IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM aclexplode(p.proacl) AS a
        WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
      )
      AND EXISTS (
        SELECT 1 FROM aclexplode(p.proacl) AS a
        JOIN pg_roles r ON r.oid = a.grantee
        WHERE r.rolname = 'authenticated' AND a.privilege_type = 'EXECUTE' AND a.is_grantable = false
      )
      AND EXISTS (
        SELECT 1 FROM aclexplode(p.proacl) AS a
        JOIN pg_roles r ON r.oid = a.grantee
        WHERE r.rolname = 'anon' AND a.privilege_type = 'EXECUTE' AND a.is_grantable = false
      )
      AND NOT EXISTS (
        SELECT 1 FROM aclexplode(p.proacl) AS a
        LEFT JOIN pg_roles r ON r.oid = a.grantee
        WHERE a.privilege_type = 'EXECUTE'
          AND a.grantee <> p.proowner
          AND COALESCE(r.rolname, '') NOT IN ('authenticated', 'anon')
      )
      AND regexp_replace(
            regexp_replace(lower(trim(p.prosrc)), '\s+', ' ', 'g'),
            '\s*([();])\s*', '\1', 'g'
          ) IN (
            'select exists(select 1 from public.profiles where id = auth.uid()and role = ''admin'');',
            'select exists(select 1 from public.profiles where id = auth.uid()and role = ''admin'')',
            'select exists(select 1 from public.profiles where id = auth.uid() and role = ''admin'');',
            'select exists(select 1 from public.profiles where id = auth.uid() and role = ''admin'')'
          )
  ) INTO v_is_admin_ok;

  IF NOT v_is_admin_ok THEN
    RAISE EXCEPTION 'Preflight failed: public.is_admin() does not match Migration 01 contract or exact ACL';
  END IF;

  -- 0.4 Complete preflight for protect_profile_role() & EXACT tgtype = 23 trigger (M05-30, M05-35)
  SELECT p.oid, (
    (SELECT COUNT(*) FROM pg_proc p2 JOIN pg_namespace n2 ON n2.oid = p2.pronamespace
     WHERE n2.nspname = 'public' AND p2.proname = 'protect_profile_role') = 1
    AND p.pronargs = 0
    AND p.proargtypes = ''::oidvector
    AND format_type(p.prorettype, NULL) = 'trigger'
    AND l.lanname = 'plpgsql'
    AND p.prosecdef = false
    AND p.provolatile = 'v'
    AND pg_get_userbyid(p.proowner) IN ('postgres', 'supabase_admin')
    AND EXISTS (
      SELECT 1 FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS cfg
      WHERE regexp_replace(lower(cfg), '\s+', '', 'g') = 'search_path=public,pg_temp'
    )
    AND p.proacl IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM aclexplode(p.proacl) AS a
      JOIN pg_roles r ON r.oid = a.grantee
      WHERE a.privilege_type = 'EXECUTE'
        AND a.grantee <> p.proowner
        AND (a.grantee = 0 OR COALESCE(r.rolname, '') IN ('anon', 'authenticated'))
    )
  )
    INTO v_protect_oid, v_protect_ok
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_language l ON l.oid = p.prolang
    WHERE n.nspname = 'public'
      AND p.proname = 'protect_profile_role';

  IF v_protect_oid IS NULL OR NOT COALESCE(v_protect_ok, false) THEN
    RAISE EXCEPTION 'Preflight failed (M05-35): protect_profile_role() missing or signature/owner/security/ACL mismatch';
  END IF;

  -- Exact tgtype = 23: ROW(1) + BEFORE(2) + INSERT(4) + UPDATE(16)
  SELECT COUNT(*)
    INTO v_protect_trg_count
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace tn ON tn.oid = c.relnamespace
    WHERE NOT t.tgisinternal
      AND tn.nspname = 'public'
      AND c.relname = 'profiles'
      AND t.tgfoid = v_protect_oid
      AND t.tgenabled IN ('O', 'A')
      AND t.tgtype = 23;

  SELECT COUNT(*)
    INTO v_protect_total_trgs
    FROM pg_trigger t
    WHERE NOT t.tgisinternal
      AND t.tgfoid = v_protect_oid;

  IF v_protect_trg_count <> 1 OR v_protect_total_trgs <> 1 THEN
    RAISE EXCEPTION 'Preflight failed (M05-30): expected exactly 1 enabled tgtype=23 trigger on public.profiles invoking protect_profile_role() (matched=%, total=%)',
      v_protect_trg_count, v_protect_total_trgs;
  END IF;

  -- 0.5 Complete preflight for sync_contributor_status() & EXACT tgtype = 29 trigger (M05-30, M05-35)
  SELECT p.oid, (
    (SELECT COUNT(*) FROM pg_proc p2 JOIN pg_namespace n2 ON n2.oid = p2.pronamespace
     WHERE n2.nspname = 'public' AND p2.proname = 'sync_contributor_status') = 1
    AND p.pronargs = 0
    AND p.proargtypes = ''::oidvector
    AND format_type(p.prorettype, NULL) = 'trigger'
    AND l.lanname = 'plpgsql'
    AND p.prosecdef = true
    AND p.provolatile = 'v'
    AND pg_get_userbyid(p.proowner) IN ('postgres', 'supabase_admin')
    AND (
      p.proconfig IS NULL
      OR EXISTS (
        SELECT 1 FROM unnest(p.proconfig) AS cfg
        WHERE regexp_replace(lower(cfg), '\s+', '', 'g') = 'search_path=public,pg_temp'
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS a
      LEFT JOIN pg_roles r ON r.oid = a.grantee
      WHERE a.is_grantable = true
         OR (
           a.privilege_type = 'EXECUTE'
           AND a.grantee <> p.proowner
           AND (a.grantee = 0 OR COALESCE(r.rolname, '') IN ('anon', 'authenticated'))
         )
    )
  )
    INTO v_sync_oid, v_sync_ok
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_language l ON l.oid = p.prolang
    WHERE n.nspname = 'public'
      AND p.proname = 'sync_contributor_status';

  IF v_sync_oid IS NULL OR NOT COALESCE(v_sync_ok, false) THEN
    RAISE EXCEPTION 'Preflight failed (M05-35): sync_contributor_status() missing or signature/owner/security mismatch';
  END IF;

  -- Exact tgtype = 29: ROW(1) + AFTER(0) + INSERT(4) + DELETE(8) + UPDATE(16)
  SELECT COUNT(*)
    INTO v_sync_trg_count
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace tn ON tn.oid = c.relnamespace
    WHERE NOT t.tgisinternal
      AND tn.nspname = 'public'
      AND c.relname = 'restaurants'
      AND t.tgfoid = v_sync_oid
      AND t.tgenabled IN ('O', 'A')
      AND t.tgtype = 29;

  SELECT COUNT(*)
    INTO v_sync_total_trgs
    FROM pg_trigger t
    WHERE NOT t.tgisinternal
      AND t.tgfoid = v_sync_oid;

  IF v_sync_trg_count <> 1 OR v_sync_total_trgs <> 1 THEN
    RAISE EXCEPTION 'Preflight failed (M05-30): expected exactly 1 enabled tgtype=29 trigger on public.restaurants invoking sync_contributor_status() (matched=%, total=%)',
      v_sync_trg_count, v_sync_total_trgs;
  END IF;

  -- 0.6 Complete preflight for get_top_contributors(integer) (M05-35)
  SELECT COUNT(*), BOOL_AND(
    pg_get_function_result(p.oid) = v_expected_top_sig
    AND l.lanname = 'sql'
    AND p.provolatile = 's'
    AND p.prosecdef = true
    AND pg_get_userbyid(p.proowner) IN ('postgres', 'supabase_admin')
    AND (
      p.proconfig IS NULL
      OR EXISTS (
        SELECT 1 FROM unnest(p.proconfig) AS cfg
        WHERE regexp_replace(lower(cfg), '\s+', '', 'g') = 'search_path=public,pg_temp'
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS a
      LEFT JOIN pg_roles r ON r.oid = a.grantee
      WHERE a.is_grantable = true
         OR (
           a.privilege_type = 'EXECUTE'
           AND a.grantee <> p.proowner
           AND a.grantee <> 0
           AND COALESCE(r.rolname, '') NOT IN ('authenticated', 'anon')
         )
    )
  )
    INTO v_top_count, v_top_ok
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_language l ON l.oid = p.prolang
    WHERE n.nspname = 'public'
      AND p.proname = 'get_top_contributors'
      AND pg_get_function_identity_arguments(p.oid) = 'limit_count integer';

  IF v_top_count <> 1 OR NOT COALESCE(v_top_ok, false) THEN
    RAISE EXCEPTION 'Preflight failed (M05-35): get_top_contributors(integer) missing or signature/owner/security/ACL mismatch (count=%)', v_top_count;
  END IF;

  -- 0.7 Halt if any new helper or RPC already exists unexpectedly
  SELECT COUNT(*)
    INTO v_existing_new_count
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'sanitize_contributor_qr_path',
        'sanitize_public_payment_link',
        'get_my_profile_private',
        'get_contributor_tip_info',
        'get_my_saved_spots'
      );

  IF v_existing_new_count > 0 THEN
    RAISE EXCEPTION 'Preflight halted: % target helper/RPC function(s) already exist. Capture & verify preservation strategy before replacing.',
      v_existing_new_count;
  END IF;
END
$$;

-- 1. Add explicit tip_public opt-in column (only creates if absent; compatibility verified in Step 0.1)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS tip_public boolean NOT NULL DEFAULT false;

GRANT UPDATE (tip_public) ON public.profiles TO authenticated;

-- 2. Harden protect_profile_role() (Revision 1J)
--    - Resets NEW.tip_public := false BEFORE any trusted-role/current_user bypass
--      whenever the resulting role is neither 'contributor' nor 'admin' (NULL-safe).
--    - Revokes direct EXECUTE from PUBLIC, anon, and authenticated (triggers run
--      via trigger mechanism without requiring anon/authenticated EXECUTE).
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM 'contributor'
     AND NEW.role IS DISTINCT FROM 'admin' THEN
    NEW.tip_public := false;
  END IF;

  IF current_user IN ('postgres', 'supabase_admin', 'supabase_auth_admin', 'service_role') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.role := 'user';
    NEW.approved_spots_count := 0;
    NEW.tip_public := false;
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
      IF NEW.tip_public IS TRUE
         AND OLD.role IS DISTINCT FROM 'contributor'
         AND OLD.role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Only verified contributors or admins can enable public tipping';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profile_role() FROM PUBLIC, anon, authenticated;

-- 2B. Strict Allowlist QR Path Validator
CREATE OR REPLACE FUNCTION public.sanitize_contributor_qr_path(
  raw_qr_value text,
  owner_id uuid
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_trimmed text;
  v_candidate text;
  v_matches text[];
  v_expected_uuid text;
BEGIN
  IF raw_qr_value IS NULL OR owner_id IS NULL THEN
    RETURN NULL;
  END IF;

  v_trimmed := trim(raw_qr_value);
  IF v_trimmed = '' OR length(v_trimmed) > 512 THEN
    RETURN NULL;
  END IF;

  IF v_trimmed ~ '[\x01-\x1F\x7F\s\\?#%@;]' OR v_trimmed ~ '[^\x21-\x7E]' THEN
    RETURN NULL;
  END IF;

  IF v_trimmed ~ '^https://[a-z0-9.-]+/storage/v1/object/public/contributor-qr/[0-9a-f-]+/[A-Za-z0-9][A-Za-z0-9._-]{0,199}$' THEN
    v_matches := regexp_match(
      v_trimmed,
      '^https://[a-z0-9.-]+/storage/v1/object/public/contributor-qr/([0-9a-f-]+/[A-Za-z0-9][A-Za-z0-9._-]{0,199})$'
    );
    v_candidate := v_matches[1];
  ELSIF v_trimmed ~ '^[0-9a-f-]+/[A-Za-z0-9][A-Za-z0-9._-]{0,199}$' THEN
    v_candidate := v_trimmed;
  ELSE
    RETURN NULL;
  END IF;

  IF v_candidate IS NULL OR v_candidate LIKE '%..%' THEN
    RETURN NULL;
  END IF;

  v_expected_uuid := lower(owner_id::text);
  IF split_part(v_candidate, '/', 1) IS DISTINCT FROM v_expected_uuid THEN
    RETURN NULL;
  END IF;

  RETURN v_candidate;
END;
$$;

REVOKE ALL ON FUNCTION public.sanitize_contributor_qr_path(text, uuid) FROM PUBLIC, anon, authenticated;

-- 2C. Strict Allowlist Public Payment Link Validator (M05-31)
--     - Rejects >512 chars, non-ASCII/Unicode, control chars, whitespace,
--       backslashes, query strings (?), fragments (#), semicolons (;),
--       percent-encoding (%), credentials (@), traversal (..), and
--       Supabase Storage URLs (/storage/v1/object/).
--     - Validates hostname labels (no leading/trailing hyphens, no empty labels,
--       no consecutive dots, valid TLD) and optional port (1..65535).
CREATE OR REPLACE FUNCTION public.sanitize_public_payment_link(raw_link text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_trimmed text;
  v_rest text;
  v_authority text;
  v_path text;
  v_host text;
  v_port_str text;
  v_label text;
  v_labels text[];
BEGIN
  IF raw_link IS NULL THEN
    RETURN NULL;
  END IF;

  v_trimmed := trim(raw_link);
  IF v_trimmed = '' OR length(v_trimmed) > 512 THEN
    RETURN NULL;
  END IF;

  -- Printable ASCII only, no whitespace/control/query/fragment/encoding/credentials
  IF v_trimmed ~ '[^\x21-\x7E]' OR v_trimmed ~ '[\\?#%;@]' OR v_trimmed LIKE '%..%' THEN
    RETURN NULL;
  END IF;

  IF v_trimmed !~ '^https://' THEN
    RETURN NULL;
  END IF;

  IF v_trimmed ~* '/storage/v1/object/' THEN
    RETURN NULL;
  END IF;

  v_rest := substr(v_trimmed, 9); -- strip 'https://'
  IF strpos(v_rest, '/') > 0 THEN
    v_authority := split_part(v_rest, '/', 1);
    v_path := substr(v_rest, length(v_authority) + 1);
  ELSE
    v_authority := v_rest;
    v_path := '';
  END IF;

  IF v_authority = '' THEN
    RETURN NULL;
  END IF;

  -- Split host and optional port
  IF strpos(v_authority, ':') > 0 THEN
    IF array_length(string_to_array(v_authority, ':'), 1) <> 2 THEN
      RETURN NULL;
    END IF;
    v_host := lower(split_part(v_authority, ':', 1));
    v_port_str := split_part(v_authority, ':', 2);
    IF v_port_str !~ '^[0-9]{1,5}$' OR v_port_str::integer < 1 OR v_port_str::integer > 65535 THEN
      RETURN NULL;
    END IF;
  ELSE
    v_host := lower(v_authority);
  END IF;

  -- Validate hostname: <=253 chars, >=2 labels, no empty labels, no leading/trailing hyphens
  IF v_host = '' OR length(v_host) > 253 OR v_host LIKE '.%' OR v_host LIKE '%.' OR v_host LIKE '%..%' THEN
    RETURN NULL;
  END IF;

  v_labels := string_to_array(v_host, '.');
  IF array_length(v_labels, 1) < 2 THEN
    RETURN NULL;
  END IF;

  FOREACH v_label IN ARRAY v_labels LOOP
    IF v_label !~ '^([a-z0-9]|[a-z0-9][a-z0-9-]{0,61}[a-z0-9])$' THEN
      RETURN NULL;
    END IF;
  END LOOP;

  -- TLD must be alphabetic (2..63 chars)
  IF v_labels[array_length(v_labels, 1)] !~ '^[a-z]{2,63}$' THEN
    RETURN NULL;
  END IF;

  -- Validate path (empty, '/', or 1+ clean nested segments without '//', '/./', or '..')
  IF v_path <> '' AND (v_path !~ '^(/|(/[A-Za-z0-9._~-]{1,128})+/?)$' OR v_path ~ '/\.($|/)') THEN
    RETURN NULL;
  END IF;

  RETURN 'https://' || v_authority || v_path;
END;
$$;

REVOKE ALL ON FUNCTION public.sanitize_public_payment_link(text) FROM PUBLIC, anon, authenticated;

-- 3. Owner-only RPC to read caller's own private profile & payment settings
CREATE OR REPLACE FUNCTION public.get_my_profile_private()
RETURNS TABLE (
  id uuid,
  full_name text,
  avatar_url text,
  role text,
  approved_spots_count integer,
  tip_public boolean,
  tip_methods jsonb,
  tip_qr_url text,
  tip_method_label text,
  tip_link text,
  tip_message text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p.id,
    p.full_name,
    p.avatar_url,
    p.role,
    p.approved_spots_count,
    p.tip_public,
    CASE
      WHEN jsonb_typeof(p.tip_methods) = 'array' THEN p.tip_methods
      ELSE '[]'::jsonb
    END AS tip_methods,
    p.tip_qr_url,
    p.tip_method_label,
    p.tip_link,
    p.tip_message
  FROM public.profiles p
  WHERE p.id = auth.uid()
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_my_profile_private() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_profile_private() TO authenticated;

-- 3B. Narrowly scoped private RPC for saved_spot_ids (conditional on column existence)
DO $$
DECLARE
  v_saved_col_type text;
BEGIN
  SELECT format_type(a.atttypid, a.atttypmod)
    INTO v_saved_col_type
    FROM pg_attribute a
    JOIN pg_class c ON c.oid = a.attrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'profiles'
      AND a.attname = 'saved_spot_ids'
      AND a.attnum > 0
      AND NOT a.attisdropped;

  IF v_saved_col_type IS NOT NULL THEN
    EXECUTE format(
      $fn$
      CREATE OR REPLACE FUNCTION public.get_my_saved_spots()
      RETURNS %s
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public, pg_temp
      AS $body$
        SELECT p.saved_spot_ids
        FROM public.profiles p
        WHERE p.id = auth.uid()
        LIMIT 1;
      $body$;
      $fn$,
      v_saved_col_type
    );

    REVOKE ALL ON FUNCTION public.get_my_saved_spots() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION public.get_my_saved_spots() TO authenticated;
  END IF;
END
$$;

-- 4. Narrowly scoped public RPC for ContributorTipCard.jsx (Phase 2 frontend required)
--    - Filters tip_methods to valid elements only (max 3), bounds id/label/message
--      lengths, and omits contributor row if zero valid payment methods/links/QRs exist.
CREATE OR REPLACE FUNCTION public.get_contributor_tip_info(target_user_id uuid)
RETURNS TABLE (
  id uuid,
  full_name text,
  avatar_url text,
  role text,
  tip_methods jsonb,
  tip_qr_url text,
  tip_method_label text,
  tip_link text,
  tip_message text,
  approved_spots_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH sanitized AS (
    SELECT
      p.id,
      COALESCE(NULLIF(left(trim(p.full_name), 80), ''), 'Contributor') AS full_name,
      p.avatar_url,
      p.role,
      CASE
        WHEN jsonb_typeof(p.tip_methods) = 'array' THEN (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'id', left(COALESCE(m.elem->>'id', ''), 64),
                'label', COALESCE(NULLIF(left(trim(m.elem->>'label'), 50), ''), 'Tip'),
                'link', COALESCE(public.sanitize_public_payment_link(m.elem->>'link'), ''),
                'qr_path', public.sanitize_contributor_qr_path(
                  COALESCE(NULLIF(m.elem->>'qr_path', ''), m.elem->>'qr_url'),
                  p.id
                )
              )
              ORDER BY m.ord
            ),
            '[]'::jsonb
          )
          FROM jsonb_array_elements(p.tip_methods) WITH ORDINALITY AS m(elem, ord)
          WHERE m.ord <= 3
            AND (
              public.sanitize_public_payment_link(m.elem->>'link') IS NOT NULL
              OR public.sanitize_contributor_qr_path(
                   COALESCE(NULLIF(m.elem->>'qr_path', ''), m.elem->>'qr_url'),
                   p.id
                 ) IS NOT NULL
            )
        )
        ELSE '[]'::jsonb
      END AS tip_methods,
      public.sanitize_contributor_qr_path(p.tip_qr_url, p.id) AS tip_qr_url,
      left(p.tip_method_label, 50) AS tip_method_label,
      public.sanitize_public_payment_link(p.tip_link) AS tip_link,
      left(p.tip_message, 300) AS tip_message,
      p.approved_spots_count
    FROM public.profiles p
    WHERE p.id = target_user_id
      AND p.role IN ('contributor', 'admin')
      AND p.tip_public = true
  )
  SELECT
    s.id,
    s.full_name,
    s.avatar_url,
    s.role,
    s.tip_methods,
    s.tip_qr_url,
    s.tip_method_label,
    s.tip_link,
    s.tip_message,
    s.approved_spots_count
  FROM sanitized s
  WHERE s.tip_qr_url IS NOT NULL
     OR s.tip_link IS NOT NULL
     OR jsonb_array_length(s.tip_methods) > 0
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_contributor_tip_info(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_contributor_tip_info(uuid) TO anon, authenticated;

-- 5. Harden get_top_contributors(limit_count) preserving exact RETURNS TABLE signature
CREATE OR REPLACE FUNCTION public.get_top_contributors(limit_count integer DEFAULT 15)
RETURNS TABLE (
  user_id uuid,
  full_name text,
  avatar_url text,
  role text,
  approved_spots bigint,
  photo_reviews bigint,
  total_reviews bigint,
  points bigint,
  tip_qr_url text,
  tip_method_label text,
  tip_link text,
  tip_message text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH spot_counts AS (
    SELECT r.user_id, COUNT(*)::bigint AS approved_spots
    FROM public.restaurants r
    WHERE r.is_approved = true
      AND r.user_id IS NOT NULL
    GROUP BY r.user_id
  ),
  review_counts AS (
    SELECT
      rv.user_id,
      COUNT(*)::bigint AS total_reviews,
      COUNT(*) FILTER (
        WHERE COALESCE(array_length(rv.photo_urls, 1), 0) > 0
           OR rv.proof_image_url IS NOT NULL
      )::bigint AS photo_reviews,
      COUNT(*) FILTER (
        WHERE COALESCE(array_length(rv.photo_urls, 1), 0) = 0
          AND rv.proof_image_url IS NULL
      )::bigint AS text_reviews
    FROM public.reviews rv
    WHERE rv.user_id IS NOT NULL
    GROUP BY rv.user_id
  )
  SELECT
    p.id AS user_id,
    COALESCE(NULLIF(left(trim(p.full_name), 80), ''), 'Contributor') AS full_name,
    p.avatar_url,
    p.role,
    COALESCE(sc.approved_spots, 0) AS approved_spots,
    COALESCE(rc.photo_reviews, 0) AS photo_reviews,
    COALESCE(rc.total_reviews, 0) AS total_reviews,
    (
      COALESCE(sc.approved_spots, 0) * 10
      + COALESCE(rc.photo_reviews, 0) * 5
      + COALESCE(rc.text_reviews, 0) * 2
    )::bigint AS points,
    CASE
      WHEN p.tip_public = true AND p.role IN ('contributor', 'admin')
        THEN public.sanitize_contributor_qr_path(p.tip_qr_url, p.id)
      ELSE NULL
    END AS tip_qr_url,
    CASE WHEN p.tip_public = true AND p.role IN ('contributor', 'admin') THEN left(p.tip_method_label, 50) ELSE NULL END AS tip_method_label,
    CASE
      WHEN p.tip_public = true AND p.role IN ('contributor', 'admin')
        THEN public.sanitize_public_payment_link(p.tip_link)
      ELSE NULL
    END AS tip_link,
    CASE WHEN p.tip_public = true AND p.role IN ('contributor', 'admin') THEN left(p.tip_message, 300) ELSE NULL END AS tip_message
  FROM public.profiles p
  LEFT JOIN spot_counts sc ON sc.user_id = p.id
  LEFT JOIN review_counts rc ON rc.user_id = p.id
  WHERE COALESCE(sc.approved_spots, 0) > 0
     OR COALESCE(rc.total_reviews, 0) > 0
  ORDER BY points DESC, approved_spots DESC
  LIMIT LEAST(GREATEST(COALESCE(limit_count, 15), 1), 50);
$$;

REVOKE ALL ON FUNCTION public.get_top_contributors(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_top_contributors(integer) TO anon, authenticated;

-- 5B. Grant EXECUTE on both sanitizers ONLY to the effective owners of
--     get_contributor_tip_info(uuid) and get_top_contributors(integer)
DO $$
DECLARE
  v_owner text;
BEGIN
  FOR v_owner IN
    SELECT DISTINCT pg_get_userbyid(p.proowner)
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('get_contributor_tip_info', 'get_top_contributors')
  LOOP
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION public.sanitize_contributor_qr_path(text, uuid) TO %I;',
      v_owner
    );
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION public.sanitize_public_payment_link(text) TO %I;',
      v_owner
    );
  END LOOP;
END
$$;

-- 6. Harden search_path on sync_contributor_status() (verified in Step 0.5)
ALTER FUNCTION public.sync_contributor_status() SET search_path = public, pg_temp;

COMMIT;

-- ============================================================================
-- COMPLETE ROLLBACK PLAN (05 — REVISION 1L) — CAPTURE-DEPENDENT
-- RULE: NEVER drop a pre-existing column or pre-existing function!
-- ============================================================================
-- A. Executable Rollback SQL (safe only alongside Capture-Dependent Restoration):
--    - If Capture 2 proved new functions did NOT exist before Migration 05:
--        REVOKE ALL ON FUNCTION public.get_contributor_tip_info(uuid) FROM PUBLIC, anon, authenticated;
--        REVOKE ALL ON FUNCTION public.get_my_profile_private() FROM PUBLIC, authenticated;
--        REVOKE ALL ON FUNCTION public.get_my_saved_spots() FROM PUBLIC, authenticated;
--        REVOKE ALL ON FUNCTION public.sanitize_contributor_qr_path(text, uuid) FROM PUBLIC, anon, authenticated;
--        REVOKE ALL ON FUNCTION public.sanitize_public_payment_link(text) FROM PUBLIC, anon, authenticated;
--        DROP FUNCTION IF EXISTS public.get_contributor_tip_info(uuid);
--        DROP FUNCTION IF EXISTS public.get_my_profile_private();
--        DROP FUNCTION IF EXISTS public.get_my_saved_spots();
--        DROP FUNCTION IF EXISTS public.sanitize_contributor_qr_path(text, uuid);
--        DROP FUNCTION IF EXISTS public.sanitize_public_payment_link(text);
--
-- B. Capture-Dependent Manual Restoration (from Captures 1A, 1B, 1C, 2, 3, 4):
--    1. public.profiles table & column ACLs (relacl + attacl):
--       - Restore exact table-level relacl and column-level attacl (including
--         is_grantable and all grantees) for public.profiles, tip_public, and
--         saved_spot_ids. Table-level UPDATE grants also affect tip_public.
--       - Only REVOKE UPDATE (tip_public) if Captures 1B/1C proved no table-level
--         or column-level UPDATE grant existed before Migration 05.
--    2. Replaced/Altered functions:
--       - Restore exact captured pg_get_functiondef(), owner, SECURITY mode,
--         proconfig (search_path), and proacl (incl. grant options) for
--         protect_profile_role(), get_top_contributors(integer), and
--         sync_contributor_status().
--    3. Triggers:
--       - Verify pg_trigger matches Capture 4 (tgtype, tgfoid, tgenabled).
--
-- C. Conditional Column Rollback & Unsafe Rollback Conditions:
--    - Only drop profiles.tip_public (`ALTER TABLE public.profiles DROP COLUMN tip_public;`)
--      IF Capture 1A proved it did NOT exist before Migration 05 AND zero rows
--      have `tip_public = true` stored (`NOT EXISTS (SELECT 1 FROM public.profiles WHERE tip_public = true)`).
--    - NEVER drop profiles.tip_public if Capture 1A showed it already existed,
--      or if users have already saved opt-in preferences after Migration 05.
--    - NEVER drop any function that pre-existed in Capture 2.
