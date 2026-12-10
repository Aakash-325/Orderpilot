# ORDERPILOT

## Master Product & Technical Implementation Document

**Document purpose:** Single source of truth for product development, architecture, database design, API development, security, and future enhancements.

**Product category:** Social Commerce Order Management System (OMS)

**Target customers:** Growing businesses with small operations teams.

**Architecture:** Multi-tenant SaaS using shared PostgreSQL tables.

**Backend:** Node.js, Express.js, TypeScript, PostgreSQL, Drizzle ORM.

**Authentication:** Token-based authentication using JWT, with database-backed verification and password-reset tokens.

---

# 1. PROJECT OVERVIEW

## 1.1 What is OrderPilot?

OrderPilot is a social-commerce order management platform that helps businesses manage orders coming from different sales channels in one centralized application.

Businesses frequently receive orders through:

- WhatsApp
- Instagram
- Facebook
- Other social-commerce channels
- Online stores and marketplaces
- Manual orders received through phone calls or direct conversations

Managing orders separately across these channels creates operational problems:

- Orders get missed.
- Customer information becomes scattered.
- Duplicate orders are difficult to identify.
- Inventory tracking becomes difficult.
- Employees cannot easily coordinate.
- Order status updates become inconsistent.
- Business owners lack a centralized view of operations.

OrderPilot solves these problems by providing one centralized workspace for managing business operations.

## 1.2 Product objective

The primary objective is to allow a business to:

1. Receive orders from different channels.
2. Store all orders in one centralized system.
3. Manage customers and their order history.
4. Track products and inventory.
5. Process and update orders.
6. Assign operational tasks to employees.
7. Manage shipping and fulfillment.
8. Track payments and outstanding balances.
9. Monitor business performance.
10. Manage employees and their permissions.

## 1.3 Target customer segment

Initial target segment:

**Growing businesses with small operations teams.**

Examples:

- Instagram-based sellers.
- WhatsApp-based businesses.
- Clothing and fashion brands.
- Beauty and skincare businesses.
- Home businesses.
- Small D2C brands.
- Businesses selling through multiple channels.

The MVP should prioritize usability, centralized operations, and straightforward workflows instead of enterprise-level complexity.

---

# 2. PRODUCT SCOPE

## 2.1 Core product modules

| Module                | Purpose                       | Priority |
| --------------------- | ----------------------------- | -------- |
| Authentication        | Registration, login, security | P0       |
| Tenant management     | Separate business workspaces  | P0       |
| User management       | Employee accounts             | P0       |
| Role management       | Control permissions           | P0       |
| Dashboard             | Business overview             | P0       |
| Order management      | Centralized order processing  | P0       |
| Customer management   | Customer records and history  | P0       |
| Product management    | Product catalog               | P0       |
| Inventory management  | Stock tracking                | P0       |
| Manual orders         | Create orders manually        | P0       |
| Channel management    | Connect sales channels        | P1       |
| Shipping management   | Dispatch and delivery         | P1       |
| Payment management    | Payment tracking              | P1       |
| Notifications         | Important operational updates | P1       |
| Reports and analytics | Business performance          | P1       |
| Returns and refunds   | Handle returned orders        | P2       |
| Advanced automation   | Reduce repetitive operations  | P2       |

P0 = Essential MVP foundation.

P1 = Important operational capabilities.

P2 = Future expansion.

## 2.2 Important product decision: all channels

OrderPilot is intended to support all relevant order sources, including manual orders.

However, supporting all channels does not mean every external integration must be developed before the first release.

The system should use a channel-independent order architecture.

For example:

- Instagram orders.
- WhatsApp orders.
- Website orders.
- Marketplace orders.
- Manually entered orders.

All should ultimately create records in the same centralized order-management system.

This avoids building a separate order-management implementation for every sales channel.

---

# 3. SYSTEM ARCHITECTURE

## 3.1 Recommended architecture

Use a modular monolithic architecture for the MVP.

This means the backend is one deployable application, but its code is separated into independent business modules.

Avoid microservices at the beginning. They introduce unnecessary infrastructure and operational complexity for an initial product.

### Technology stack

| Layer                     | Technology                  |
| ------------------------- | --------------------------- |
| Frontend                  | React + TypeScript          |
| Backend                   | Node.js                     |
| Backend framework         | Express.js                  |
| Programming language      | TypeScript                  |
| Database                  | PostgreSQL                  |
| ORM                       | Drizzle ORM                 |
| Validation                | Zod                         |
| Authentication            | JWT                         |
| Password hashing          | bcrypt                      |
| API style                 | REST                        |
| Database migrations       | Drizzle Kit                 |
| API testing               | Postman / Supertest         |
| Version control           | Git                         |
| Environment configuration | dotenv / centralized config |

Frontend technology represents the recommended implementation direction; the backend and database technologies follow the established project setup.

## 3.2 High-level architecture

```text
                 CUSTOMER / EMPLOYEE
                         |
                         v
                  REACT APPLICATION
                         |
                         | HTTP / REST
                         v
                   EXPRESS SERVER
                         |
             GLOBAL MIDDLEWARE
             -----------------
             CORS
             JSON PARSER
             REQUEST LOGGER
             ERROR HANDLER
                         |
                         v
                    API ROUTERS
                         |
       +-----------------+------------------+
       |                 |                  |
       v                 v                  v
   AUTH MODULE      ORDER MODULE       PRODUCT MODULE
       |                 |                  |
       v                 v                  v
   USER MODULE      CUSTOMER MODULE    INVENTORY MODULE
       |                 |                  |
       +-----------------+------------------+
                         |
                         v
                  SERVICE LAYER
                         |
                         v
                 DATABASE LAYER
                         |
                         v
                   POSTGRESQL
```

External integrations connect through dedicated integration services rather than directly from controllers.

## 3.3 Backend folder structure

Recommended structure:

```text
backend/
|
├── src/
│   |
│   ├── config/
│   │   └── config.ts
│   |
│   ├── db/
│   │   ├── index.ts
│   │   ├── schema/
│   │   │   ├── auth.schema.ts
│   │   │   ├── tenant.schema.ts
│   │   │   ├── user.schema.ts
│   │   │   ├── product.schema.ts
│   │   │   ├── customer.schema.ts
│   │   │   ├── order.schema.ts
│   │   │   ├── inventory.schema.ts
│   │   │   ├── shipping.schema.ts
│   │   │   └── integration.schema.ts
│   │   └── migrations/
│   |
│   ├── modules/
│   │   |
│   │   ├── auth/
│   │   │   ├── auth.routes.ts
│   │   │   ├── auth.controller.ts
│   │   │   ├── auth.service.ts
│   │   │   └── auth.validation.ts
│   │   |
│   │   ├── tenants/
│   │   ├── users/
│   │   ├── customers/
│   │   ├── products/
│   │   ├── inventory/
│   │   ├── orders/
│   │   ├── payments/
│   │   ├── shipping/
│   │   ├── channels/
│   │   └── reports/
│   |
│   ├── middleware/
│   │   ├── auth.middleware.ts
│   │   ├── tenant.middleware.ts
│   │   ├── authorization.middleware.ts
│   │   ├── validation.middleware.ts
│   │   └── error.middleware.ts
│   |
│   ├── services/
│   │   ├── email.service.ts
│   │   ├── token.service.ts
│   │   └── notification.service.ts
│   |
│   ├── utils/
│   ├── types/
│   ├── app.ts
│   └── server.ts
|
├── drizzle.config.ts
├── package.json
└── tsconfig.json
```

