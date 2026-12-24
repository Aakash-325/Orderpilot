# OrderPilot — Database Specification & Schema Design

**Database Engine:** PostgreSQL 15+  
**ORM & Migrations:** Drizzle ORM (`drizzle-orm/postgres-js`) + Drizzle Kit (`backend/drizzle/`)  
**Conventions:** `UUID` primary keys (`gen_random_uuid()`), `snake_case` table & column names, `TIMESTAMPTZ` for all timestamps, `NUMERIC(12, 2)` for monetary amounts (never `FLOAT`/`DOUBLE`).

---

## 1. Currently Implemented Schema (Verified)

The following 8 tables are implemented in [schema.ts](../backend/src/db/schema.ts) and applied across migrations `0000`–`0005`.

### 1.1 `tenants`
Stores subscribing business workspaces.

| Column | PostgreSQL Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `name` | `text` | `NOT NULL` | Business display name |
| `slug` | `text` | `NOT NULL UNIQUE` | URL-safe unique workspace slug |
| `status` | `text` | `NOT NULL DEFAULT 'active'` | `'active' \| 'suspended'` (added in `0004`) |
| `currency` | `text` | `NOT NULL DEFAULT 'INR'` | 3-letter ISO currency code (added in `0005`) |
| `timezone` | `text` | `NOT NULL DEFAULT 'Asia/Kolkata'` | IANA timezone (added in `0005`) |
| `settings` | `jsonb` | `NOT NULL DEFAULT '{}'` | Workspace preferences (added in `0005`) |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Added in `0002` |

### 1.2 `users`
Stores individual human accounts across the platform.

| Column | PostgreSQL Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `name` | `text` | `NOT NULL` | |
| `email` | `text` | `NOT NULL UNIQUE` | Normalized lowercase |
| `password_hash` | `text` | `NOT NULL` | bcrypt (12 rounds) |
| `account_type` | `text` | `NOT NULL DEFAULT 'business_user'` | `'business_user' \| 'platform_admin'` |
| `status` | `text` | `NOT NULL DEFAULT 'active'` | Registration inserts `'pending_verification'`; `'active'`, `'suspended'` |
| `email_verified_at` | `timestamptz` | `NULL` | Populated on email verification |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | |

### 1.3 `tenant_memberships` *(Being Updated for RBAC in Phase 0.5)*
Links a user to their business workspace (`tenants`). **Project Decision:** One user belongs to one business (`user_id` remains `UNIQUE`).

**Current Columns (`schema.ts`):**
| Column | PostgreSQL Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `user_id` | `uuid` | `NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE` | Enforces 1 user = 1 business |
| `tenant_id` | `uuid` | `NOT NULL REFERENCES tenants(id) ON DELETE CASCADE` | Indexed (`tenant_memberships_tenant_id_idx`) |
| `role` | `text` | `NOT NULL DEFAULT 'owner'` | **Phase 0.5 Update:** Replaced by `role_id` FK -> `roles.id` |
| `status` | `text` | `NOT NULL DEFAULT 'active'` | `'active' \| 'invited' \| 'suspended'` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | |

### 1.4 `auth_tokens`
Consolidated single-use opaque token store for email verification and password reset.

| Column | PostgreSQL Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `user_id` | `uuid` | `NOT NULL REFERENCES users(id) ON DELETE CASCADE` | |
| `type` | `text` | `NOT NULL` | `'email_verification' \| 'password_reset'` |
| `token_hash` | `text` | `NOT NULL UNIQUE` | SHA-256 hex digest of 256-bit token |
| `expires_at` | `timestamptz` | `NOT NULL` | |
| `used_at` | `timestamptz` | `NULL` | Atomic claim sets `used_at` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | Indexed `(user_id, type)` |

