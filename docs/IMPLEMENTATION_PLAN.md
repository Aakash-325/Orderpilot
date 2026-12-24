# OrderPilot — Prioritized Implementation Plan

**Goal:** Take OrderPilot from the current foundation/auth codebase to a production-ready, multi-tenant B2B SaaS platform in a strict dependency-safe sequence without unnecessary complexity.

> [!NOTE]
> **Updated per [OrderPilot_RBAC_State_Machine_Plan_Update.md](./OrderPilot_RBAC_State_Machine_Plan_Update.md):**
> - **RBAC** (`roles`, `permissions`, `role_permissions`, `tenant_memberships.role_id`, `requirePermission()`) is moved into **Phase 0** for immediate implementation.
> - **Separate Order, Payment, and Fulfillment State Machines** (with append-only status history across all three lifecycles) are integrated into **Phase 4** and **Phase 5**.
> - **One-User-One-Business Model Retained:** `tenant_memberships` preserves one business per user; multi-business membership and workspace switching are **out of scope**.
> - **Separate Track:** Refresh-token session management is deferred to its own dedicated update rather than bundled into RBAC/state-machine work.

---

## 1. Execution Dependency Sequence

```text
Phase 0: Immediate Stabilization, Bug Fixes & RBAC Foundation  ◄── CURRENT TARGET
   │  (Fix TS build, .env.example, app/server split, Helmet, resetPassword tx fix,
   │   roles/permissions/role_permissions + tenant_memberships.role_id + seed + requirePermission)
   ▼
Phase 1: Complete Auth UI, Protected Routes & Automated Test Harness
   │  (Frontend reset-password, AuthContext + apiClient Bearer + guards, Supertest auth & RBAC suites)
   ▼
Phase 2: Multi-Tenant RLS, Active Membership Guard & Team Management
   │  (tenant.middleware active check, PostgreSQL RLS + non-superuser role, Invitations assigning role_id)
   ▼
Phase 3: Core Catalog & Customer Domain
   │  (Customers, Products, Variants, Movement-based Inventory + RLS + RBAC + UI)
   ▼
Phase 4: Canonical Order Lifecycle & Order State Machine
   │  (Orders with 3 independent statuses, Order State Machine, order_status_history, Concurrency locking + UI)
   ▼
Phase 5: Payments, Fulfillment State Machines & Live Business Dashboard
   │  (Payment & Fulfillment State Machines + history tables, Partial payments/refunds/fulfillment, Overview KPIs)
   ▼
Phase 6: Sales Channel Integrations & Async Webhook Ingestion
   │  (Encrypted credentials, Adapter pipeline reusing State-Machine services, Webhook deduplication)
   ▼
Phase 7: Returns, Reporting, Notifications & Platform Admin Panel
   │  (Returns/Refunds, CSV Reports, Activity Logs, Privileged Admin Dashboard)
   ▼
Phase 8: E2E QA, Production Hardening & Launch
      (Playwright E2E, Visual QA, Load/Security checks, CI/CD, Backups, Production Deploy)
```

---

## 2. Detailed Step-by-Step Roadmap

