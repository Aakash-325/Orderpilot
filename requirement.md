# OrderPilot — Complete Summary

OrderPilot is a multi-tenant SaaS platform that centralizes orders and business operations from Instagram, WhatsApp, websites, marketplaces, and offline sales into one dashboard.

Instead of managing multiple apps, spreadsheets, payments, inventory, and courier services separately, businesses can manage their daily operations from one place.

## 1. How OrderPilot works

Sales Channels

Instagram · WhatsApp · Website · Marketplaces · Offline

Business Dashboard

Orders · Customers · Products · Payments · Inventory · Shipping

Shared Backend

Authentication · Permissions · Business logic · APIs · Integrations

PostgreSQL Database

Shared infrastructure with securely isolated tenant data

Separate Platform Admin Panel

Tenant management · Subscriptions · Support · System monitoring

## 2. Who uses OrderPilot?

There are three distinct concepts:

- Tenant: A business paying to use OrderPilot, such as FashionHub.
- Users: The business owner and employees who access that tenant's workspace with different permissions.
- End customers: People buying products from FashionHub. They do not necessarily need OrderPilot accounts.

## 3. Two separate dashboards

Business Dashboard

Used by business owners and employees to manage orders, customers, products, inventory, payments, shipments, returns, reports, integrations, and team permissions.

OrderPilot Platform Admin Panel

Used by internal staff to manage tenants, subscriptions, pricing plans, usage limits, support cases, integration failures, security audits, and platform health.

Both interfaces use the same backend, but have separate permissions and responsibilities. Internal staff must not automatically receive unrestricted access to tenant business data.

## 4. Recommended database architecture

Use one PostgreSQL database with shared tables and Row-Level Security (RLS).

| Approach | Description | Recommendation |
| --- | --- | --- |
| Shared tables | All tenants use the same tables, with a `tenant_id` column | Best for MVP |(we will use this one for our application)
| Separate schemas | Each tenant has its own database schema | More operational complexity | 
| Separate databases | Each tenant has its own database | Consider for enterprise requirements |

For example, FashionHub and JewelleryWorld can both have an order numbered `ORD-101`, but their records remain isolated.

Every tenant-owned record should be associated with its tenant.

Examples include:

- Orders and order items
- Customers and products
- Inventory and payments
- Shipments, invoices, and returns
- Business settings and integrations

## 5. How tenant security works

Security must be enforced in the backend and database, not just by hiding information in the user interface.

The essential process is:

1. Authenticate the user.
2. Verify their active membership in the selected business.
3. Check their role and permissions.
4. Set the trusted tenant context for the database transaction.
5. Execute database operations under RLS policies.
6. Record sensitive actions in audit logs.

Important safeguards:

- Never trust a client-provided `tenant_id` without authorization checks.
- Use RLS policies for every relevant tenant-owned table.
- Use tenant-safe foreign keys, unique constraints, and indexes.
- Use transaction-scoped tenant context to prevent connection-pool leakage.
- Prevent application database roles from bypassing RLS.
- Test that one tenant cannot read, create, update, or delete another tenant's data.
- Restrict and audit privileged platform-admin access.

## 6. How the backend processes an order

When a staff member creates an order, OrderPilot:

1. Receives the request from the dashboard.
2. Validates authentication, tenant membership, and permissions.
3. Validates customer, product, price, and inventory information.
4. Starts a database transaction with the correct tenant context.
5. Creates the order and its items.
6. Reserves inventory where appropriate and records relevant events.
7. Commits the transaction and returns the order details.
8. Processes notifications and other suitable background tasks.

The same canonical order record connects payments, inventory, fulfillment, delivery, returns, and reporting.

## 7. Recommended backend design

Start with a modular monolith: one backend application with clearly separated modules rather than many microservices.

Core modules:

- Authentication and authorization
- Tenant and membership management
- Orders and customers
- Products and inventory
- Payments and refunds
- Shipping and fulfillment
- Invoices and returns
- Channel and courier integrations
- Subscriptions and billing
- Notifications, background jobs, and reporting
- Audit logs and platform administration

External integrations should use secure credential storage, retry handling, error tracking, and idempotency to prevent duplicate processing.

## 8. How OrderPilot scales

1. Initial launch: One web application, one modular backend, one managed PostgreSQL database, shared tables, RLS, and automated backups.
2. Growth: Add application instances, connection pooling, tenant-scoped indexes, caching, background jobs, usage limits, and monitoring.
3. Large-scale operations: Consider read replicas, table partitioning, separate analytics infrastructure, and dedicated databases for high-volume or enterprise tenants when justified.