## 3.4 Request lifecycle

Every API request should follow this structure:

```text
HTTP REQUEST
     |
     v
EXPRESS ROUTER
     |
     v
AUTHENTICATION MIDDLEWARE
     |
     v
TENANT CONTEXT RESOLUTION
     |
     v
AUTHORIZATION MIDDLEWARE
     |
     v
REQUEST VALIDATION
     |
     v
CONTROLLER
     |
     v
SERVICE
     |
     v
DATABASE / REPOSITORY
     |
     v
CONTROLLER RESPONSE
     |
     v
CLIENT
```

Responsibilities:

- Routes define API endpoints.
- Middleware handles authentication, tenant context, and permissions.
- Controllers handle HTTP requests and responses.
- Services implement business rules.
- Database operations are performed through Drizzle ORM, preferably behind repository functions where complexity justifies them.

Controllers should not contain large amounts of business logic.

---

# 4. MULTI-TENANT ARCHITECTURE

This is one of the most important architectural decisions in OrderPilot.

## 4.1 What is a tenant?

A tenant represents one business or company using OrderPilot.

Example:

```text
OrderPilot
    |
    +---- Business A
    |       |
    |       +---- Owner
    |       +---- Manager
    |       +---- Employee
    |       +---- Orders
    |       +---- Products
    |
    +---- Business B
    |       |
    |       +---- Owner
    |       +---- Employees
    |       +---- Orders
    |       +---- Products
    |
    +---- Business C
```

Each business has its own workspace.

A business should only access its own business data.

## 4.2 Available multi-tenant approaches

| Architecture      | Description                                      |
| ----------------- | ------------------------------------------------ |
| Separate database | Each business has its own database               |
| Separate schema   | Each business has its own PostgreSQL schema      |
| Shared tables     | All businesses use common tables with tenant IDs |

### Recommended: shared database with shared tables

Example:

```text
PostgreSQL Database
       |
       +---- tenants
       +---- users
       +---- tenant_memberships
       +---- products
       +---- customers
       +---- orders
       +---- order_items
       +---- inventory
```

Business-specific records contain a `tenant_id`.

Example:

| id  | tenant_id | name      |
| --- | --------- | --------- |
| 1   | tenant_A  | Product A |
| 2   | tenant_A  | Product B |
| 3   | tenant_B  | Product C |

Tenant A cannot access Tenant B's products.

## 4.3 Why shared tables?

Advantages:

- Easier database management.
- Simpler migrations.
- Easier reporting.
- Less infrastructure.
- Lower operational cost.
- Easier scaling for an initial SaaS product.

Use PostgreSQL Row-Level Security (RLS) as an additional defense-in-depth option once tenant context handling is established.

Application-level tenant filtering remains mandatory.

## 4.4 Tenant isolation rules

Every tenant-owned database record must be associated with a tenant.

For example:

```sql
SELECT *
FROM orders
WHERE tenant_id = $1;
```

Never trust a tenant ID supplied directly by the frontend.

Instead:

1. Authenticate the user.
2. Verify their active membership.
3. Resolve their tenant ID from trusted server-side context.
4. Use that tenant ID for database queries.
5. Check resource ownership before updates or deletion.

For stronger database guarantees, use composite unique constraints and composite foreign keys to prevent records from referencing another tenant's resources.

---

# 5. CENTRALIZED ADMIN PANEL VS TENANT DASHBOARD

OrderPilot should have two distinct application areas.

## 5.1 Platform admin panel

The platform admin panel belongs to the OrderPilot platform operator.

Its purpose is to manage the SaaS platform itself.

Responsibilities:

- View all registered businesses.
- Manage tenant accounts.
- Suspend or activate tenants.
- View platform-level usage.
- Monitor subscriptions.
- Manage support requests.
- Monitor system activity.
- Manage platform-level configuration.

Platform administrators must have a separate privileged account type.

Public registration must never allow someone to create a platform administrator account.

## 5.2 Business dashboard

Every tenant gets its own business workspace.

Responsibilities:

- Manage orders.
- Manage customers.
- Manage products.
- Track inventory.
- Manage employees.
- Connect sales channels.
- Manage fulfillment.
- Track payments.
- View business reports.
- Configure business settings.

## 5.3 Architecture

```text
                 ORDERPILOT
                     |
          +----------+----------+
          |                     |
          v                     v
    PLATFORM ADMIN        BUSINESS USERS
          |                     |
          v                     v
    ADMIN DASHBOARD       TENANT DASHBOARD
          |                     |
          v                     v
    All Tenants           Own Tenant Only
    Platform Users        Own Employees
    Subscriptions          Own Orders
    Platform Reports       Own Products
                           Own Customers
```

The platform admin and business dashboard can share backend services, but they must have separate authorization rules.

---

# 6. DATABASE DESIGN

## 6.1 Database conventions

Recommended conventions:

| Item         | Convention                    |
| ------------ | ----------------------------- |
| Primary key  | UUID                          |
| Table names  | snake_case, plural            |
| Column names | snake_case                    |
| Foreign keys | `<entity>_id`                 |
| Timestamps   | `created_at`, `updated_at`    |
| Money        | NUMERIC / DECIMAL             |
| Dates        | TIMESTAMPTZ where appropriate |
| ORM          | Drizzle ORM                   |

Use PostgreSQL enums or constrained text values for controlled statuses.

Do not use floating-point types for financial calculations.

## 6.2 Core database entities

The following is the proposed complete MVP-oriented database model.

### A. Tenants table

**Table:** `tenants`

Stores registered businesses.

| Column     | Type        | Purpose                     |
| ---------- | ----------- | --------------------------- |
| id         | UUID        | Primary key                 |
| name       | TEXT        | Business name               |
| slug       | TEXT        | Unique workspace identifier |
| created_at | TIMESTAMPTZ | Creation time               |
| updated_at | TIMESTAMPTZ | Last update                 |

Example:

```text
id: UUID
name: Fashion Store
slug: fashion-store
```

The slug should be unique.

### B. Users table

**Table:** `users`

Stores individual user accounts.

| Column        | Type        | Purpose                        |
| ------------- | ----------- | ------------------------------ |
| id            | UUID        | Primary key                    |
| name          | TEXT        | User's name                    |
| email         | TEXT        | Unique email                   |
| password_hash | TEXT        | Hashed password                |
| account_type  | TEXT        | business_user / platform_admin |
| status        | TEXT        | active / suspended             |
| created_at    | TIMESTAMPTZ | Creation time                  |
| updated_at    | TIMESTAMPTZ | Last update                    |

Important:

A user is an individual identity, not a business.

