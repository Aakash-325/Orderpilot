# OrderPilot — Product & Technical Requirements Specification

**Document Status:** Baseline Specification (Audited & Updated)  
**Last Updated:** 2026-12-10  
**Product Category:** Multi-Tenant Social-Commerce Order Management System (OMS)  
**Target Stack:** Backend — Node.js, Express 5, TypeScript, PostgreSQL, Drizzle ORM, Redis, Zod; Frontend — React 19, Vite, TypeScript, Tailwind CSS v4, TanStack Query, React Hook Form, Zod.

> [!NOTE]
> This document consolidates and supersedes the initial business summary in [requirement.md](../requirement.md), the draft master specification in [tasks/requirement.md](../tasks/requirement.md), and the password-reset feature specification in [tasks/backend/resetPassword.md](../tasks/backend/resetPassword.md), incorporating all requirement updates and clarifications identified during the codebase audit.

---

## 1. Product Overview & Core Concepts

### 1.1 Problem Statement & Objective
OrderPilot centralizes multi-channel commerce operations for growing businesses with small teams (Instagram/WhatsApp sellers, D2C clothing/beauty brands, home businesses, and multi-channel merchants) into one tenant-isolated workspace.

Core product objectives:
1. Capture orders from social channels (WhatsApp, Instagram, Facebook), online stores, marketplaces, and manual entries into **one canonical order pipeline**.
2. Maintain centralized customer records and purchase history per business.
3. Track products, variants, and movement-based inventory with atomic stock reservation.
4. Process orders through validated lifecycle states with role-based employee coordination.
5. Track payments, shipping addresses, courier dispatches, and returns independently of order status.
6. Provide actionable operational dashboards for businesses and a strictly separated admin console for platform operators.

### 1.2 Identity & Workspace Model
OrderPilot distinguishes three strictly separated concepts:
- **Tenant (`tenants`)**: A subscribing business workspace (e.g., *FashionHub*, *JewelleryWorld*).
- **User (`users`)**: An individual account (`business_user` or `platform_admin`) authenticated by email and password. Users associate with tenants through `tenant_memberships`.
- **End Customer (`customers`)**: A buyer purchasing from a tenant. End customers belong to a tenant and do not require OrderPilot user accounts.

### 1.3 Two Distinct Interfaces
1. **Business Dashboard (Tenant Workspace)**: Used by business `owner`, `manager`, and `employee` members to manage orders, customers, products, inventory, payments, shipping, channels, reports, team members, and workspace settings.
2. **Platform Admin Panel (Internal Operator Console)**: Used by `platform_admin` staff to manage tenants, subscriptions, platform health, integration failures, and support cases. Platform administrators must never be created via public registration and must not receive unrestricted, unaudited access to tenant business data.

---

## 2. Functional Requirements

Priorities follow:
- **P0**: Essential MVP foundation (must ship before live customer onboarding).
- **P1**: Important operational capabilities for commercial readiness.
- **P2**: Future expansion capabilities.

### 2.1 Authentication & Account Security (`REQ-AUTH`)

