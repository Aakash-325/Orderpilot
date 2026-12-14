Edited tsconfig.app.json
Edited .env.example
Edited DashboardPage.tsx
Canceled install helmet package in backend
Edited config.ts
Edited .env.example
Edited auth.controller.ts
Checked task Install helmet package in backend
Ran verify frontend build and lint
Checked task Install helmet package in backend
Checked task Install helmet package in backend
Checked task Verify frontend build and lint
Killed task Install helmet package in backend
Ran install helmet package in backend
Checked task Verify frontend build and lint
Created app.ts
Edited server.ts
Ran verify backend and frontend typecheck, build, and lint
Edited IMPLEMENTATION_TRACKER.md
Edited IMPLEMENTATION_PLAN.md
Editing DEPLOYMENT_GUIDE.md
Checked task Verify backend and frontend typecheck, build, and lint
Edited DEPLOYMENT_GUIDE.md
Edited IMPLEMENTATION_TRACKER.md
Checked task Verify backend and frontend typecheck, build, and lint
Edited ARCHITECTURE.md

I completed **Phase 0 steps `0.1`–`0.4`**, verified all backend and frontend builds/checks, updated the `docs/` tracker/plan/architecture/deployment files to match, and laid out the step-by-step RBAC blueprint (`0.5`–`0.8`) below so you can implement it yourself.

---

### 1. Completed & Verified (`0.1`–`0.4`)