### 1.5 Applied Migrations (`backend/drizzle/`)
1. `0000_familiar_madame_hydra.sql` — Creates `tenants`.
2. `0001_neat_old_lace.sql` — Creates `users`, `tenant_memberships`, FKs, and `tenant_memberships_user_id_unique`.
3. `0002_outstanding_quasimodo.sql` — Creates `auth_tokens`, updates `users.status` default to `'active'`, adds `tenants.updated_at`, adds `tenant_memberships_tenant_id_idx`.
4. `0003_odd_robbie_robertson.sql` — Creates `roles`, `permissions`, `role_permissions`; migrates `tenant_memberships.role` -> `role_id` FK (`ON DELETE RESTRICT`).
5. `0004_windy_ghost_rider.sql` — Adds `tenants.status` (`DEFAULT 'active'`), creates restricted `orderpilot_app` role (`NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`) with table grants & default privileges, and enables `FORCE ROW LEVEL SECURITY` with 4 policies on `tenant_memberships`.
6. `0005_parallel_mentallo.sql` — Adds `tenants.currency` (`INR`), `tenants.timezone` (`Asia/Kolkata`), `tenants.settings` (`{}`), creates `tenant_invitations` (`role_id` FK -> `roles.id`, partial unique index on pending `(tenant_id, email)`), and enables `FORCE ROW LEVEL SECURITY` with 4 policies (`SELECT` allows `app.current_tenant_id` or `app.invite_token_hash`; `INSERT`/`UPDATE`/`DELETE` require `app.current_tenant_id`).

---

## 2. Phase 0 RBAC Schema Update (`roles`, `permissions`, `role_permissions`)

Per [OrderPilot_RBAC_State_Machine_Plan_Update.md](./OrderPilot_RBAC_State_Machine_Plan_Update.md) §1, replace the plain-text `tenant_memberships.role` column with normalized, system-seeded RBAC tables (no tenant-specific custom roles in MVP):

### 2.1 `roles`
| Column | PostgreSQL Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `code` | `text` | `NOT NULL UNIQUE` | Stable code: `'owner'`, `'manager'`, `'employee'` |
| `name` | `text` | `NOT NULL` | Display name (`Owner`, `Manager`, `Employee`) |
| `description` | `text` | `NOT NULL DEFAULT ''` | Short role summary |
| `is_system` | `boolean` | `NOT NULL DEFAULT true` | Identifies predefined system roles |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | |

### 2.2 `permissions`
| Column | PostgreSQL Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `code` | `text` | `NOT NULL UNIQUE` | Stable action code, e.g. `orders.create` |
| `name` | `text` | `NOT NULL` | Human-readable permission name |
| `description` | `text` | `NOT NULL DEFAULT ''` | What the permission allows |
| `module` | `text` | `NOT NULL` | Grouping: `orders`, `products`, `customers`, `inventory`, `employees`, `payments`, `shipments`, `channels`, `reports`, `settings` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | |

### 2.3 `role_permissions`
| Column | PostgreSQL Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `role_id` | `uuid` | `NOT NULL REFERENCES roles(id) ON DELETE CASCADE` | |
| `permission_id` | `uuid` | `NOT NULL REFERENCES permissions(id) ON DELETE CASCADE` | |
| **Constraint** | `PRIMARY KEY (role_id, permission_id)` | Prevents duplicate role-permission assignments | Indexed on `permission_id` |

### 2.4 `tenant_memberships` Update (Phase 0.5)
- Add `role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT` (backfilled from existing `role` text values `'owner' | 'manager' | 'employee'` during migration).
- Drop plain-text `role` column after backfill.
- Required for all active memberships; registration assigns seeded `'owner'` `role_id`, and invitations assign the invited permitted `role_id`.

---

## 3. Planned Target Schema (Phases 2–7)

### 3.1 Tenant & Invitations (Phase 2)
- **`tenants` additions**: `status TEXT NOT NULL DEFAULT 'active'` (`active | suspended`), `currency TEXT NOT NULL DEFAULT 'INR'`, `timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata'`, `settings JSONB NOT NULL DEFAULT '{}'`.
- **`tenant_invitations`**: `id`, `tenant_id` FK -> `tenants(id)`, `email`, `role_id` FK -> `roles(id)`, `token_hash` UNIQUE, `invited_by` FK -> `users(id)`, `expires_at`, `accepted_at`, `revoked_at`, `created_at`. Index `(tenant_id, email)`.