A business association is maintained through `tenant_memberships`.

### C. Tenant memberships table

**Table:** `tenant_memberships`

Connects users with businesses.

This is a many-to-many relationship.

| Column     | Type        | Purpose                      |
| ---------- | ----------- | ---------------------------- |
| id         | UUID        | Primary key                  |
| tenant_id  | UUID        | Associated business          |
| user_id    | UUID        | Associated user              |
| role       | TEXT        | owner / manager / employee   |
| status     | TEXT        | active / invited / suspended |
| created_at | TIMESTAMPTZ | Creation time                |
| updated_at | TIMESTAMPTZ | Last update                  |

Recommended constraint:

```text
UNIQUE (tenant_id, user_id)
```

This prevents duplicate memberships.

For the MVP, registration creates one owner membership.

The schema should still support multiple employees per tenant.

### D. Email verification tokens

**Table:** `email_verification_tokens`

Stores temporary email verification tokens.

| Column     | Type        | Purpose                   |
| ---------- | ----------- | ------------------------- |
| id         | UUID        | Primary key               |
| user_id    | UUID        | User being verified       |
| token_hash | TEXT        | Hashed verification token |
| expires_at | TIMESTAMPTZ | Expiration time           |
| used_at    | TIMESTAMPTZ | Whether already consumed  |
| created_at | TIMESTAMPTZ | Creation time             |

### E. Password reset tokens

**Table:** `password_reset_tokens`

Allows users to reset forgotten passwords.

| Column     | Type        | Purpose              |
| ---------- | ----------- | -------------------- |
| id         | UUID        | Primary key          |
| user_id    | UUID        | Associated user      |
| token_hash | TEXT        | Hashed reset token   |
| expires_at | TIMESTAMPTZ | Expiration time      |
| used_at    | TIMESTAMPTZ | Whether already used |
| created_at | TIMESTAMPTZ | Creation time        |

### F. Tenant invitations

**Table:** `tenant_invitations`

Allows business owners and authorized managers to invite employees.

| Column      | Type        | Purpose                     |
| ----------- | ----------- | --------------------------- |
| id          | UUID        | Primary key                 |
| tenant_id   | UUID        | Business sending invitation |
| email       | TEXT        | Invited email               |
| role        | TEXT        | Proposed role               |
| token_hash  | TEXT        | Hashed invitation token     |
| invited_by  | UUID        | Inviting user               |
| expires_at  | TIMESTAMPTZ | Expiration                  |
| accepted_at | TIMESTAMPTZ | Acceptance time             |
| created_at  | TIMESTAMPTZ | Creation time               |

Important security rules:

- Store token hashes, not raw tokens.
- Tokens must expire.
- Tokens must be single-use.
- Invitation acceptance must verify the intended email.
- Invitation acceptance must create a membership in the correct tenant.

These three token-related tables were selected as the authentication foundation.

## 6.3 Customer management

### G. Customers

**Table:** `customers`

Stores customer records belonging to a business.

| Column     | Type        | Purpose                |
| ---------- | ----------- | ---------------------- |
| id         | UUID        | Primary key            |
| tenant_id  | UUID        | Business owner         |
| name       | TEXT        | Customer name          |
| phone      | TEXT        | Contact number         |
| email      | TEXT        | Email address          |
| notes      | TEXT        | Additional information |
| created_at | TIMESTAMPTZ | Creation time          |
| updated_at | TIMESTAMPTZ | Last update            |

Recommended:

```text
INDEX (tenant_id, phone)
INDEX (tenant_id, email)
```

Do not assume customer email or phone must be globally unique. A customer may exist in multiple businesses.

## 6.4 Product management

### H. Products

**Table:** `products`

Stores the product catalog.

| Column      | Type        | Purpose                |
| ----------- | ----------- | ---------------------- |
| id          | UUID        | Primary key            |
| tenant_id   | UUID        | Business owner         |
| name        | TEXT        | Product name           |
| description | TEXT        | Description            |
| sku         | TEXT        | Stock keeping unit     |
| price       | NUMERIC     | Selling price          |
| cost_price  | NUMERIC     | Purchase or cost price |
| status      | TEXT        | active / archived      |
| created_at  | TIMESTAMPTZ | Creation time          |
| updated_at  | TIMESTAMPTZ | Last update            |

Recommended constraint:

```text
UNIQUE (tenant_id, sku)
```

A product belongs to one tenant.

### I. Product variants

**Table:** `product_variants`

Useful for products with sizes, colors, and other variations.

| Column     | Type        | Purpose               |
| ---------- | ----------- | --------------------- |
| id         | UUID        | Primary key           |
| tenant_id  | UUID        | Business owner        |
| product_id | UUID        | Parent product        |
| name       | TEXT        | Variant name          |
| sku        | TEXT        | Variant SKU           |
| price      | NUMERIC     | Variant selling price |
| attributes | JSONB       | Size, color, etc.     |
| created_at | TIMESTAMPTZ | Creation time         |

Example:

```text
Product: T-shirt

Variants:
- Small / Black
- Medium / Black
- Large / Black
```

For inventory-controlled products, stock should be tracked at the variant level where variants exist.

## 6.5 Inventory management

### J. Inventory

**Table:** `inventory`

Stores current stock information.

| Column      | Type        | Purpose                     |
| ----------- | ----------- | --------------------------- |
| id          | UUID        | Primary key                 |
| tenant_id   | UUID        | Business owner              |
| product_id  | UUID        | Product                     |
| variant_id  | UUID        | Optional variant            |
| location_id | UUID        | Optional warehouse/location |
| quantity    | INTEGER     | Available stock             |
| updated_at  | TIMESTAMPTZ | Last update                 |

A unique constraint should prevent duplicate stock records for the same tenant, item, and location.

### K. Inventory movements

**Table:** `inventory_movements`

Records every stock change.

| Column         | Type        | Purpose                                       |
| -------------- | ----------- | --------------------------------------------- |
| id             | UUID        | Primary key                                   |
| tenant_id      | UUID        | Business owner                                |
| product_id     | UUID        | Product                                       |
| variant_id     | UUID        | Optional variant                              |
| movement_type  | TEXT        | in / out / adjustment / reservation / release |
| quantity       | INTEGER     | Movement quantity                             |
| reference_type | TEXT        | order / purchase / adjustment                 |
| reference_id   | UUID        | Related record                                |
| created_by     | UUID        | User making change                            |
| created_at     | TIMESTAMPTZ | Creation time                                 |

Inventory movements create an audit trail.

The inventory quantity should never be changed without an appropriate movement record.

## 6.6 Order management

### L. Orders

**Table:** `orders`

The central entity of OrderPilot.

