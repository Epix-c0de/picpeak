# GPT Luna Session Handoff

## Shared Supabase Login for the PicPeak Photographer Dashboard

**Date:** 2026-12-10  
**Workspace:** `C:\Users\epix\Documents\Default Project`  
**Target repository:** `picpeak` (the Epix fork; not upstream PicPeak)  
**Status:** Login source changes are implemented and tested. The isolated frontend preview remains available on loopback port `3102`; its backend on `3101` was stopped after diagnosing a Supabase permission error and repeated SMTP authentication failures. Live sign-in is blocked by a missing Supabase table grant and by the absence of a local photographer mapping in the scratch PicPeak database.

> This handoff records the issue, decisions, code changes, prior related work carried into this session, validation, current blockers, and the next information needed. It intentionally contains no passwords, Supabase keys, JWT secrets, or `.env` values.

## 1. User goal and scope

The login being fixed is the **custom PicPeak photographer dashboard** at `/admin/login`.

The target behavior is:

1. A photographer signs in using the shared Supabase Auth account used by the photography apps.
2. The backend verifies the Supabase access token and profile.
3. PicPeak maps the Supabase identity to an existing local PicPeak photographer/admin record by email.
4. PicPeak creates its existing local admin cookie/session so the existing photographer dashboard and APIs continue to work.
5. Supabase super-admins use the separate super-admin product/dashboard; they must not be admitted to this photographer dashboard by this login bridge.

The separate `/epix/login` page is not the main photographer dashboard. PicPeak's own local database, session format, and authorization remain in use after identity exchange.

Guardrails carried through the work:

- Work only in the Epix PicPeak fork.
- Leave upstream PicPeak untouched.
- Do not change or deploy to the live server or shared Supabase project without explicit approval.
- Do not interfere with the live service on port `3000`.
- Do not reveal or write credentials into source or this report.

## 2. Root cause

The server-side bridge already existed, but the main login page never called it:

- The custom PicPeak login form posted email/password to PicPeak's local-password endpoint (`/api/auth/admin/login`).
- A Supabase account is not a PicPeak local password account, so those credentials could not authenticate against PicPeak's local `admin_users` table.
- Separately, `/api/ext/login-exchange` was already mounted, but the frontend did not sign in with Supabase and send the returned access token to it.
- The dedicated Epix login was a different page and would not create a session for the main photographer dashboard.

There was a second access issue in the existing bridge: it did not preserve all relevant local account protections, and its session duration was always extended. The fix now makes the identity exchange specific to photographer accounts and preserves local MFA and the user's remember-me choice.

The latest live-preview probe found a separate Supabase database privilege blocker. The backend's configured key is a service-role key, but Supabase REST returns HTTP `403` / PostgreSQL `42501` (`permission denied for table user_profiles`) when the bridge tries to read the profile. The already-applied profile-role protection migration does not grant this server-side read. A new least-privilege migration has been prepared; it grants `service_role` SELECT on only `id`, `email`, and `role`. It has **not** been applied to Supabase.

## 3. Changes made in this task

### Main PicPeak login frontend

Updated `frontend/src/pages/admin/AdminLoginPage.tsx`:

- The credentials form now signs in with Supabase using the shared frontend Supabase client.
- It sends the resulting access token to the PicPeak exchange endpoint through the auth service.
- It continues through PicPeak's existing MFA screen if the mapped local PicPeak account has MFA enrolled.
- It uses the existing remember-me choice rather than silently requesting a 30-day PicPeak session.
- If Supabase sign-in succeeds but PicPeak rejects the exchange, it clears the temporary Supabase browser session and displays the returned error.
- The configured OIDC-only behavior is retained: when the instance explicitly requires its configured OIDC provider, the ordinary credentials form remains hidden and the OIDC path is offered.
- The local PicPeak password endpoint remains in the auth service for compatibility with other code, but this login form now uses the shared Supabase exchange flow.

### Frontend auth service

