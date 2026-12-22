-- ============================================================================
-- DRAFT MIGRATION 03 (PHASE 1.9): Spot Reports, Reviews & Verifications (1D)
-- STATUS: PROPOSAL ONLY — DO NOT AUTO-EXECUTE
-- ============================================================================
-- PRE-MIGRATION CAPTURE REQUIRED (ROLLBACK BLOCKED UNTIL CAPTURED):
--   1. Exact column types & constraints for spot_verifications.restaurant_id & restaurants.id:
--      SELECT table_name, column_name, data_type, udt_name, is_nullable
--        FROM information_schema.columns
--        WHERE table_schema = 'public'
--          AND ((table_name = 'spot_verifications' AND column_name = 'restaurant_id')
--            OR (table_name = 'restaurants' AND column_name = 'id'));
--      SELECT tc.constraint_name, tc.constraint_type, pg_get_constraintdef(c.oid)
--        FROM information_schema.table_constraints tc
--        JOIN pg_constraint c ON c.conname = tc.constraint_name
--        JOIN pg_namespace n ON n.oid = c.connamespace AND n.nspname = tc.table_schema
--        WHERE tc.table_schema = 'public' AND tc.table_name = 'spot_verifications';
--   2. Active policies:
--      SELECT policyname, cmd, roles, qual, with_check FROM pg_policies
--        WHERE schemaname = 'public'
--          AND tablename IN ('spot_reports', 'reviews', 'spot_verifications');
--   3. Table ACLs (relacl), column ACLs (attacl), & role_table_grants:
--      SELECT grantee, table_name, privilege_type FROM information_schema.role_table_grants
--        WHERE table_schema = 'public'
--          AND table_name IN ('spot_reports', 'reviews', 'spot_verifications')
--          AND grantee IN ('anon', 'authenticated', 'PUBLIC');
--      SELECT relname, relacl FROM pg_class c
--        JOIN pg_namespace n ON n.oid = c.relnamespace
--        WHERE n.nspname = 'public'
--          AND c.relname IN ('spot_reports', 'reviews', 'spot_verifications');
--      SELECT c.relname, a.attname, a.attacl FROM pg_attribute a
--        JOIN pg_class c ON c.oid = a.attrelid
--        JOIN pg_namespace n ON n.oid = c.relnamespace
--        WHERE n.nspname = 'public'
--          AND c.relname IN ('spot_reports', 'reviews', 'spot_verifications')
--          AND a.attnum > 0;
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. public.spot_reports
--    Reconcile ALL known legacy policies:
--      - "Allow read spot reports", "Allow insert spot reports",
--        "Allow update spot reports", "Allow delete spot reports" (broad legacy)
--      - "Admins can delete reports", "Admins can update reports",
--        "Users can view own reports or admins view all" (prior baseline policies)
--    All 7 are explicitly dropped and replaced with unified policies below.
--    Product requirement note: Only admins may delete spot_reports for spam/cleanup.
-- ----------------------------------------------------------------------------
ALTER TABLE public.spot_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read spot reports" ON public.spot_reports;
DROP POLICY IF EXISTS "Allow insert spot reports" ON public.spot_reports;
DROP POLICY IF EXISTS "Allow update spot reports" ON public.spot_reports;
DROP POLICY IF EXISTS "Allow delete spot reports" ON public.spot_reports;
DROP POLICY IF EXISTS "Admins can delete reports" ON public.spot_reports;
DROP POLICY IF EXISTS "Admins can update reports" ON public.spot_reports;
DROP POLICY IF EXISTS "Users can view own reports or admins view all" ON public.spot_reports;
DROP POLICY IF EXISTS "Authenticated users can submit reports" ON public.spot_reports;
DROP POLICY IF EXISTS "Reporters and admins can view spot reports" ON public.spot_reports;
DROP POLICY IF EXISTS "Only admins can update spot reports" ON public.spot_reports;
DROP POLICY IF EXISTS "Only admins can delete spot reports" ON public.spot_reports;

REVOKE ALL ON public.spot_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.spot_reports TO authenticated;

CREATE POLICY "Reporters and admins can view spot reports"
  ON public.spot_reports
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "Authenticated users can submit reports"
  ON public.spot_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND auth.uid() = user_id
    AND status IN ('pending', 'open')
  );

CREATE POLICY "Only admins can update spot reports"
  ON public.spot_reports
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Only admins can delete spot reports"
  ON public.spot_reports
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- ----------------------------------------------------------------------------
-- 2. public.reviews
--    Reconcile ALL known legacy policies:
--      - "Public can read reviews" (recreated cleanly)
--      - "Anyone can post reviews" & "Authenticated users can post reviews"
--        (replaced by "Authenticated users can post own reviews" enforcing user_id)
--      - "Admins can delete any review" (replaced by unified
--        "Users can delete own reviews or admin")
--    Product requirement note: Users can insert own reviews and delete their
--    own reviews (withdraw UGC), or admins can delete abusive reviews (review_abuse).
-- ----------------------------------------------------------------------------
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.reviews TO anon;
GRANT SELECT, INSERT, DELETE ON public.reviews TO authenticated;

DROP POLICY IF EXISTS "Public can read reviews" ON public.reviews;
CREATE POLICY "Public can read reviews"
  ON public.reviews
  FOR SELECT
  TO public
  USING (true);