| Column             | Type        | Purpose                     |
| ------------------ | ----------- | --------------------------- |
| id                 | UUID        | Primary key                 |
| tenant_id          | UUID        | Business owner              |
| customer_id        | UUID        | Customer                    |
| order_number       | TEXT        | Human-readable order number |
| source_channel_id  | UUID        | Order source                |
| order_status       | TEXT        | Processing status           |
| payment_status     | TEXT        | Payment status              |
| fulfillment_status | TEXT        | Fulfillment status          |
| subtotal           | NUMERIC     | Items total                 |
| discount_amount    | NUMERIC     | Discount                    |
| shipping_amount    | NUMERIC     | Shipping cost               |
| tax_amount         | NUMERIC     | Tax                         |
| total_amount       | NUMERIC     | Final total                 |
| currency           | TEXT        | Currency code               |
| notes              | TEXT        | Order notes                 |
| created_by         | UUID        | User who created order      |
| created_at         | TIMESTAMPTZ | Creation time               |
| updated_at         | TIMESTAMPTZ | Last update                 |

Important:

Order number should be unique within a tenant.

Use a transaction when creating an order and its related order items.

### M. Order items

**Table:** `order_items`

Stores products associated with an order.

| Column          | Type    | Purpose                  |
| --------------- | ------- | ------------------------ |
| id              | UUID    | Primary key              |
| tenant_id       | UUID    | Business owner           |
| order_id        | UUID    | Parent order             |
| product_id      | UUID    | Product                  |
| variant_id      | UUID    | Optional variant         |
| product_name    | TEXT    | Historical name snapshot |
| sku             | TEXT    | Historical SKU snapshot  |
| quantity        | INTEGER | Ordered quantity         |
| unit_price      | NUMERIC | Price at purchase        |
| discount_amount | NUMERIC | Item discount            |
| total_amount    | NUMERIC | Item total               |

Historical snapshots are important.

If a product's name or price changes later, previous orders must retain their original information.

### N. Order status history

**Table:** `order_status_history`

Records order status changes.

| Column          | Type        | Purpose            |
| --------------- | ----------- | ------------------ |
| id              | UUID        | Primary key        |
| tenant_id       | UUID        | Business owner     |
| order_id        | UUID        | Related order      |
| previous_status | TEXT        | Previous status    |
| new_status      | TEXT        | New status         |
| changed_by      | UUID        | User making change |
| note            | TEXT        | Reason or comment  |
| created_at      | TIMESTAMPTZ | Change time        |

This provides traceability.

## 6.7 Sales channels and integrations

### O. Sales channels

**Table:** `sales_channels`

Stores the sales sources configured by a business.

| Column              | Type        | Purpose                                               |
| ------------------- | ----------- | ----------------------------------------------------- |
| id                  | UUID        | Primary key                                           |
| tenant_id           | UUID        | Business owner                                        |
| channel_type        | TEXT        | whatsapp / instagram / website / manual / marketplace |
| name                | TEXT        | Display name                                          |
| external_account_id | TEXT        | Provider account reference                            |
| status              | TEXT        | connected / disconnected / pending                    |
| settings            | JSONB       | Non-secret channel settings                           |
| created_at          | TIMESTAMPTZ | Creation time                                         |
| updated_at          | TIMESTAMPTZ | Last update                                           |

### P. Channel credentials

**Table:** `channel_credentials`

Stores protected integration credentials.

| Column          | Type        | Purpose                 |
| --------------- | ----------- | ----------------------- |
| id              | UUID        | Primary key             |
| tenant_id       | UUID        | Business owner          |
| channel_id      | UUID        | Associated channel      |
| credential_type | TEXT        | OAuth / API key / token |
| encrypted_value | TEXT        | Encrypted credentials   |
| expires_at      | TIMESTAMPTZ | Credential expiration   |
| created_at      | TIMESTAMPTZ | Creation time           |

Never expose credentials through frontend API responses.

### Q. External order mappings

**Table:** `external_order_mappings`

Maps external platform orders to internal orders.

| Column            | Type        | Purpose           |
| ----------------- | ----------- | ----------------- |
| id                | UUID        | Primary key       |
| tenant_id         | UUID        | Business owner    |
| channel_id        | UUID        | Sales channel     |
| order_id          | UUID        | Internal order    |
| external_order_id | TEXT        | Provider order ID |
| created_at        | TIMESTAMPTZ | Creation time     |

Recommended constraint:

```text
UNIQUE (channel_id, external_order_id)
```

This prevents duplicate imports.

### R. Webhook events

**Table:** `webhook_events`

Stores incoming integration events.

| Column            | Type        | Purpose                          |
| ----------------- | ----------- | -------------------------------- |
| id                | UUID        | Primary key                      |
| tenant_id         | UUID        | Associated business, if resolved |
| channel_id        | UUID        | Source channel                   |
| external_event_id | TEXT        | Provider event ID                |
| event_type        | TEXT        | Event type                       |
| payload           | JSONB       | Event data                       |
| status            | TEXT        | pending / processed / failed     |
| received_at       | TIMESTAMPTZ | Reception time                   |
| processed_at      | TIMESTAMPTZ | Processing time                  |

Use this table to support retries, debugging, and duplicate-event protection.

## 6.8 Payments and shipping

### S. Payments

**Table:** `payments`

| Column                | Type        | Purpose                            |
| --------------------- | ----------- | ---------------------------------- |
| id                    | UUID        | Primary key                        |
| tenant_id             | UUID        | Business owner                     |
| order_id              | UUID        | Related order                      |
| amount                | NUMERIC     | Payment amount                     |
| method                | TEXT        | cash / UPI / card / bank           |
| status                | TEXT        | pending / paid / failed / refunded |
| transaction_reference | TEXT        | External reference                 |
| paid_at               | TIMESTAMPTZ | Payment time                       |
| created_at            | TIMESTAMPTZ | Creation time                      |

An order may have multiple payment records.

### T. Shipments

**Table:** `shipments`

| Column          | Type        | Purpose            |
| --------------- | ----------- | ------------------ |
| id              | UUID        | Primary key        |
| tenant_id       | UUID        | Business owner     |
| order_id        | UUID        | Related order      |
| carrier         | TEXT        | Delivery provider  |
| tracking_number | TEXT        | Tracking reference |
| shipment_status | TEXT        | Shipment state     |
| shipped_at      | TIMESTAMPTZ | Dispatch time      |
| delivered_at    | TIMESTAMPTZ | Delivery time      |
| created_at      | TIMESTAMPTZ | Creation time      |

### U. Order addresses

**Table:** `order_addresses`

Stores shipping and billing address snapshots.

| Column         | Type        | Purpose            |
| -------------- | ----------- | ------------------ |
| id             | UUID        | Primary key        |
| tenant_id      | UUID        | Business owner     |
| order_id       | UUID        | Related order      |
| address_type   | TEXT        | shipping / billing |
| name           | TEXT        | Recipient          |
| phone          | TEXT        | Contact            |
| address_line_1 | TEXT        | Address            |
| address_line_2 | TEXT        | Additional address |
| city           | TEXT        | City               |
| state          | TEXT        | State              |
| postal_code    | TEXT        | Postal code        |
| country        | TEXT        | Country            |
| created_at     | TIMESTAMPTZ | Creation time      |

Addresses should be snapshots because customers may update their saved addresses later.

## 6.9 Supporting tables

The following can be introduced as the relevant modules are implemented.