### Phase 0 — Immediate Stabilization, Bug Fixes & RBAC Foundation *(Target: Complete Today)*
*Fixes verified defects and establishes database-backed RBAC (`roles`, `permissions`, `role_permissions`, `tenant_memberships.role_id`) before building new domain modules.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `0.1` | ✅ **Done** — Fix frontend TypeScript 6.0 `baseUrl` deprecation error | None | `frontend/tsconfig.app.json` | `npm run build` (`tsc -b && vite build`) exits `0` cleanly. |
| `0.2` | ✅ **Done** — Fix broken `VITE_API_URL` typo & remove debug `console.log` | None | `frontend/.env.example`, `frontend/src/features/dashboard/pages/DashboardPage.tsx` | `.env.example` reads `VITE_API_URL=http://localhost:5000`; `console.log` removed. |
| `0.3` | ✅ **Done** — Decouple Express `app` from `server.ts` & add security middleware | None | `backend/src/app.ts` (new), `backend/src/server.ts`, `backend/package.json` | `app.ts` exports configured Express app (with `helmet`, `trust proxy`, safe request logging, CORS, routes, 404/error handlers) without calling `.listen()`; `server.ts` handles DB/Redis connect, `.listen()`, and graceful shutdown. |
| `0.4` | ✅ **Done** — Fix `resetPassword` transaction & separate cooldown config | None | `backend/src/controllers/auth.controller.ts`, `backend/src/config/config.ts`, `backend/.env.example` | Validate user status before burning token (or rollback tx on 403); run `bcrypt.hash` outside DB transaction; add `PASSWORD_RESET_COOLDOWN_SECONDS`. |
| `0.5` | ✅ **Done** — Implement RBAC schema (`roles`, `permissions`, `role_permissions`) & `tenant_memberships.role_id` | None | `backend/src/db/schema.ts`, `backend/drizzle/0003_odd_robbie_robertson.sql` | Migration creates `roles`, `permissions`, `role_permissions` (unique `(role_id, permission_id)`), backfills/migrates `tenant_memberships.role` to `role_id` FK (`NOT NULL`), and keeps one-user-one-business `user_id` uniqueness. |
| `0.6` | ✅ **Done** — Create idempotent RBAC seed & permission catalog | `0.5` | `backend/src/db/seed/rbac.seed.ts`, `backend/src/constants/rbac.ts`, `backend/package.json` | Repeatable seed populates `owner`, `manager`, `employee` (`is_system = true`) and 21 MVP permission codes (`orders.*`, `products.*`, `customers.*`, `inventory.*`, `payments.*`, `shipments.*`, `employees.*`, `reports.view`, `settings.manage`). App logic references stable codes, never hardcoded DB UUIDs. |
| `0.7` | ✅ **Done** — Update `register`, `login`, `/me` & add `requirePermission()` middleware | `0.3`, `0.5`, `0.6` | `backend/src/controllers/auth.controller.ts`, `backend/src/middleware/rbac.middleware.ts` | `register` assigns seeded `owner` `role_id`; `login` & `/me` resolve `role.code` via `role_id`; `requirePermission("...")` resolves user -> active membership -> `role_id` -> `role_permissions` and enforces `403` when missing (keeping `platform_admin` strictly separate). |
| `0.8` | ✅ **Done** — Phase 0 verification: Vitest harness + RBAC & build checks | `0.1`–`0.7` | `backend/vitest.config.ts`, `backend/tests/rbac.test.ts` | `backend` `typecheck`, `build`, `db:migrate`, repeatable RBAC seed, and `frontend` `build` & `lint` all pass; 6/6 Vitest RBAC tests verify seed idempotency, `register`/`login`/`/me` role resolution, Owner/Manager/Employee allow & deny, `platform_admin`/suspended rejection, and cross-tenant isolation. |

---

### Phase 1 — Complete Auth UI, Protected Routes & Auth Integration Tests
*Closes remaining P0 auth UI gaps and tests all auth endpoints.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `1.1` | ✅ **Done** — Write Supertest integration tests for existing auth endpoints | `0.3`, `0.4`, `0.8` | `backend/tests/auth.test.ts`, `backend/tests/setup.ts` | Tests run against isolated test PostgreSQL DB covering register (including `owner` `role_id`), duplicate `409`, verify-email, resend cooldown/429, login 401/403 guards, forgot/reset password, `/me`, and `/api/v1` envelopes. |
| `1.2` | ✅ **Done** — Refactor `auth.controller.ts` into `modules/auth/` & standardize `/api/v1` | `1.1` | `backend/src/modules/auth/{routes,controller,service,validation}.ts`, `backend/src/utils/{response,errors}.ts`, `backend/src/middleware/{validate,error}.middleware.ts` | Thin controllers, pure service functions, Zod validation middleware, standardized `/api/v1` envelope (retaining `/api/auth` & `/api/health` compatibility aliases for existing frontend), all `1.1` + `0.8` tests passing. |
| `1.3` | ✅ **Done** — Build Frontend Forgot Password & Reset Password pages | `0.1`, `0.2` | `frontend/src/features/auth/{pages,schemas,api,hooks}`, `router.tsx`, `LoginPage.tsx`, `FormField.tsx` | `/forgot-password` and `/reset-password?token=...` implemented per `resetPassword.md`; `"Forgot password?"` link added on `LoginPage.tsx`; verified via `lint`, `build`, and Playwright browser Visual QA (desktop + mobile). |
| `1.4` | ✅ **Done** — Implement Frontend Token Auth Redux Store, `apiClient` Bearer Interceptor & Route Guards | `0.7`, `1.3` | `frontend/src/store/{index,authSlice,hooks}.ts`, `frontend/src/lib/{auth-token,api-client}.ts`, `frontend/src/features/auth/components/{AuthBootstrap,RouteGuards}.tsx`, `router.tsx`, `LoginPage.tsx`, `DashboardPage.tsx` | `apiClient` attaches Bearer JWT and clears stored token on `401`; `/` protected by `ProtectedRoute` validating token via `GET /api/v1/auth/me` into Redux (`authSlice`); `/login`, `/register`, `/forgot-password` wrapped in `GuestOnlyRoute`; `logout()` clears local token, Redux state & query cache; frontend migrated to `/api/v1/*`. |

