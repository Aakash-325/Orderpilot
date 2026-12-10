# OrderPilot — Implementation Tracker & Codebase Audit

**Audit Date:** 2026-12-10  
**Audited Scope:** `backend/`, `frontend/`, `backend/drizzle/`, `requirement.md`, `tasks/requirement.md`, `tasks/backend/resetPassword.md`.  
**Verification Method:** Direct inspection of every source file, Drizzle schema, SQL migration, configuration file, and execution of build/typecheck/lint commands.

---

## 1. Executive Audit Summary

OrderPilot is currently at **early Phase 1–2 (Foundation & Auth)**:
- **Implemented & Verified**: Backend Express/Drizzle/PostgreSQL/Redis bootstrap, health endpoint, email/password registration with atomic tenant+owner creation, email verification + resend cooldown, login with timing-safe bcrypt comparison and JWT issuance, `GET /api/auth/me`, backend `forgot-password` & `reset-password` APIs, and polished frontend UI pages for `/register`, `/login`, and `/verify-email`.
- **Partially Completed**: Password reset (backend complete, frontend missing), authentication session lifecycle (login stores JWT in `localStorage` but `apiClient` does not attach it, routes are unguarded, no `/auth/me` hydration, no refresh/logout), RBAC & RLS (`requireRole` and `setTenantContext` helpers exist in `auth.middleware.ts` but are unused and no RLS policies exist), and Dashboard UI (placeholder displaying `/api/health`).
- **Pending**: Team invitations & membership management, Customers, Products & Variants, Movement-based Inventory, Orders & Order Items, Payments, Shipments, Sales Channels & Webhooks, Reports, Platform Admin Panel, Automated Testing, and Production Hardening.

### Requirement Status Breakdown

| Status | Count | Scope |
| --- | --- | --- |
| **Completed** | 3 | Backend registration/verification/login core, `/api/health`, Email service & token hashing |
| **Partially Completed** | 7 | Password reset, Session/Auth UI, Multi-tenancy/RLS, Membership schema, RBAC, Dashboard shell, API/Server foundation |
| **Pending** | 18 | Logout/Refresh, Team invitations, Member CRUD, Customers, Products, Inventory, Orders, Payments, Shipping, Channels/Webhooks, Returns, Reports, Notifications, Platform Admin, Automated Tests, CI/CD |

---

## 2. Verified Build, Lint, Typecheck & Test Status

| Check | Command | Directory | Result | Observed Output / Notes |
| --- | --- | --- | --- | --- |
| Backend Typecheck | `npm run typecheck` (`tsc --noEmit`) | `backend/` | **PASS** | Exited with code 0, zero TypeScript errors. |
| Backend Build | `npm run build` (`tsc -p tsconfig.json`) | `backend/` | **PASS** | Compiles cleanly to `backend/dist/`. |
| Backend Tests | `npm test` | `backend/` | **NOT IMPLEMENTED** | `package.json` maps `"test": "npm run typecheck"`. Zero unit/API/isolation tests exist. |
| Drizzle Schema Check | `npm run db:check` | `backend/` | **FAIL (Env)** | Fails if `.env` / `DATABASE_URL` is absent because `drizzle.config.ts` imports `config.ts` which throws on missing `DATABASE_URL`. |
| Frontend Build | `npm run build` (`tsc -b && vite build`) | `frontend/` | **FAIL** | `tsconfig.app.json(35,5): error TS5101: Option 'baseUrl' is deprecated and will stop functioning in TypeScript 7.0. Specify compilerOption '"ignoreDeprecations": "6.0"' to silence this error.` |
| Frontend Lint | `npm run lint` (`eslint .`) | `frontend/` | **PASS** | Exited with code 0. |
| Frontend Tests | *(none)* | `frontend/` | **NOT IMPLEMENTED** | No test script or test files exist in `frontend/`. |

---

## 3. Requirement Classification Matrix