| Table            | Purpose                         |
| ---------------- | ------------------------------- |
| roles            | Custom role definitions         |
| permissions      | Individual system permissions   |
| role_permissions | Permission mapping              |
| warehouses       | Inventory locations             |
| notifications    | User notifications              |
| activity_logs    | Business activity auditing      |
| returns          | Returned orders                 |
| return_items     | Returned products               |
| refunds          | Refund records                  |
| subscriptions    | Tenant subscription information |
| invoices         | SaaS billing invoices           |

These are extensions to the initial foundation, not all mandatory for the first development milestone.

---

# 7. DATABASE RELATIONSHIPS

## 7.1 Core ER relationship diagram

```text
TENANTS
   |
   | 1:N
   |
   +---------------- TENANT_MEMBERSHIPS
   |                         |
   |                         | N:1
   |                         |
   |                       USERS
   |
   +---------------- CUSTOMERS
   |
   +---------------- PRODUCTS
   |                     |
   |                     +---- PRODUCT_VARIANTS
   |                     |
   |                     +---- INVENTORY
   |                     |
   |                     +---- INVENTORY_MOVEMENTS
   |
   +---------------- SALES_CHANNELS
   |                     |
   |                     +---- CHANNEL_CREDENTIALS
   |                     |
   |                     +---- WEBHOOK_EVENTS
   |
   +---------------- ORDERS
                         |
                         +---- ORDER_ITEMS
                         |
                         +---- ORDER_STATUS_HISTORY
                         |
                         +---- PAYMENTS
                         |
                         +---- SHIPMENTS
                         |
                         +---- ORDER_ADDRESSES
                         |
                         +---- EXTERNAL_ORDER_MAPPINGS
```

## 7.2 Important relationship definitions

| Relationship           | Type         |
| ---------------------- | ------------ |
| Tenant → Memberships   | One-to-many  |
| User → Memberships     | One-to-many  |
| Tenant ↔ Users         | Many-to-many |
| Tenant → Customers     | One-to-many  |
| Tenant → Products      | One-to-many  |
| Product → Variants     | One-to-many  |
| Product → Inventory    | One-to-many  |
| Customer → Orders      | One-to-many  |
| Order → Order Items    | One-to-many  |
| Order → Payments       | One-to-many  |
| Order → Shipments      | One-to-many  |
| Order → Status History | One-to-many  |
| Channel → Orders       | One-to-many  |

Use composite tenant-aware constraints for relationships between tenant-owned records.

---

# 8. AUTHENTICATION AND SECURITY

## 8.1 Authentication decision

OrderPilot will use token-based authentication.

The established implementation uses:

- JWT for access authentication.
- bcrypt for password hashing.
- Database-backed temporary tokens for verification, reset, and invitations.

JWT is not a replacement for the three token tables.

They solve different problems.

| Mechanism                | Purpose                   |
| ------------------------ | ------------------------- |
| JWT                      | Authenticate API requests |
| Email verification token | Verify email ownership    |
| Password reset token     | Reset forgotten passwords |
| Invitation token         | Join a business workspace |

## 8.2 Registration workflow

Registration accepts:

```json
{
  "name": "John",
  "email": "john@example.com",
  "password": "securepassword",
  "businessName": "Fashion Store"
}
```

Workflow:

```text
USER SUBMITS REGISTRATION
          |
          v
      ZOD VALIDATION
          |
          v
   CHECK EMAIL EXISTS
          |
          v
    HASH PASSWORD
          |
          v
    DATABASE TRANSACTION
          |
          +---- Create Tenant
          |
          +---- Create User
          |
          +---- Create Owner Membership
          |
          v
   GENERATE JWT ACCESS TOKEN
          |
          v
     RETURN RESPONSE
```

The registration implementation discussed previously creates the tenant, user, and owner membership atomically.

Important future adjustment: once email verification is enforced, a new account should remain unverified until the user completes verification. Do not grant full access merely because the registration transaction succeeded.

## 8.3 Login workflow

1. User enters email and password.
2. Validate the input.
3. Find the user by normalized email.
4. Check whether the account is suspended.
5. Verify password using bcrypt.
6. Resolve active tenant membership from the database.
7. Generate JWT.
8. Return the user, tenant, and membership details.

Never trust the role or tenant ID sent by the frontend.

The login implementation discussed earlier resolves the membership from the database and includes the tenant context and role in the access token.

## 8.4 JWT payload

Example:

```json
{
  "userId": "uuid",
  "email": "john@example.com",
  "tenantId": "uuid",
  "role": "owner"
}
```

Recommended access token expiration: short-lived, such as 15 minutes.

For production, use a secure refresh-token or reauthentication strategy. If refresh tokens are introduced, store their hashes and support revocation.

## 8.5 Password reset workflow

```text
USER REQUESTS RESET
        |
        v
GENERATE RANDOM TOKEN
        |
        v
STORE TOKEN HASH
        |
        v
SEND RESET LINK
        |
        v
USER OPENS LINK
        |
        v
VERIFY TOKEN AND EXPIRY
        |
        v
HASH NEW PASSWORD
        |
        v
UPDATE USER PASSWORD
        |
        v
MARK TOKEN AS USED
```

A reset token must never be reusable.

## 8.6 Email verification workflow

```text
REGISTRATION
     |
     v
CREATE VERIFICATION TOKEN
     |
     v
SEND VERIFICATION EMAIL
     |
     v
USER CLICKS LINK
     |
     v
VERIFY TOKEN
     |
     v
MARK EMAIL VERIFIED
     |
     v
ACTIVATE ACCESS
```

Add an `email_verified_at` timestamp to the users table when implementing this workflow.

## 8.7 Security requirements

- Hash passwords.
- Hash temporary tokens before storage.
- Use HTTPS in production.
- Validate every request.
- Protect authentication endpoints with rate limiting.
- Restrict CORS to trusted frontend origins.
- Use Helmet.
- Never expose passwords or credentials.
- Never trust client-provided roles.
- Never trust client-provided tenant IDs.
- Check ownership before resource updates.
- Use transactions for critical operations.
- Maintain audit logs.
- Encrypt external channel credentials.
- Avoid logging access tokens or sensitive payloads.

---

# 9. USER ROLES AND PERMISSIONS

## 9.1 Platform-level roles

| Role           | Responsibility                                   |
| -------------- | ------------------------------------------------ |
| Platform Admin | Manages the entire OrderPilot platform           |
| Support Admin  | Handles support and authorized tenant assistance |

Support Admin is an optional future role.

## 9.2 Tenant-level roles

### Owner

Full control over the business workspace.

Permissions:

- Manage business settings.
- Manage employees.
- Invite and remove employees.
- Manage roles.
- Manage products.
- Manage inventory.
- Manage customers.
- Manage all orders.
- Manage channels.
- View reports.

### Manager

Handles daily business operations.

Permissions:

- View and manage orders.
- Manage customers.
- Manage products.
- Update inventory.
- Manage fulfillment.
- View reports.
- Assign operational tasks.

Sensitive business settings and ownership transfers should remain restricted.

### Employee

Handles assigned operational responsibilities.

