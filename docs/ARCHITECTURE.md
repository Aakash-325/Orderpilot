# OrderPilot — System & Software Architecture

**Architecture Style:** Modular Monolith (Backend) + Feature-Sliced SPA (Frontend)  
**Multi-Tenancy Model:** Shared Database, Shared Tables (`tenant_id`), Server-Resolved Context + PostgreSQL Row-Level Security (RLS)

---

## 1. System Context

```text
+-------------------------------------------------------------------+
|                        CLIENTS & CHANNELS                         |
|                                                                   |
|  Business Users (Browser)    Platform Admins    External Channels |
|  (Owner/Manager/Employee)    (Internal Staff)   (WA / IG / Web)   |
+-------------+------------------------+------------------+---------+
              |                        |                  |
              | HTTPS / REST           | HTTPS / REST     | Signed Webhooks
              v                        v                  |
+-----------------------------------------------+         |
|          FRONTEND (React 19 + Vite)           |         |
|  - Business Dashboard (/...)                  |         |
|  - Platform Admin (/admin/...) [Planned]      |         |
+-----------------------+-----------------------+         |
                        | JSON over REST                  |
                        v                                 v
+-------------------------------------------------------------------+
|             BACKEND API (Node.js + Express 5 + TS)                |
|                                                                   |
|  Middleware: Helmet -> CORS -> Logger -> JSON -> RateLimiter      |
|  Security:   JWT Auth -> Tenant Resolution -> RBAC / Admin Guard  |
|  Modules:    Auth | Tenants | Customers | Products | Inventory    |
|              Orders | Payments | Shipping | Channels | Reports    |
+-------+-------------------------+------------------------+--------+
        |                         |                        |
        v                         v                        v
+---------------+       +-------------------+     +-----------------+
|  PostgreSQL   |       |       Redis       |     |   Brevo SMTP    |
|  (Drizzle ORM |       | - Rate Limiting   |     | (Transactional  |
|   + RLS)      |       | - Async Job Queue |     |  Emails)        |
+---------------+       +-------------------+     +-----------------+
```

---

## 2. Current vs. Target Codebase Topology

To remain accurate to the verified repository, this section distinguishes what exists today from the target modular structure.

### 2.1 Backend Structure

**Current Implemented Layout (`backend/src/`):**
```text
backend/src/
├── config/
│   ├── config.ts          # Zod env validation + dotenv resolution
│   ├── email.ts           # Nodemailer Brevo SMTP transporter
│   └── redis.ts           # Redis client with reconnect backoff
├── constants/
│   └── rbac.ts            # System roles & MVP permission codes
├── db/
│   ├── index.ts           # postgres-js pool (max 10) + Drizzle instance
│   ├── rls.ts             # withTenantTx, withUserTx, assumeAppRole (SET LOCAL ROLE orderpilot_app)
│   ├── schema.ts          # tenants (+status), users, tenantMemberships, roles, permissions, rolePermissions, authTokens
│   └── seed/rbac.seed.ts  # Idempotent RBAC seed
├── middleware/
│   ├── auth.middleware.ts           # authenticateToken, setTenantContext, setUserContext, TenantContext
│   ├── tenant.middleware.ts         # resolveTenantContext (active user/membership/tenant + permissions)
│   ├── rbac.middleware.ts           # requirePermission(permissionCode) reusing req.tenantContext
│   ├── request-logger.middleware.ts # PII-safe HTTP request logger
│   ├── health.controller.ts         # GET /api/v1/health (SELECT 1)
│   ├── validate.middleware.ts       # validateBody(zodSchema)
│   ├── error.middleware.ts          # notFoundHandler, errorHandler
│   └── rateLimit.middleware.ts      # Redis INCR/pExpire + in-memory fallback
├── modules/
│   └── auth/              # auth.{routes,controller,service,validation}.ts
├── services/
│   └── email.service.ts   # sendEmail, sendVerificationEmail, resetPasswordEmail
├── utils/
│   ├── errors.ts          # AppError class
│   ├── response.ts        # sendSuccess / sendError (/api/v1 envelope)
│   └── token.ts           # generateOpaqueToken, hashToken (SHA-256)
├── app.ts                 # Express app (helmet, trust proxy, CORS, logger, /api/v1/*; default + named export)
└── server.ts              # Process boot: PostgreSQL & Redis connect, app.listen(), graceful shutdown
```

