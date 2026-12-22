# Halal Finder — Phase 1 Database Security Migration Plan (PHASE 1.9)

> **Status:** DRAFT PROPOSAL — NOT EXECUTED  
> **Rule:** Execute in order `01` → `02` → `03` → `04` → `05` in **staging first**, ONLY after completing all pre-migration SQL captures and replacing `<FOUNDER_USER_UUID>` in Migration `02`.

---

## 1. Execution Context Distinction (4 Paths)

| Execution Context | `current_user` | `session_user` | `auth.uid()` | RLS | Restaurant `INSERT` (`02`) |
| --- | --- | --- | --- | --- | --- |
| **SQL Editor (Founder)** | `postgres` / `supabase_admin` | `postgres` / `supabase_admin` | `NULL` | Bypassed | **Path A:** Auto-assigns `<FOUNDER_USER_UUID>` if `user_id IS NULL`; preserves explicit `is_approved` (`true`/`false`, default `false`). |
| **Service-Role PostgREST** | `service_role` | `authenticator` | `NULL` | Bypassed | **Path B:** Rejects `user_id IS NULL` (backend must pass explicit `user_id`); never auto-attributes to founder. |
| **Authenticated PostgREST** | `authenticated` | `authenticator` | JWT UUID | Enforced | **Path C:** Forces `user_id := auth.uid()`; non-admins forced to `is_approved = false`, `rating = NULL`, `review_count = 0`. |
| **Anonymous PostgREST** | `anon` | `authenticator` | `NULL` | Enforced | **Rejected:** RLS & trigger raise authentication error. |

---

## 2. Dependency & Execution Order

| Order | Draft File | Depends On | Key Changes |
| --- | --- | --- | --- |
| **1** | `01_profiles_and_contributor_security.sql` | Pre-migration `relacl`, `attacl`, `pg_policies`, `auth.users` triggers & `handle_new_user()` capture | `is_admin()`, `protect_profile_role()` (`SECURITY INVOKER`), table-level + complete column-level `REVOKE SELECT/UPDATE` across `PUBLIC, anon, authenticated` (incl. optional `saved_spot_ids`), re-grants only approved public `SELECT` & owner `UPDATE` columns, `has_column_privilege()` verification query. |
| **2** | `02_restaurants_submission_and_founder_bulk_insert.sql` | `01` (`public.is_admin()`), `<FOUNDER_USER_UUID>` | Sets `rating DEFAULT NULL` & `review_count DEFAULT 0`, `set_default_contributor_id()` (3 paths), drops all legacy policies (incl. `"Admins can view all restaurants"` & `"Users can view own submitted restaurants"`). |
| **3** | `03_spot_reports_and_reviews_rls.sql` | `01` (`public.is_admin()`), `spot_verifications.restaurant_id` type capture | Reconciles all legacy policies (`Admins can delete reports`, `Admins can update reports`, `Users can view own reports or admins view all`, `Authenticated users can post reviews`, `Admins can delete any review`); locks `spot_verifications` `SELECT` to own rows/admin + adds `get_spot_verification_summary()` checking approved restaurant existence. |
| **4** | `04_storage_security_proposals.sql` | `01` (`public.is_admin()`), live `pg_policies` qual/with_check capture on `storage.objects` | Sets `contributor-qr` **private** (2 MB), creates **private** `halal-proofs` (5 MB), preserves `review-photos` **public** (3 MB), creates **public** `avatars` (2 MB), drops the 7 exact legacy policies, creates strictly `bucket_id`-scoped policies + post-migration validation assertions. |
| **5** | `05_rpc_and_security_definer_hardening.sql` | `01`, `02` | Adds `tip_public DEFAULT false` + `GRANT UPDATE (tip_public)`, enforces NULL-safe `IS DISTINCT FROM` role eligibility for `tip_public`, adds `get_my_profile_private()` & `get_contributor_tip_info(uuid)`, hardens `get_top_contributors(integer)` & `sync_contributor_status()`. |

---

## 3. Column-Level vs. Table-Level Privileges & Effective Verification

