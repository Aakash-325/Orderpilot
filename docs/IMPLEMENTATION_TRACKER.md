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
| Backend Tests | `npm test` (`vitest run`) | `backend/` | **PASS (23/23)** | `tests/rbac.test.ts` (6/6), `tests/auth.test.ts` (6/6), `tests/tenant-isolation.test.ts` (5/5), and `tests/tenants.test.ts` (6/6) pass against `orderpilot_test` covering RBAC, auth workflows, rate limits, `/api/v1` envelopes, RLS, tenant profile, invitations, and member management. |
| Drizzle Schema Check | `npm run db:check` | `backend/` | **FAIL (Env)** | Fails if `.env` / `DATABASE_URL` is absent because `drizzle.config.ts` imports `config.ts` which throws on missing `DATABASE_URL`. |
| Frontend Build | `npm run build` (`tsc -b && vite build`) | `frontend/` | **PASS** | Fixed in Phase 0.1 (removed deprecated `baseUrl` in `tsconfig.app.json`). Compiles cleanly to `frontend/dist/`. |
| Frontend Lint | `npm run lint` (`eslint .`) | `frontend/` | **PASS** | Exited with code 0. |
| Frontend Tests | *(none)* | `frontend/` | **NOT IMPLEMENTED** | No test script or test files exist in `frontend/`. |

---

## 3. Requirement Classification Matrix