**Target Modular Monolith Layout (Phase 1+ Refactor):**
```text
backend/src/
├── app.ts                 # Pure Express app factory (testable via Supertest)
├── server.ts              # Process boot: DB/Redis connect, app.listen(), SIGINT/SIGTERM
├── config/                # Validated env, Redis, SMTP, encryption config
├── db/
│   ├── index.ts
│   ├── rls.ts             # withTenantTx(tenantId, callback) executing setTenantContext
│   └── schema/            # Domain-split Drizzle schema files re-exported via index.ts
├── middleware/
│   ├── auth.middleware.ts        # JWT verification (authenticateToken)
│   ├── tenant.middleware.ts      # Active user + membership + tenant status check
│   ├── authorization.middleware.ts # RBAC permissions & platform_admin guard
│   ├── validate.middleware.ts    # Reusable Zod request validator
│   └── error.middleware.ts       # Centralized error mapper & 404 handler
├── modules/               # Self-contained business domains
│   ├── auth/              # *.routes.ts, *.controller.ts, *.service.ts, *.validation.ts
│   ├── tenants/
│   ├── customers/
│   ├── products/
│   ├── inventory/
│   ├── orders/
│   ├── payments/
│   ├── shipping/
│   ├── channels/
│   ├── webhooks/
│   ├── reports/
│   └── admin/
├── services/              # Cross-cutting infrastructure (email, notifications, audit)
└── utils/                 # token, crypto (AES-256-GCM), response envelope
```

### 2.2 Frontend Structure

**Current & Target Feature-Sliced Layout (`frontend/src/`):**
```text
frontend/src/
├── app/
│   ├── providers.tsx      # Redux <Provider> + QueryClientProvider + AuthBootstrap
│   └── router.tsx         # createBrowserRouter with ProtectedRoute & GuestOnlyRoute
├── components/
│   ├── ui/                # Shared primitives: Alert, Button, FormField, Input
│   └── layout/            # [Planned] AppShell, Sidebar, Topbar
├── features/
│   ├── auth/              # register, login, verify-email, forgot-password, reset-password, AuthBootstrap, RouteGuards
│   ├── dashboard/         # Authenticated workspace summary + /api/v1/health card; [Planned: live KPIs]
│   └── [orders, customers, products, inventory, team, channels, settings, admin]/
├── store/
│   ├── index.ts           # Redux Toolkit configureStore
│   ├── authSlice.ts       # Token auth state (token, user, tenant, membership, isHydrating)
│   └── hooks.ts           # Typed useAppDispatch & useAppSelector
├── lib/
│   ├── auth-token.ts      # localStorage JWT token helpers
│   ├── api-client.ts      # Axios instance with Bearer JWT & 401 interceptors
│   └── cn.ts
└── index.css              # Tailwind CSS v4 @theme design tokens
```

---

## 3. Request Lifecycle & Layer Responsibilities

Every protected tenant API request in the target architecture flows through this pipeline:

```text
HTTP Request
  │
  ├─► Global Middleware: Helmet -> CORS -> Request Logger -> express.json() -> Rate Limiter
  │
  ├─► authenticateToken: Verifies Bearer JWT signature & expiry -> attaches req.auth
  │
  ├─► resolveTenantContext: Queries/validates active user, active tenant_membership,
  │                        tenant, and resolves role_id -> role_permissions server-side
  │                        (never trusts client-supplied tenantId or role headers/body)
  │
  ├─► requirePermission("orders.create"): Checks resolved role permissions (403 if missing)
  │                                       or requirePlatformAdmin for /admin/*
  │
  ├─► validateRequest (Zod): Validates body, query, and route params (400 on error)
  │
  ├─► Controller: Thin HTTP adapter extracting validated input and returning JSON response
  │
  ├─► Service: Implements business rules & cross-module orchestration (e.g., Order + Inventory)
  │
  └─► withTenantTx(tenantId, fn): Opens Drizzle transaction, executes
        SELECT set_config('app.current_tenant_id', $1, true)
        and runs tenant-scoped queries under PostgreSQL RLS.
```

---

## 4. Multi-Tenant Security & Data Isolation

OrderPilot uses **defense-in-depth** across three layers:

1. **Identity, Membership & RBAC Resolution (Application Layer)**
   - Users authenticate via email/password (`bcrypt` 12 rounds) and receive a short-lived JWT (`userId`, `email`, `tenantId`, `role`).
   - Protected routes verify that the user (`status = 'active'`) holds an active `tenant_memberships` record (`status = 'active'`) for `tenantId` (one user belongs to one business), resolve `tenant_memberships.role_id` -> `roles` -> `role_permissions` -> `permissions`, and enforce `requirePermission("...")` before accessing tenant data.
   - Client-supplied `tenant_id` fields or role names in request bodies, query strings, or headers are ignored or rejected.

2. **Query Scoping & Composite Constraints (ORM & Schema Layer)**
   - All tenant-owned queries explicitly filter by `eq(table.tenantId, ctx.tenantId)`.
   - Foreign keys between tenant-owned tables use composite constraints `(tenant_id, target_id)` where appropriate so a record in Tenant A can never reference a parent record in Tenant B.