Permissions should be configurable.

Possible capabilities:

- View assigned orders.
- Update permitted order statuses.
- View customer details required for fulfillment.
- Update shipment information.
- Add operational notes.

Employees should not automatically receive access to business settings, employee management, or financial reports.

## 9.3 Recommended permission model

Use RBAC (Role-Based Access Control).

```text
USER
 |
 v
TENANT MEMBERSHIP
 |
 v
ROLE
 |
 v
PERMISSIONS
 |
 v
AUTHORIZED ACTION
```

Recommended permission examples:

```text
orders.read
orders.create
orders.update
orders.delete

products.read
products.create
products.update
products.delete

inventory.read
inventory.update

customers.read
customers.create
customers.update

employees.read
employees.invite
employees.update

reports.read
settings.update
channels.manage
```

For the initial MVP, fixed owner, manager, and employee roles can be implemented first.

A dynamic roles and permissions system can be introduced later.

---

# 10. CORE BUSINESS WORKFLOWS

## 10.1 Manual order creation

Manual orders are a mandatory MVP feature.

Workflow:

1. Employee opens the order creation page.
2. Selects an existing customer or creates a new customer.
3. Adds products.
4. Selects variants where applicable.
5. Enters quantities.
6. Adds discounts and shipping charges.
7. Selects payment information.
8. Enters shipping address.
9. Reviews order total.
10. Creates the order.

Backend responsibilities:

- Validate customer ownership.
- Validate product ownership.
- Validate product availability.
- Calculate totals on the server.
- Create order and order items in a transaction.
- Record inventory reservation or stock movement according to the configured inventory policy.
- Record the initial order status.
- Return the created order.

Never trust frontend-calculated totals.

## 10.2 Order processing

Suggested order lifecycle:

```text
NEW
 |
 v
CONFIRMED
 |
 v
PROCESSING
 |
 v
PACKED
 |
 v
SHIPPED
 |
 v
DELIVERED
```

Additional outcomes:

```text
NEW / CONFIRMED / PROCESSING
                 |
                 v
              CANCELLED

DELIVERED
    |
    v
RETURN REQUESTED
    |
    v
RETURNED / REFUNDED
```

These are proposed business statuses. Implement valid transition rules instead of allowing arbitrary status changes.

Order status, payment status, and fulfillment status should be independent fields.

For example:

```text
Order Status: PROCESSING
Payment Status: PAID
Fulfillment Status: NOT_FULFILLED
```

This is more accurate than trying to represent everything with one status column.

## 10.3 Inventory workflow

Example:

```text
Current Stock: 20

New Order: 2 units

Available Stock: 18
Reserved Stock: 2
```

Recommended inventory model:

```text
On Hand Stock
     |
     v
Reserved Stock
     |
     v
Available Stock

Available = On Hand - Reserved
```

When an order is confirmed, reserve stock.

When an order is dispatched, reduce on-hand stock and release the reservation.

When an order is cancelled, release the reservation.

For a return, stock should only be restored after the returned item is inspected and approved for restocking.

All operations should use database transactions and prevent overselling through atomic stock updates.

## 10.4 Customer workflow

A customer can:

- Be created manually.
- Be created during order creation.
- Be associated with incoming channel orders.
- Have multiple orders.
- Have contact details.
- Have historical purchase information.
- Have internal notes.

A customer record belongs to a specific tenant.

## 10.5 Channel order ingestion

All incoming channel orders should follow the same internal processing pipeline.

```text
EXTERNAL CHANNEL
       |
       v
WEBHOOK / API / MANUAL INPUT
       |
       v
VALIDATE EVENT
       |
       v
CHECK DUPLICATE EVENT
       |
       v
IDENTIFY TENANT AND CHANNEL
       |
       v
NORMALIZE EXTERNAL ORDER
       |
       v
MATCH CUSTOMER
       |
       v
MAP PRODUCTS
       |
       v
CREATE INTERNAL ORDER
       |
       v
UPDATE INVENTORY
       |
       v
STORE EXTERNAL MAPPING
       |
       v
NOTIFY BUSINESS
```

A channel adapter should convert provider-specific data into a common internal format.

This keeps order processing independent of external providers.

---

# 11. API MODULES AND ENDPOINT STRUCTURE

All APIs should use a consistent version prefix:

`/api/v1`

## 11.1 Authentication APIs

| Method | Endpoint                  | Purpose                                 |
| ------ | ------------------------- | --------------------------------------- |
| POST   | /auth/register            | Register business                       |
| POST   | /auth/login               | Login                                   |
| GET    | /auth/me                  | Current user                            |
| POST   | /auth/logout              | Logout / revoke session where supported |
| POST   | /auth/verify-email        | Verify email                            |
| POST   | /auth/resend-verification | Resend verification                     |
| POST   | /auth/forgot-password     | Request password reset                  |
| POST   | /auth/reset-password      | Reset password                          |

## 11.2 Tenant APIs

| Method | Endpoint                   | Purpose              |
| ------ | -------------------------- | -------------------- |
| GET    | /tenant                    | Get current business |
| PATCH  | /tenant                    | Update business      |
| GET    | /tenant/members            | List employees       |
| POST   | /tenant/invitations        | Invite employee      |
| POST   | /tenant/invitations/accept | Accept invitation    |
| PATCH  | /tenant/members/:id        | Update membership    |
| DELETE | /tenant/members/:id        | Remove membership    |

## 11.3 Customer APIs

| Method | Endpoint              | Purpose                 |
| ------ | --------------------- | ----------------------- |
| GET    | /customers            | List customers          |
| POST   | /customers            | Create customer         |
| GET    | /customers/:id        | Customer details        |
| PATCH  | /customers/:id        | Update customer         |
| DELETE | /customers/:id        | Archive/delete customer |
| GET    | /customers/:id/orders | Customer order history  |

## 11.4 Product APIs

| Method | Endpoint               | Purpose         |
| ------ | ---------------------- | --------------- |
| GET    | /products              | List products   |
| POST   | /products              | Create product  |
| GET    | /products/:id          | Product details |
| PATCH  | /products/:id          | Update product  |
| DELETE | /products/:id          | Archive product |
| POST   | /products/:id/variants | Create variant  |

## 11.5 Inventory APIs

| Method | Endpoint               | Purpose            |
| ------ | ---------------------- | ------------------ |
| GET    | /inventory             | Inventory overview |
| GET    | /inventory/:id         | Stock details      |
| POST   | /inventory/adjustments | Adjust stock       |
| GET    | /inventory/movements   | Stock history      |

## 11.6 Order APIs

| Method | Endpoint            | Purpose       |
| ------ | ------------------- | ------------- |
| GET    | /orders             | List orders   |
| POST   | /orders             | Create order  |
| GET    | /orders/:id         | Order details |
| PATCH  | /orders/:id         | Update order  |
| POST   | /orders/:id/status  | Change status |
| POST   | /orders/:id/cancel  | Cancel order  |
| GET    | /orders/:id/history | Order history |

## 11.7 Payment APIs