Updated `frontend/src/services/auth.service.ts`:

- Added `adminLoginWithSupabase(accessToken, rememberMe)`.
- It posts to `/ext/login-exchange` with the access token and remember-me choice. The shared Axios client supplies the `/api` base and credentials/cookie behavior.

### Backend exchange and authorization

Updated `backend/src/ext/login-exchange.js`:

- The Supabase profile must have `role = 'admin'`. Client users and Supabase super-admins are denied. This endpoint is for the **photographer** dashboard, not the super-admin dashboard.
- A matching local PicPeak account must exist, be active, and have a PicPeak role other than `super_admin`.
- Supabase role data cannot grant a local super-admin session.
- The backend uses the existing PicPeak MFA challenge when local MFA is enrolled; the regular PicPeak MFA verification endpoint completes the flow.
- Remember-me defaults to the standard 24-hour session and is extended only when requested.
- The successful response now returns the PicPeak user shape expected by the existing frontend auth context.
- Successful direct exchanges update the local PicPeak last-login fields.
- The outbound gallery mirror can be disabled independently with `PICPEAK_BRIDGE_MIRROR_ENABLED=false`, leaving the login exchange mounted for isolated login testing.

The bridge remains mounted at `/api/ext/login-exchange` via `backend/server.js` and `backend/src/ext/index.js`. It uses backend-only Supabase service credentials; no service-role key is sent to the browser.

### Supabase permission migration

Added `photography-app-new-app-/supabase/migrations/20261210000001_picpeak_photographer_login_profile_read.sql`. It grants only `SELECT (id, email, role)` on `public.user_profiles` to `service_role`; it does not grant profile access to `anon` or `authenticated`. The SQL is idempotent and should be applied through the Supabase SQL editor or the project's normal migration process. It was not remotely applied by this session.

### Regression tests and examples

- Expanded `backend/__tests__/ext/login-exchange.test.js` to cover photographer-only role authorization, missing/inactive local mappings, local super-admin denial, MFA challenge, the normal PicPeak cookie, and remember-me duration.
- Added `frontend/src/services/__tests__/auth.service.test.ts` to verify the frontend sends the access token and remember-me choice to the correct exchange endpoint.
- Updated comments in `frontend/.env.example` and `backend/.env.example` to describe the shared project as the PicPeak photographer sign-in provider.

## 4. Earlier related work carried into this session

The following work was already present from earlier turns/checkpoints and was preserved; it was not all created in the latest login-fix turn.

### Epix Supabase login and API hardening

- Added a distinct Epix Supabase login and session flow at `/epix/login`, while leaving the PicPeak route namespace intact.
- Added backend Supabase token/profile-role verification for Epix APIs.
- Scoped Epix photographer-facing reads and writes by the authenticated photographer and validated ownership for linked client operations.
- Removed social tokens from connection-list responses.
- Disabled unsafe SMS, review-request, social-connect, SMS purchase/broadcast, and USSD operations until their server-side ownership checks can be made safe.
- Added three focused Epix backend auth tests.
- Added the migration `photography-app-new-app-/supabase/migrations/20261208000001_protect_profile_roles.sql`, which protects profile role changes and scopes package notifications. **The user reports having applied this migration. It was not applied by this session and its live status was not independently queried.**
- Local frontend/backend `.env` files already had Supabase configuration keys populated. Their values were deliberately not read into chat or this file.
- Updated `frontend/package-lock.json` for the Supabase client. Windows initially rejected npm's atomic lockfile write while the file was hidden; npm succeeded after the hidden attribute was temporarily cleared and restored. `npm ci` then restored dependencies.

### Epix page build fixes

Earlier work in the fork corrected Epix shared-component imports and the shared Axios client import, and normalized the frontend entrypoint line endings in the Docker image. These were retained. Existing uncommitted Epix route/page changes were not reverted.

### Preview/server history