3. **Row-Level Security (PostgreSQL Layer)**
   - The application connects as a **non-superuser** PostgreSQL role (`orderpilot_app`) without `BYPASSRLS` (created as `NOLOGIN` in migration `0004`; grant `LOGIN` + secret password per environment for runtime `DATABASE_URL`).
   - Tenant-scoped mutations/reads call `withTenantTx(tenantId, fn)` (`setTenantContext` -> `set_config('app.current_tenant_id', tenantId, true)`), while pre-tenant auth/context lookups use `withUserTx(userId, fn)` (`setUserContext` -> `set_config('app.current_user_id', userId, true)`). Both are transaction-local (`is_local = true`) so context cannot leak across pooled connections.
   - `tenant_memberships` enables `FORCE ROW LEVEL SECURITY` with `SELECT` allowing tenant or user context and `INSERT`/`UPDATE`/`DELETE` strictly requiring `app.current_tenant_id`. Domain tables follow `tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid`.

4. **Platform Admin Separation**
   - `platform_admin` accounts cannot be created via `/register`.
   - Admin endpoints use dedicated `requirePlatformAdmin` middleware (`accountType === 'platform_admin'`) and write immutable `activity_logs` for every tenant inspection or state change.

---

## 5. Canonical Order & Integration Architecture

### 5.1 Channel-Independent Order Pipeline
All order sources—manual dashboard orders, WhatsApp, Instagram, website storefronts, and marketplaces—converge into a single `OrderService`:

```text
[Manual Dashboard] ──────────────────────────────────────┐
                                                         ▼
[External Channel] ─► Webhook ─► Signature Check ─► webhook_events (dedup)
                         │                               │
                         └─► Redis Queue ─► ChannelAdapter ─► Canonical OrderInput
                                                               │
                                                               ▼
                                                    OrderService.createOrder()
                                                     (DB Tx + Stock Reserve)
```

- External HTTP calls never execute inside open PostgreSQL transactions.
- `channel_credentials` are encrypted using AES-256-GCM before persistence and decrypted only inside server-side integration adapters.

### 5.2 Independent Order, Payment & Fulfillment State Machines
Orders track three decoupled status axes in PostgreSQL, each governed by its own backend transition service (no generic workflow engine) and append-only audit history (`order_status_history`, `payment_status_history`, `fulfillment_status_history`):
- `order_status`: `pending` -> `confirmed` -> `processing` -> `completed` (plus `cancelled` from `pending` / `confirmed`, and `processing` only if business rules allow).
- `payment_status` *(reconciled from succeeded payment and refund records)*: `unpaid` -> `partially_paid` -> `paid` -> `partially_refunded` -> `refunded`. Individual payment attempt statuses (`pending | succeeded | failed`) remain separate from order-level `payment_status`.
- `fulfillment_status`: `unfulfilled` -> `partially_fulfilled` -> `fulfilled` (detailed carrier tracking events stay on `shipments`).
- Every transition runs inside a database transaction with row locking/conditional updates, and external integrations/jobs must call these same transition services.

---

## 6. Key Architectural Decisions

| Topic | Decision | Rationale |
| --- | --- | --- |
| Backend Structure | Modular monolith (`Express 5` + `TypeScript`) | Single deployment unit with clear module boundaries; avoids microservice network/ops overhead at MVP scale. |
| Multi-Tenancy | Shared DB + Shared Tables + `tenant_id` + RLS | Lowest operational cost and simplest migrations while preserving strict DB-enforced tenant isolation. |
| ORM & SQL Control | Drizzle ORM over `postgres-js` | Type-safe schema/queries with direct SQL escape hatches for `set_config`, atomic stock updates, and RLS migrations. |
| Auth Tokens | Short-lived JWT (`15m`) + DB-hashed Action Tokens | Stateless request verification paired with single-use SHA-256 verification/reset/invite tokens (refresh-token rotation kept as a separate future track). |
| Authorization | Database-backed RBAC (`roles`, `permissions`, `role_permissions`) | Centralized permission codes (`requirePermission("...")`) mapped to three seeded system roles (`owner`, `manager`, `employee`); no scattered role-name `if` checks. |
| Rate Limiting & Queue | Redis primary with in-memory fallback | Non-blocking startup resilience (API boots if Redis is down locally) while supporting multi-instance rate limits and future async workers in production. |
| Frontend Architecture | React 19 + Vite + TanStack Query + RHF + Zod + Tailwind v4 | Fast SPA builds, declarative server-state caching, shared Zod validation logic, and centralized design tokens. |