---

### Phase 2 — Multi-Tenant RLS, Active Membership Guard & Team Management
*Enforces PostgreSQL Row-Level Security and role-based employee onboarding.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `2.1` | ✅ **Done** — Implement `tenant.middleware.ts` active-membership & tenant guard | `0.7`, `1.2` | `backend/src/middleware/tenant.middleware.ts`, `backend/src/middleware/rbac.middleware.ts`, `backend/src/middleware/auth.middleware.ts` | Every protected tenant request verifies active `user.status`, active `tenant_memberships`, active `tenants.status`, and resolves `role_id` -> permissions into `req.tenantContext` server-side; `requirePermission()` reuses `req.tenantContext` without extra queries. |
| `2.2` | ✅ **Done** — Configure PostgreSQL Row-Level Security (RLS) & `withTenantTx` wrapper | `2.1` | `backend/src/db/rls.ts`, `backend/drizzle/0004_windy_ghost_rider.sql`, `backend/src/db/schema.ts`, `backend/src/modules/auth/auth.service.ts`, `DEPLOYMENT_GUIDE.md` | Non-superuser app role (`orderpilot_app`) created (`NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`); `tenants.status` added; `withTenantTx`/`withUserTx`/`assumeAppRole` helpers added; `ENABLE`/`FORCE ROW LEVEL SECURITY` + 4 policies active on `tenant_memberships`. |
| `2.3` | ✅ **Done** — Write cross-tenant & RLS isolation tests | `2.2` | `backend/tests/tenant-isolation.test.ts` | 5/5 tests pass proving `orderpilot_app` lacks `SUPERUSER`/`BYPASSRLS`, unset context fails closed, cross-tenant `SELECT`/`INSERT`/`UPDATE`/`DELETE` blocked via RLS with no pool leakage, `setUserContext` allows `SELECT` only, and `resolveTenantContext` blocks suspended tenants (`403`) & cross-tenant access (`403`). |
| `2.4` | ✅ **Done** — Implement Tenant Profile, Invitations (`role_id`) & Member Management APIs | `0.6`, `2.1`, `2.2` | `backend/src/modules/tenants/`, `schema.ts`, `0005_parallel_mentallo.sql`, `email.service.ts`, `auth.service.ts`, `tests/tenants.test.ts` | `tenants` extended (`currency`, `timezone`, `settings`); `tenant_invitations` with `role_id` FK, partial unique pending index & RLS (`app.current_tenant_id` / `app.invite_token_hash`); 9 `/api/v1/tenant` endpoints with `manager` `employees.manage` + owner-escalation & last-owner guards; `permissions` returned in `login`/`/me`; 6/6 integration & RLS tests passing (23/23 total). |
| `2.5` | Build Business App Shell, Team Page & Settings Page | `1.4`, `2.4` | `frontend/src/components/layout/`, `frontend/src/features/team/`, `settings/`, `AcceptInvitePage.tsx` | Responsive sidebar + mobile drawer, workspace badge, logout, Team invite/role assignment (`Owner`, `Manager`, `Employee`), and Workspace Settings UI verified via browser QA. |

---

### Phase 3 — Core Catalog & Customer Domain
*Builds tenant-isolated master data protected by RBAC and RLS.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `3.1` | Add `customers`, `products`, `product_variants` tables + RLS | `2.2` | `backend/src/db/schema/`, `backend/drizzle/` | Composite tenant-safe FKs, `UNIQUE (tenant_id, sku)`, `NUMERIC(12,2)` money columns, RLS enabled. |
| `3.2` | Add `inventory` & `inventory_movements` tables + RLS | `3.1` | `backend/src/db/schema/`, `backend/drizzle/` | Tracks stock quantities with atomic updates; every adjustment writes an immutable movement row inside DB transaction. |
| `3.3` | Implement Customers, Products & Inventory backend modules | `0.7`, `3.1`, `3.2` | `backend/src/modules/{customers,products,inventory}/` | Full CRUD, search/pagination, variant creation, atomic stock adjustments, `requirePermission(...)` enforcement, and RBAC + cross-tenant tests. |
| `3.4` | Build Customers, Products & Inventory frontend features | `2.5`, `3.3` | `frontend/src/features/{customers,products,inventory}/` | Searchable tables, create/edit forms with Zod+RHF, variant manager, stock adjustment modal, low-stock indicators, browser QA passed. |

