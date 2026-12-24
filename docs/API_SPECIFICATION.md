# OrderPilot — REST API Specification

**Base URL (Local Dev):** `http://localhost:5000`  
**Auth Scheme:** `Authorization: Bearer <jwt_access_token>`

> [!IMPORTANT]
> **API Versioning & Envelope Status:**
> Standardized **`/api/v1/health`** and **`/api/v1/auth/*`** endpoints are live and consumed by the frontend (`{ success, message, data }` / `{ success, message, errors }`).
> Legacy `/api/health` and `/api/auth/*` compatibility aliases remain mounted for backward compatibility.

---

## 1. Currently Implemented Endpoints (Verified)

### 1.1 Root & Health

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Returns plain text `"Welcome to the OrderPilot API!"` |
| `GET` | `/api/health` | Public | Executes `SELECT 1` against PostgreSQL. Returns `200` `{ status: "healthy", application: "OrderPilot API", timestamp }` or `503` `{ status: "unhealthy", ... }`. |

---

### 1.2 `POST /api/auth/register`
Registers a new business tenant and its owner user in one atomic transaction, and dispatches a verification email.

- **Rate Limit:** 20 requests / 15 min per IP.
- **Request Body (JSON):**
  ```json
  {
    "name": "Aarav Mehta",
    "email": "aarav@fashionhub.in",
    "password": "StrongPassword123!",
    "businessName": "FashionHub"
  }
  ```
- **Validation Rules (Zod `registerSchema`):**
  - `name`: trimmed string, 2–100 chars
  - `email`: trimmed, lowercased, valid email
  - `password`: string, 8–72 chars
  - `businessName`: trimmed string, 2–100 chars
- **Responses:**
  - `201 Created`:
    ```json
    {
      "message": "Registration successful. Please check your email to verify your account.",
      "requiresVerification": true,
      "user": {
        "id": "uuid",
        "name": "Aarav Mehta",
        "email": "aarav@fashionhub.in",
        "accountType": "business_user",
        "status": "pending_verification",
        "emailVerifiedAt": null
      },
      "tenant": { "id": "uuid", "name": "FashionHub", "slug": "fashionhub" },
      "membership": { "id": "uuid", "role": "owner", "status": "active" }
    }
    ```
  - `400 Bad Request`: `{ "message": "Validation failed", "errors": { "<field>": ["..."] } }`
  - `409 Conflict`: `{ "message": "An account with this email already exists" }` or `"Email or business name already exists"`
  - `429 Too Many Requests`: `{ "message": "Too many authentication attempts, please try again later" }`

---

### 1.3 `POST /api/auth/login`
Authenticates user credentials, enforces active status, resolves active tenant membership from PostgreSQL, and issues a JWT access token (`JWT_EXPIRES_IN`, default `15m`).

- **Rate Limit:** 20 requests / 15 min per IP.
- **Request Body:** `{ "email": "aarav@fashionhub.in", "password": "..." }`
- **Responses:**
  - `200 OK`:
    ```json
    {
      "message": "Login successful",
      "token": "<jwt>",
      "user": { "id": "uuid", "name": "...", "email": "...", "accountType": "business_user", "status": "active", "emailVerifiedAt": "..." },
      "tenant": { "id": "uuid", "name": "FashionHub", "slug": "fashionhub" },
      "membership": { "id": "uuid", "role": "owner", "status": "active" }
    }
    ```
  - `400 Bad Request`: Validation error
  - `401 Unauthorized`: `{ "message": "Invalid email or password" }`
  - `403 Forbidden`:
    - `{ "message": "Account has been suspended. Please contact support." }`
    - `{ "message": "Please verify your email address before logging in." }`
    - `{ "message": "No active business workspace found for this user" }`
  - `429 Too Many Requests`: Rate limit exceeded

---

### 1.4 `POST /api/auth/verify-email`
Atomically claims an unused, unexpired `email_verification` token and activates the user.

- **Rate Limit:** 20 requests / 15 min per IP.
- **Request Body:** `{ "token": "<raw_token>" }`
- **Responses:**
  - `200 OK`: `{ "message": "Email verified successfully. You can now log in." }`
  - `400 Bad Request`: Validation error or `{ "message": "Invalid or expired verification token" }`
  - `403 Forbidden`: `{ "message": "Account has been suspended. Please contact support." }`

