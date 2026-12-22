-- ============================================================================
-- DRAFT MIGRATION 02 (PHASE 1.9): Restaurant Submission Integrity,
--   Admin Authorization & Founder Bulk Insert (1B + 1C)
-- STATUS: PROPOSAL ONLY — DO NOT AUTO-EXECUTE
-- ============================================================================
-- PRE-MIGRATION CAPTURE REQUIRED (ROLLBACK BLOCKED UNTIL CAPTURED):
--   SELECT p.proname, pg_get_userbyid(p.proowner) AS owner, p.prosecdef,
--          p.proconfig, pg_get_functiondef(p.oid)
--     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--     WHERE n.nspname = 'public' AND p.proname = 'set_default_contributor_id';
--   SELECT trigger_name, action_timing, event_manipulation, action_statement
--     FROM information_schema.triggers
--     WHERE trigger_schema = 'public' AND event_object_table = 'restaurants';
--   SELECT policyname, cmd, roles, qual, with_check FROM pg_policies
--     WHERE schemaname = 'public' AND tablename = 'restaurants';
--   SELECT column_name, column_default, is_nullable FROM information_schema.columns
--     WHERE table_schema = 'public' AND table_name = 'restaurants'
--       AND column_name IN ('rating', 'review_count', 'is_approved');
--   SELECT relname, relacl FROM pg_class c
--     JOIN pg_namespace n ON n.oid = c.relnamespace
--     WHERE n.nspname = 'public' AND c.relname = 'restaurants';
--   SELECT attname, attacl FROM pg_attribute a
--     JOIN pg_class c ON c.oid = a.attrelid
--     JOIN pg_namespace n ON n.oid = c.relnamespace
--     WHERE n.nspname = 'public' AND c.relname = 'restaurants' AND a.attnum > 0;
--
-- BEFORE RUNNING IN STAGING/PRODUCTION:
--   Replace '<FOUNDER_USER_UUID>' with the verified founder auth.users UUID.
-- ============================================================================

-- 1. Correct false default rating & review_count at database level:
--    New restaurants must NOT receive a fabricated 5.0 star rating or artificial
--    first review (review_count = 1). Use NULL rating and 0 review_count until
--    real community reviews are posted.
ALTER TABLE public.restaurants
  ALTER COLUMN rating DROP DEFAULT,
  ALTER COLUMN rating SET DEFAULT NULL,
  ALTER COLUMN review_count SET DEFAULT 0;

-- 2. Harden set_default_contributor_id() as SECURITY INVOKER with 3 distinct paths:
--    Path A: Verified Supabase SQL Editor (Founder bulk insert)
--    Path B: Service-role PostgREST (requires explicit user_id; never founder fallback)
--    Path C: Authenticated PostgREST (forces auth.uid(); non-admins forced unapproved)
CREATE OR REPLACE FUNCTION public.set_default_contributor_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_founder_id CONSTANT uuid := 'e753d79a-fd93-4620-9440-f38970e54494'::uuid;
BEGIN
  -- PATH A: Verified Supabase SQL Editor Founder Bulk Insert
  IF current_user IN ('postgres', 'supabase_admin')
     AND session_user IN ('postgres', 'supabase_admin')
     AND auth.uid() IS NULL THEN

    IF NEW.user_id IS NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_founder_id) THEN
        RAISE EXCEPTION 'Configured founder UUID does not exist in public.profiles';
      END IF;
      NEW.user_id := v_founder_id;
    END IF;

    NEW.is_approved := COALESCE(NEW.is_approved, false);
    NEW.review_count := COALESCE(NEW.review_count, 0);
    RETURN NEW;
  END IF;

  -- PATH B: Service-role PostgREST (explicit user_id required, never founder fallback)
  IF current_user = 'service_role' AND auth.uid() IS NULL THEN
    IF NEW.user_id IS NULL THEN
      RAISE EXCEPTION 'Service-role restaurant inserts must explicitly specify user_id';
    END IF;
    NEW.is_approved := COALESCE(NEW.is_approved, false);
    NEW.review_count := COALESCE(NEW.review_count, 0);
    RETURN NEW;
  END IF;

  -- PATH C: Authenticated PostgREST (normal app users & admins)
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required to submit a restaurant';
  END IF;

  NEW.user_id := auth.uid();

  IF NOT public.is_admin() THEN
    NEW.is_approved := false;
    NEW.rating := NULL;
    NEW.review_count := 0;
  ELSE
    NEW.is_approved := COALESCE(NEW.is_approved, false);
    NEW.review_count := COALESCE(NEW.review_count, 0);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_set_default_contributor_id ON public.restaurants;