---

### Phase 4 — Canonical Order Lifecycle & Order State Machine
*Delivers manual order creation and the validated order-level state machine.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `4.1` | Add `orders`, `order_items`, `order_status_history`, `order_addresses` + RLS | `3.2` | `backend/src/db/schema/`, `backend/drizzle/` | `orders` stores three independent columns: `order_status` (`pending \| confirmed \| processing \| completed \| cancelled`), `payment_status` (`unpaid \| partially_paid \| paid \| partially_refunded \| refunded`), and `fulfillment_status` (`unfulfilled \| partially_fulfilled \| fulfilled`). `UNIQUE (tenant_id, order_number)`, tenant-safe FKs, `NUMERIC` totals, append-only `order_status_history`, RLS enabled. |
| `4.2` | Implement `OrderService` & **Order State Machine** | `4.1` | `backend/src/modules/orders/` | Server-side price lookup & total calculation; item & address snapshots; centralized order state machine (`pending -> confirmed\|cancelled`, `confirmed -> processing\|cancelled`, `processing -> completed\|cancelled*`); row-locked/conditional concurrency-safe transitions; cancellation validates payment/fulfillment state without silently erasing payments/shipments; append-only `order_status_history`; RBAC (`orders.*`) + state-machine tests (valid/invalid transitions, concurrency, cancellation edge cases). |
| `4.3` | Build Manual Order Creation & Orders Management UI | `3.4`, `4.2` | `frontend/src/features/orders/` | Multi-line order builder (customer picker/inline create, product/variant picker, server-verified totals), order list with independent order/payment/fulfillment status badges & filters, order detail timeline + validated status transition actions, browser QA passed. |

---

### Phase 5 — Payments, Fulfillment State Machines & Live Business Dashboard
*Implements independent payment and fulfillment state machines, audit histories, and replaces the dashboard placeholder.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `5.1` | Add `payments`, `refunds`, `shipments` & payment/fulfillment status history tables + RLS | `4.1` | `backend/src/db/schema/`, `backend/drizzle/` | Individual payment attempt records (`pending \| succeeded \| failed`) separate from order-level `payment_status`; `refunds` table; `shipments`/fulfillment records; append-only `payment_status_history` & `fulfillment_status_history` (or unified `order_lifecycle_history`) + RLS. |
| `5.2` | Implement **Payment State Machine** & Reconciliation Service | `4.2`, `5.1` | `backend/src/modules/payments/` | Records payments & refunds inside row-locked transactions; reconciles order-level `payment_status` (`unpaid -> partially_paid \| paid -> partially_refunded \| refunded`) strictly from succeeded payments/refunds vs amount due; failed attempts never mark order paid; cancellation never auto-refunds; tests for partial payments, partial refunds, and failed attempts. |
| `5.3` | Implement **Fulfillment State Machine** & Shipping Service | `4.2`, `5.1` | `backend/src/modules/shipping/` | Supports item/quantity-level partial & full fulfillment (`unfulfilled -> partially_fulfilled \| fulfilled`); detailed carrier events stay on `shipments`; payment status never triggers fulfillment; tests for partial fulfillment & invalid transitions. |
| `5.4` | Implement Dashboard Overview KPIs API (`GET /api/v1/reports/overview`) | `4.2`, `5.2`, `5.3` | `backend/src/modules/reports/` | Protected by `requirePermission("reports.view")`; returns tenant-scoped order counts by status, revenue, pending/partial payments, low-stock items, and recent orders. |
| `5.5` | Replace Dashboard placeholder with live Overview, Payments & Shipping UI | `4.3`, `5.2`, `5.3`, `5.4` | `frontend/src/features/{dashboard,payments,shipping}/` | Live KPI cards, revenue chart, recent orders table, low-stock alerts, payment/refund & shipment/fulfillment drawers in Order Detail, browser QA passed. |

---