| Req ID | Requirement | Priority | Status | Verified Code / File Evidence | Gaps / Action Required |
| --- | --- | --- | --- | --- | --- |
| `REQ-AUTH-001` | Business Workspace Registration | P0 | **Completed** | `backend/src/controllers/auth.controller.ts` (`register`), `backend/src/routes/auth.routes.ts`, `frontend/src/features/auth/pages/RegisterPage.tsx`, `VerificationPendingView.tsx` | Matches spec: atomic tenant + user (`pending_verification`) + owner membership + hashed verification token + Brevo SMTP email + `23505` conflict handling. |
| `REQ-AUTH-002` | Email Verification & Resend | P0 | **Completed** | `auth.controller.ts` (`verifyEmail`, `resendVerification`), `auth.routes.ts` (rate limits), `VerifyEmailPage.tsx` | Atomic single-use claim, generic `200` on resend, cooldown check (`isTokenInCooldown`), frontend verification & resend views. *(Minor: `VerifyEmailPage.tsx` `useEffect` includes `verifyMutation` in deps.)* |
| `REQ-AUTH-003` | Login & Server-Resolved Context | P0 | **Completed** | `auth.controller.ts` (`login`), `LoginPage.tsx` | Normalized email, `DUMMY_HASH` timing equalization, `suspended` & `pending_verification` `403` guards, DB-resolved membership & role, JWT (`15m`). |
| `REQ-AUTH-004` | Current Session Hydration (`/auth/me`) | P0 | **Partially Completed** | `auth.controller.ts` (`getMe`), `auth.middleware.ts` (`authenticateToken`) | Backend `GET /api/auth/me` works and re-checks DB user/membership status. Frontend does **not** call `/api/auth/me`, `api-client.ts` does **not** attach the stored `orderpilot_access_token`, and there are no route guards. |
| `REQ-AUTH-005` | Password Reset (Backend + Frontend) | P0 | **Partially Completed** | `auth.controller.ts` (`forgotPassword`, `resetPassword`), `auth.routes.ts:42-47`, `email.service.ts` (`resetPasswordEmail`) | Backend endpoints & email template implemented. **Frontend completely missing**: no `/forgot-password`, no `/reset-password` route/page, no API hooks/schemas, no link in `LoginPage.tsx`. Also minor backend defects (see §4). |
| `REQ-AUTH-006` | Session Refresh & Logout | P0 | **Pending** | — | No `refresh_tokens` table, no `POST /auth/refresh`, no `POST /auth/logout`. |
| `REQ-AUTH-007` | Auth Frontend & Route Guards | P0 | **Partially Completed** | `RegisterPage.tsx`, `LoginPage.tsx`, `VerifyEmailPage.tsx`, `router.tsx` | Register, Login, Verify Email pages built cleanly with Zod + RHF. Missing `/forgot-password`, `/reset-password`, protected route wrapper, `Authorization` header interceptor, and logout UI. |
| `REQ-TEN-001` | Tenant Data Isolation (App + DB RLS) | P0 | **Partially Completed** | `auth.middleware.ts` (`setTenantContext`), `schema.ts` (`tenants`, `tenantMemberships`) | `setTenantContext` helper exists (`SELECT set_config('app.current_tenant_id', ..., true)`) but is **never invoked**. Zero PostgreSQL RLS policies exist in `drizzle/*.sql`. No business tables exist yet. |
| `REQ-TEN-002` | Many-to-Many Tenant Memberships | P0 | **Partially Completed** | `backend/src/db/schema.ts:58-60`, `drizzle/0001_neat_old_lace.sql:26` | **Bug/Gap**: `tenant_memberships.user_id` has a global `UNIQUE` index (`tenant_memberships_user_id_unique`), blocking multi-workspace users instead of `UNIQUE (tenant_id, user_id)`. |
| `REQ-TEN-003` | Server-Side Membership & Suspension Guard | P0 | **Partially Completed** | `auth.middleware.ts` (`authenticateToken`), `auth.controller.ts` (`getMe`) | `authenticateToken` only verifies JWT signature/expiry; it does not check live DB user/membership/tenant status. Only `getMe` checks DB status. |
| `REQ-TEN-004` | Tenant Profile & Settings | P0 | **Pending** | — | Only `id`, `name`, `slug`, `created_at`, `updated_at` exist on `tenants`. No `GET/PATCH /tenant` endpoints or Settings UI. |
| `REQ-TEN-005` | Employee Invitations & Onboarding | P0 | **Pending** | — | No `tenant_invitations` table, no invite/accept endpoints, no invitation email template or UI. |
| `REQ-TEN-006` | Team Member Management | P0 | **Pending** | — | No `/tenant/members` endpoints or Team management UI. |
| `REQ-RBAC-001` | RBAC Middleware | P0 | **Partially Completed** | `auth.middleware.ts:85-94` (`requireRole`) | `requireRole(allowedRoles)` helper is implemented, but unused on any route. No granular permission map exists. |
| `REQ-CUST-001..002` | Customer Directory, CRUD & History | P0 | **Pending** | — | No `customers` table, APIs, or UI. |
| `REQ-PROD-001..002` | Product Catalog, Variants & Archival | P0 | **Pending** | — | No `products` or `product_variants` tables, APIs, or UI. |
| `REQ-INV-001..002` | Movement-Based Inventory & Atomic Stock | P0 | **Pending** | — | No `inventory` or `inventory_movements` tables, APIs, or UI. |
| `REQ-ORD-001..004` | Manual Orders, Lifecycle, Reservation & Search | P0 | **Pending** | — | No `orders`, `order_items`, `order_status_history`, `order_addresses` tables, APIs, or UI. |
| `REQ-PAY-001` | Payments & Partial Payment Sync | P1 | **Pending** | — | No `payments` table, APIs, or UI. |
| `REQ-SHIP-001` | Shipments & Tracking | P1 | **Pending** | — | No `shipments` table, APIs, or UI. |
| `REQ-CHAN-001..003` | Sales Channels, Encrypted Creds & Webhooks | P1 | **Pending** | — | No `sales_channels`, `channel_credentials`, `external_order_mappings`, `webhook_events` tables, adapters, or UI. |
| `REQ-RET-001` | Returns & Refunds | P2 | **Pending** | — | No `returns`, `return_items`, or `refunds` tables, APIs, or UI. |
| `REQ-UI-001..002` | Business Dashboard Shell & Overview KPIs | P0 | **Partially Completed** | `frontend/src/features/dashboard/pages/DashboardPage.tsx`, `useHealth.ts` | `/` renders a minimal health-check card (`GET /api/health`) with `console.log` debugging. No sidebar, navigation, KPIs, or auth protection. |
| `REQ-RPT-001` | Operational & Financial Reports | P1 | **Pending** | — | No reporting endpoints or UI. |
| `REQ-NOTIF-001` | Notifications & Activity Logs | P1 | **Pending** | — | No `notifications` or `activity_logs` tables, services, or UI. |
| `REQ-ADM-001..003` | Platform Admin Panel & Subscriptions | P1/P2 | **Pending** | `schema.ts:36` (`accountType`) | `users.account_type` defaults to `"business_user"`, and `/register` enforces it, but no `platform_admin` middleware, audit trail, admin APIs, or admin UI exist. |
| `REQ-NFR-001` | Security Hardening | P0 | **Partially Completed** | `config.ts`, `rateLimit.middleware.ts`, `token.ts`, `server.ts` | CORS, Zod env validation, bcrypt(12), SHA-256 tokens, and Redis+memory rate limiting are implemented. **Missing**: `helmet`, `app.set("trust proxy", 1)`, `channel_credentials` encryption helper, and PII-safe structured logging. |
| `REQ-NFR-002` | API Contract Consistency | P0 | **Partially Completed** | `server.ts`, `auth.routes.ts`, `auth.controller.ts` | Current endpoints use `/api/auth/*` and `/api/health` with flat JSON `{ message, ... }`, differing from `/api/v1/*` and `{ success, message, data }` in `tasks/requirement.md`. |
| `REQ-NFR-003` | Modular Backend Structure | P0 | **Partially Completed** | `backend/src/server.ts`, `controllers/auth.controller.ts` | Flat structure; `server.ts` mixes `app` configuration and `.listen()` (blocks clean Supertest imports); `auth.controller.ts` is 843 lines mixing Zod schemas, token logic, and HTTP handlers. |
| `REQ-NFR-004` | Automated Testing & CI Gates | P0 | **Pending** | `backend/package.json:7` | No test framework (`vitest`/`supertest`), zero tests, no CI workflow, and `frontend` `npm run build` currently fails. |
| `REQ-NFR-005` | Accessibility & Visual QA | P0 | **Partially Completed** | `Alert.tsx`, `Button.tsx`, `FormField.tsx`, `Input.tsx`, `AuthLayout.tsx` | Auth components have solid ARIA attributes (`role="alert"`, `aria-invalid`, `aria-describedby`, `aria-busy`) and responsive layouts. Dashboard/feature pages not built yet; no automated Playwright QA checks in repo. |
| `REQ-NFR-006` | Observability & Graceful Shutdown | P0 | **Partially Completed** | `backend/src/server.ts:23-38, 60-120` | `/api/health` checks PostgreSQL (`SELECT 1`), and `SIGINT`/`SIGTERM` shutdown uses `closeIdleConnections()` + 10s watchdog + pool closing. Missing structured request logger and Redis health indicator. |

