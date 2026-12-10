# OrderPilot — Database Specification & Schema Design

**Database Engine:** PostgreSQL 15+  
**ORM & Migrations:** Drizzle ORM (`drizzle-orm/postgres-js`) + Drizzle Kit (`backend/drizzle/`)  
**Conventions:** `UUID` primary keys (`gen_random_uuid()`), `snake_case` table & column names, `TIMESTAMPTZ` for all timestamps, `NUMERIC(12, 2)` for monetary amounts (never `FLOAT`/`DOUBLE`).

---

## 1. Currently Implemented Schema (Verified)

The following 4 tables are implemented in [schema.ts](../backend/src/db/schema.ts) and applied across migrations `0000`, `0001`, and `0002`.

### 1.1 `tenants`
Stores subscribing business workspaces.

| Column | PostgreSQL Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `name` | `text` | `NOT NULL` | Business display name |
| `slug` | `text` | `NOT NULL UNIQUE` | URL-safe unique workspace slug |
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

### 1.3 `tenant_memberships`
Links users to tenant workspaces with a role.

| Column | PostgreSQL Type | Constraints / Default | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY DEFAULT gen_random_uuid()` | |
| `user_id` | `uuid` | `NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE` | **KNOWN DEFECT**: Global `UNIQUE` prevents multi-tenant membership |
| `tenant_id` | `uuid` | `NOT NULL REFERENCES tenants(id) ON DELETE CASCADE` | Indexed (`tenant_memberships_tenant_id_idx`) |
| `role` | `text` | `NOT NULL DEFAULT 'owner'` | `'owner' \| 'manager' \| 'employee'` |
| `status` | `text` | `NOT NULL DEFAULT 'active'` | `'active' \| 'invited' \| 'suspended'` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` | |

> [!WARNING]
> **Schema Remediation Required (Phase 2.1):** `0001_neat_old_lace.sql` created `CREATE UNIQUE INDEX "tenant_memberships_user_id_unique" ON "tenant_memberships" ("user_id")`. This must be replaced with `UNIQUE (tenant_id, user_id)` so a user can belong to multiple workspaces or accept invitations to another tenant.

### 1.4 `auth_tokens`
Consolidated single-use opaque token store for email verification and password reset (instead of separate `email_verification_tokens` / `password_reset_tokens` tables).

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

---

## 2. Planned Target Schema (Pending Implementation)

### 2.1 Auth, Team & Tenant Extensions (Phase 1–2)
- **`tenants` additions**: `status TEXT NOT NULL DEFAULT 'active'` (`active | suspended`), `currency TEXT NOT NULL DEFAULT 'INR'`, `timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata'`, `settings JSONB NOT NULL DEFAULT '{}'`.
- **`refresh_tokens`**: `id`, `user_id` FK -> `users(id)`, `tenant_id` FK -> `tenants(id)`, `token_hash` UNIQUE, `expires_at`, `revoked_at`, `created_at`.
- **`tenant_invitations`**: `id`, `tenant_id` FK -> `tenants(id)`, `email`, `role`, `token_hash` UNIQUE, `invited_by` FK -> `users(id)`, `expires_at`, `accepted_at`, `revoked_at`, `created_at`. Index `(tenant_id, email)`.

### 2.2 Customers, Products & Inventory (Phase 3)
- **`customers`**: `id`, `tenant_id`, `name`, `phone`, `email`, `notes`, `status` (`active | archived`), `created_at`, `updated_at`. Indexes: `(tenant_id, phone)`, `(tenant_id, email)`. Composite unique `(tenant_id, id)` for tenant-safe FKs.
- **`products`**: `id`, `tenant_id`, `name`, `description`, `sku`, `price NUMERIC(12,2)`, `cost_price NUMERIC(12,2)`, `status` (`active | archived`), `created_at`, `updated_at`. `UNIQUE (tenant_id, sku)`, `UNIQUE (tenant_id, id)`.
- **`product_variants`**: `id`, `tenant_id`, `product_id`, `name`, `sku`, `price NUMERIC(12,2)`, `attributes JSONB`, `created_at`, `updated_at`. Composite FK `(tenant_id, product_id) -> products(tenant_id, id)`. `UNIQUE (tenant_id, sku)`.
- **`inventory`**: `id`, `tenant_id`, `product_id`, `variant_id NULL`, `location_id NULL`, `on_hand INTEGER NOT NULL DEFAULT 0`, `reserved INTEGER NOT NULL DEFAULT 0`, `low_stock_threshold INTEGER NOT NULL DEFAULT 5`, `updated_at`. `CHECK (on_hand >= 0 AND reserved >= 0 AND reserved <= on_hand)`. Unique partial/coalesced index on `(tenant_id, product_id, COALESCE(variant_id, ...))`.
- **`inventory_movements`**: `id`, `tenant_id`, `product_id`, `variant_id NULL`, `movement_type` (`in | out | adjustment | reservation | release`), `quantity INTEGER NOT NULL`, `reference_type` (`order | purchase | adjustment | return`), `reference_id UUID`, `note TEXT`, `created_by` FK -> `users(id)`, `created_at`.