- **`0.1` Frontend TypeScript 6.0 Build Fix:** Removed deprecated `"baseUrl": "."` while keeping `"paths": { "@/*": ["./src/*"] }` in [tsconfig.app.json](file:///d:/Hackthon/dev/Orderpilot/frontend/tsconfig.app.json#L33-L38).
- **`0.2` Frontend Env Template & Log Cleanup:** Fixed `VITE_API_URL=http://localhost:5000` in [frontend/.env.example](file:///d:/Hackthon/dev/Orderpilot/frontend/.env.example#L1) and removed the leftover `console.log` in [DashboardPage.tsx](file:///d:/Hackthon/dev/Orderpilot/frontend/src/features/dashboard/pages/DashboardPage.tsx#L3-L5).
- **`0.3` App/Server Split + Security Middleware:**
  - Installed `helmet` in [backend/package.json](file:///d:/Hackthon/dev/Orderpilot/backend/package.json).
  - Extracted Express setup (`createApp()` / `app`) into [app.ts](file:///d:/Hackthon/dev/Orderpilot/backend/src/app.ts) with `app.set("trust proxy", 1)`, `helmet()`, CORS, PII-safe `requestLogger` (logs method, path, status, duration without query strings/headers/bodies), `/api/health`, `/api/auth`, 404, and centralized error middleware.
  - Updated [server.ts](file:///d:/Hackthon/dev/Orderpilot/backend/src/server.ts) to import `app` and focus strictly on PostgreSQL/Redis startup, `.listen()`, and graceful `SIGINT`/`SIGTERM` shutdown.
- **`0.4` `resetPassword` Transaction & Cooldown Fix:**
  - Added `PASSWORD_RESET_COOLDOWN_SECONDS` (default `60`) to [config.ts](file:///d:/Hackthon/dev/Orderpilot/backend/src/config/config.ts#L28) and [backend/.env.example](file:///d:/Hackthon/dev/Orderpilot/backend/.env.example#L19), and updated `isTokenInCooldown` in [auth.controller.ts](file:///d:/Hackthon/dev/Orderpilot/backend/src/controllers/auth.controller.ts#L108-L130) to use it for `"password_reset"`.
  - Updated `resetPassword` in [auth.controller.ts](file:///d:/Hackthon/dev/Orderpilot/backend/src/controllers/auth.controller.ts#L766-L889) to pre-check token/user status, run `bcrypt.hash(..., 12)` **outside** `db.transaction` so DB connections aren't held during CPU hashing, and throw `ResetPasswordOutcomeError` inside the transaction on `400`/`403` so failed status checks roll back instead of consuming the token.
- **Verification Results (after final edits):**
  - `backend`: `npm run typecheck` (`tsc --noEmit`) **passed** (exit `0`); `npm run build` (`tsc -p tsconfig.json`) **passed** (exit `0`).
  - `frontend`: `npm run build` (`tsc -b && vite build`) **passed** (exit `0`); `npm run lint` (`eslint .`) **passed** (exit `0`).
  - Docs synchronized: [IMPLEMENTATION_PLAN.md](file:///d:/Hackthon/dev/Orderpilot/docs/IMPLEMENTATION_PLAN.md), [IMPLEMENTATION_TRACKER.md](file:///d:/Hackthon/dev/Orderpilot/docs/IMPLEMENTATION_TRACKER.md), [ARCHITECTURE.md](file:///d:/Hackthon/dev/Orderpilot/docs/ARCHITECTURE.md), and [DEPLOYMENT_GUIDE.md](file:///d:/Hackthon/dev/Orderpilot/docs/DEPLOYMENT_GUIDE.md).

---

### 2. Step-by-Step RBAC Implementation Guide (`0.5`–`0.8`)

This follows [OrderPilot_RBAC_State_Machine_Plan_Update.md](file:///d:/Hackthon/dev/Orderpilot/docs/OrderPilot_RBAC_State_Machine_Plan_Update.md) §1 and fits directly into your existing `backend/` setup.

#### Step `0.5` — RBAC Database Schema & Safe Migration

**Files:** [schema.ts](file:///d:/Hackthon/dev/Orderpilot/backend/src/db/schema.ts), `backend/drizzle/`

1. **Define three new tables in `schema.ts`:**
   - `roles`: `id` (UUID PK), `code` (`text`, `notNull`, `unique` — `"owner" | "manager" | "employee"`), `name` (`text`, `notNull`), `description` (`text`, `notNull`, default `""`), `isSystem` (`boolean("is_system")`, `notNull`, default `true`), `createdAt`, `updatedAt`.
   - `permissions`: `id` (UUID PK), `code` (`text`, `notNull`, `unique` — e.g., `"orders.create"`), `name` (`text`, `notNull`), `description` (`text`, `notNull`, default `""`), `module` (`text`, `notNull`), `createdAt`.
   - `rolePermissions`: `roleId` (`uuid("role_id")` FK -> `roles.id` `onDelete: "cascade"`), `permissionId` (`uuid("permission_id")` FK -> `permissions.id` `onDelete: "cascade"`), with `primaryKey({ columns: [table.roleId, table.permissionId] })` and an index on `permissionId`.
2. **Update `tenantMemberships` in `schema.ts`:**
   - Keep `userId` `unique` (preserving the one-user-one-business rule).
   - Replace `role: text("role")` with `roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "restrict" })` and add `index("tenant_memberships_role_id_idx").on(table.roleId)`.
   - _Why `onDelete: "restrict"`?_ Prevents deleting a system role while active memberships reference it.
3. **Write a safe two-step SQL migration (critical if your DB already has rows!):**
   - If you simply drop `role` and add `role_id NOT NULL`, `drizzle-kit migrate` will fail if any existing `tenant_memberships` rows exist.
   - Generate the migration with `npm run db:generate`, then inspect/edit the generated `.sql` before running `npm run db:migrate`:
     1. Create `roles`, `permissions`, `role_permissions`.
     2. Insert the 3 system roles (`owner`, `manager`, `employee`) directly in the migration (or add `role_id` nullable first, `INSERT` the 3 roles with `ON CONFLICT (code) DO NOTHING`, `UPDATE tenant_memberships SET role_id = roles.id FROM roles WHERE roles.code = tenant_memberships.role`, and **then** `ALTER TABLE tenant_memberships ALTER COLUMN role_id SET NOT NULL` + `DROP COLUMN role`).
     3. That makes existing dev accounts migrate cleanly without losing data!

---

#### Step `0.6` — Stable Constants & Idempotent RBAC Seed

**New Files:** `backend/src/constants/rbac.ts`, `backend/src/db/seed/rbac.seed.ts`

1. **Centralize stable codes in `constants/rbac.ts`:**
   - Define `ROLE_CODES = { OWNER: "owner", MANAGER: "manager", EMPLOYEE: "employee" } as const`.
   - Define `PERMISSIONS` as a `const` object/array scoped strictly to MVP modules (`orders.view`, `orders.create`, `orders.update`, `orders.cancel`, `products.view`, `products.create`, `products.update`, `products.delete`, `customers.view`, `customers.create`, `customers.update`, `inventory.view`, `inventory.update`, `payments.view`, `payments.manage`, `shipments.view`, `shipments.manage`, `employees.view`, `employees.manage`, `reports.view`, `settings.manage`).
   - Define `ROLE_PERMISSION_MAP` mapping each `roleCode` to its permission codes (`owner` gets every permission; `manager` gets daily ops + optional `employees.view`/`employees.manage` excluding `settings.manage`; `employee` gets operational view/create/update permissions you want them to have).
   - _Why?_ Application code must check stable string codes like `"orders.create"`, never hardcoded UUIDs that differ across local, staging, and production databases.
2. **Build an idempotent seed script (`seed/rbac.seed.ts`) + `package.json` script (`"db:seed": "tsx src/db/seed/rbac.seed.ts"`):**
   - Inside `db.transaction`:
     1. Upsert all roles in `ROLE_CODES` using `.insert(roles).values(...).onConflictDoUpdate({ target: roles.code, set: { name, description, isSystem: true, updatedAt: new Date() } })`.
     2. Upsert all permissions in `PERMISSIONS` using `.onConflictDoUpdate({ target: permissions.code, ... })`.
     3. Fetch `{ id, code }` from `roles` and `permissions`, build the `(roleId, permissionId)` pairs from `ROLE_PERMISSION_MAP`, and insert with `.onConflictDoNothing()`.
     4. Optional sync: for system roles (`isSystem = true`), delete any stale `role_permissions` rows for that role that are no longer in `ROLE_PERMISSION_MAP` so re-running the seed keeps permissions exact.
   - _Test idempotency:_ Running `npm run db:seed` twice in a row must succeed with zero duplicates or errors.

---

#### Step `0.7` — Update `register`, `login`, `/me` & Add `requirePermission()`

**Files:** [auth.controller.ts](file:///d:/Hackthon/dev/Orderpilot/backend/src/controllers/auth.controller.ts), [auth.middleware.ts](file:///d:/Hackthon/dev/Orderpilot/backend/src/middleware/auth.middleware.ts), `backend/src/middleware/rbac.middleware.ts` (new)

1. **Update `register` in `auth.controller.ts`:**
   - Inside the registration `db.transaction`, look up the `owner` role (`SELECT id FROM roles WHERE code = 'owner' LIMIT 1`). If missing, throw a clear startup/config error (`"System role 'owner' is not seeded"`).
   - Insert `tenantMemberships` with `roleId: ownerRole.id` instead of `role: "owner"`.
   - Keep the HTTP response `{ membership: { id, role: ownerRole.code, status } }` consistent so the existing frontend `RegisterResponse` type keeps working seamlessly.
2. **Update `login` & `getMe` in `auth.controller.ts`:**
   - Join `roles` on `eq(tenantMemberships.roleId, roles.id)` and select `role: roles.code` (and optionally `roleId: roles.id`, `roleName: roles.name`).
   - Put `role: activeMembership.role` (the stable `code`, e.g., `"owner"`) in the JWT payload and response so `LoginResponse` and `/me` remain backward-compatible.
3. **Create `requirePermission(permissionCode: PermissionCode)` in `rbac.middleware.ts`:**
   - Run **after** `authenticateToken` (which sets `req.auth = { userId, tenantId, ... }`).
   - Inside the middleware (or a reusable `resolveActiveMembershipWithPermissions(userId, tenantId)` helper):
     1. Reject `accountType === "platform_admin"` from tenant routes unless explicitly handled by a separate admin guard (never mix `platform_admin` with tenant `roles`).
     2. Query `users` + `tenantMemberships` + `roles` for `userId` and `tenantId`, verifying `user.status === "active"` and `membership.status === "active"` (returns `403` if suspended/inactive).
     3. Query `rolePermissions` joined with `permissions` for `membership.roleId` and check if `permissionCode` exists (or run a direct `EXISTS` / `LIMIT 1` join checking `roleId` + `permissions.code = permissionCode`).
     4. If not permitted -> return `403 { message: "Forbidden: insufficient permissions" }`.
     5. Attach trusted `req.auth.role = membership.roleCode`, `req.auth.roleId = membership.roleId`, and `req.tenantId = membership.tenantId` from the DB (never trusting role/tenant values from the client body/headers), then `next()`.
   - Also remove or deprecate the old `requireRole(allowedRoles)` helper in `auth.middleware.ts` once unused so route handlers exclusively use `requirePermission("...")`.

---

#### Step `0.8` — Add Vitest & Verify RBAC + Cross-Tenant Isolation

**Files:** `backend/vitest.config.ts`, `backend/tests/rbac.test.ts`, [backend/package.json](file:///d:/Hackthon/dev/Orderpilot/backend/package.json)

1. Install `vitest` and `supertest` (`@types/supertest`) as devDependencies in `backend/`, and update `"test": "vitest run"` in `backend/package.json`.
2. Now that [app.ts](file:///d:/Hackthon/dev/Orderpilot/backend/src/app.ts) is decoupled from [server.ts](file:///d:/Hackthon/dev/Orderpilot/backend/src/server.ts), import `app` directly in Vitest + Supertest without binding a TCP port.
3. Verify at minimum these 4 test cases (against a test PostgreSQL DB):
   - **Seed idempotency:** Running `seedRbac()` twice leaves exact expected counts in `roles`, `permissions`, `role_permissions`.
   - **Registration assigns Owner `role_id`:** `POST /api/auth/register` creates a `tenant_memberships` row pointing to `roles.code = "owner"`.
   - **Role allow & deny:** On a protected test route (e.g., `requirePermission("settings.manage")` and `requirePermission("orders.create")`), `owner` gets `200`, `manager` passes `orders.create` and gets `403` on `settings.manage`, and `employee` gets `403` on forbidden actions.
   - **Cross-tenant denial:** Even with `owner` (`all permissions`), a user in Tenant A requesting a Tenant B resource (or forged `tenantId`) receives `403`/`404` and cannot access Tenant B data.
