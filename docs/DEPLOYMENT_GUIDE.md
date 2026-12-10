# OrderPilot — Deployment & Operations Guide

**Stack:** Node.js (Express 5 + TypeScript) + React 19 (Vite) + PostgreSQL + Redis + Brevo SMTP.

---

## 1. Prerequisites

- **Node.js:** v20 LTS or v22 LTS (`npm` v10+)
- **PostgreSQL:** v15+ (local or managed)
- **Redis:** v7+ (optional for local dev—backend falls back to in-memory rate limiting; **required** for multi-instance production & async workers)
- **Transactional Email:** Brevo SMTP credentials (optional in local dev—logs warning and skips sending; **required** in `NODE_ENV=production`)

---

## 2. Environment Variables

### 2.1 Backend (`backend/.env`, template in `backend/.env.example`)

Validated strictly at boot by Zod in [config.ts](../backend/src/config/config.ts):

| Variable | Required | Default (Dev) | Production Rule / Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development \| test \| production` |
| `PORT` | No | `5000` | HTTP listen port |
| `DATABASE_URL` | **Yes** | — | PostgreSQL connection string (`postgres://user:pass@host:5432/db`). In production, use a **non-superuser** role without `BYPASSRLS`. |
| `REDIS_URL` | No | `redis://127.0.0.1:6379` | Redis URI for rate limiting & queues |
| `JWT_SECRET` | **Yes (Prod)** | `default_dev_secret_orderpilot_min32chars` | Min 32 chars. Production startup **throws** if omitted or equal to dev default. |
| `JWT_EXPIRES_IN` | No | `15m` | Short-lived access token TTL |
| `CORS_ORIGIN` | No | `http://localhost:5173` | Exact frontend origin (e.g. `https://app.orderpilot.com`) |
| `FRONTEND_URL` | No | `http://localhost:5173` | Valid URL used in verification & reset email links |
| `BREVO_SMTP_USER` | **Yes (Prod)** | — | Production startup **throws** if missing |
| `BREVO_SMTP_KEY` | **Yes (Prod)** | — | Production startup **throws** if missing |
| `EMAIL_FROM` | **Yes (Prod)** | `OrderPilot <no-reply@orderpilot.local>` | Must be explicitly set in production |
| `EMAIL_VERIFICATION_TTL_HOURS` | No | `24` | Positive number |
| `EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS` | No | `60` | Non-negative integer |
| `PASSWORD_RESET_TTL_MINUTES` | No | `30` | Positive number |

*(Planned Phase 6+: `CHANNEL_ENCRYPTION_KEY` — 32-byte hex/base64 master key for AES-256-GCM channel credential encryption.)*

### 2.2 Frontend (`frontend/.env`, template in `frontend/.env.example`)

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `VITE_API_URL` | Yes | `http://localhost:5000` | **Note:** Current `frontend/.env.example` has a typo `http://localhost5000` (missing `:`). Ensure `http://localhost:5000` in `.env` until Phase 0.2 fixes the template. |

---

## 3. Local Development Setup

### 3.1 Start Infrastructure
Ensure PostgreSQL (and optionally Redis) are running, and create the `orderpilot` database.

### 3.2 Backend Setup
```bash
cd backend
npm install
cp .env.example .env   # Configure DATABASE_URL, JWT_SECRET, etc.
npm run db:migrate     # Applies Drizzle SQL migrations in backend/drizzle/
npm run dev            # Runs tsx watch src/server.ts on port 5000
```

> [!NOTE]
> `backend/drizzle.config.ts` imports `src/config/config.ts`, so `db:check` and `db:generate` require `DATABASE_URL` to be present in `backend/.env` or the shell environment.

### 3.3 Frontend Setup
```bash
cd frontend
npm install
cp .env.example .env   # Ensure VITE_API_URL=http://localhost:5000
npm run dev            # Starts Vite dev server on http://localhost:5173
```

---

## 4. Build, Lint, Typecheck & Verification

| Check | Command | Current Verified Status |
| --- | --- | --- |
| Backend Typecheck | `cd backend && npm run typecheck` | Passing (`tsc --noEmit`) |
| Backend Build | `cd backend && npm run build` | Passing (`dist/server.js`) |
| Backend Tests | `cd backend && npm test` | Currently aliases `npm run typecheck` (Vitest/Supertest pending Phase 1.1) |
| Frontend Lint | `cd frontend && npm run lint` | Passing (`eslint .`) |
| Frontend Build | `cd frontend && npm run build` | **Currently fails** on `tsconfig.app.json` (`TS5101: baseUrl deprecated` under TypeScript 6.0 — fix in Phase 0.1) |

---

## 5. Production Deployment Architecture

### 5.1 Components
1. **Frontend Static App**: Output of `npm run build` (`frontend/dist/`) served via CDN / Nginx / Vercel / Cloudflare Pages with SPA fallback (`try_files $uri /index.html;`) and HTTPS termination.
2. **Backend API Service**: Output of `cd backend && npm run build` run via `node dist/server.js` behind a reverse proxy (Nginx / ALB / Cloudflare) with HTTPS and `app.set("trust proxy", 1)`.
3. **Managed PostgreSQL**: SSL enforced, connection pooling (`PgBouncer` or managed pooler; Drizzle `postgres-js` pool `max: 10`), daily automated snapshots + PITR.
   - **Migration Role**: Used exclusively during CI/CD release step (`npm run db:migrate`).
   - **Runtime App Role (`orderpilot_app`)**: Non-superuser without `BYPASSRLS`, granted `SELECT, INSERT, UPDATE, DELETE` on application tables so PostgreSQL RLS policies cannot be bypassed.
4. **Managed Redis**: Persistence/TLS enabled; shared across API instances for distributed rate limiting and background webhook/email queues.

### 5.2 Graceful Shutdown & Health Checks
- Configure load balancer readiness/liveness probes against `GET /api/health` (`200` when PostgreSQL responds to `SELECT 1`, `503` otherwise).
- [server.ts](../backend/src/server.ts) handles `SIGINT` and `SIGTERM` by calling `server.closeIdleConnections()`, stopping new connections, closing PostgreSQL & Redis pools, and enforcing a 10-second watchdog exit timer.

---

## 6. Production Go-Live Checklist

- [ ] Phase 0–2 security prerequisites completed (`helmet`, `trust proxy`, `refresh_tokens`, `UNIQUE (tenant_id, user_id)`, RLS enabled under non-superuser DB role, cross-tenant isolation tests passing).
- [ ] Frontend `npm run build` succeeds cleanly with `VITE_API_URL` pointing to production HTTPS API origin.
- [ ] `NODE_ENV=production`, strong `JWT_SECRET` (32+ random bytes), production `CORS_ORIGIN` & `FRONTEND_URL`, and verified Brevo SMTP credentials configured in secrets manager.
- [ ] Automated database backups enabled and **at least one test restore verified**.
- [ ] CI pipeline enforces `typecheck`, `lint`, `build`, `db:check`, and automated test suites before deployment.
- [ ] Structured error alerting, uptime monitoring on `/api/health`, and log redaction (no JWTs/passwords/credentials in logs) verified.