| Req ID | Requirement | Priority | Status | Verified Code / File Evidence | Gaps / Action Required |
| --- | --- | --- | --- | --- | --- |
| `REQ-AUTH-001` | Business Workspace Registration | P0 | **Completed** | `backend/src/modules/auth/` (`registerBusiness`), `frontend/src/features/auth/pages/RegisterPage.tsx`, `VerificationPendingView.tsx` | Matches spec: atomic tenant + user (`pending_verification`) + owner membership + hashed verification token + Brevo SMTP email + `23505` conflict handling. Tested via `tests/auth.test.ts`. |
| `REQ-AUTH-002` | Email Verification & Resend | P0 | **Completed** | `modules/auth/auth.service.ts` (`verifyUserEmail`, `resendUserVerification`), `auth.routes.ts` (rate limits), `VerifyEmailPage.tsx` | Atomic single-use claim, generic `200` on resend, cooldown check (`isTokenInCooldown`), frontend verification & resend views. Tested via `tests/auth.test.ts`. |
| `REQ-AUTH-003` | Login & Server-Resolved Context | P0 | **Completed** | `modules/auth/auth.service.ts` (`loginUser`), `LoginPage.tsx` | Normalized email, `DUMMY_HASH` timing equalization, `suspended` & `pending_verification` `403` guards, DB-resolved membership & role, JWT (`15m`). Tested via `tests/auth.test.ts`. |
| `REQ-AUTH-004` | Current Token Auth Verification (`/auth/me`) | P0 | **Completed** | `modules/auth/auth.service.ts` (`getCurrentUser`), [AuthBootstrap.tsx](../frontend/src/features/auth/components/AuthBootstrap.tsx), [authSlice.ts](../frontend/src/store/authSlice.ts), [api-client.ts](../frontend/src/lib/api-client.ts) | Backend `GET /api/v1/auth/me` re-checks DB user/membership; frontend attaches Bearer JWT via `apiClient`, validates stored token into Redux on boot, and clears token on `401`. |
| `REQ-AUTH-005` | Password Reset (Backend + Frontend) | P0 | **Completed** | `modules/auth/auth.service.ts` (`requestPasswordReset`, `confirmPasswordReset`), `email.service.ts`, [ForgotPasswordPage.tsx](../frontend/src/features/auth/pages/ForgotPasswordPage.tsx), [ResetPasswordPage.tsx](../frontend/src/features/auth/pages/ResetPasswordPage.tsx), [LoginPage.tsx](../frontend/src/features/auth/pages/LoginPage.tsx) | Backend endpoints tested (`tests/auth.test.ts`); frontend `/forgot-password`, `/reset-password`, and `"Forgot password?"` link on `/login` implemented and verified via `lint`, `build`, and browser Visual QA. |
| `REQ-AUTH-006` | Session Refresh & Logout (Separate Track) | P2 | **Pending** | — | Deferred to a dedicated session-management update per `OrderPilot_RBAC_State_Machine_Plan_Update.md` §3. |
| `REQ-AUTH-007` | Auth Frontend & Route Guards | P0 | **Completed** | `RegisterPage.tsx`, `LoginPage.tsx`, `VerifyEmailPage.tsx`, `ForgotPasswordPage.tsx`, `ResetPasswordPage.tsx`, [RouteGuards.tsx](../frontend/src/features/auth/components/RouteGuards.tsx), [router.tsx](../frontend/src/app/router.tsx) | All 5 auth pages complete; `ProtectedRoute` guards `/` via Redux token state + `/api/v1/auth/me`; `GuestOnlyRoute` guards `/login`, `/register`, `/forgot-password`; `apiClient` attaches Bearer token & clears on `401`; Sign out clears token + cache. |
| `REQ-TEN-001` | Tenant Data Isolation (App + DB RLS) | P0 | **Partially Completed** | [rls.ts](../backend/src/db/rls.ts), [0004_windy_ghost_rider.sql](../backend/drizzle/0004_windy_ghost_rider.sql), [auth.middleware.ts](../backend/src/middleware/auth.middleware.ts), [tenant-isolation.test.ts](../backend/tests/tenant-isolation.test.ts) | Phase `2.2`–`2.3` foundation complete: non-superuser `orderpilot_app` role, `withTenantTx`/`withUserTx`/`assumeAppRole`, `FORCE ROW LEVEL SECURITY` + 4 policies on `tenant_memberships`, and 5 passing RLS isolation tests. Remaining: apply RLS policies to upcoming domain tables in Phases 2.4–7 and switch runtime `DATABASE_URL` to `orderpilot_app` in deployment. |
| `REQ-TEN-002` | Single-Business Membership Model | P0 | **Completed** | [schema.ts](../backend/src/db/schema.ts), [0003_odd_robbie_robertson.sql](../backend/drizzle/0003_odd_robbie_robertson.sql) | `tenant_memberships.user_id` enforces one business per user (`OrderPilot_RBAC_State_Machine_Plan_Update.md` §1.2 & §3), and `role` was migrated to `role_id` FK -> `roles.id`. |
| `REQ-TEN-003` | Server-Side Membership & Suspension Guard | P0 | **Completed** | [tenant.middleware.ts](../backend/src/middleware/tenant.middleware.ts), [rbac.middleware.ts](../backend/src/middleware/rbac.middleware.ts), [auth.service.ts](../backend/src/modules/auth/auth.service.ts), [tenant-isolation.test.ts](../backend/tests/tenant-isolation.test.ts) | `resolveTenantContext` verifies `accountType === "business_user"`, active `user.status`, active `tenant_memberships.status`, and active `tenants.status` via `withUserTx`, caches resolved permissions on `req.tenantContext`, and is reused automatically by `requirePermission()`. `login` and `getCurrentUser` also block suspended tenants (`403`). |
| `REQ-TEN-004` | Tenant Profile & Settings | P0 | **Completed (Backend)** | [schema.ts](../backend/src/db/schema.ts), `modules/tenants/`, [tenants.test.ts](../backend/tests/tenants.test.ts) | `tenants` stores `currency` (`INR`), `timezone` (`Asia/Kolkata`), `settings` (JSONB); `GET/PATCH /api/v1/tenant` complete and tested. Settings UI pending Phase `2.5`. |
| `REQ-TEN-005` | Employee Invitations & Onboarding | P0 | **Completed (Backend)** | [0005_parallel_mentallo.sql](../backend/drizzle/0005_parallel_mentallo.sql), [email.service.ts](../backend/src/services/email.service.ts), `modules/tenants/`, [tenants.test.ts](../backend/tests/tenants.test.ts) | `tenant_invitations` (`role_id` FK, partial unique pending index, `FORCE RLS` with `app.invite_token_hash` `SELECT`), `sendInvitationEmail`, `GET/POST/DELETE /api/v1/tenant/invitations`, and `POST /api/v1/tenant/invitations/accept` complete and tested. Team/AcceptInvite UI pending Phase `2.5`. |
| `REQ-TEN-006` | Team Member Management | P0 | **Completed (Backend)** | `modules/tenants/`, [rbac.ts](../backend/src/constants/rbac.ts), [tenants.test.ts](../backend/tests/tenants.test.ts) | `GET/PATCH/DELETE /api/v1/tenant/members` with `manager` `employees.manage`, owner-escalation guard, self-action guard, and row-locked last-active-owner guard complete and tested. Team UI pending Phase `2.5`. |
| `REQ-RBAC-001` | Database-Backed RBAC (`roles`, `permissions`, `role_permissions`) | P0 | **Completed (Foundation)** | [schema.ts](../backend/src/db/schema.ts), [rbac.ts](../backend/src/constants/rbac.ts), [rbac.seed.ts](../backend/src/db/seed/rbac.seed.ts), [rbac.middleware.ts](../backend/src/middleware/rbac.middleware.ts), `modules/auth/`, [rbac.test.ts](../backend/tests/rbac.test.ts) | Phase `0.5`–`0.8` complete: RBAC schema, idempotent seed, `register`/`login`/`getMe` role resolution via `role_id`, `requirePermission("...")` middleware, and 6 passing RBAC/isolation tests. Remaining: apply `requirePermission(...)` as tenant domain routes are built in Phases 2–7. |
| `REQ-CUST-001..002` | Customer Directory, CRUD & History | P0 | **Pending** | — | No `customers` table, APIs, or UI. |
| `REQ-PROD-001..002` | Product Catalog, Variants & Archival | P0 | **Pending** | — | No `products` or `product_variants` tables, APIs, or UI. |
| `REQ-INV-001..002` | Movement-Based Inventory & Atomic Stock | P0 | **Pending** | — | No `inventory` or `inventory_movements` tables, APIs, or UI. |
| `REQ-ORD-001..004` | Manual Orders, Order State Machine & History | P0 | **Pending** | — | No `orders`, `order_items`, `order_status_history`, `order_addresses` tables, state-machine service, or UI. |
| `REQ-PAY-001` | Payment State Machine & Reconciliation | P1 | **Pending** | — | No `payments`, `refunds`, or `payment_status_history` tables, reconciliation service, or UI. |
| `REQ-SHIP-001` | Fulfillment State Machine & Shipments | P1 | **Pending** | — | No `shipments` or `fulfillment_status_history` tables, fulfillment transition service, or UI. |
| `REQ-CHAN-001..003` | Sales Channels, Encrypted Creds & Webhooks | P1 | **Pending** | — | No `sales_channels`, `channel_credentials`, `external_order_mappings`, `webhook_events` tables, adapters, or UI. |
| `REQ-RET-001` | Returns & Refunds | P2 | **Pending** | — | No `returns`, `return_items`, or `refunds` tables, APIs, or UI. |
| `REQ-UI-001..002` | Business Dashboard Shell & Overview KPIs | P0 | **Partially Completed** | `frontend/src/features/dashboard/pages/DashboardPage.tsx`, `useHealth.ts` | `/` renders a minimal health-check card (`GET /api/health`) with `console.log` debugging. No sidebar, navigation, KPIs, or auth protection. |
| `REQ-RPT-001` | Operational & Financial Reports | P1 | **Pending** | — | No reporting endpoints or UI. |
| `REQ-NOTIF-001` | Notifications & Activity Logs | P1 | **Pending** | — | No `notifications` or `activity_logs` tables, services, or UI. |
| `REQ-ADM-001..003` | Platform Admin Panel & Subscriptions | P1/P2 | **Pending** | `schema.ts:36` (`accountType`) | `users.account_type` defaults to `"business_user"`, and `/register` enforces it, but no `platform_admin` middleware, audit trail, admin APIs, or admin UI exist. |
| `REQ-NFR-001` | Security Hardening | P0 | **Partially Completed** | `config.ts`, `app.ts` (`helmet`, `trust proxy`), `rateLimit.middleware.ts`, `token.ts` | CORS, `helmet`, `trust proxy`, Zod env validation, bcrypt(12), SHA-256 tokens, and Redis+memory rate limiting are implemented. **Remaining**: `channel_credentials` AES-256-GCM encryption (Phase 6) and production audit. |
| `REQ-NFR-002` | API Contract Consistency | P0 | **Completed** | [app.ts](../backend/src/app.ts), [response.ts](../backend/src/utils/response.ts), `middleware/{validate,error}.middleware.ts`, `modules/auth/`, `auth.api.ts`, `dashboard/api/api.ts` | `/api/v1/health` and `/api/v1/auth/*` return standardized `{ success, message, data/errors }` envelopes and frontend APIs consume `/api/v1/*`. Legacy `/api/*` aliases were removed from `app.ts`. |
| `REQ-NFR-003` | Modular Backend Structure | P0 | **Completed (Auth)** | `app.ts`, `server.ts`, `modules/auth/{routes,controller,service,validation}.ts` | `app` decoupled from `server`; auth refactored into `modules/auth/` with Zod validation & centralized `AppError` handling. Remaining domains follow this template in Phases 2–7. |
| `REQ-NFR-004` | Automated Testing & CI Gates | P0 | **Partially Completed** | [vitest.config.ts](../backend/vitest.config.ts), [rbac.test.ts](../backend/tests/rbac.test.ts), [auth.test.ts](../backend/tests/auth.test.ts), [tenant-isolation.test.ts](../backend/tests/tenant-isolation.test.ts), [tenants.test.ts](../backend/tests/tenants.test.ts) | Vitest + Supertest suite passing (`23/23` backend tests); `backend` & `frontend` `typecheck`/`build`/`lint` pass. Missing: remaining domain integration suites (Phases 3+), frontend tests, and CI workflow. |
| `REQ-NFR-005` | Accessibility & Visual QA | P0 | **Partially Completed** | `Alert.tsx`, `Button.tsx`, `FormField.tsx`, `Input.tsx`, `AuthLayout.tsx` | Auth components have solid ARIA attributes (`role="alert"`, `aria-invalid`, `aria-describedby`, `aria-busy`) and responsive layouts. Dashboard/feature pages not built yet; no automated Playwright QA checks in repo. |
| `REQ-NFR-006` | Observability & Graceful Shutdown | P0 | **Completed** | `backend/src/app.ts` (`requestLogger`, `/api/health`), `backend/src/server.ts` (`SIGINT`/`SIGTERM`) | Safe HTTP request logger (`method`, `path`, `statusCode`, `durationMs` without query/headers), `/api/health` (`SELECT 1`), and graceful shutdown (`closeIdleConnections()` + 10s watchdog) are implemented. |

