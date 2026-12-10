# OrderPilot — Prioritized Implementation Plan

**Goal:** Take OrderPilot from the current foundation/auth codebase to a production-ready, multi-tenant B2B SaaS platform in a strict dependency-safe sequence without unnecessary complexity.

---

## 1. Execution Dependency Sequence

```text
Phase 0: Immediate Stabilization & Bug Fixes
   │  (Fix TS build, .env.example, app/server split, Helmet, resetPassword tx fix)
   ▼
Phase 1: Complete Auth, Session Lifecycle & Test Harness
   │  (Frontend reset-password, AuthContext + guards, refresh/logout, Vitest+Supertest)
   ▼
Phase 2: Multi-Tenant RLS, Membership Fix & Team Management
   │  (Fix UNIQUE(tenant_id, user_id), active membership guard, RLS policies, Invitations)
   ▼
Phase 3: Core Catalog & Customer Domain
   │  (Customers, Products, Variants, Movement-based Inventory + RLS + UI)
   ▼
Phase 4: Canonical Order Lifecycle & Manual Order Management
   │  (Orders, Items, History, Addresses, Server totals, Atomic stock reservation + UI)
   ▼
Phase 5: Payments, Shipping & Live Business Dashboard
   │  (Payments, Shipments, Overview KPIs replacing health placeholder, App Shell UI)
   ▼
Phase 6: Sales Channel Integrations & Async Webhooks
   │  (Encrypted credentials, Adapter pipeline, Webhook deduplication, Redis job retries)
   ▼
Phase 7: Returns, Reporting, Notifications & Platform Admin Panel
   │  (Returns/Refunds, CSV Reports, Activity Logs, Privileged Admin Dashboard)
   ▼
Phase 8: E2E QA, Production Hardening & Launch
      (Playwright E2E, Visual QA, Load/Security checks, CI/CD, Backups, Production Deploy)
```

---

## 2. Detailed Step-by-Step Roadmap

### Phase 0 — Immediate Stabilization & Bug Fixes (Prerequisite for all work)
*Fixes verified defects before building new features.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `0.1` | Fix frontend TypeScript 6.0 `baseUrl` deprecation error | None | `frontend/tsconfig.app.json` | `npm run build` (`tsc -b && vite build`) exits `0`; remove `baseUrl` or migrate `paths` cleanly (`"@/*": ["./src/*"]` works in TS6 without `baseUrl` or with `ignoreDeprecations: "6.0"`). |
| `0.2` | Fix broken `VITE_API_URL` typo & clean debug log | None | `frontend/.env.example`, `frontend/src/features/dashboard/pages/DashboardPage.tsx` | `.env.example` reads `VITE_API_URL=http://localhost:5000`; `console.log` removed. |
| `0.3` | Decouple Express `app` from `server.ts` | None | `backend/src/app.ts` (new), `backend/src/server.ts` | `app.ts` exports configured Express app without listening; `server.ts` handles DB/Redis connect, `.listen()`, and shutdown. |
| `0.4` | Add `helmet`, `trust proxy`, and request logging | `0.3` | `backend/package.json`, `backend/src/app.ts` | Security headers active on all responses; `app.set("trust proxy", 1)` enabled; HTTP requests logged without auth headers/PII. |
| `0.5` | Fix `resetPassword` transaction & cooldown config | None | `backend/src/controllers/auth.controller.ts`, `backend/src/config/config.ts`, `backend/.env.example` | Validate user status before burning token (or throw inside tx on 403 to rollback); run `bcrypt.hash` outside DB transaction; add `PASSWORD_RESET_COOLDOWN_SECONDS`. |
| `0.6` | Standardize API v1 routing & response helper | `0.3` | `backend/src/app.ts`, `backend/src/utils/response.ts` (new) | Mount `/api/v1` prefix (keeping temporary `/api/auth` & `/api/health` aliases until frontend migrates); standardize `{ success, message, data/errors }` response helper. |