| Method | Endpoint             | Purpose               |
| ------ | -------------------- | --------------------- |
| GET    | /orders/:id/payments | List payments         |
| POST   | /orders/:id/payments | Record payment        |
| POST   | /payments/:id/refund | Record/process refund |

## 11.8 Shipping APIs

| Method | Endpoint                | Purpose              |
| ------ | ----------------------- | -------------------- |
| GET    | /orders/:id/shipments   | List shipments       |
| POST   | /orders/:id/shipments   | Create shipment      |
| PATCH  | /shipments/:id          | Update shipment      |
| GET    | /shipments/:id/tracking | Tracking information |

## 11.9 Channel APIs

| Method | Endpoint                 | Purpose                  |
| ------ | ------------------------ | ------------------------ |
| GET    | /channels                | Connected channels       |
| POST   | /channels                | Configure channel        |
| POST   | /channels/:id/connect    | Connect provider         |
| POST   | /channels/:id/disconnect | Disconnect provider      |
| GET    | /channels/:id/status     | Connection status        |
| POST   | /webhooks/:provider      | Receive provider webhook |

Platform-specific webhook routes must verify provider signatures and process events idempotently.

## 11.10 API response conventions

Successful response:

```json
{
  "success": true,
  "message": "Order created successfully",
  "data": {}
}
```

Error response:

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": {}
}
```

Common HTTP statuses:

| Status | Meaning                 |
| ------ | ----------------------- |
| 200    | Success                 |
| 201    | Created                 |
| 400    | Validation error        |
| 401    | Unauthenticated         |
| 403    | Unauthorized            |
| 404    | Not found               |
| 409    | Conflict                |
| 422    | Business rule violation |
| 429    | Rate limited            |
| 500    | Internal server error   |

---

# 12. API INTEGRATION ARCHITECTURE

## 12.1 Integration principle

External platforms should never directly control the internal database structure.

Instead:

```text
EXTERNAL PROVIDER
        |
        v
INTEGRATION ADAPTER
        |
        v
NORMALIZATION SERVICE
        |
        v
ORDER MANAGEMENT SERVICE
        |
        v
INTERNAL DATABASE
```

## 12.2 Integration categories

| Integration        | Purpose                                           | Implementation |
| ------------------ | ------------------------------------------------- | -------------- |
| WhatsApp           | Order communication and supported order workflows | Provider APIs  |
| Instagram          | Supported messaging and commerce workflows        | Meta APIs      |
| Facebook           | Supported commerce workflows                      | Meta APIs      |
| E-commerce stores  | Import orders and synchronize data                | Store APIs     |
| Marketplaces       | Import orders                                     | Provider APIs  |
| Shipping providers | Shipment creation and tracking                    | Carrier APIs   |
| Payment providers  | Payment collection and verification               | Payment APIs   |
| Email providers    | Verification and notifications                    | Email API      |

Specific provider selection, API permissions, commercial approvals, and webhook availability must be verified before implementation.

Not every social platform exposes the same order-creation capabilities.

## 12.3 Manual channel

Manual order creation should use the same normalized order service.

Example:

```text
Manual Order
     |
     v
Order Creation Service
     |
     v
Order Database
```

This means manual orders do not need a separate order-processing system.

## 12.4 Integration reliability requirements

- Verify webhook signatures.
- Handle duplicate events.
- Store incoming events.
- Retry temporary failures.
- Record integration errors.
- Encrypt provider credentials.
- Refresh OAuth credentials where necessary.
- Avoid exposing secrets.
- Log integration activity.
- Provide connection status.

External API calls should not hold long-running database transactions open.

---

# 13. CUSTOMER DASHBOARD

The business dashboard should have the following navigation structure:

```text
BUSINESS DASHBOARD
|
├── Overview
|
├── Orders
│   ├── All Orders
│   ├── New Orders
│   ├── Processing
│   ├── Shipped
│   ├── Delivered
│   └── Cancelled
|
├── Customers
|
├── Products
|
├── Inventory
|
├── Channels
|
├── Payments
|
├── Shipping
|
├── Reports
|
├── Team
|
└── Settings
```

## 13.1 Overview dashboard

Display:

- Total orders.
- New orders.
- Orders being processed.
- Completed orders.
- Cancelled orders.
- Total sales.
- Pending payments.
- Low-stock products.
- Recent orders.
- Sales performance.

All metrics must be filtered by the authenticated tenant.

## 13.2 Orders page

Required functionality:

- Search orders.
- Filter by status.
- Filter by channel.
- Filter by date.
- View order details.
- Create manual order.
- Update status.
- Cancel orders.
- View order history.
- Manage payments.
- Manage shipping.

## 13.3 Products page

Required functionality:

- Add products.
- Edit products.
- Manage SKUs.
- Manage variants.
- Set prices.
- Archive products.
- View stock.

## 13.4 Customers page

Required functionality:

- Add customer.
- Edit customer.
- Search customers.
- View customer details.
- View previous orders.
- View total purchases.
- Store internal notes.

## 13.5 Team page

Required functionality:

- Invite employees.
- View members.
- Change roles.
- Suspend access.
- Remove members.
- View invitation status.

---

# 14. PLATFORM ADMIN DASHBOARD

The platform admin should have a separate administrative interface.

Recommended navigation:

```text
PLATFORM ADMIN
|
├── Overview
|
├── Businesses
│   ├── All Tenants
│   ├── Active Tenants
│   └── Suspended Tenants
|
├── Platform Users
|
├── Subscriptions
|
├── Billing
|
├── Platform Analytics
|
├── Support
|
└── System Settings
```

Platform administrators should not automatically bypass all business-level controls.

Administrative access should be logged and restricted to authorized actions.

---

# 15. IMPLEMENTATION PHASES

## Phase 1 — Project foundation

Objectives:

- Initialize backend.
- Configure Express.
- Configure TypeScript.
- Configure PostgreSQL.
- Configure Drizzle ORM.
- Configure environment variables.
- Configure migrations.
- Establish centralized error handling.
- Configure CORS.
- Establish API structure.

Deliverable: Working backend foundation.

## Phase 2 — Authentication and tenant architecture

Implement:

- Tenants.
- Users.
- Tenant memberships.
- Registration.
- Login.
- JWT middleware.
- Current-user endpoint.
- Tenant context resolution.
- Email verification.
- Password reset.
- Tenant invitations.

Deliverable: Secure multi-tenant authentication.

## Phase 3 — User and permission management

Implement:

- Owner role.
- Manager role.
- Employee role.
- Membership management.
- Invitation acceptance.
- Permission middleware.

Deliverable: Business team management.

## Phase 4 — Core business entities

Implement:

- Customers.
- Products.
- Variants.
- Inventory.
- Inventory movements.

Deliverable: Business catalog and stock management.

## Phase 5 — Order management

Implement:

- Manual order creation.
- Order items.
- Order number generation.
- Order calculations.
- Order statuses.
- Status history.
- Inventory reservation.
- Order cancellation.
- Customer order history.

Deliverable: Fully functional centralized order management.

## Phase 6 — Payments and fulfillment

Implement:

- Payment records.
- Payment status.
- Shipping addresses.
- Shipment records.
- Tracking.
- Fulfillment statuses.

Deliverable: Complete order processing workflow.

## Phase 7 — Sales channel integrations

Implement:

- Channel management.
- Provider authentication.
- Webhooks.
- External order mapping.
- Order normalization.
- Duplicate detection.
- Retry handling.

Start with one integration, validate the architecture, then expand.

Deliverable: External order ingestion.

## Phase 8 — Dashboards and reporting

Implement:

- Business dashboard.
- Platform admin dashboard.
- Sales reports.
- Order reports.
- Inventory reports.
- Activity logs.

Deliverable: Business monitoring and administration.

## Phase 9 — Testing and production readiness

Implement:

- Unit tests.
- Integration tests.
- API tests.
- Tenant isolation tests.
- Authorization tests.
- Security tests.
- Performance tests.
- Deployment configuration.
- Database backups.
- Monitoring.

Deliverable: Production-ready MVP.

---

# 16. TESTING STRATEGY

## 16.1 Authentication testing

Test:

- Successful registration.
- Duplicate email registration.
- Invalid email.
- Weak password.
- Successful login.
- Invalid password.
- Suspended account.
- Expired JWT.
- Invalid JWT.
- Email verification.
- Password reset.
- Invitation expiration.

## 16.2 Tenant isolation testing

This is critical.

Example:

```text
Tenant A
   |
   +---- Product A