DROP TRIGGER IF EXISTS set_default_contributor_id_trigger ON public.restaurants;

CREATE TRIGGER trg_set_default_contributor_id
  BEFORE INSERT ON public.restaurants
  FOR EACH ROW
  EXECUTE FUNCTION public.set_default_contributor_id();

-- 3. Reconcile ALL known policies on public.restaurants (including legacy SELECT policies)
--    Verify via pg_policies capture that NO additional live policies remain.
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;

-- INSERT policies
DROP POLICY IF EXISTS "Anyone can submit new restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Authenticated users can insert restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Allow insert restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Authenticated users can submit pending restaurants" ON public.restaurants;

CREATE POLICY "Authenticated users can submit pending restaurants"
  ON public.restaurants
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (is_approved = false OR public.is_admin())
  );

-- SELECT policies (explicitly drop "Admins can view all restaurants" &
-- "Users can view own submitted restaurants" alongside public policies)
DROP POLICY IF EXISTS "Public can view approved restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Allow read restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Admins can view all restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Users can view own submitted restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Public views approved; users view own; admins view all" ON public.restaurants;

CREATE POLICY "Public views approved; users view own; admins view all"
  ON public.restaurants
  FOR SELECT
  TO public
  USING (
    is_approved = true
    OR auth.uid() = user_id
    OR public.is_admin()
  );

-- UPDATE & DELETE policies
DROP POLICY IF EXISTS "Allow update restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Admins can update restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Only admins can update restaurants" ON public.restaurants;

CREATE POLICY "Only admins can update restaurants"
  ON public.restaurants
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Allow delete restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Admins can delete restaurants" ON public.restaurants;
DROP POLICY IF EXISTS "Only admins can delete restaurants" ON public.restaurants;

CREATE POLICY "Only admins can delete restaurants"
  ON public.restaurants
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- ============================================================================
-- COMPLETE ROLLBACK PLAN (02) — BLOCKED UNTIL PRE-MIGRATION CAPTURE EXISTS
-- ============================================================================
-- Executable cleanup of new objects (run only alongside captured restoration):
--   DROP POLICY IF EXISTS "Authenticated users can submit pending restaurants" ON public.restaurants;
--   DROP POLICY IF EXISTS "Public views approved; users view own; admins view all" ON public.restaurants;
--   DROP POLICY IF EXISTS "Only admins can update restaurants" ON public.restaurants;
--   DROP POLICY IF EXISTS "Only admins can delete restaurants" ON public.restaurants;
--   DROP TRIGGER IF EXISTS trg_set_default_contributor_id ON public.restaurants;
--
-- Capture-dependent restoration:
--   -- 1. Restore exact original column defaults on rating & review_count from
--   --    information_schema.columns capture, e.g.:
--   --    ALTER TABLE public.restaurants
--   --      ALTER COLUMN rating SET DEFAULT <captured_rating_default>,
--   --      ALTER COLUMN review_count SET DEFAULT <captured_review_count_default>;
--   -- 2. Recreate exact pre-migration policies from pg_policies capture.
--   -- 3. Recreate original set_default_contributor_id() (including prosecdef & proconfig)
--   --    and original trigger from pg_get_functiondef() & information_schema.triggers captures.
--   -- 4. Restore exact pre-migration relacl & attacl on public.restaurants from capture.