Scaling decisions should be based on actual workload, performance, security, and customer requirements—not simply the number of tenants.

## 9. Example: FashionHub

A customer orders a kurti through Instagram for ₹2,499.

- The salesperson records the order.
- The finance employee verifies the payment.
- OrderPilot reserves the available stock.
- The packing employee prepares the parcel.
- The courier and tracking details are recorded.
- Delivery updates the order history and reporting.

Each employee sees only the information permitted by their role. JewelleryWorld's records remain inaccessible to FashionHub's users, even though both businesses use the same application and database.

## 10. Final recommendations

| Decision | Recommended approach |
| --- | --- |
| User interfaces | Separate business and platform-admin panels |
| Backend | Shared modular monolith |
| Database | PostgreSQL |
| Multi-tenancy | Shared tables with `tenant_id` |
| Data isolation | PostgreSQL RLS plus application authorization |
| Employee access | Role-based permissions |
| Order processing | One canonical order lifecycle |
| Integrations | APIs, webhooks, retries, and background jobs |
| Security | Audit logs, idempotency, tenant isolation tests |
| Future scaling | Optimize first; introduce dedicated resources when necessary |

## 11. Implementation Roadmap & Documentation Suite

> [!NOTE]
> This summary document has been audited against the codebase and consolidated into the authoritative engineering documentation under `docs/`. See [docs/REQUIREMENTS.md](./docs/REQUIREMENTS.md) for the complete, versioned requirements specification.

### Authoritative Documentation

- [Requirements Specification](./docs/REQUIREMENTS.md) — Consolidated P0/P1/P2 functional & non-functional requirements (`REQ-*`).
- [Implementation Tracker](./docs/IMPLEMENTATION_TRACKER.md) — Verified codebase audit, requirement status matrix, and known defects.
- [Implementation Plan](./docs/IMPLEMENTATION_PLAN.md) — Dependency-ordered roadmap from Phase 0 (stabilization) through Phase 8 (production launch).
- [System Architecture](./docs/ARCHITECTURE.md) — Modular monolith, request lifecycle, multi-tenancy, and frontend architecture.
- [Database Specification](./docs/DATABASE.md) — Implemented Drizzle/PostgreSQL schema, planned tables, ER diagram, and RLS policies.
- [API Specification](./docs/API_SPECIFICATION.md) — Verified `/api/auth/*` & `/api/health` contracts plus planned `/api/v1/*` endpoints.
- [Deployment Guide](./docs/DEPLOYMENT_GUIDE.md) — Environment configuration, build checks, RLS database roles, and production checklist.

### High-Level Milestone Status (Audited)

- [x] **Project foundation & initial auth core:** Express 5 + Drizzle + PostgreSQL + Redis setup, `/api/health`, registration, email verification, login, `/api/auth/me`, and backend password reset.
- [x] **Phase 0 stabilization & RBAC foundation:** Fixed frontend `tsconfig.app.json` build error & `.env.example` typo, decoupled `app.ts`/`server.ts` with `helmet`, fixed `resetPassword` transaction, and implemented normalized RBAC (`roles`, `permissions`, `role_permissions`, `tenant_memberships.role_id`, `requirePermission()`) + passing Vitest RBAC tests (`6/6`).
- [x] **Phase 1 auth tests, v1 refactor & frontend token auth:** Completed Supertest auth integration suite (`auth.test.ts`), modularized `modules/auth/` + `/api/v1` envelopes, built `/forgot-password` & `/reset-password` pages, and wired Redux Toolkit token auth (`authSlice`), `apiClient` Bearer/`401` interceptors, and `ProtectedRoute`/`GuestOnlyRoute` guards.
- [ ] **Phase 2 PostgreSQL RLS & team management:** Server-side active membership check, PostgreSQL RLS under a non-superuser role, `tenant_invitations` assigning `role_id`, Team/Settings UI, and cross-tenant isolation tests.
- [ ] **Phase 3–5 core OMS, state machines & live dashboard:** Implement `customers`, `products`, `product_variants`, movement-based `inventory`, transactional `orders` with independent **Order**, **Payment**, and **Fulfillment** state machines + append-only status histories, and the live Business Dashboard UI.
- [ ] **Phase 6–8 integrations, admin & production launch:** Channel adapters & idempotent webhooks, reporting, returns/refunds, audited Platform Admin Panel, Playwright E2E QA, CI/CD, and production deployment.

The core principle remains unchanged: OrderPilot is one centrally operated SaaS platform serving many businesses through strictly isolated workspaces—backed by a modular monolith, PostgreSQL shared tables with `tenant_id`, application authorization, and database-enforced RLS.