---

## 4. Verified Bugs, Incomplete Workflows & Architectural Issues

### 4.1 Bugs & Defects Found in Code
1. **`[HIGH]` Frontend TypeScript Build Failure (`frontend/tsconfig.app.json:35`)**:
   - `frontend/package.json` uses TypeScript `~6.0.2`, while `tsconfig.app.json` sets `"baseUrl": "."`. Running `npm run build` fails immediately with `error TS5101: Option 'baseUrl' is deprecated...`.
2. **`[HIGH]` Broken Default API URL in `frontend/.env.example:1`**:
   - Reads `VITE_API_URL=http://localhost5000` (missing colon before port `5000`). Any developer copying `.env.example` to `.env` gets broken API calls.
3. **`[HIGH]` `tenant_memberships.user_id` Global Unique Constraint (`backend/src/db/schema.ts:60`, `drizzle/0001_neat_old_lace.sql:26`)**:
   - Enforces one membership per user across the entire database instead of `UNIQUE (tenant_id, user_id)`, blocking multi-tenant invitations/memberships.
4. **`[MEDIUM]` `bcrypt.hash` Held Inside DB Transaction & Token Burned on 403 (`backend/src/controllers/auth.controller.ts:770-834`)**:
   - Inside `resetPassword`, `markToken` updates `usedAt = now` before checking `user.status`, and returns `{ status: 403 }` without throwing — committing the token as used even though the password was not reset. Additionally, `await bcrypt.hash(password, 12)` (~250ms CPU work) runs inside `db.transaction`, holding a DB connection open unnecessarily.