### Phase 6 — Sales Channel Integrations & Async Webhook Ingestion
*Connects external social/store channels using the same canonical order & state-machine services.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `6.1` | Add `sales_channels`, `channel_credentials`, `external_order_mappings`, `webhook_events` + RLS | `4.1` | `backend/src/db/schema/`, `backend/drizzle/` | `UNIQUE (channel_id, external_order_id)`; encrypted credentials column; webhook deduplication indexes. |
| `6.2` | Implement AES-256-GCM credential encryption & `ChannelAdapter` interface | `6.1` | `backend/src/utils/crypto.ts`, `backend/src/modules/channels/` | Master key via `CHANNEL_ENCRYPTION_KEY` env var; credentials never returned in API responses; RBAC `channels.manage`. |
| `6.3` | Implement Webhook Receiver + Async Processor | `4.2`, `5.2`, `5.3`, `6.2` | `backend/src/modules/webhooks/`, `backend/src/workers/` | Verifies provider signature, records `webhook_events`, normalizes into `OrderService` and the centralized order/payment/fulfillment state-machine transition services (never bypassing validation). |
| `6.4` | Build Channels Management UI | `5.5`, `6.3` | `frontend/src/features/channels/` | Connect/disconnect channels, inspect connection status and failed webhook logs, browser QA passed. |

---

### Phase 7 — Reporting, Notifications & Platform Admin Panel
*Adds P1/P2 operational depth and internal SaaS operator tooling.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `7.1` | Implement `activity_logs` & `notifications` | `2.1` | `backend/src/modules/{audit,notifications}/` | Sensitive mutations emit structured audit records; UI notification bell/feed. |
| `7.2` | Implement Reports module & CSV exports | `5.4` | `backend/src/modules/reports/`, `frontend/src/features/reports/` | Sales by channel/period, product performance, inventory movement export. |
| `7.3` | Implement Platform Admin APIs & Admin Dashboard UI | `2.1`, `7.1` | `backend/src/modules/admin/`, `frontend/src/features/admin/` | Strict `requirePlatformAdmin` guard (`accountType === "platform_admin"`) separate from tenant RBAC; tenant list, suspend/activate tenant, platform usage metrics, webhook failure viewer, mandatory admin audit logging. |

---

### Phase 8 — E2E QA, Production Hardening & Deployment
*Validates production readiness and deploys safely.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `8.1` | Add Playwright E2E test suite covering core user journeys | `5.5`, `7.3` | `frontend/e2e/` | Automated E2E tests pass for Register -> Verify -> Login -> Invite (Role) -> RBAC Deny Check -> Create Product/Customer -> Create Manual Order -> Pay & Fulfill -> Cross-tenant denial. |
| `8.2` | Security & performance audit | `8.1` | `backend/`, `frontend/` | OWASP checklist, `npm audit`, DB query plan / index check, bundle size check. |
| `8.3` | Set up CI/CD pipeline & container/deployment manifests | `8.1` | `.github/workflows/`, `Dockerfile`s | CI runs typecheck, lint, build, migration check, and test suites on every PR. |
| `8.4` | Provision production PostgreSQL (with RLS role), Redis, SMTP & deploy | `8.2`, `8.3` | See [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md) | Automated backups verified via test restore; `/api/health` green; monitoring & error alerting active. |

---

## 3. Open Decisions Requiring Confirmation

Per [OrderPilot_RBAC_State_Machine_Plan_Update.md](./OrderPilot_RBAC_State_Machine_Plan_Update.md) §4.10, these unresolved business rules must be confirmed before finalizing seed data and transition rules:
1. **Employee & Manager Default Permission Matrix (Phase 0.6):** Confirm exact permissions for `manager` (e.g., whether `employees.manage` or `settings.manage` is granted) and `employee` (e.g., `orders.view`, `orders.create`, `orders.update`, `customers.view`, `products.view`, vs. `orders.cancel` and `reports.view`).
2. **`processing -> cancelled` Rule (Phase 4.2):** Confirm whether an order in `processing` can be cancelled, and under what payment/fulfillment conditions (e.g., blocked once `partially_fulfilled` or `fulfilled`, or requiring explicit manager/owner permission).
3. **Partial Fulfillment Completion Rule (Phase 5.3):** Confirm how item cancellations/unavailable quantities affect the transition from `partially_fulfilled` to `fulfilled`.
4. **Refresh-Token Management (Separate Track):** Confirm timing and token-rotation mechanism (HTTP-only cookie vs. JSON token) in a dedicated auth-session plan update.