---

## 4. Verified Bugs, Incomplete Workflows & Architectural Issues

### 4.1 Resolved in Phase 0.1–0.4 & Remaining Defects
1. **✅ Resolved (`0.1`) — Frontend TypeScript Build Failure (`frontend/tsconfig.app.json`)**: Removed deprecated `"baseUrl": "."` while keeping `"paths": { "@/*": ["./src/*"] }`; `npm run build` now succeeds.
2. **✅ Resolved (`0.2`) — `frontend/.env.example` Typo & Debug Log**: Fixed `VITE_API_URL=http://localhost:5000` and removed `console.log` from `DashboardPage.tsx`.
3. **✅ Resolved (`0.3`) — Combined `app` + `server` Entrypoint & Missing `helmet` / Request Logger**: Extracted `createApp()`/`app` to `backend/src/app.ts` with `helmet()`, `trust proxy`, and PII-safe `requestLogger`.
4. **✅ Resolved (`0.4`) — `resetPassword` Transaction Lock & Shared Cooldown**: Pre-validated token/user status and moved `bcrypt.hash` outside `db.transaction`, added rollback on 403 inside tx, and added `PASSWORD_RESET_COOLDOWN_SECONDS`.
5. **✅ Resolved (`0.5`–`0.8`) — `tenant_memberships.role` -> `role_id` Normalization & RBAC Suite**:
   - `0.5` schema & migration ([schema.ts](../backend/src/db/schema.ts), [0003_odd_robbie_robertson.sql](../backend/drizzle/0003_odd_robbie_robertson.sql)), `0.6` idempotent seed ([rbac.ts](../backend/src/constants/rbac.ts), [rbac.seed.ts](../backend/src/db/seed/rbac.seed.ts)), `0.7` auth role resolution + `requirePermission()` middleware ([auth.service.ts](../backend/src/modules/auth/auth.service.ts), [rbac.middleware.ts](../backend/src/middleware/rbac.middleware.ts)), and `0.8` Vitest + Supertest RBAC suite ([rbac.test.ts](../backend/tests/rbac.test.ts) — `6/6` passing) are complete.