---

### Phase 1 — Complete Auth, Session Lifecycle & Automated Test Harness
*Closes all P0 auth gaps and establishes Supertest/Vitest safety nets.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `1.1` | Set up Vitest + Supertest + isolated test DB workflow | `0.3` | `backend/package.json`, `backend/vitest.config.ts`, `backend/tests/setup.ts` | `npm test` runs real Vitest suites against a test PostgreSQL database (never production/dev DB). |
| `1.2` | Write auth integration tests for existing endpoints | `1.1`, `0.5` | `backend/tests/auth.test.ts` | Tests cover register, duplicate `409`, verify-email, resend cooldown, login timing/403 guards, forgot/reset password, and `/me`. |
| `1.3` | Implement `refresh_tokens`, `POST /auth/refresh`, and `POST /auth/logout` | `1.1` | `backend/src/db/schema.ts`, `drizzle/`, `modules/auth/` | Refresh tokens stored as SHA-256 hashes with expiry & `revoked_at`; rotation invalidates prior token; logout revokes refresh token. |
| `1.4` | Refactor `auth.controller.ts` into `modules/auth/` | `1.2` | `backend/src/modules/auth/{routes,controller,service,validation}.ts` | Thin controller, pure service functions, Zod validation middleware, all `1.2` tests passing. |
| `1.5` | Build Frontend Forgot Password & Reset Password pages | `0.1`, `0.6` | `frontend/src/features/auth/{pages,schemas,api,hooks}`, `router.tsx`, `LoginPage.tsx` | `/forgot-password` and `/reset-password?token=...` implemented per `resetPassword.md`; `"Forgot password?"` link added on `LoginPage.tsx`; verified in browser (mobile + desktop). |
| `1.6` | Implement Frontend Auth Context, `apiClient` Interceptor & Route Guards | `1.3`, `1.5` | `frontend/src/lib/api-client.ts`, `frontend/src/features/auth/context/`, `frontend/src/app/router.tsx` | `apiClient` attaches Bearer JWT, handles `401` refresh/logout cleanly; `/` protected by auth guard hydrating from `GET /auth/me`; `/login` & `/register` redirect authenticated users to `/`. |

---

### Phase 2 — Multi-Tenant RLS, Membership Fix & Team Management
*Establishes unbreakable database + application multi-tenant isolation before business entities.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `2.1` | Fix `tenant_memberships` unique constraint | `1.4` | `backend/src/db/schema.ts`, `backend/drizzle/` | Migration drops `tenant_memberships_user_id_unique` and creates `UNIQUE (tenant_id, user_id)`. |
| `2.2` | Implement `tenant.middleware.ts` & RBAC permission map | `1.4`, `2.1` | `backend/src/middleware/tenant.middleware.ts`, `authorization.middleware.ts` | Every protected tenant request verifies active `user.status`, active `tenant_memberships`, and non-suspended tenant; attaches trusted `req.tenantContext`; enforces role permissions. |
| `2.3` | Configure PostgreSQL Row-Level Security (RLS) & transaction wrapper | `2.1`, `2.2` | `backend/src/db/rls.ts`, `backend/drizzle/`, `DEPLOYMENT_GUIDE.md` | Non-superuser app role (`orderpilot_app`) configured; `withTenantTx(tenantId, fn)` runs `setTenantContext` (`set_config('app.current_tenant_id', ..., true)`); RLS policies active on `tenant_memberships` and template ready for all new tables. |
| `2.4` | Write cross-tenant & RLS isolation tests | `2.3` | `backend/tests/tenant-isolation.test.ts` | Proves Tenant A cannot read/write Tenant B records via API or raw SQL under `orderpilot_app` role. |
| `2.5` | Implement Tenant Profile, Invitations & Member Management APIs | `2.2`, `2.3` | `backend/src/modules/tenants/`, `schema.ts`, `email.service.ts` | `tenant_invitations` table + `GET/PATCH /tenant`, `POST /tenant/invitations`, `POST /tenant/invitations/accept`, `GET/PATCH/DELETE /tenant/members` (prevents removing last owner) + tests. |
| `2.6` | Build Business App Shell, Team Page & Settings Page | `1.6`, `2.5` | `frontend/src/components/layout/`, `frontend/src/features/team/`, `settings/`, `AcceptInvitePage.tsx` | Responsive sidebar + mobile drawer, workspace badge, logout, Team invite/role management, and Workspace Settings UI verified via browser QA. |