### 3.2 Customers, Products & Inventory (Phase 3)
- **`customers`**: `id`, `tenant_id`, `name`, `phone`, `email`, `notes`, `status` (`active | archived`), `created_at`, `updated_at`. Indexes: `(tenant_id, phone)`, `(tenant_id, email)`. Composite unique `(tenant_id, id)` for tenant-safe FKs.
- **`products`**: `id`, `tenant_id`, `name`, `description`, `sku`, `price NUMERIC(12,2)`, `cost_price NUMERIC(12,2)`, `status` (`active | archived`), `created_at`, `updated_at`. `UNIQUE (tenant_id, sku)`, `UNIQUE (tenant_id, id)`.
- **`product_variants`**: `id`, `tenant_id`, `product_id`, `name`, `sku`, `price NUMERIC(12,2)`, `attributes JSONB`, `created_at`, `updated_at`. Composite FK `(tenant_id, product_id) -> products(tenant_id, id)`. `UNIQUE (tenant_id, sku)`.
- **`inventory`**: `id`, `tenant_id`, `product_id`, `variant_id NULL`, `quantity INTEGER NOT NULL DEFAULT 0`, `low_stock_threshold INTEGER NOT NULL DEFAULT 5`, `updated_at`. `CHECK (quantity >= 0)`.
- **`inventory_movements`**: `id`, `tenant_id`, `product_id`, `variant_id NULL`, `movement_type` (`in | out | adjustment | reservation | release`), `quantity INTEGER NOT NULL`, `reference_type` (`order | purchase | adjustment | return`), `reference_id UUID`, `note TEXT`, `created_by` FK -> `users(id)`, `created_at`.

### 3.3 Orders, Payments, Fulfillment & State History (Phase 4–5)
- **`orders`**:
  - Identity & links: `id`, `tenant_id`, `customer_id`, `order_number`, `source_channel_id NULL`
  - **Three independent lifecycle status columns:**
    - `order_status TEXT NOT NULL DEFAULT 'pending'` (`pending | confirmed | processing | completed | cancelled`)
    - `payment_status TEXT NOT NULL DEFAULT 'unpaid'` (`unpaid | partially_paid | paid | partially_refunded | refunded`)
    - `fulfillment_status TEXT NOT NULL DEFAULT 'unfulfilled'` (`unfulfilled | partially_fulfilled | fulfilled`)
  - Monetary & meta columns: `subtotal NUMERIC(12,2)`, `discount_amount NUMERIC(12,2)`, `shipping_amount NUMERIC(12,2)`, `tax_amount NUMERIC(12,2)`, `total_amount NUMERIC(12,2)`, `currency`, `notes`, `created_by`, `created_at`, `updated_at`.
  - Constraints: `UNIQUE (tenant_id, order_number)`, composite FK `(tenant_id, customer_id) -> customers(tenant_id, id)`.
- **`order_items`**: `id`, `tenant_id`, `order_id`, `product_id NULL`, `variant_id NULL`, `product_name`, `sku`, `quantity INTEGER`, `fulfilled_quantity INTEGER NOT NULL DEFAULT 0`, `unit_price NUMERIC(12,2)`, `discount_amount NUMERIC(12,2)`, `total_amount NUMERIC(12,2)`. *(Snapshots protect historical orders.)*
- **`order_addresses`**: `id`, `tenant_id`, `order_id`, `address_type` (`shipping | billing`), `name`, `phone`, `address_line_1`, `address_line_2`, `city`, `state`, `postal_code`, `country`, `created_at`.
- **`payments`**: `id`, `tenant_id`, `order_id`, `amount NUMERIC(12,2)`, `method` (`cash | upi | card | bank`), `attempt_status` (`pending | succeeded | failed`), `transaction_reference`, `paid_at`, `created_by`, `created_at`. *(Attempt status kept distinct from order-level `payment_status`.)*
- **`refunds`**: `id`, `tenant_id`, `order_id`, `payment_id NULL`, `amount NUMERIC(12,2)`, `status` (`pending | succeeded | failed`), `reason`, `refunded_at`, `created_by`, `created_at`.
- **`shipments`**: `id`, `tenant_id`, `order_id`, `carrier`, `tracking_number`, `shipment_status` (`pending | packed | shipped | in_transit | delivered | failed`), `items JSONB` (or `shipment_items`), `shipped_at`, `delivered_at`, `created_at`.
- **Append-Only State History Tables (All Three Lifecycles):**
  - **`order_status_history`**: `id`, `tenant_id`, `order_id`, `previous_status`, `new_status`, `actor_type` (`user | system | integration`), `changed_by UUID NULL`, `reason TEXT`, `metadata JSONB`, `created_at`.
  - **`payment_status_history`**: `id`, `tenant_id`, `order_id`, `payment_id NULL`, `refund_id NULL`, `previous_status`, `new_status`, `actor_type`, `changed_by UUID NULL`, `reason TEXT`, `metadata JSONB`, `created_at`.
  - **`fulfillment_status_history`**: `id`, `tenant_id`, `order_id`, `shipment_id NULL`, `previous_status`, `new_status`, `actor_type`, `changed_by UUID NULL`, `reason TEXT`, `metadata JSONB`, `created_at`.