- **Why table-level `REVOKE` alone is insufficient:** In PostgreSQL, table-level privileges (`pg_class.relacl`) and column-level privileges (`pg_attribute.attacl`) are tracked separately. Running `REVOKE SELECT ON public.profiles FROM ...` does **not** remove pre-existing column-level `SELECT (tip_qr_url)` or `UPDATE (role)` grants in `attacl`.
- **Migration 01 approach:** Explicitly revokes both table-level `SELECT, UPDATE` and column-level `SELECT, UPDATE` across `PUBLIC`, `anon`, and `authenticated` for every column in `public.profiles` (including payment columns, `role`, `approved_spots_count`, and any optional `saved_spot_ids`), then re-grants only:
  - `SELECT (id, full_name, avatar_url, role, approved_spots_count)` to `anon, authenticated`
  - `UPDATE (full_name, avatar_url, tip_methods, tip_qr_url, tip_method_label, tip_link, tip_message)` (plus `saved_spot_ids` if present) to `authenticated`
- **Effective privilege verification:** Inspect **both** `pg_attribute.attacl` and `has_column_privilege('anon' | 'authenticated', 'public.profiles', attname, 'SELECT' | 'UPDATE')` — never rely on `pg_class.relacl` alone.

---

## 4. Verification RPC Type, Policy Reconciliation & Storage Design

- **`spot_verifications.restaurant_id` type requirement:** Migration 03 assumes `text` (matching app static + DB IDs). Before running in staging/production, verify `information_schema.columns` for `public.spot_verifications.restaurant_id`; if it is `uuid` or `bigint`, update `get_spot_verification_summary(...)` parameter type to match identically. The RPC also checks that the target restaurant exists and `is_approved = true` (or caller is owner/admin) before returning counts, and exposes zero individual `user_id` values.
- **Remaining policy reconciliation (Migration 03):** Explicitly drops `"Admins can delete reports"`, `"Admins can update reports"`, `"Users can view own reports or admins view all"` on `spot_reports`, and `"Authenticated users can post reviews"`, `"Admins can delete any review"` on `reviews`, replacing them with unified, hardened policies. No `DELETE` grant is added to `spot_verifications`.
- **Storage baseline & Migration 04 reconciliation:**
  - Live baseline confirmed `storage.objects` has `relrowsecurity = true` (`relforcerowsecurity = false`) with standard Supabase `anon`/`authenticated` CRUD `GRANT`s (not a vulnerability by itself when RLS policies are strictly scoped by `bucket_id` and UID/admin).
  - Migration 04 drops the 7 exact captured `PERMISSIVE` policies (`Public can view contributor QR`, `Users can upload/delete/update own contributor QR`, `Public can view review photos`, `Authenticated users can upload review photos`, `Users can delete own review photos`) and recreates strictly `bucket_id`-scoped policies across `contributor-qr` (private, 2 MB), `halal-proofs` (private, 5 MB), `review-photos` (public, 3 MB), and `avatars` (public, 2 MB), enforced by post-migration validation assertions.
  - **Avatar transition:** Existing UID-prefixed avatar objects in `contributor-qr` must be migrated to `avatars/<uid>/...` (updating `profiles.avatar_url`) or signed during transition once `contributor-qr` becomes `public = false`.
  - **Legacy `halal-proofs/submissions/` path:** `src/lib/supabase.js` currently uploads to `submissions/${fileName}`. Existing `submissions/` objects are preserved in place and never made public; Phase 2 maps `submissions/<file>` via `restaurants.certificate_url` to `restaurants.user_id`.
  - **Signed URLs:** `get_contributor_tip_info()` returns metadata only. Phase 2 Edge Functions issue short-lived signed URLs only after verifying `tip_public = true` (`contributor-qr`) or verifying the exact `restaurant_id` → `certificate_url` mapping of an approved spot (`halal-proofs`).

---

## 5. Mandatory Phase 2 Frontend & Backend Dependencies