---

### Phase 3 — Core Catalog & Customer Domain
*Builds tenant-isolated master data needed to place orders.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `3.1` | Add `customers`, `products`, `product_variants` tables + RLS | `2.3` | `backend/src/db/schema/`, `backend/drizzle/` | Composite tenant-safe FKs, `UNIQUE (tenant_id, sku)`, `NUMERIC(12,2)` money columns, RLS enabled. |
| `3.2` | Add `inventory` & `inventory_movements` tables + RLS | `3.1` | `backend/src/db/schema/`, `backend/drizzle/` | Tracks `on_hand` and `reserved`; every adjustment writes immutable movement row inside DB transaction. |
| `3.3` | Implement Customers, Products & Inventory backend modules | `3.1`, `3.2` | `backend/src/modules/{customers,products,inventory}/` | Full CRUD, search/pagination, variant creation, atomic stock adjustments, RBAC enforcement, and cross-tenant tests. |
| `3.4` | Build Customers, Products & Inventory frontend features | `2.6`, `3.3` | `frontend/src/features/{customers,products,inventory}/` | Searchable tables, create/edit forms with Zod+RHF, variant manager, stock adjustment modal, low-stock indicators, browser QA passed. |

---

### Phase 4 — Canonical Order Lifecycle & Manual Orders
*Delivers the central OrderPilot business value.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `4.1` | Add `orders`, `order_items`, `order_status_history`, `order_addresses` + RLS | `3.2` | `backend/src/db/schema/`, `backend/drizzle/` | `UNIQUE (tenant_id, order_number)`, tenant-safe FKs, `NUMERIC` totals, RLS enabled. |
| `4.2` | Implement `OrderService` (transactional manual order & state machine) | `4.1` | `backend/src/modules/orders/` | Server-side price lookup & total calculation; item & address snapshots; atomic stock reservation on confirm; stock release on cancel; deduction on ship; validated state transitions + history audit; comprehensive tests (oversell, cross-tenant, totals). |
| `4.3` | Build Manual Order Creation & Orders Management UI | `3.4`, `4.2` | `frontend/src/features/orders/` | Multi-line order builder (customer picker/inline create, product/variant picker, live server/client preview), order list with status tabs/filters, order detail timeline + status actions, browser QA passed. |

---

### Phase 5 — Payments, Shipping & Live Business Overview Dashboard
*Completes the end-to-end fulfillment & cashflow loop.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `5.1` | Add `payments` & `shipments` tables + RLS | `4.1` | `backend/src/db/schema/`, `backend/drizzle/` | Independent `payment_status` and `fulfillment_status` tracking; RLS enabled. |
| `5.2` | Implement Payments & Shipping backend modules | `4.2`, `5.1` | `backend/src/modules/{payments,shipments}/` | Multi-payment recording, automatic order `payment_status` sync, shipment dispatch/delivery updates triggering order fulfillment updates + tests. |
| `5.3` | Implement Dashboard Overview KPIs API (`GET /reports/overview`) | `4.2`, `5.2` | `backend/src/modules/reports/` | Returns tenant-scoped order counts by status, revenue, pending payments, low-stock items, and recent orders. |
| `5.4` | Replace Dashboard placeholder with live Overview, Payments & Shipping UI | `4.3`, `5.2`, `5.3` | `frontend/src/features/{dashboard,payments,shipping}/` | Live KPI cards, revenue chart, recent orders table, low-stock alerts, payment/shipment drawers in Order Detail, browser QA passed. |

