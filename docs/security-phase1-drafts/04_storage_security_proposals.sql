-- ============================================================================
-- DRAFT MIGRATION 04 (PHASE 1.9): Storage Security & Privacy Proposals (1E)
-- STATUS: DRAFT REVISION ONLY — DO NOT AUTO-EXECUTE
-- ============================================================================
-- LIVE BASELINE CAPTURED (USED IN THIS REVISION):
--   1. Buckets:
--      - contributor-qr : public=true,  2097152 (2 MB), image/jpeg, image/png, image/webp
--      - review-photos  : public=true,  3145728 (3 MB), image/jpeg, image/png, image/webp
--      - halal-proofs   : not yet found
--      - avatars        : not yet found
--   2. Active PERMISSIVE policies on storage.objects:
--      - contributor-qr : "Public can view contributor QR",
--                         "Users can upload own contributor QR",
--                         "Users can delete own contributor QR",
--                         "Users can update own contributor QR"
--      - review-photos  : "Public can view review photos",
--                         "Authenticated users can upload review photos",
--                         "Users can delete own review photos"
--   3. Object inventory:
--      - contributor-qr : 4 objects, first folder = single UID.
--   4. RLS & GRANT on storage.objects:
--      - relrowsecurity = true, relforcerowsecurity = false
--      - anon & authenticated hold SELECT, INSERT, UPDATE, DELETE GRANTs;
--        service_role holds CRUD + extra privileges.
--      - Note: Table-level GRANTs on storage.objects are standard in Supabase
--        and are NOT a vulnerability by themselves when relrowsecurity = true
--        and policies are strictly scoped by bucket_id and UID/admin.
--
-- PRE-MIGRATION CAPTURE STILL REQUIRED FOR CAPTURE-DEPENDENT ROLLBACK:
--   SELECT policyname, cmd, roles, qual, with_check
--     FROM pg_policies
--     WHERE schemaname = 'storage' AND tablename = 'objects'
--     ORDER BY cmd, policyname;
-- ============================================================================
-- TRANSITION, AVATAR & LEGACY `submissions/` PLAN (PHASE 2):
--   1. contributor-qr (PRIVATE: public=false, 2 MB):
--      - Existing 4 UID-prefixed objects remain untouched.
--      - Phase 2: Issue short-lived signed URLs via Edge Function ONLY after
--        verifying tip_public = true AND role IN ('contributor', 'admin').
--   2. avatars (PUBLIC: public=true, 2 MB):
--      - Public read for avatars; INSERT/UPDATE/DELETE restricted to UID folder
--        (or admin for DELETE).
--      - Phase 2: Update MyActivityModal.jsx to upload avatars to 'avatars'
--        instead of 'contributor-qr'. During transition, migrate any existing
--        avatar-* objects from contributor-qr to avatars/<uid>/... (updating
--        profiles.avatar_url) or serve via signed URL so old avatars stay valid.
--   3. halal-proofs (PRIVATE: public=false, 5 MB):
--      - Phase 2: Update uploadProofImage() to `${userId}/${fileName}`.
--      - Legacy `submissions/` objects (if present) are preserved in place,
--        NEVER made public, and NOT moved/deleted in this migration.
--        Phase 2 migration maps `submissions/<file>` via `restaurants.certificate_url`
--        to `restaurants.user_id` (only admin/service_role reads unmigrated items).
--      - Signed URLs in Phase 2 must accept `restaurant_id` and sign ONLY the
--        exact `certificate_url` path verified in `public.restaurants`.
--   4. review-photos (PUBLIC: public=true, 3 MB):
--      - Remains public read; INSERT/DELETE restricted to UID folder / admin.
-- ============================================================================