| ID | Priority | Requirement | Acceptance Criteria |
| --- | --- | --- | --- |
| `REQ-AUTH-001` | P0 | **Business Workspace Registration** | `POST` registration accepts `name`, `email`, `password` (8–72 chars), and `businessName`; forces `accountType = "business_user"` and `status = "pending_verification"`; atomically creates `tenant` (unique slug), `users`, `tenant_memberships` (assigned seeded `owner` `role_id`), and a single-use hashed email verification token; sends verification email. Concurrent duplicate email/slug returns `409`. |
| `REQ-AUTH-002` | P0 | **Email Verification & Resend** | Users must verify email via a single-use, time-limited token (`email_verification`) before logging in. Resend endpoint must enforce cooldown + rate limiting and return a generic `200` message to prevent account enumeration. |
| `REQ-AUTH-003` | P0 | **Login & Server-Resolved Context** | Authenticates normalized email + bcrypt password (constant-time dummy check on missing user); blocks `suspended` and `pending_verification` accounts (`403`); resolves active `tenant_memberships` from PostgreSQL (never trusting client-supplied `tenantId` or `role`); returns short-lived JWT access token (`15m` default). |
| `REQ-AUTH-004` | P0 | **Current Session Hydration (`GET /auth/me`)** | Validates Bearer JWT, re-verifies active user status and active membership in PostgreSQL, and returns user, active tenant, and membership details. Frontend must hydrate session state via `/auth/me` and clear invalid sessions on `401`. |
| `REQ-AUTH-005` | P0 | **Password Reset (Backend + Frontend)** | `forgot-password` issues a short-lived (15–60m), single-use `password_reset` token hash, enforces cooldown & rate limit, and always returns generic `200`. `reset-password` atomically claims the unexpired token, rejects `suspended` / unverified accounts, updates bcrypt hash (12 rounds), and invalidates prior reset tokens. Frontend must provide `/forgot-password`, `/reset-password?token=...`, and a link from `/login`. |
| `REQ-AUTH-006` | P2 | **Session Refresh & Logout (Separate Track)** | *(Deferred per RBAC/State-Machine Plan Update §3)* Refresh-token rotation (`POST /auth/refresh`) and explicit revocation (`POST /auth/logout`) will be planned in a dedicated future session-management update; frontend currently handles token expiry by clearing session on `401`. |
| `REQ-AUTH-007` | P0 | **Auth Frontend Pages & Route Guards** | Provide responsive, accessible UI for `/register`, `/login`, `/verify-email`, `/forgot-password`, and `/reset-password` using Zod + React Hook Form; attach Bearer token via `apiClient`; protect dashboard routes with auth guards and redirect unauthenticated users to `/login`. |

### 2.2 Multi-Tenancy, RBAC & Team Management (`REQ-TEN`, `REQ-RBAC`)

| ID | Priority | Requirement | Acceptance Criteria |
| --- | --- | --- | --- |
| `REQ-TEN-001` | P0 | **Tenant Data Isolation (App + DB RLS)** | *(Updated)* Every tenant-owned table must include `tenant_id` (indexed) and tenant-safe composite FKs/unique constraints. All protected tenant queries must execute inside a transaction that resolves server-side `tenantId`, calls `set_config('app.current_tenant_id', tenantId, true)`, and enforces PostgreSQL Row-Level Security (RLS) under a non-superuser application DB role. |
| `REQ-TEN-002` | P0 | **Single-Business Membership Model** | *(Updated per Plan Update §1.2 & §3)* Each user belongs to one business (`tenant_memberships.user_id` remains `UNIQUE`) via `role_id` FK -> `roles.id`. Multi-business membership and workspace switching are **out of scope**. |
| `REQ-TEN-003` | P0 | **Server-Side Membership & Suspension Guard** | Protected API routes must verify on the server (via `tenant.middleware` or DB/Redis-cached check) that both the user and their `tenant_memberships` row remain `active` and the tenant is not suspended. |
| `REQ-TEN-004` | P0 | **Tenant Profile & Settings** | Owners can view (`GET /tenant`) and update (`PATCH /tenant`) business profile and operational settings (currency, timezone, order number prefix). |
| `REQ-TEN-005` | P0 | **Employee Invitations & Onboarding** | Owners/authorized managers can invite staff by email (`tenant_invitations` storing `role_id` FK -> `roles.id` with hashed, single-use, expiring token). Accepting an invitation verifies the intended email and creates/activates the `tenant_memberships` row with the invited `role_id`. |
| `REQ-TEN-006` | P0 | **Team Member Management** | Owners/authorized managers can list team members (`GET /tenant/members`), update assigned `role_id` (`owner`, `manager`, `employee`), suspend/reactivate memberships, and remove memberships (preventing removal/demotion of the last active `owner`). |
| `REQ-RBAC-001` | P0 | **Database-Backed RBAC (`roles`, `permissions`, `role_permissions`)** | *(Updated per Plan Update §1)* Replace plain-text `tenant_memberships.role` with `role_id` FK -> `roles.id`. Idempotently seed predefined system roles (`owner`, `manager`, `employee`) and stable permission codes (e.g., `orders.view`, `orders.create`, `products.update`). Enforce backend authorization via `requirePermission("...")` checking authenticated user -> active membership -> `role_id` -> `role_permissions` + tenant ownership. |
| `REQ-RBAC-002` | P2 | **Custom Tenant Roles UI** | *(Out of Scope for MVP)* Tenant-created custom roles and a role-management UI are explicitly excluded from MVP; all tenants share the three seeded system roles. |

