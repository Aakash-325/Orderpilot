# OrderPilot Backend Fixes & Improvements

This document tracks identified issues, their remediation status, and detailed explanations of the changes made to the codebase.

---

### 🚨 Critical / High Priority Issues

#### 1. Insecure Fallback JWT_SECRET & Dead Guard Code
- **Files**: [config.ts](file:///home/aakash/Documents/OrderPilot/backend/src/config/config.ts) and [auth.controller.ts](file:///home/aakash/Documents/OrderPilot/backend/src/controllers/auth.controller.ts)
- **Original Issue**: `jwt_secret` defaulted to a hardcoded string `"default_dev_secret_orderpilot_min32chars"`. Consequently, the check `if (!config.jwt_secret)` in `auth.controller.ts` was dead code, and omitting `JWT_SECRET` in production would silently use the fallback secret.
- **Status**: ✅ **Resolved**
- **Changes Made & Explanation**:
  - In `config.ts`, added a Zod environment schema that requires `JWT_SECRET` to be at least 32 characters long.
  - Added a `.refine()` rule that explicitly throws an error on boot if `NODE_ENV === "production"` and `JWT_SECRET` is either missing or using the development default fallback.
  - Kept defensive check in `auth.controller.ts` as an extra runtime safeguard.

---

#### 2. Faulty setTenantContext Helper (Row-Level Security)
- **File**: [auth.middleware.ts](file:///home/aakash/Documents/OrderPilot/backend/src/middleware/auth.middleware.ts)
- **Original Issue**:
  1. In Drizzle ORM (`drizzle-orm/postgres-js`), transaction objects (`tx`) are instances of `PgTransaction`, which do not have `.unsafe()`. Passing `tx` would throw a runtime error.
  2. If passed the raw connection pool, `set_config(..., true)` only scoped to an isolated pooled query and immediately returned to pool.
- **Status**: ✅ **Resolved**
- **Changes Made & Explanation**:
  - Updated `setTenantContext` signature to accept `tx: PgTransaction<any, any, any>` and `tenantId: string`.
  - Replaced `.unsafe()` with `await tx.execute(sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`)`, safely parameterizing the query using Drizzle's `sql` tagged template.

---

#### 3. Working Directory-Dependent .env Loading
- **File**: [config.ts](file:///home/aakash/Documents/OrderPilot/backend/src/config/config.ts)
- **Original Issue**: `dotenv.config()` without options only loaded from `process.cwd()`. Starting the application from the repository root crashed with `DATABASE_URL is not configured`.
- **Status**: ✅ **Resolved**
- **Changes Made & Explanation**:
  - Computed directory path using `path.dirname(fileURLToPath(import.meta.url))`.
  - Configured dotenv to resolve to `backend/.env` using `path.resolve(__dirname, "../../.env")`, ensuring environment variables load correctly regardless of current working directory.

---

#### 4. Concurrency Race Conditions Crashing with 500s
- **File**: [auth.controller.ts](file:///home/aakash/Documents/OrderPilot/backend/src/controllers/auth.controller.ts)
- **Original Issue**: Concurrent registration requests with identical emails or slug collisions could pass pre-checks during `bcrypt.hash()` (~300ms window) and fail on database unique constraints with an unhandled 500 error instead of 409 Conflict.
- **Status**: ✅ **Resolved**
- **Changes Made & Explanation**:
  - In the `register` catch block, added detection for PostgreSQL error code `23505` (unique violation).
  - When code `23505` is caught, the controller responds with HTTP `409 Conflict` and `{ message: "Email or business name already exists" }`.

---

#### 5. Missing Rate Limiting on Authentication Endpoints
- **Files**: [rateLimit.middleware.ts](file:///home/aakash/Documents/OrderPilot/backend/src/middleware/rateLimit.middleware.ts) and [auth.routes.ts](file:///home/aakash/Documents/OrderPilot/backend/src/routes/auth.routes.ts)
- **Original Issue**: `/api/auth/register` and `/api/auth/login` had no rate limiting, allowing CPU starvation (due to `bcrypt`) and brute-force attacks.
- **Status**: ✅ **Resolved**
- **Changes Made & Explanation**:
  - Created a rate limiting middleware (`rateLimit.middleware.ts`) that leverages Redis atomic increments (`INCR` + `pExpire`) when Redis is connected, and falls back to an in-memory sliding window map if Redis is offline.
  - Applied the rate limiter to `POST /register` and `POST /login` with a limit of 20 requests per 15-minute window per IP.

---

#### 6. Hard Redis Dependency for an Unused Service
- **Files**: [server.ts](file:///home/aakash/Documents/OrderPilot/backend/src/server.ts), [redis.ts](file:///home/aakash/Documents/OrderPilot/backend/src/config/redis.ts), and [rateLimit.middleware.ts](file:///home/aakash/Documents/OrderPilot/backend/src/middleware/rateLimit.middleware.ts)
- **Original Issue**: Failure to connect to Redis caused the entire server process to crash on boot, even though Redis was not utilized elsewhere.
- **Status**: ✅ **Resolved**
- **Changes Made & Explanation**:
  - Made the Redis connection non-blocking in `server.ts` by wrapping `redis.connect()` in a try/catch block and logging a warning if unavailable.
  - Attached Redis to the authentication rate limiter so Redis is actively utilized.
  - In `closeConnections()`, only call `redis.quit()` if `redis.isOpen`.

---

### ⚠ Medium Priority Issues

#### 7. Hardcoded CORS Configuration
- **Files**: [server.ts](file:///home/aakash/Documents/OrderPilot/backend/src/server.ts) and [config.ts](file:///home/aakash/Documents/OrderPilot/backend/src/config/config.ts)
- **Original Issue**: `origin: "http://localhost:5173"` was hardcoded, blocking production or staging frontend domains.
- **Status**: ✅ **Resolved**
- **Changes Made & Explanation**:
  - Added `CORS_ORIGIN` to the environment validation schema with a default of `http://localhost:5173`.
  - Configured `cors()` in `server.ts` to use `config.cors_origin` and enabled `credentials: true`.
  - Updated [.env.example](file:///home/aakash/Documents/OrderPilot/backend/.env.example) to include `CORS_ORIGIN`.

---

#### 8. Missing Index on Foreign Key tenant_id
- **File**: [schema.ts](file:///home/aakash/Documents/OrderPilot/backend/src/db/schema.ts)
- **Original Issue**: `tenantMemberships.tenantId` was not indexed, requiring sequential table scans for tenant lookups.
- **Status**: ✅ **Resolved**
- **Changes Made & Explanation**:
  - Imported `index` from `drizzle-orm/pg-core`.
  - Added `index("tenant_memberships_tenant_id_idx").on(table.tenantId)` to `tenantMemberships`.

---

#### 9. Missing Global Express Error & 404 Handlers
- **File**: [server.ts](file:///home/aakash/Documents/OrderPilot/backend/src/server.ts)
- **Original Issue**: Express returned HTML 404s for unmatched routes and lacked centralized JSON error-handling middleware.
- **Status**: ✅ **Resolved**
- **Changes Made & Explanation**:
  - Added a 404 middleware after routes that returns `{ message: "Resource not found" }`.
  - Added an Express 4-argument error handler `(err, req, res, next)` returning status 500 `{ message: "Internal server error" }` and logging unhandled errors.

---

#### 10. Potential Graceful Shutdown Hang
- **File**: [server.ts](file:///home/aakash/Documents/OrderPilot/backend/src/server.ts)
- **Original Issue**: `server.close()` could hang indefinitely due to open HTTP keep-alive connections.
- **Status**: ✅ **Resolved**
- **Changes Made & Explanation**:
  - Called `server.closeIdleConnections()` during shutdown.
  - Added an unreferenced 10-second watchdog timer (`setTimeout(() => process.exit(1), 10000).unref()`) to force shutdown if active connections fail to terminate within the window.

---

#### 11. Inconsistent User Status & Email Verification
- **Files**: [schema.ts](file:///home/aakash/Documents/OrderPilot/backend/src/db/schema.ts) and [auth.controller.ts](file:///home/aakash/Documents/OrderPilot/backend/src/controllers/auth.controller.ts)
- **Original Issue**: `schema.ts` defaulted user status to `pending_verification`, while registration set it to `active` without verifying email, and login did not check `pending_verification`.
- **Status**: ✅ **Resolved**
- **Changes Made & Explanation**:
  - Aligned schema default user status to `"active"` for consistent registration.
  - Added an explicit check in `login` for `status === "pending_verification"` returning HTTP 403 (`"Please verify your email address before logging in"`), properly guarding unverified accounts.

---

#### 12. Timing Disparity in Login (User Enumeration)
- **File**: [auth.controller.ts](file:///home/aakash/Documents/OrderPilot/backend/src/controllers/auth.controller.ts)
- **Original Issue**: Missing email lookup returned 401 in ~2ms while existing email returned in ~250ms due to bcrypt, allowing attackers to enumerate registered emails via timing attacks.
- **Status**: ✅ **Resolved**
- **Changes Made & Explanation**:
  - Added a constant `DUMMY_HASH` string.
  - When `!user`, `await bcrypt.compare(password, DUMMY_HASH)` is still executed, equalizing response times between valid and non-existent accounts.

---

#### 13. getMe Membership Lookup Ignores Token Context
- **File**: [auth.controller.ts](file:///home/aakash/Documents/OrderPilot/backend/src/controllers/auth.controller.ts)
- **Original Issue**: `getMe` queried memberships only by `userId` without scoping to `req.auth.tenantId` from the verified JWT and without verifying `status === "active"`.
- **Status**: ✅ **Resolved**
- **Changes Made & Explanation**:
  - Updated the query using Drizzle's `and()` operator to filter by `userId`, `tenantId: req.auth.tenantId`, and `status: "active"`.

---

### ℹ Low Priority / Housekeeping

#### 14. Centralized Redis Configuration
- **File**: [redis.ts](file:///home/aakash/Documents/OrderPilot/backend/src/config/redis.ts)
- **Changes Made**: Removed direct `dotenv/config` import and `process.env.REDIS_URL` lookup; now imports `config.redis_url` from [config.ts](file:///home/aakash/Documents/OrderPilot/backend/src/config/config.ts).

#### 15. Added updatedAt to Tenants Table & Plural Export Alias
- **File**: [schema.ts](file:///home/aakash/Documents/OrderPilot/backend/src/db/schema.ts)
- **Changes Made**: Added `updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()` to `tenant`. Exported `export const tenants = tenant;` alias for naming consistency.

#### 16. Package Entrypoint & Test Script
- **File**: [package.json](file:///home/aakash/Documents/OrderPilot/backend/package.json)
- **Changes Made**:
  - Changed `"main"` from non-existent `"index.js"` to `"dist/server.js"`.
  - Updated `"test"` script from `exit 1` error stub to `"npm run typecheck"` (`tsc --noEmit`).