-- 1. Configure all 4 buckets explicitly
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'halal-proofs',
  'halal-proofs',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = true,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'contributor-qr') THEN
    RAISE EXCEPTION 'Pre-UPDATE check failed: required bucket contributor-qr not found';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'review-photos') THEN
    RAISE EXCEPTION 'Pre-UPDATE check failed: required bucket review-photos not found';
  END IF;

  UPDATE storage.buckets
  SET
    public = false,
    file_size_limit = 2097152,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
  WHERE id = 'contributor-qr';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bucket UPDATE failed: contributor-qr updated 0 rows';
  END IF;

  UPDATE storage.buckets
  SET
    public = true,
    file_size_limit = 3145728,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
  WHERE id = 'review-photos';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bucket UPDATE failed: review-photos updated 0 rows';
  END IF;
END
$$;

-- 2. Drop ALL known legacy policies using their EXACT captured names
DROP POLICY IF EXISTS "Public can view contributor QR" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload own contributor QR" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own contributor QR" ON storage.objects;
DROP POLICY IF EXISTS "Users can update own contributor QR" ON storage.objects;

DROP POLICY IF EXISTS "Public can view review photos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload review photos" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own review photos" ON storage.objects;

-- Drop new/target policy names for idempotency
DROP POLICY IF EXISTS "Admins and owners can view halal proofs" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload own halal proofs" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own halal proofs or admin" ON storage.objects;

DROP POLICY IF EXISTS "Users can view own contributor qr or admin" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload own contributor qr" ON storage.objects;
DROP POLICY IF EXISTS "Users can update own contributor qr" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own contributor qr" ON storage.objects;

DROP POLICY IF EXISTS "Public can view review photos (scoped)" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload own review photos (scoped)" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own review photos or admin (scoped)" ON storage.objects;

DROP POLICY IF EXISTS "Public can view avatars (scoped)" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload own avatars (scoped)" ON storage.objects;
DROP POLICY IF EXISTS "Users can update own avatars (scoped)" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own avatars or admin (scoped)" ON storage.objects;

-- 3. Create strictly bucket_id-scoped policies for all 4 buckets

-- 3A. contributor-qr (PRIVATE: owner UID folder + admin only; NO public policy)
CREATE POLICY "Users can view own contributor qr or admin"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'contributor-qr'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

CREATE POLICY "Authenticated users can upload own contributor qr"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'contributor-qr'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users can update own contributor qr"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'contributor-qr'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'contributor-qr'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users can delete own contributor qr"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'contributor-qr'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

-- 3B. halal-proofs (PRIVATE: owner UID folder + admin only; NO public policy)
CREATE POLICY "Admins and owners can view halal proofs"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'halal-proofs'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

CREATE POLICY "Authenticated users can upload own halal proofs"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'halal-proofs'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users can delete own halal proofs or admin"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'halal-proofs'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

-- 3C. review-photos (PUBLIC read; UID-scoped INSERT/DELETE)
CREATE POLICY "Public can view review photos (scoped)"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'review-photos');

CREATE POLICY "Authenticated users can upload own review photos (scoped)"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'review-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users can delete own review photos or admin (scoped)"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'review-photos'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

-- 3D. avatars (PUBLIC read; UID-scoped INSERT/UPDATE/DELETE)
CREATE POLICY "Public can view avatars (scoped)"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'avatars');

CREATE POLICY "Authenticated users can upload own avatars (scoped)"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users can update own avatars (scoped)"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Users can delete own avatars or admin (scoped)"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