### 3.4 Channels, Auditing & Admin (Phase 6–7)
- **`sales_channels`**: `id`, `tenant_id`, `channel_type`, `name`, `external_account_id`, `status`, `settings JSONB`, `created_at`, `updated_at`.
- **`channel_credentials`**: `id`, `tenant_id`, `channel_id`, `credential_type`, `encrypted_value`, `expires_at`, `created_at`.
- **`external_order_mappings`**: `id`, `tenant_id`, `channel_id`, `order_id`, `external_order_id`, `created_at`. `UNIQUE (channel_id, external_order_id)`.
- **`webhook_events`**: `id`, `tenant_id NULL`, `channel_id NULL`, `external_event_id`, `event_type`, `payload JSONB`, `status`, `error_message TEXT`, `attempts INTEGER DEFAULT 0`, `received_at`, `processed_at`.
- **Supporting tables**: `activity_logs`, `notifications`, `returns`, `return_items`, `subscriptions`, `invoices`.

---

## 4. Core Entity-Relationship Diagram

```mermaid
erDiagram
    TENANTS ||--o{ TENANT_MEMBERSHIPS : has
    USERS ||--|| TENANT_MEMBERSHIPS : holds_one
    ROLES ||--o{ TENANT_MEMBERSHIPS : assigns
    ROLES ||--o{ ROLE_PERMISSIONS : maps
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : maps
    USERS ||--o{ AUTH_TOKENS : owns
    TENANTS ||--o{ TENANT_INVITATIONS : sends
    ROLES ||--o{ TENANT_INVITATIONS : proposes
    TENANTS ||--o{ CUSTOMERS : owns
    TENANTS ||--o{ PRODUCTS : owns
    PRODUCTS ||--o{ PRODUCT_VARIANTS : has
    PRODUCTS ||--o{ INVENTORY : tracks
    PRODUCTS ||--o{ INVENTORY_MOVEMENTS : logs
    TENANTS ||--o{ SALES_CHANNELS : configures
    SALES_CHANNELS ||--o{ CHANNEL_CREDENTIALS : stores
    SALES_CHANNELS ||--o{ WEBHOOK_EVENTS : receives
    TENANTS ||--o{ ORDERS : owns
    CUSTOMERS ||--o{ ORDERS : places
    ORDERS ||--o{ ORDER_ITEMS : contains
    ORDERS ||--o{ ORDER_ADDRESSES : snapshots
    ORDERS ||--o{ PAYMENTS : records
    ORDERS ||--o{ REFUNDS : records
    ORDERS ||--o{ SHIPMENTS : fulfills
    ORDERS ||--o{ ORDER_STATUS_HISTORY : logs_order
    ORDERS ||--o{ PAYMENT_STATUS_HISTORY : logs_payment
    ORDERS ||--o{ FULFILLMENT_STATUS_HISTORY : logs_fulfillment
    ORDERS ||--o{ EXTERNAL_ORDER_MAPPINGS : maps
```

---

## 5. Row-Level Security (RLS) Design

- `setTenantContext(tx, tenantId)` and `setUserContext(tx, userId)` live in [auth.middleware.ts](../backend/src/middleware/auth.middleware.ts#L82-L106) and run transaction-local `set_config(..., true)` so context cannot leak across pooled connections.
- [rls.ts](../backend/src/db/rls.ts) provides `withTenantTx(tenantId, fn)`, `withUserTx(userId, fn)`, and `assumeAppRole(tx)` (`SET LOCAL ROLE orderpilot_app`).
- **Active in `0004_windy_ghost_rider.sql`:**
  - Creates restricted role `orderpilot_app` (`NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`) with `USAGE` on `public` and `SELECT, INSERT, UPDATE, DELETE` grants + default privileges.
  - Enables `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` on `tenant_memberships`:
    - `SELECT`: allows matching `app.current_tenant_id` **or** `app.current_user_id` (required for pre-tenant membership lookup during login, `/me`, and `resolveTenantContext`).
    - `INSERT` / `UPDATE` / `DELETE`: strictly require `tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid`.
- **Pattern for All Upcoming Domain Tables (Phases 2.4–7):**

```sql
ALTER TABLE <table_name> ENABLE ROW LEVEL SECURITY;
ALTER TABLE <table_name> FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_policy ON <table_name>
  USING (
    tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );
```