DROP POLICY IF EXISTS "Anyone can post reviews" ON public.reviews;
DROP POLICY IF EXISTS "Authenticated users can post reviews" ON public.reviews;
DROP POLICY IF EXISTS "Authenticated users can post own reviews" ON public.reviews;
CREATE POLICY "Authenticated users can post own reviews"
  ON public.reviews
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can delete any review" ON public.reviews;
DROP POLICY IF EXISTS "Users can delete own reviews or admin" ON public.reviews;
CREATE POLICY "Users can delete own reviews or admin"
  ON public.reviews
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

-- ----------------------------------------------------------------------------
-- 3. public.spot_verifications
--    PRIORITY PRIVACY FIX:
--      - Direct table SELECT is restricted to authenticated OWN rows (auth.uid() = user_id)
--        or admin (public.is_admin()). No authenticated user can read another user's user_id.
--      - Public/global verification counts & latest timestamp (without exposing
--        individual user_id UUIDs) are served via get_spot_verification_summary().
--      - No DELETE grant is added (product uses upsert on (restaurant_id, user_id)).
--    IMPORTANT TYPE REQUIREMENT:
--      Before executing, verify public.spot_verifications.restaurant_id data type
--      from the pre-migration capture above. This draft assumes `text` (matching
--      app static + DB IDs); if live column is `uuid` or `bigint`, change the
--      parameter type of get_spot_verification_summary() to match identically.
-- ----------------------------------------------------------------------------
ALTER TABLE public.spot_verifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.spot_verifications FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.spot_verifications TO authenticated;

DROP POLICY IF EXISTS "Anyone can read spot verifications" ON public.spot_verifications;
DROP POLICY IF EXISTS "Authenticated users can insert own verification" ON public.spot_verifications;
DROP POLICY IF EXISTS "Authenticated users can update own verification" ON public.spot_verifications;
DROP POLICY IF EXISTS "Users can delete own spot verifications" ON public.spot_verifications;
DROP POLICY IF EXISTS "Users can view own spot verifications or admin" ON public.spot_verifications;

CREATE POLICY "Users can view own spot verifications or admin"
  ON public.spot_verifications
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "Authenticated users can insert own verification"
  ON public.spot_verifications
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Authenticated users can update own verification"
  ON public.spot_verifications
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Narrowly scoped aggregate RPC for SpotVerificationBar.jsx (zero user_id exposure).
-- Checks that target restaurant exists and is approved (or caller is owner/admin)
-- before returning aggregate counts.
CREATE OR REPLACE FUNCTION public.get_spot_verification_summary(target_restaurant_id text)
RETURNS TABLE (
  total_count bigint,
  latest_verified_at timestamptz,
  user_verified boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    COUNT(*)::bigint AS total_count,
    MAX(sv.verified_at) AS latest_verified_at,
    COALESCE(BOOL_OR(sv.user_id = auth.uid()), false) AS user_verified
  FROM public.spot_verifications sv
  WHERE sv.restaurant_id = target_restaurant_id
    AND EXISTS (
      SELECT 1
      FROM public.restaurants r
      WHERE r.id::text = target_restaurant_id
        AND (
          r.is_approved = true
          OR r.user_id = auth.uid()
          OR public.is_admin()
        )
    );
$$;

REVOKE ALL ON FUNCTION public.get_spot_verification_summary(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_spot_verification_summary(text) TO anon, authenticated;

-- ============================================================================
-- COMPLETE ROLLBACK PLAN (03) — BLOCKED UNTIL PRE-MIGRATION CAPTURE EXISTS
-- IMPORTANT: Never grant blanket anon writes on spot_reports or reviews.
-- ============================================================================
-- Executable cleanup of Phase 1.9 additions:
--   DROP FUNCTION IF EXISTS public.get_spot_verification_summary(text);
--   DROP POLICY IF EXISTS "Users can view own spot verifications or admin" ON public.spot_verifications;
--   DROP POLICY IF EXISTS "Authenticated users can insert own verification" ON public.spot_verifications;
--   DROP POLICY IF EXISTS "Authenticated users can update own verification" ON public.spot_verifications;
--   REVOKE ALL ON public.spot_verifications FROM PUBLIC, anon, authenticated;
--
--   DROP POLICY IF EXISTS "Reporters and admins can view spot reports" ON public.spot_reports;
--   DROP POLICY IF EXISTS "Authenticated users can submit reports" ON public.spot_reports;
--   DROP POLICY IF EXISTS "Only admins can update spot reports" ON public.spot_reports;
--   DROP POLICY IF EXISTS "Only admins can delete spot reports" ON public.spot_reports;
--   REVOKE ALL ON public.spot_reports FROM PUBLIC, anon, authenticated;
--
--   DROP POLICY IF EXISTS "Public can read reviews" ON public.reviews;
--   DROP POLICY IF EXISTS "Authenticated users can post own reviews" ON public.reviews;
--   DROP POLICY IF EXISTS "Users can delete own reviews or admin" ON public.reviews;
--   REVOKE ALL ON public.reviews FROM PUBLIC, anon, authenticated;
--
-- Capture-dependent restoration (replace from pre-migration relacl, attacl,
-- role_table_grants, and pg_policies captures):
--   -- 1. spot_reports: Restore exact pre-migration relacl, attacl, role_table_grants,
--   --    and captured policies (e.g. "Admins can delete reports",
--   --    "Admins can update reports", "Users can view own reports or admins view all").
--   -- 2. reviews: Restore exact pre-migration relacl, attacl, anon SELECT and
--   --    authenticated grants, and captured policies (e.g. "Public can read reviews",
--   --    "Authenticated users can post reviews", "Admins can delete any review").
--   -- 3. spot_verifications: Restore exact pre-migration relacl, attacl,
--   --    SELECT/INSERT/UPDATE grants, and captured policies.