- A frontend-only preview was previously prepared on a non-3000 port so the live PicPeak service could remain untouched.
- The LAN preview at `192.168.1.30:3002` was previously checked for frontend responses. It did not have a connected Epix backend at that time.
- A prior server staging exercise built images tagged `epix-picpeak-backend:b46ba01` and `epix-picpeak-frontend:b46ba01`; those images predate the current shared Supabase login fix and must not be treated as containing it.
- The updated frontend was built with its API URL pointed at the isolated backend. The Vite preview remains on `127.0.0.1:3102`. The backend was previously on `127.0.0.1:3101`, returned HTTP 200 from its health endpoint, then was stopped after the failures below. These are loopback-only; port `3000` and the live server were not intentionally touched.
- While the backend was running, frontend `/admin/login` returned HTTP 200 and an empty exchange request returned the expected HTTP 400. These checks confirm routing only, not a successful Supabase login.
- The backend uses a fresh SQLite DB in session storage at `C:\Users\epix\.copilot\session-state\479ac5f0-cce1-4bc1-adc4-af89486e6688\files\picpeak-login-preview\photo_sharing.db`; it is not the live PicPeak database. It currently has no local photographer/admin mapping.
- A read-only Supabase profile query returned HTTP 403 with PostgreSQL code `42501`, `permission denied for table user_profiles`. The service key's JWT role claim was checked locally and is `service_role`; no key value was printed. This identifies the missing table privilege rather than an anon key being configured.
- The backend startup attempted SMTP initialization using settings from the local environment and received an SMTP authentication failure (535). No email send was observed. The isolated backend was stopped to prevent repeated SMTP authentication attempts. Disable SMTP for the isolated preview before restarting it.
- The scratch DB had no local admin at startup, so the first-run setup flow emitted a temporary setup token. It is not reproduced here and must not be used to create a super-admin for this photographer-login test.
- No production backend/frontend was deployed, no live database data was changed by this task, and port `3000` was not intentionally touched.

## 5. Validation performed

### Passed

- Frontend TypeScript check:
  `npx tsc -p tsconfig.app.json --noEmit --incremental false`
- Frontend auth-service unit test:
  `npx vitest run --pool=threads --maxWorkers=1 src/services/__tests__/auth.service.test.ts`
  Result: 1 test passed.
- Backend exchange regression suite:
  `npm test -- --runInBand __tests__/ext/login-exchange.test.js`
  Result: command completed successfully after running the migration-backed test database.
- Backend ESLint:
  `npx eslint src/ext/login-exchange.js __tests__/ext/login-exchange.test.js`
- Frontend production build:
  `npm run build`
- `git diff --check` reported no whitespace errors.

### Warnings / failed attempts resolved or non-blocking

- Frontend build succeeds but reports existing CSS `@import` ordering, unresolved Inter font-at-build-time, and large-bundle warnings.
- Targeted frontend ESLint on `auth.service.ts` reports two pre-existing unused `err` catch-variable warnings elsewhere in that file; there are no lint errors in the new login code.
- The first Vitest run using the default fork pool timed out while starting a worker and ran no tests. The same test passed when rerun with a single thread worker.
- An earlier backend test run overlapped the role-policy edit and showed stale assertions. The final focused backend test run after the role policy and assertions were aligned exited successfully.
- Git reports expected Windows LF-to-CRLF notices for some working-tree files; no line-ending normalization was attempted on unrelated changes.

## 6. What remains blocked

The source code fix is built and its focused tests pass, but **real sign-in has not been tested end-to-end**. The preview is reachable, but the live exchange cannot read `user_profiles` until the new migration is applied, and the isolated PicPeak database has no matching local photographer account.

For a photographer to sign in successfully:

1. Apply `photography-app-new-app-/supabase/migrations/20261210000001_picpeak_photographer_login_profile_read.sql` to the shared Supabase project. Do not paste or share any key.
2. The browser build must have `VITE_API_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY` configured.
3. Keep `PICPEAK_SUPABASE_URL`, `PICPEAK_SUPABASE_SERVICE_ROLE_KEY`, and the PicPeak `JWT_SECRET` configured on the backend only. Never paste their values into chat or this Markdown file.
4. Confirm the intended Supabase photographer has `user_profiles.role = 'admin'`. Once the grant is active, the backend can perform this check.
5. Provision a matching active local PicPeak `admin_users.email` entry in the isolated test DB through the intended photographer-account flow. Its PicPeak role must not be `super_admin`. The first-run wizard creates a super-admin and is not suitable for this test.
6. If the local PicPeak account has MFA enrolled, the photographer must complete PicPeak's existing MFA challenge.

The exchange deliberately does **not** create a PicPeak admin account automatically. This avoids granting dashboard access based solely on a Supabase email/profile without the PicPeak-side account provisioning step.

PicPeak's existing `/api/auth/logout` clears the PicPeak session. This change does not also clear the browser's persisted Supabase session. Whether logging out of PicPeak should sign the browser out of other shared-Supabase apps remains a product choice and was left unchanged.

## 7. Cut-off work and other outstanding items

These are continuity items from the earlier work, not blockers to the source-level login change:

- The Epix `transactions` and `payment_gateways` schema/columns were not confirmed against the live shared project. Verify those before relying on those Epix panels.
- SMS, review requests, social connection, SMS purchases/broadcasts, and USSD remain intentionally disabled until their server-side ownership checks are implemented.
- The protected-role migration `20261208000001_protect_profile_roles.sql` was reported as applied by the user, but its live SQL state was not independently queried.
- The new service-role profile-read migration has not yet been applied; the HTTP 403 confirms the permission remains absent at the time of this check.
- The isolated SQLite test DB has no local photographer mapping. No login with a real Supabase password has been attempted.
- SMTP auth failed during preview startup. No email was observed as sent; disable or stop SMTP for the isolated preview before longer tests.

## 8. What is needed from the user

- Identify which existing Supabase **photographer/admin** account should be tested, or confirm that its Supabase profile role is `admin`.
- Confirm that a matching, active PicPeak local admin record already exists for that email, or authorize/perform the normal PicPeak account provisioning if it does not.
- Confirm that it is okay to start/rebuild the **isolated test preview and backend** on a port other than `3000`. I did not start a backend with the current local configuration because its database/Supabase targets must be confirmed before runtime requests are made.
- Do not send passwords, anon/service-role keys, JWT secrets, or full `.env` files. The login can be tested locally by the account owner once the preview/API is running.

## 9. Files changed by the latest login-fix task

- `backend/src/ext/login-exchange.js`
- `backend/__tests__/ext/login-exchange.test.js`
- `backend/.env.example`
- `frontend/src/pages/admin/AdminLoginPage.tsx`
- `frontend/src/services/auth.service.ts`
- `frontend/src/services/__tests__/auth.service.test.ts` (new)
- `frontend/.env.example`
- `photography-app-new-app-/supabase/migrations/20261210000001_picpeak_photographer_login_profile_read.sql` (new; pending application)

The worktree also contains earlier Epix authentication/security changes and other pre-existing uncommitted frontend work. No unrelated changes were reverted. No commit or push was created.

## 10. Next sequence

1. Apply the new limited `service_role` profile-read migration in Supabase.
2. Retry the read-only profile lookup; confirm the target Supabase profile is an `admin`.
3. Provision a matching local photographer account in the isolated PicPeak test database; do not use the first-run super-admin wizard.
4. Ensure the isolated backend SMTP config is disabled or pointed at a non-production test transport before restarting it.
5. Test `/admin/login` with the photographer account; verify the PicPeak cookie/session is accepted by `/api/auth/session` and the photographer dashboard loads.
6. Verify a client and a Supabase super-admin are denied at the photographer login exchange, and verify an MFA-enrolled photographer must complete MFA.
7. Keep the live PicPeak deployment and port `3000` untouched. The profile-read grant is specifically requested for server-side sign-in verification; do not broaden it to browser roles.