---

### 1.5 `POST /api/auth/resend-verification`
Issues a new verification token (invalidating older unused ones) if the account is `pending_verification` and outside the cooldown window (`EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS`, default `60s`).

- **Rate Limit:** 5 requests / 15 min per IP.
- **Request Body:** `{ "email": "aarav@fashionhub.in" }`
- **Responses:**
  - `200 OK` (always generic to prevent enumeration):
    `{ "message": "If an unverified account exists for this email, a verification link has been sent." }`
  - `400 Bad Request`: Invalid email format
  - `429 Too Many Requests`: `{ "message": "Too many verification email requests, please try again later" }`

---

### 1.6 `POST /api/auth/forgot-password`
Issues a `password_reset` token (TTL `PASSWORD_RESET_TTL_MINUTES`, default `30m`) for `active` users outside cooldown and sends a reset link to `${FRONTEND_URL}/reset-password?token=...`.

- **Rate Limit:** 5 requests / 15 min per IP.
- **Request Body:** `{ "email": "aarav@fashionhub.in" }`
- **Responses:**
  - `200 OK` (always generic to prevent enumeration):
    `{ "message": "If an account exists for this email, a password reset link has been sent." }`
  - `400 Bad Request`: Invalid email format
  - `429 Too Many Requests`: `{ "message": "Too many password reset requests, please try again later" }`

---

### 1.7 `POST /api/auth/reset-password`
Validates a `password_reset` token and updates the user's password hash (`bcrypt`, 12 rounds).

- **Rate Limit:** 20 requests / 15 min per IP.
- **Request Body:** `{ "token": "<raw_token>", "password": "<8-72 chars>" }`
- **Responses:**
  - `200 OK`: `{ "message": "Password reset successful. You can now log in." }`
  - `400 Bad Request`: Validation error or `{ "message": "Invalid or expired reset token" }`
  - `403 Forbidden`: Suspended or unverified account

---

### 1.8 `GET /api/auth/me`
Returns the authenticated user, active tenant, and active membership verified against PostgreSQL.

- **Auth:** Required (`Authorization: Bearer <jwt>`).
- **Responses:**
  - `200 OK`:
    ```json
    {
      "user": { "id": "uuid", "name": "...", "email": "...", "accountType": "business_user", "status": "active", "emailVerifiedAt": "...", "createdAt": "..." },
      "tenant": { "id": "uuid", "name": "FashionHub", "slug": "fashionhub" },
      "membership": { "id": "uuid", "role": "owner", "status": "active" }
    }
    ```
  - `401 Unauthorized`: Missing, invalid, or expired token
  - `403 Forbidden`: User status is not `active`
  - `404 Not Found`: `{ "message": "User not found" }`

---

## 2. Planned Endpoints (`/api/v1/...` — Pending Implementation)

All planned endpoints follow the standard v1 envelope:
- **Success:** `{ "success": true, "message": "...", "data": { ... }, "meta": { "page": 1, "limit": 20, "total": 100 } }`
- **Error:** `{ "success": false, "message": "...", "errors": { "<field>": ["..."] } }`

### 2.1 Auth Extensions (Separate Future Track)
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/refresh` | Public (Refresh token) | Rotate refresh token & issue new access JWT *(Deferred per Plan Update §3)* |
| `POST` | `/api/v1/auth/logout` | Authenticated | Revoke current refresh token / session *(Deferred per Plan Update §3)* |

### 2.2 Tenant & Team Management *(Implemented in Phase `2.4` — Protected by `resolveTenantContext` + `requirePermission`)*
| Method | Endpoint | Required Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/tenant` | Active member | Get active tenant profile & settings (`id`, `name`, `slug`, `status`, `currency`, `timezone`, `settings`) |
| `PATCH` | `/api/v1/tenant` | `settings.manage` | Update business name, currency (ISO 3-letter), timezone (IANA), settings |
| `GET` | `/api/v1/tenant/members` | `employees.view` | List tenant memberships & assigned role |
| `PATCH` | `/api/v1/tenant/members/:memberId` | `employees.manage` | Change member role or suspend/activate (guards: manager cannot assign/modify `owner`, no self-suspend, last active `owner` protected) |
| `DELETE` | `/api/v1/tenant/members/:memberId` | `employees.manage` | Remove member membership (guards: manager cannot remove `owner`, no self-remove, last active `owner` protected; preserves `users` row) |
| `GET` | `/api/v1/tenant/invitations` | `employees.view` | List tenant invitations (never exposes `tokenHash`) |
| `POST` | `/api/v1/tenant/invitations` | `employees.manage` | Send email invitation (`role` -> `role_id`, `email`; manager cannot invite `owner`; enforces one-user-one-business) |
| `DELETE` | `/api/v1/tenant/invitations/:invitationId` | `employees.manage` | Revoke a pending invitation |
| `POST` | `/api/v1/tenant/invitations/accept` | Public (rate-limited token) | Atomically accept invitation, create active verified user & membership with invited `role_id` |