---

### Phase 6 — Sales Channel Integrations & Async Webhook Ingestion
*Connects external social/store channels onto the canonical order pipeline.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `6.1` | Add `sales_channels`, `channel_credentials`, `external_order_mappings`, `webhook_events` + RLS | `4.1` | `backend/src/db/schema/`, `backend/drizzle/` | `UNIQUE (channel_id, external_order_id)`; encrypted credentials column; webhook deduplication indexes. |
| `6.2` | Implement AES-256-GCM credential encryption & `ChannelAdapter` interface | `6.1` | `backend/src/utils/crypto.ts`, `backend/src/modules/channels/` | Master key via `CHANNEL_ENCRYPTION_KEY` env var; credentials never returned in API responses. |
| `6.3` | Implement Webhook Receiver + Redis-backed Retry Worker | `4.2`, `6.2` | `backend/src/modules/webhooks/`, `backend/src/workers/` | Verifies provider signature, records `webhook_events`, enqueues async processing, normalizes into `OrderService`, handles retries/dead-lettering. Start with 1 priority channel (e.g., WhatsApp Business / Custom Store Webhook) and validate end-to-end. |
| `6.4` | Build Channels Management UI | `5.4`, `6.3` | `frontend/src/features/channels/` | Connect/disconnect channels, inspect connection status and failed webhook logs, browser QA passed. |

---

### Phase 7 — Returns, Reporting, Notifications & Platform Admin Panel
*Adds P1/P2 operational depth and internal SaaS operator tooling.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `7.1` | Implement `activity_logs` & `notifications` | `2.2` | `backend/src/modules/{audit,notifications}/` | Sensitive mutations emit structured audit records; UI notification bell/feed. |
| `7.2` | Implement Reports module & CSV exports | `5.3` | `backend/src/modules/reports/`, `frontend/src/features/reports/` | Sales by channel/period, product performance, inventory movement export. |
| `7.3` | Implement Returns & Refunds (`returns`, `return_items`, `refunds`) | `5.2` | `backend/src/modules/returns/`, `frontend/src/features/returns/` | Return request -> inspection -> optional inventory restock + refund record. |
| `7.4` | Implement Platform Admin APIs & Admin Dashboard UI | `2.2`, `7.1` | `backend/src/modules/admin/`, `frontend/src/features/admin/` | Strict `requirePlatformAdmin` guard; tenant list, suspend/activate tenant, platform usage metrics, webhook failure viewer, mandatory admin audit logging. |

---

### Phase 8 — E2E QA, Production Hardening & Deployment
*Validates production readiness and deploys safely.*

| Step | Task | Dependencies | Target Files | Done Criteria |
| --- | --- | --- | --- | --- |
| `8.1` | Add Playwright E2E test suite covering core user journeys | `5.4`, `7.4` | `frontend/e2e/` | Automated E2E tests pass for Register -> Verify -> Login -> Invite -> Create Product/Customer -> Create Manual Order -> Pay & Ship -> Cross-tenant denial. |
| `8.2` | Security & performance audit | `8.1` | `backend/`, `frontend/` | OWASP checklist, `npm audit`, DB query plan / index check (`EXPLAIN ANALYZE` on tenant queries), bundle size check. |
| `8.3` | Set up CI/CD pipeline & container/deployment manifests | `8.1` | `.github/workflows/`, `Dockerfile`s | CI runs typecheck, lint, build, migration check, and test suites on every PR. |
| `8.4` | Provision production PostgreSQL (with RLS role), Redis, SMTP & deploy | `8.2`, `8.3` | See [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md) | Automated backups verified via test restore; `/api/health` green; monitoring & error alerting active. |