### 2.3 Orders, Payments & Shipping (Phase 4–5)
- **`orders`**: `id`, `tenant_id`, `customer_id`, `order_number`, `source_channel_id NULL`, `order_status`, `payment_status`, `fulfillment_status`, `subtotal NUMERIC(12,2)`, `discount_amount NUMERIC(12,2)`, `shipping_amount NUMERIC(12,2)`, `tax_amount NUMERIC(12,2)`, `total_amount NUMERIC(12,2)`, `currency`, `notes`, `created_by`, `created_at`, `updated_at`. `UNIQUE (tenant_id, order_number)`. Composite FK `(tenant_id, customer_id) -> customers(tenant_id, id)`.
- **`order_items`**: `id`, `tenant_id`, `order_id`, `product_id NULL`, `variant_id NULL`, `product_name`, `sku`, `quantity INTEGER`, `unit_price NUMERIC(12,2)`, `discount_amount NUMERIC(12,2)`, `total_amount NUMERIC(12,2)`. *(Snapshots protect historical orders if products are edited/archived.)*
- **`order_status_history`**: `id`, `tenant_id`, `order_id`, `previous_status`, `new_status`, `changed_by`, `note`, `created_at`.
- **`order_addresses`**: `id`, `tenant_id`, `order_id`, `address_type` (`shipping | billing`), `name`, `phone`, `address_line_1`, `address_line_2`, `city`, `state`, `postal_code`, `country`, `created_at`.
- **`payments`**: `id`, `tenant_id`, `order_id`, `amount NUMERIC(12,2)`, `method` (`cash | upi | card | bank`), `status` (`pending | paid | failed | refunded`), `transaction_reference`, `paid_at`, `created_at`.
- **`shipments`**: `id`, `tenant_id`, `order_id`, `carrier`, `tracking_number`, `shipment_status` (`pending | packed | shipped | in_transit | delivered | failed`), `shipped_at`, `delivered_at`, `created_at`.

### 2.4 Channels, Auditing, Returns & Admin (Phase 6–7)
- **`sales_channels`**: `id`, `tenant_id`, `channel_type` (`whatsapp | instagram | website | manual | marketplace`), `name`, `external_account_id`, `status` (`connected | disconnected | pending`), `settings JSONB`, `created_at`, `updated_at`.
- **`channel_credentials`**: `id`, `tenant_id`, `channel_id`, `credential_type`, `encrypted_value`, `expires_at`, `created_at`.
- **`external_order_mappings`**: `id`, `tenant_id`, `channel_id`, `order_id`, `external_order_id`, `created_at`. `UNIQUE (channel_id, external_order_id)`.
- **`webhook_events`**: `id`, `tenant_id NULL`, `channel_id NULL`, `external_event_id`, `event_type`, `payload JSONB`, `status` (`pending | processed | failed`), `error_message TEXT`, `attempts INTEGER DEFAULT 0`, `received_at`, `processed_at`.
- **Supporting P1/P2 tables**: `activity_logs`, `notifications`, `returns`, `return_items`, `refunds`, `subscriptions`, `invoices`.

---

## 3. Core Entity-Relationship Diagram

```mermaid
erDiagram
    TENANTS ||--o{ TENANT_MEMBERSHIPS : has
    USERS ||--o{ TENANT_MEMBERSHIPS : holds
    USERS ||--o{ AUTH_TOKENS : owns
    TENANTS ||--o{ TENANT_INVITATIONS : sends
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
    ORDERS ||--o{ ORDER_STATUS_HISTORY : tracks
    ORDERS ||--o{ ORDER_ADDRESSES : snapshots
    ORDERS ||--o{ PAYMENTS : records
    ORDERS ||--o{ SHIPMENTS : fulfills
    ORDERS ||--o{ EXTERNAL_ORDER_MAPPINGS : maps
```

---

## 4. Row-Level Security (RLS) Design

### 4.1 Current State vs. Target State
- `setTenantContext(tx, tenantId)` exists in [auth.middleware.ts](../backend/src/middleware/auth.middleware.ts#L100-L107) and executes `SELECT set_config('app.current_tenant_id', ${tenantId}, true)`.
- **Currently**, no tables have RLS enabled and `setTenantContext` is not yet called.

### 4.2 Standard RLS Policy Template (Apply to Every Tenant-Owned Table)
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

### 4.3 Critical Operational Rules
1. The runtime database user (`DATABASE_URL`) must be a **non-superuser** role without `BYPASSRLS` (otherwise PostgreSQL silently bypasses RLS policies).
2. Always use `set_config(..., true)` (transaction-local) inside `db.transaction` so connection pool reuse never leaks tenant context across requests.
3. Migrations run under a privileged migration role, while the Express app runs under the restricted `orderpilot_app` role.