### 2.3 Customers, Products & Inventory (`REQ-CUST`, `REQ-PROD`, `REQ-INV`)

| ID | Priority | Requirement | Acceptance Criteria |
| --- | --- | --- | --- |
| `REQ-CUST-001` | P0 | **Customer Directory & CRUD** | Tenant-scoped `customers` (`name`, `phone`, `email`, `notes`) with search, pagination, create, edit, and archive. Email/phone uniqueness is scoped per tenant (or indexed non-unique), never global across tenants. |
| `REQ-CUST-002` | P0 | **Customer Order History & Metrics** | View customer profile with full order history, order count, and total purchase spend calculated from tenant-scoped orders. |
| `REQ-PROD-001` | P0 | **Product Catalog & Variants** | Tenant-scoped `products` (`name`, `description`, `sku`, `price`, `cost_price`, `status: active|archived`) with `UNIQUE (tenant_id, sku)` and optional `product_variants` (`name`, `sku`, `price`, `attributes` JSONB). Money columns must use `NUMERIC`, never floating point. |
| `REQ-PROD-002` | P0 | **Product Archival Integrity** | Archiving/soft-deleting a product or variant must never alter or break historical `order_items`. |
| `REQ-INV-001` | P0 | **Movement-Based Inventory Tracking** | Track `on_hand` and `reserved` quantities (`available = on_hand - reserved`) in `inventory` per `(tenant_id, product_id, variant_id, location_id)`. Every stock change must append an immutable audit row to `inventory_movements` (`in`, `out`, `adjustment`, `reservation`, `release`). |
| `REQ-INV-002` | P0 | **Atomic Oversell Prevention & Low-Stock Alerts** | Stock adjustments, reservations, and deductions must execute inside DB transactions with row-level locking or conditional atomic updates (`WHERE (on_hand - reserved) >= qty`) to prevent overselling. Surface low-stock products on the overview dashboard. |
| `REQ-INV-003` | P2 | **Multi-Warehouse Inventory** | Support multiple `warehouses` / locations per tenant. |

### 2.4 Orders, Payments & Shipping (`REQ-ORD`, `REQ-PAY`, `REQ-SHIP`, `REQ-RET`)

| ID | Priority | Requirement | Acceptance Criteria |
| --- | --- | --- | --- |
| `REQ-ORD-001` | P0 | **Manual Order Creation** | Staff can create orders from the dashboard by selecting/creating a customer, adding products/variants, entering quantities, discounts, shipping, payment info, and shipping address. Backend validates tenant ownership of all referenced records, generates a tenant-unique `order_number`, computes all line totals and order totals server-side, snapshots `product_name`, `sku`, `unit_price`, and `order_addresses`, and writes everything in one transaction. |
| `REQ-ORD-002` | P0 | **Order State Machine & Append-Only History** | *(Updated per Plan Update §2)* Maintain three independent status columns on `orders` (`order_status`, `payment_status`, `fulfillment_status`). Order state machine enforces `pending -> confirmed \| cancelled`, `confirmed -> processing \| cancelled`, `processing -> completed \| cancelled*` (*if business rules allow*). Terminal states: `completed`, `cancelled`. Cancellation validates payment/fulfillment state without silently erasing payments/shipments/stock. Every transition uses DB transactions + row locking/conditional updates and appends to `order_status_history`. |
| `REQ-ORD-003` | P0 | **Inventory Synchronization on Order Lifecycle** | Stock movements/reservations execute inside the same DB transaction as order confirmation/cancellation/fulfillment without bypassing state-machine validation. |
| `REQ-ORD-004` | P0 | **Order Search, Filters & Detail View** | List orders with pagination and filters by `order_status`, `payment_status`, `fulfillment_status`, `source_channel_id`, date range, and text search (`order_number`, customer name/phone). |
| `REQ-PAY-001` | P1 | **Payment State Machine & Reconciliation** | *(Updated per Plan Update §2.3)* Support multiple payment & refund records per order with individual attempt statuses (`pending \| succeeded \| failed`) separate from order-level `payment_status` (`unpaid \| partially_paid \| paid \| partially_refunded \| refunded`). Order `payment_status` is reconciled server-side from succeeded payments and refunds (`unpaid -> partially_paid \| paid`, `partially_paid -> paid`, `paid -> partially_refunded \| refunded`, `partially_refunded -> refunded`). Failed/pending attempts never mark an order paid; cancellation never auto-refunds. Append every transition to `payment_status_history`. |
| `REQ-SHIP-001` | P1 | **Fulfillment State Machine & Shipments** | *(Updated per Plan Update §2.4)* Track order-level `fulfillment_status` (`unfulfilled -> partially_fulfilled \| fulfilled`, `partially_fulfilled -> fulfilled`) independently from payment and order status (paying never implies fulfilled). Detailed carrier tracking (`shipped`, `in_transit`, `delivered`) lives on `shipments`, and every order-level fulfillment transition appends to `fulfillment_status_history`. |
| `REQ-RET-001` | P2 | **Returns & Refunds** | Manage `returns`, `return_items`, and `refunds`; restock inventory only after returned items pass inspection and approval. |