1. **`MyActivityModal.jsx`:** Read own private/payment settings via `get_my_profile_private()`; add `tip_public` opt-in toggle; upload new avatars to public `avatars` bucket; clean up old QR objects on replace/remove.
2. **`ContributorTipCard.jsx`:** Read via `get_contributor_tip_info()` + Phase 2 signed-URL Edge Function for private QR images.
3. **`SpotVerificationBar.jsx`:** Call `get_spot_verification_summary(restaurantId)` instead of querying all `spot_verifications` rows.
4. **`App.jsx` & `SubmitSpotModal.jsx`:** Handle `rating = NULL` / `review_count = 0` cleanly; update `uploadProofImage()` in `src/lib/supabase.js` to `${userId}/...`; migrate or map legacy `submissions/` paths; use signed URLs for `halal-proofs`.
5. **`AdminModerationModal.jsx`:** Remove `VITE_ADMIN_PIN`.

---

## 6. Rollback Prerequisites

All rollback sections are **capture-dependent and blocked until pre-migration captures exist** (`relacl`, `attacl`, `pg_policies` including exact `qual`/`with_check`, `information_schema.columns`, `information_schema.triggers`, `pg_proc.proconfig` / `pg_get_functiondef()`, `storage.buckets`). Migration 04 rollback restores `contributor-qr` (`public=true`, 2 MB) and `review-photos` (`public=true`, 3 MB) attributes, never deletes buckets or user files, and does not automatically drop `halal-proofs` or `avatars`.

---

## 7. Staging Verification Matrix (All 9 Mandatory Test Cases + Core Flows)

| # | Test Case | Expected Result |
| --- | --- | --- |
| **1** | **Authenticated direct `SELECT` of payment columns** (`tip_methods`, `tip_qr_url`, `tip_link`, `tip_message`) on `profiles` | **BLOCKED** (`GRANT` denied) |
| **2** | **Authenticated direct `UPDATE` of protected profile columns** (`role`, `approved_spots_count`) | **BLOCKED** (`GRANT` denied + `protect_profile_role()` trigger) |
| **3** | **Effective column privileges after Migration 01** (`pg_attribute.attacl` + `has_column_privilege()` for `anon`, `authenticated`, `PUBLIC`) | Only approved public `SELECT` & owner `UPDATE` columns return `true`; payment/protected columns return `false` |
| **4** | **Anonymous aggregate verification RPC** (`get_spot_verification_summary()`) | **ALLOWED** for approved restaurants, returns counts/timestamp with **zero** `user_id` values; returns 0/null for unapproved spots |
| **5** | **Authenticated access to another user's verification row** (`spot_verifications`) | **BLOCKED** (RLS `auth.uid() = user_id` returns 0 rows) |
| **6** | **Legacy broad Storage policy access** (`anon` / `authenticated` read on `contributor-qr` or `halal-proofs`) | **BLOCKED** (400/403; `review-photos` & `avatars` policies do not affect private buckets; validation assertions pass) |
| **7** | **Existing `halal-proofs` files under `submissions/`** | **BLOCKED** for `anon` & non-admin `authenticated`; readable by `is_admin()` and Phase 2 signed-URL flow only |
| **8** | **`NULL` profile role attempting `tip_public = true`** | **BLOCKED** (`protect_profile_role()` `IS DISTINCT FROM` guard raises exception) |
| **9** | **Rollback of column-level grants** (Migration 01 rollback) | New column grants (`SELECT`/`UPDATE`) revoked first, then exact captured `relacl` & `attacl` restored |
| **10** | **Contributor `tip_public` toggle on RPCs** | `tip_public = false` → `NULL` / 0 rows; `tip_public = true` → metadata returned (no signed URL generated by RPC) |
| **11** | **New restaurant defaults & Founder Bulk Insert** | Authenticated insert → `is_approved = false`, `rating = NULL`, `review_count = 0`; SQL Editor bulk insert omitting `user_id` → `<FOUNDER_USER_UUID>`, `is_approved` preserved; Service-role `user_id IS NULL` → **BLOCKED** |