6. **✅ Resolved (`1.1`–`1.2`) — Monolithic `auth.controller.ts`, `/api/v1` Envelope & Auth Integration Tests**:
   - Refactored into `modules/auth/{validation,service,controller,routes}.ts` with `validateBody`, `AppError`, `errorHandler`, and standardized `/api/v1/*` envelopes, covered by `tests/auth.test.ts` (`6/6` passing).
7. **✅ Resolved (`2.1`–`2.3`) — Active Membership Guard, Tenant Suspension & RLS Isolation Foundation**:
   - Added `tenants.status`, `orderpilot_app` non-superuser role, `withTenantTx`/`withUserTx`/`assumeAppRole` (`db/rls.ts`), `resolveTenantContext` (`middleware/tenant.middleware.ts`), unified `requirePermission()` reuse, restored `tenantId` filter in `findActiveMembership`, and verified via `tests/tenant-isolation.test.ts` (`5/5` passing).
8. **`[LOW]` `VerifyEmailPage.tsx:64` Effect Dependency**:
   - `VerifyEmailPage.tsx` passes `verifyMutation` (unstable object reference) in `useEffect` deps (mitigated by `attemptedTokenRef`).
9. **`[LOW]` `drizzle.config.ts` Fails Without `.env`**:
   - Importing `./src/config/config.js` triggers `envSchema.parse(process.env)`, preventing offline `drizzle-kit check` when `DATABASE_URL` is unset.
10. **`[LOW]` Stale Linux Paths in `backend/src/docs/fixes.md`**:
   - Links point to `file:///home/aakash/Documents/OrderPilot/...` instead of relative repo links.

### 4.2 Incomplete Workflows
1. **Domain Route Authorization & RLS Rollout**: `resolveTenantContext`, `requirePermission()`, and `withTenantTx` are implemented and tested; remaining work is wiring them into upcoming tenant/domain routes and tables in Phases `2.4`–`7`.

### 4.3 Architectural & Documentation Gaps
1. **Migration `0004` Pending on Local Dev DB**: `0004_windy_ghost_rider.sql` is applied to `orderpilot_test`; run `npm run db:migrate` against the local dev `orderpilot` DB before starting dev traffic.
2. **Two Competing Requirement Files**: `Orderpilot/requirement.md` (updated summary) and `Orderpilot/tasks/requirement.md` (untracked master draft) are unified in [REQUIREMENTS.md](./REQUIREMENTS.md).