-- 4. Post-Migration Validation Assertions (fail transaction if any check fails)
--    NOTE ON POLICY EXPRESSION VALIDATION & LIMITATIONS:
--      1. Substring matching (LIKE '%bucket_id%') is NOT used because expressions
--         such as `bucket_id = 'contributor-qr' AND uid_cond OR true` would pass.
--      2. Instead, 4C normalizes whitespace/casing/(auth.uid())::text/public.is_admin()
--         on pg_policies.qual and pg_policies.with_check and requires WHOLE-EXPRESSION
--         equality against canonical PostgreSQL pg_get_expr() forms, alongside
--         exact total count = 14 (zero foreign policies).
--      3. LIMITATION: pg_policies.qual/with_check is decompiled SQL text, not a
--         formal AST; formatting can vary across PostgreSQL versions. Therefore,
--         this static guard does NOT replace behavioral RLS verification in staging
--         (running SET LOCAL ROLE + request.jwt.claims queries for anon, owner,
--         other-user, and admin inside a rolled-back staging transaction).
DO $$
DECLARE
  v_is_admin_ok boolean;
  v_bad_buckets text[];
  v_legacy_left text[];
  v_total_policies integer;
  v_foreign_policies text[];
  v_mismatched_policies text[];
  v_expected_mime CONSTANT text[] := ARRAY['image/jpeg', 'image/png', 'image/webp'];