5. **`[MEDIUM]` Shared Cooldown Setting (`backend/src/controllers/auth.controller.ts:108-115`)**:
   - `isTokenInCooldown` applies `EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS` to `password_reset` tokens too; there is no independent `PASSWORD_RESET_COOLDOWN_SECONDS`.
6. **`[LOW]` `DashboardPage.tsx:5` Debug `console.log` & `VerifyEmailPage.tsx:64` Effect Dependency**:
   - `DashboardPage.tsx` logs `healthQuery` on every render. `VerifyEmailPage.tsx` passes `verifyMutation` (unstable object reference) in `useEffect` deps (currently mitigated by `attemptedTokenRef`).
7. **`[LOW]` `drizzle.config.ts` Fails Without `.env`**:
   - Importing `./src/config/config.js` triggers `envSchema.parse(process.env)`, preventing offline `drizzle-kit check` when `DATABASE_URL` is unset.
8. **`[LOW]` Stale Linux Paths in `backend/src/docs/fixes.md`**:
   - Links point to `file:///home/aakash/Documents/OrderPilot/...` instead of relative repo links.

### 4.2 Incomplete Workflows
1. **Password Reset Flow**: Backend endpoints (`/api/auth/forgot-password`, `/api/auth/reset-password`) and Brevo email link (`/reset-password?token=...`) exist, but frontend pages, routes, schemas, API calls, and `"Forgot password?"` link on `LoginPage.tsx` are missing.
2. **Authenticated Session Flow**: `LoginPage.tsx:49` writes `orderpilot_access_token` to `localStorage` and navigates to `/`, but `apiClient` (`lib/api-client.ts`) never reads or sends the token, `router.tsx` has no auth guard, `/api/auth/me` is never called by the frontend, and no logout or refresh flow exists.
3. **Authorization & Multi-Tenant Isolation**: `requireRole` and `setTenantContext` exist in `auth.middleware.ts` as dead/unused helpers with no active tenant middleware or RLS policies.

### 4.3 Architectural & Documentation Gaps
1. **Combined `app` + `server` Entrypoint**: `backend/src/server.ts` instantiates Express and immediately runs `startServer()`, preventing clean test imports via Supertest.
2. **Monolithic `auth.controller.ts` (843 lines)**: Contains Zod schemas, token generation helpers, slug generation, and HTTP handlers together, diverging from the service/repository separation specified in `tasks/requirement.md`.
3. **Missing Security Middleware**: `helmet` (explicitly required in `tasks/requirement.md` §8.7) and `app.set("trust proxy", 1)` (needed for `req.ip` in `rateLimiter` behind proxies) are missing.
4. **API Versioning & Response Envelope Divergence**: `tasks/requirement.md` specifies `/api/v1/*` and `{ success, message, data/errors }`, whereas implemented routes use `/api/auth/*` and flat JSON `{ message, ... }`.
5. **Two Competing Requirement Files**: `Orderpilot/requirement.md` (outdated discussion doc) and `Orderpilot/tasks/requirement.md` (untracked master draft) contradicted each other on RLS timing, token tables, and API formats. Now unified in [REQUIREMENTS.md](./REQUIREMENTS.md).