### 2.3 Customers, Products & Inventory (Phase 3)
| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET / POST` | `/api/v1/customers` | Paginated search/list & create customer |
| `GET / PATCH / DELETE` | `/api/v1/customers/:id` | Details, update, archive customer |
| `GET` | `/api/v1/customers/:id/orders` | Customer order history & lifetime spend |
| `GET / POST` | `/api/v1/products` | List/filter catalog & create product |
| `GET / PATCH / DELETE` | `/api/v1/products/:id` | Product details, update, archive |
| `POST / PATCH` | `/api/v1/products/:id/variants` | Manage product variants |
| `GET` | `/api/v1/inventory` | Stock levels (`on_hand`, `reserved`, `available`) |
| `POST` | `/api/v1/inventory/adjustments` | Atomic stock adjustment + movement audit |
| `GET` | `/api/v1/inventory/movements` | Immutable inventory movement ledger |

### 2.4 Orders, Payments & Fulfillment State Machines (Phase 4–5)
| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET / POST` | `/api/v1/orders` | List/filter orders & create manual order (transactional, `order_status = pending`, `payment_status = unpaid`, `fulfillment_status = unfulfilled`) |
| `GET / PATCH` | `/api/v1/orders/:id` | Full order details (items, addresses, payments, refunds, shipments) & non-status updates |
| `POST` | `/api/v1/orders/:id/status` | Validated **Order State Machine** transition (`pending -> confirmed \| cancelled`, `confirmed -> processing \| cancelled`, `processing -> completed \| cancelled*`) + `order_status_history` |
| `POST` | `/api/v1/orders/:id/cancel` | Cancel order after validating payment/fulfillment state (never auto-refunds) |
| `GET` | `/api/v1/orders/:id/history` | Combined/per-lifecycle audit trail (`order`, `payment`, `fulfillment`) |
| `GET / POST` | `/api/v1/orders/:id/payments` | Record payment attempt (`pending \| succeeded \| failed`) & reconcile order `payment_status` via **Payment State Machine** + `payment_status_history` |
| `POST` | `/api/v1/orders/:id/refunds` | Record refund (`pending \| succeeded \| failed`) & reconcile order `payment_status` (`partially_refunded \| refunded`) |
| `GET / POST` | `/api/v1/orders/:id/fulfillments` | Fulfill items/quantities & transition `fulfillment_status` (`unfulfilled -> partially_fulfilled \| fulfilled`) via **Fulfillment State Machine** + `fulfillment_status_history` |
| `GET / POST / PATCH` | `/api/v1/orders/:id/shipments` / `/api/v1/shipments/:id` | Create & update carrier tracking (`shipped`, `in_transit`, `delivered`) |

### 2.5 Channels, Webhooks, Reports & Platform Admin (Phase 6–7)
| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET / POST` | `/api/v1/channels` | List & configure sales channels |
| `POST` | `/api/v1/channels/:id/connect` | Connect channel / store encrypted credentials |
| `POST` | `/api/v1/channels/:id/disconnect` | Disconnect channel |
| `POST` | `/api/v1/webhooks/:provider` | Public signature-verified webhook ingestion |
| `GET` | `/api/v1/reports/overview` | Business dashboard KPIs & low-stock alerts |
| `GET` | `/api/v1/reports/sales` | Revenue & channel breakdown (JSON / CSV) |
| `GET / PATCH` | `/api/v1/admin/tenants` | Platform Admin: list/inspect/suspend/activate tenants |
| `GET` | `/api/v1/admin/webhooks` | Platform Admin: inspect failed integration events |
| `GET` | `/api/v1/admin/audit-logs` | Platform Admin: inspect privileged admin actions |