### 2.5 Sales Channels, Webhooks & Integrations (`REQ-CHAN`)

| ID | Priority | Requirement | Acceptance Criteria |
| --- | --- | --- | --- |
| `REQ-CHAN-001` | P1 | **Channel Configuration & Encrypted Credentials** | Tenants can register `sales_channels` (`whatsapp`, `instagram`, `website`, `manual`, `marketplace`). Store secrets in `channel_credentials` encrypted at rest (AES-256-GCM) and never return raw/decrypted credentials in API responses. |
| `REQ-CHAN-002` | P1 | **Adapter-Based Order Ingestion Pipeline** | Incoming external orders pass through provider signature verification -> `webhook_events` deduplication (`external_event_id`) -> adapter normalization -> customer/product matching -> canonical `OrderService` -> `external_order_mappings` (`UNIQUE (channel_id, external_order_id)`). |
| `REQ-CHAN-003` | P1 | **Asynchronous Webhook Processing & Retries** | Webhook endpoints acknowledge quickly without holding DB transactions open during external API calls; failed processing is logged in `webhook_events` and retried via Redis-backed job queue. |

### 2.6 Dashboards, Reporting & Notifications (`REQ-UI`, `REQ-RPT`, `REQ-NOTIF`)

| ID | Priority | Requirement | Acceptance Criteria |
| --- | --- | --- | --- |
| `REQ-UI-001` | P0 | **Business Dashboard Shell & Navigation** | Responsive app shell (collapsible sidebar + mobile drawer + top bar with workspace/user menu & logout) covering Overview, Orders (with status views), Customers, Products, Inventory, Team, Settings, and P1 sections (Channels, Payments, Shipping, Reports). |
| `REQ-UI-002` | P0 | **Business Overview Dashboard** | Display tenant-filtered KPIs: total orders, new orders, processing, completed, cancelled, total sales, pending payments, low-stock products, recent orders, and sales chart. *(Replaces the current health-check placeholder page.)* |
| `REQ-RPT-001` | P1 | **Operational & Financial Reports** | Tenant-scoped sales, order volume by channel, and inventory valuation/movement reports exportable to CSV. |
| `REQ-NOTIF-001` | P1 | **Operational Notifications & Activity Logs** | Record business `activity_logs` for sensitive mutations and surface in-app/email operational notifications (new orders, low stock, failed webhooks). |

### 2.7 Platform Administration (`REQ-ADM`)

| ID | Priority | Requirement | Acceptance Criteria |
| --- | --- | --- | --- |
| `REQ-ADM-001` | P1 | **Privileged Platform Admin Access Control** | Separate `platform_admin` authorization middleware rejecting all `business_user` tokens. Public `/register` must never create `platform_admin` accounts. |
| `REQ-ADM-002` | P1 | **Tenant Lifecycle & Platform Monitoring** | Platform Admin Panel to list tenants, inspect workspace health/usage, suspend/activate tenants, view platform analytics, inspect integration failures, and audit every administrative action. |
| `REQ-ADM-003` | P2 | **SaaS Subscriptions & Billing** | `subscriptions` and `invoices` management, plan usage limits, and payment-gateway webhooks. |

---

## 3. Non-Functional Requirements (`REQ-NFR`)