Tenant B
   |
   +---- Product B
```

Test:

- Tenant A cannot view Product B.
- Tenant A cannot update Product B.
- Tenant A cannot delete Product B.
- Tenant A cannot view Tenant B orders.
- Tenant A cannot access Tenant B customers.
- Tenant A cannot use Tenant B invitations.

Always test these rules at the API and database layers.

## 16.3 Order testing

Test:

- Create manual order.
- Create order with multiple items.
- Invalid product.
- Invalid customer.
- Insufficient stock.
- Correct total calculation.
- Duplicate order prevention.
- Order cancellation.
- Inventory release.
- Payment updates.
- Shipment updates.

## 16.4 Testing tools

Recommended:

- Vitest or Jest.
- Supertest.
- PostgreSQL test database.
- Postman.

Build and test each module before moving to the next.

---

# 17. IMPORTANT BUSINESS RULES

These rules should guide implementation across the system.

1. Every business-owned record must have a tenant association.
2. Users must access only active tenant memberships.
3. Public registration must never create platform administrators.
4. Every order must belong to one tenant.
5. Every order must have a unique tenant-scoped order number.
6. Order totals must be calculated on the backend.
7. Historical order item prices must not change when product prices change.
8. Inventory changes must be recorded.
9. Order status changes must be validated.
10. Payment status and fulfillment status must remain separate.
11. External orders must be deduplicated.
12. Provider credentials must be encrypted.
13. Temporary tokens must expire and be single-use.
14. Critical multi-record operations must use database transactions.
15. Deleting products must not destroy historical order information.
16. Every protected API must enforce authentication and authorization.
17. Business-level data must never be exposed through platform-wide queries without appropriate administrative authorization.

---

# 18. IMPORTANT ARCHITECTURAL DECISIONS

| Decision                | Selected approach                       |
| ----------------------- | --------------------------------------- |
| Product category        | Social-commerce OMS                     |
| Target customer         | Growing businesses with small teams     |
| Order sources           | All relevant channels, including manual |
| Backend architecture    | Modular monolith                        |
| Database                | PostgreSQL                              |
| ORM                     | Drizzle ORM                             |
| Backend framework       | Express.js                              |
| Language                | TypeScript                              |
| Multi-tenancy           | Shared database and shared tables       |
| Tenant identification   | Server-resolved tenant context          |
| Authentication          | JWT-based                               |
| Password hashing        | bcrypt                                  |
| Verification            | Database-backed token                   |
| Password recovery       | Database-backed token                   |
| Employee invitations    | Database-backed token                   |
| Authorization           | RBAC                                    |
| Platform administration | Separate platform admin area            |
| Business operations     | Separate tenant workspace               |
| API design              | Versioned REST APIs                     |
| Integrations            | Adapter-based architecture              |
| Inventory               | Movement-based stock tracking           |
| Order processing        | Centralized normalized order model      |

---

# 19. DECISIONS STILL REQUIRING FINALIZATION

The following details should not be treated as already finalized.

| Topic                        | Recommended direction                                       |
| ---------------------------- | ----------------------------------------------------------- |
| Frontend framework           | React + TypeScript                                          |
| Session strategy             | Short-lived access token and secure refresh mechanism       |
| Email provider               | Select transactional email service                          |
| File storage                 | Object storage for product images and documents             |
| First external integration   | Select based on target customers                            |
| Shipping provider            | Select supported carrier APIs                               |
| Payment provider             | Select based on target market                               |
| Inventory reservation policy | Finalize order-confirmation rules                           |
| Warehouse support            | Introduce multi-location inventory when required            |
| Dynamic permissions          | Introduce after initial fixed roles                         |
| SaaS subscriptions           | Introduce billing module when commercial launch requires it |
| Returns/refunds              | Implement after core fulfillment                            |
| RLS                          | Add as defense-in-depth after tenant context is established |

---

# 20. FINAL DEVELOPMENT PRIORITIES

The recommended order of implementation is:

```text
PROJECT FOUNDATION
        |
        v
DATABASE + TENANTS
        |
        v
AUTHENTICATION
        |
        v
TENANT ISOLATION
        |
        v
USER MANAGEMENT
        |
        v
CUSTOMERS + PRODUCTS
        |
        v
INVENTORY
        |
        v
ORDER MANAGEMENT
        |
        v
PAYMENTS + SHIPPING
        |
        v
CHANNEL INTEGRATIONS
        |
        v
DASHBOARDS + REPORTS
        |
        v
TESTING + DEPLOYMENT
```

## First development milestone

The immediate implementation target should be:

1. Complete the PostgreSQL and Drizzle schema for tenants, users, memberships, and the three token tables.
2. Complete registration and login.
3. Implement authentication middleware.
4. Implement tenant context resolution.
5. Implement tenant isolation.
6. Implement email verification and password recovery.
7. Implement employee invitations.

Only after the security foundation is reliable should the project move into customers, products, inventory, and orders.

---

# 21. FINAL PRODUCT DEFINITION

OrderPilot is a multi-tenant social-commerce order management SaaS platform.

Each business gets its own isolated workspace, where owners and employees can manage customers, products, inventory, orders, payments, fulfillment, and connected sales channels.

The platform operator has a separate administrative area for managing businesses and the SaaS platform.

The core architectural principle is:

**One centralized order-management system, multiple sales channels, multiple business tenants, and strictly isolated business data.**

The initial implementation should prioritize a secure multi-tenant foundation and a fully working manual order-management workflow. External integrations and advanced automation should build on that foundation rather than dictate the database architecture.

**This document is the baseline implementation specification. New features, architectural changes, and finalized provider decisions should be recorded as versioned amendments to this document.**