BEGIN
  -- 4.0 Verify dependency public.is_admin() matches Migration 01:
  --     - Exactly 1 function named public.is_admin (no ambiguous overloads)
  --     - Language = 'sql' (pg_language.lanname = 'sql')
  --     - 0 arguments (pronargs = 0 AND proargtypes = ''::oidvector), RETURNS boolean
  --     - STABLE, SECURITY DEFINER, privileged owner, search_path = public, pg_temp
  --     - Explicit proacl: PUBLIC (OID 0) has NO EXECUTE; authenticated & anon hold EXECUTE
  --     - MANUAL VERIFICATION REQUIRED FOR BODY EQUIVALENCE:
  --       Normalized prosrc comparison below is a lightweight tamper guard only,
  --       NOT formal proof of definition equivalence. Before/during staging review,
  --       manually compare pg_get_functiondef(oid) against Migration 01's definition.
  SELECT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_language l ON l.oid = p.prolang
    WHERE n.nspname = 'public'
      AND p.proname = 'is_admin'
      AND (
        SELECT COUNT(*)
        FROM pg_proc p2
        JOIN pg_namespace n2 ON n2.oid = p2.pronamespace
        WHERE n2.nspname = 'public'
          AND p2.proname = 'is_admin'
      ) = 1
      AND l.lanname = 'sql'
      AND p.pronargs = 0
      AND p.proargtypes = ''::oidvector
      AND format_type(p.prorettype, NULL) = 'boolean'
      AND p.provolatile = 's'
      AND p.prosecdef = true
      AND pg_get_userbyid(p.proowner) IN ('postgres', 'supabase_admin')
      AND EXISTS (
        SELECT 1
        FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) AS cfg
        WHERE regexp_replace(lower(cfg), '\s+', '', 'g') = 'search_path=public,pg_temp'
      )
      -- Inspect p.proacl directly via aclexplode():
      --   - proacl must be non-null (NULL implies default PUBLIC EXECUTE)
      --   - grantee = 0 (PUBLIC) must NOT hold EXECUTE
      --   - authenticated and anon must hold EXECUTE (matching Migration 01)
      AND p.proacl IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM aclexplode(p.proacl) AS a
        WHERE a.grantee = 0
          AND a.privilege_type = 'EXECUTE'
      )
      AND EXISTS (
        SELECT 1
        FROM aclexplode(p.proacl) AS a
        JOIN pg_roles r ON r.oid = a.grantee
        WHERE r.rolname = 'authenticated'
          AND a.privilege_type = 'EXECUTE'
      )
      AND EXISTS (
        SELECT 1
        FROM aclexplode(p.proacl) AS a
        JOIN pg_roles r ON r.oid = a.grantee
        WHERE r.rolname = 'anon'
          AND a.privilege_type = 'EXECUTE'
      )
      -- Lightweight prosrc tamper guard (not formal proof; manual pg_get_functiondef check required)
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
    RAISE EXCEPTION 'Dependency validation failed: public.is_admin() failed language, overload, ACL, attribute, or tamper-guard checks';
  END IF;

  -- 4A. Assert all 4 required buckets exist with exact public, size limit & MIME types
  SELECT ARRAY(
    SELECT req.id
    FROM (VALUES
      ('contributor-qr', false, 2097152::bigint),
      ('halal-proofs',   false, 5242880::bigint),
      ('review-photos',  true,  3145728::bigint),
      ('avatars',        true,  2097152::bigint)
    ) AS req(id, expected_public, expected_limit)
    LEFT JOIN storage.buckets b ON b.id = req.id
    WHERE b.id IS NULL
       OR b.public IS DISTINCT FROM req.expected_public
       OR b.file_size_limit IS DISTINCT FROM req.expected_limit
       OR b.allowed_mime_types IS NULL
       OR NOT (
         b.allowed_mime_types @> v_expected_mime
         AND b.allowed_mime_types <@ v_expected_mime
         AND array_length(b.allowed_mime_types, 1) = array_length(v_expected_mime, 1)
       )
  ) INTO v_bad_buckets;

  IF COALESCE(array_length(v_bad_buckets, 1), 0) > 0 THEN
    RAISE EXCEPTION 'Storage validation failed: missing or misconfigured buckets (public/size/MIME): %', v_bad_buckets;
  END IF;

  -- 4B. Assert all 7 known legacy policy names are completely removed
  SELECT ARRAY(
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = ANY (ARRAY[
        'Public can view contributor QR',
        'Users can upload own contributor QR',
        'Users can delete own contributor QR',
        'Users can update own contributor QR',
        'Public can view review photos',
        'Authenticated users can upload review photos',
        'Users can delete own review photos'
      ])
  ) INTO v_legacy_left;

  IF COALESCE(array_length(v_legacy_left, 1), 0) > 0 THEN
    RAISE EXCEPTION 'Storage validation failed: legacy policies still exist: %', v_legacy_left;
  END IF;

  -- 4C. Strict 14-policy validation: exact count, zero foreign policies, and
  --     exact cmd/roles/nullability/normalized expression structure per policy
  SELECT COUNT(*)
    INTO v_total_policies
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects';

  SELECT ARRAY(
    SELECT p.policyname
    FROM pg_policies p
    WHERE p.schemaname = 'storage'
      AND p.tablename = 'objects'
      AND p.policyname NOT IN (
        'Users can view own contributor qr or admin',
        'Authenticated users can upload own contributor qr',
        'Users can update own contributor qr',
        'Users can delete own contributor qr',
        'Admins and owners can view halal proofs',
        'Authenticated users can upload own halal proofs',
        'Users can delete own halal proofs or admin',
        'Public can view review photos (scoped)',
        'Authenticated users can upload own review photos (scoped)',
        'Users can delete own review photos or admin (scoped)',
        'Public can view avatars (scoped)',
        'Authenticated users can upload own avatars (scoped)',
        'Users can update own avatars (scoped)',
        'Users can delete own avatars or admin (scoped)'
      )
  ) INTO v_foreign_policies;

  IF v_total_policies <> 14 OR COALESCE(array_length(v_foreign_policies, 1), 0) > 0 THEN
    RAISE EXCEPTION 'Storage validation failed: expected exactly 14 policies on storage.objects (found %), foreign policies: %',
      v_total_policies, v_foreign_policies;
  END IF;

  WITH normalized AS (
    SELECT
      p.policyname,
      p.permissive,
      p.cmd,
      p.roles,
      (p.qual IS NOT NULL) AS has_qual,
      (p.with_check IS NOT NULL) AS has_with_check,
      replace(
        replace(
          regexp_replace(lower(trim(COALESCE(p.qual, ''))), '\s+', ' ', 'g'),
          '(auth.uid())::text',
          'auth.uid()::text'
        ),
        'public.is_admin()',
        'is_admin()'
      ) AS n_qual,
      replace(
        replace(
          regexp_replace(lower(trim(COALESCE(p.with_check, ''))), '\s+', ' ', 'g'),
          '(auth.uid())::text',
          'auth.uid()::text'
        ),
        'public.is_admin()',
        'is_admin()'
      ) AS n_with_check
    FROM pg_policies p
    WHERE p.schemaname = 'storage'
      AND p.tablename = 'objects'
  )
  SELECT ARRAY(
    SELECT spec.policyname
    FROM (VALUES
      ('Users can view own contributor qr or admin',               'SELECT', ARRAY['authenticated']::name[], 'contributor-qr', 'uid_or_admin',  true,  false),
      ('Authenticated users can upload own contributor qr',        'INSERT', ARRAY['authenticated']::name[], 'contributor-qr', 'uid_only',      false, true),
      ('Users can update own contributor qr',                      'UPDATE', ARRAY['authenticated']::name[], 'contributor-qr', 'uid_only',      true,  true),
      ('Users can delete own contributor qr',                      'DELETE', ARRAY['authenticated']::name[], 'contributor-qr', 'uid_or_admin',  true,  false),
      ('Admins and owners can view halal proofs',                  'SELECT', ARRAY['authenticated']::name[], 'halal-proofs',   'uid_or_admin',  true,  false),
      ('Authenticated users can upload own halal proofs',          'INSERT', ARRAY['authenticated']::name[], 'halal-proofs',   'uid_only',      false, true),
      ('Users can delete own halal proofs or admin',               'DELETE', ARRAY['authenticated']::name[], 'halal-proofs',   'uid_or_admin',  true,  false),
      ('Public can view review photos (scoped)',                   'SELECT', ARRAY['public']::name[],        'review-photos',  'public_select', true,  false),
      ('Authenticated users can upload own review photos (scoped)','INSERT', ARRAY['authenticated']::name[], 'review-photos',  'uid_only',      false, true),
      ('Users can delete own review photos or admin (scoped)',     'DELETE', ARRAY['authenticated']::name[], 'review-photos',  'uid_or_admin',  true,  false),
      ('Public can view avatars (scoped)',                         'SELECT', ARRAY['public']::name[],        'avatars',        'public_select', true,  false),
      ('Authenticated users can upload own avatars (scoped)',      'INSERT', ARRAY['authenticated']::name[], 'avatars',        'uid_only',      false, true),
      ('Users can update own avatars (scoped)',                    'UPDATE', ARRAY['authenticated']::name[], 'avatars',        'uid_only',      true,  true),
      ('Users can delete own avatars or admin (scoped)',           'DELETE', ARRAY['authenticated']::name[], 'avatars',        'uid_or_admin',  true,  false)
    ) AS spec(policyname, expected_cmd, expected_roles, expected_bucket, expr_kind, expect_qual, expect_with_check)
    LEFT JOIN normalized n
      ON n.policyname = spec.policyname
    WHERE n.policyname IS NULL
       OR n.permissive IS DISTINCT FROM 'PERMISSIVE'
       OR n.cmd IS DISTINCT FROM spec.expected_cmd
       OR NOT (
         n.roles @> spec.expected_roles
         AND n.roles <@ spec.expected_roles
         AND array_length(n.roles, 1) = array_length(spec.expected_roles, 1)
       )
       OR n.has_qual IS DISTINCT FROM spec.expect_qual
       OR n.has_with_check IS DISTINCT FROM spec.expect_with_check
       OR (
         spec.expect_qual AND (
           (spec.expr_kind = 'public_select' AND n.n_qual NOT IN (
             '(bucket_id = ''' || spec.expected_bucket || '''::text)',
             'bucket_id = ''' || spec.expected_bucket || '''::text'
           ))
           OR (spec.expr_kind = 'uid_only' AND n.n_qual NOT IN (
             '((bucket_id = ''' || spec.expected_bucket || '''::text) and ((storage.foldername(name))[1] = auth.uid()::text))',
             '(bucket_id = ''' || spec.expected_bucket || '''::text) and ((storage.foldername(name))[1] = auth.uid()::text)'
           ))
           OR (spec.expr_kind = 'uid_or_admin' AND n.n_qual NOT IN (
             '((bucket_id = ''' || spec.expected_bucket || '''::text) and (((storage.foldername(name))[1] = auth.uid()::text) or is_admin()))',
             '(bucket_id = ''' || spec.expected_bucket || '''::text) and (((storage.foldername(name))[1] = auth.uid()::text) or is_admin())'
           ))
         )
       )
       OR (
         spec.expect_with_check AND (
           n.n_with_check NOT IN (
             '((bucket_id = ''' || spec.expected_bucket || '''::text) and ((storage.foldername(name))[1] = auth.uid()::text))',
             '(bucket_id = ''' || spec.expected_bucket || '''::text) and ((storage.foldername(name))[1] = auth.uid()::text)'
           )
         )
       )
  ) INTO v_mismatched_policies;

  IF COALESCE(array_length(v_mismatched_policies, 1), 0) > 0 THEN
    RAISE EXCEPTION 'Storage validation failed: policy definitions do not match expected cmd/roles/expressions: %', v_mismatched_policies;
  END IF;
END
$$;

-- ============================================================================
-- ROLLBACK PLAN (04) — CAPTURE-DEPENDENT (DO NOT DELETE BUCKETS OR OBJECTS)
-- ============================================================================
-- NOTE: Marked CAPTURE-DEPENDENT because exact qual/with_check expressions of
-- the 7 existing baseline policies must be captured via pg_policies before run.
-- NEVER delete buckets or objects that may contain user files during rollback.
-- If halal-proofs or avatars did not exist pre-migration, do NOT drop those
-- buckets automatically on rollback; only remove their policies.
--
-- 1. Executable cleanup of Phase 1.9 policies:
--   DROP POLICY IF EXISTS "Users can view own contributor qr or admin" ON storage.objects;
--   DROP POLICY IF EXISTS "Authenticated users can upload own contributor qr" ON storage.objects;
--   DROP POLICY IF EXISTS "Users can update own contributor qr" ON storage.objects;
--   DROP POLICY IF EXISTS "Users can delete own contributor qr" ON storage.objects;
--   DROP POLICY IF EXISTS "Admins and owners can view halal proofs" ON storage.objects;
--   DROP POLICY IF EXISTS "Authenticated users can upload own halal proofs" ON storage.objects;
--   DROP POLICY IF EXISTS "Users can delete own halal proofs or admin" ON storage.objects;
--   DROP POLICY IF EXISTS "Public can view review photos (scoped)" ON storage.objects;
--   DROP POLICY IF EXISTS "Authenticated users can upload own review photos (scoped)" ON storage.objects;
--   DROP POLICY IF EXISTS "Users can delete own review photos or admin (scoped)" ON storage.objects;
--   DROP POLICY IF EXISTS "Public can view avatars (scoped)" ON storage.objects;
--   DROP POLICY IF EXISTS "Authenticated users can upload own avatars (scoped)" ON storage.objects;
--   DROP POLICY IF EXISTS "Users can update own avatars (scoped)" ON storage.objects;
--   DROP POLICY IF EXISTS "Users can delete own avatars or admin (scoped)" ON storage.objects;
--
-- 2. Restore known baseline attributes for pre-existing buckets:
--   UPDATE storage.buckets
--     SET public = true, file_size_limit = 2097152,
--         allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
--     WHERE id = 'contributor-qr';
--   UPDATE storage.buckets
--     SET public = true, file_size_limit = 3145728,
--         allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
--     WHERE id = 'review-photos';
--
-- 3. Capture-dependent policy restoration (paste exact qual/with_check from
--    pre-migration pg_policies capture for the 7 baseline policies):
--   -- Recreate: "Public can view contributor QR", "Users can upload own contributor QR",
--   -- "Users can delete own contributor QR", "Users can update own contributor QR",
--   -- "Public can view review photos", "Authenticated users can upload review photos",
--   -- "Users can delete own review photos".