| ID | Category | Requirement |
| --- | --- | --- |
| `REQ-NFR-001` | **Security Hardening** | Enforce HTTPS in production; use `helmet` security headers; configure strict `CORS_ORIGIN`; set `trust proxy` behind reverse proxies; hash passwords with bcrypt (12 rounds); store only SHA-256 hashes of opaque tokens; never log JWTs, passwords, or decrypted credentials; enforce rate limiting on auth and public webhook endpoints. |
| `REQ-NFR-002` | **API Contract Consistency** | *(Updated)* Standardize all v1 routes under `/api/v1/*` using a consistent JSON envelope (`{ success, message, data }` / `{ success, message, errors }`) and centralized Express error/validation middleware. Maintain `/api/health` and legacy `/api/auth/*` compatibility aliases during transition if required by existing clients. |
| `REQ-NFR-003` | **Modular Backend Maintainability** | *(Updated)* Separate `app.ts` (Express app & middleware) from `server.ts` (startup, DB/Redis lifecycle, graceful shutdown). Organize domain code under `src/modules/<domain>/` (`routes`, `controller`, `service`, `validation`, `repository`) with thin controllers and transactional services. |
| `REQ-NFR-004` | **Automated Testing Gates** | *(Updated)* Maintain unit tests, Supertest API integration tests against a real PostgreSQL test DB, cross-tenant RLS isolation tests, and frontend component/E2E tests. CI must pass `typecheck`, `lint`, `build`, and test suites before merge. |
| `REQ-NFR-005` | **Accessibility & Visual QA** | Comply with WCAG AA contrast, semantic HTML, accessible form error bindings (`aria-invalid`, `aria-describedby`), responsive viewports (`375px` mobile and `1280px+` desktop) with zero horizontal overflow, verified in a real browser per [.agents/rules/visual-qa.md](../.agents/rules/visual-qa.md). |
| `REQ-NFR-006` | **Observability & Graceful Shutdown** | Structured request/error logging (redacting secrets), `/api/health` readiness check (PostgreSQL + Redis status), and graceful `SIGINT`/`SIGTERM` shutdown closing idle HTTP connections and DB/Redis pools cleanly. |

---

## 4. Audit Amendments Log (Changes from Earlier Drafts)

1. **RLS Elevated from "Future Option" to P0 Gate (`REQ-TEN-001`)**: `requirement.md` mandated RLS immediately while `tasks/requirement.md` deferred it to Section 19. Standardizing on implementing PostgreSQL RLS alongside the first tenant-owned business tables (using a non-superuser app DB role + `setTenantContext`) ensures defense-in-depth before any customer/order data is stored.
2. **Kept Single-Business Membership (`REQ-TEN-002`)**: Per [OrderPilot_RBAC_State_Machine_Plan_Update.md](./OrderPilot_RBAC_State_Machine_Plan_Update.md) §1.2 & §3, `tenant_memberships.user_id` remains unique (one user belongs to one business); multi-business membership and business switching are out of scope.
3. **Database-Backed RBAC (`REQ-RBAC-001`)**: Replaced plain-text `tenant_memberships.role` with `roles`, `permissions`, `role_permissions`, and `tenant_memberships.role_id` seeded with `owner`, `manager`, and `employee` (no custom role UI in MVP).
4. **Separate Order, Payment & Fulfillment State Machines (`REQ-ORD-002`, `REQ-PAY-001`, `REQ-SHIP-001`)**: Standardized the three independent lifecycles (`pending..cancelled`, `unpaid..refunded`, `unfulfilled..fulfilled`), reconciliation rules, concurrency safety, and append-only history across all three lifecycles.
5. **Formalized Password Reset (`REQ-AUTH-005`)**: Integrated `tasks/backend/resetPassword.md` into the core specification, noting that backend is implemented while frontend UI is pending.
6. **Deferred Refresh Tokens (`REQ-AUTH-006`)**: Per plan update §3, refresh-token session management is kept as a separate future track outside the Phase 0 RBAC and state-machine scope.
7. **Standardized API Versioning & Envelopes (`REQ-NFR-002`)**: Addressed the discrepancy between `/api/auth` flat responses in the current code and `/api/v1` enveloped responses in `tasks/requirement.md`.
8. **Added Frontend Build & Config Quality Gates (`REQ-NFR-004`)**: Added explicit CI build/lint/test gates after discovering the frontend `tsc -b` failure and missing test suite.
