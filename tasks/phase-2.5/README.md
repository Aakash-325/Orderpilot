# Phase 2.5 — Business App Shell, Team Page, Settings Page & Accept Invite

## Goal
Replace the standalone header in `DashboardPage` with a reusable business `AppShell` (sidebar + mobile drawer + topbar), add permission-aware UI gating from Redux, and wire up the three Phase `2.4` screens: **Team**, **Settings**, and **Accept Invite**.

---

## Step 1 — Store `permissions` & Tenant Locale in Redux

1. **`frontend/src/features/auth/api/auth.api.ts`:**
   - Add `currency?: string; timezone?: string;` to `AuthTenant`.
   - Add `permissions: string[];` to `LoginData` and `CurrentUserResponse`.
2. **`frontend/src/store/authSlice.ts`:**
   - Add `permissions: string[]` to `AuthState` (default `[]`).
   - Save `action.payload.permissions` in `setCredentials` and `setVerifiedAuth`; reset to `[]` in `clearAuth`.
   - Export a selector:
     ```ts
     export const selectPermissions = (state: { auth: AuthState }) =>
       state.auth.permissions;
     ```
3. **Add `frontend/src/hooks/usePermission.ts`:**
   ```ts
   import { selectAuth, selectPermissions } from "@/store/authSlice";
   import { useAppSelector } from "@/store/hooks";

   export function usePermission() {
     const permissions = useAppSelector(selectPermissions);
     const { membership } = useAppSelector(selectAuth);
     const has = (code: string) => permissions.includes(code);
     const isOwner = membership?.role === "owner";
     return { has, isOwner, permissions };
   }
   ```
   *(UI-only helper — backend `requirePermission()` enforces real security.)*

---

## Step 2 — Build the Shared Business `AppShell`

Create `frontend/src/components/layout/`:

- **`Sidebar.tsx`:** Brand mark and nav links filtered by `has(...)`:
  - `Overview` (`/`) — always visible
  - `Team` (`/team`) — show when `has("employees.view")`
  - `Settings` (`/settings`) — always visible (read-only if `!has("settings.manage")`)
  - Highlight active route with `NavLink`.
- **`Topbar.tsx`:** Mobile menu button (`Menu` icon, `lg:hidden`), workspace badge (`tenant.name` + `tenant.slug`), user name + role badge, and `Sign out` button (`clearAuth()`, `queryClient.clear()`, navigate `/login`).
- **`AppShell.tsx`:**
  - Desktop (`lg:`): fixed left sidebar + topbar + `<Outlet />`.
  - Mobile (`<lg`): slide-over drawer with backdrop + close button.
  - Keep state simple: a single `const [mobileOpen, setMobileOpen] = useState(false)`.

Update **`frontend/src/app/router.tsx`:**
- Inside `<ProtectedRoute />`, nest `<AppShell />` as the layout route with children:
  - `/` → `<DashboardPage />`
  - `/team` → `<TeamPage />`
  - `/settings` → `<SettingsPage />`
- Outside `<ProtectedRoute />` (public token page):
  - `/accept-invite` → `<AcceptInvitePage />`

Simplify **`frontend/src/features/dashboard/pages/DashboardPage.tsx`:**
- Remove its duplicated `<header>` and logout logic (handled by `AppShell` / `Topbar`); keep only the overview heading and cards.

---

## Step 3 — Settings Page (`/settings`)

Create `frontend/src/features/settings/`:

- **`api/tenant.api.ts`:**
  - `GET /api/v1/tenant` (`fetchTenant`)
  - `PATCH /api/v1/tenant` (`updateTenant`)
  - Reuse `parseAuthApiError` (or extract a shared `parseApiError` helper into `lib/api-error.ts`).
- **`schemas/settings.schemas.ts`:** Zod schema matching backend (`name` 2–120 chars, `currency` 3-letter uppercase ISO, `timezone` non-empty string).
- **`pages/SettingsPage.tsx`:**
  - Load profile via `useQuery(["tenant"])`.
  - React Hook Form with `name`, `currency` (`INR`, `USD`, `EUR`, `GBP`, or text input), and `timezone` (common IANA zones including `Asia/Kolkata`, `UTC`, `America/New_York`).
  - If `!has("settings.manage")`, disable inputs & hide Save button with a short read-only notice (`"Only workspace owners can edit settings."`).
  - On success: invalidate `["tenant"]`, update `tenant` in Redux (`setVerifiedAuth`), show success `Alert`.

---

## Step 4 — Team Management Page (`/team`)

Create `frontend/src/features/team/`:

- **`api/team.api.ts`:**
  - `GET /api/v1/tenant/members`
  - `PATCH /api/v1/tenant/members/:memberId`
  - `DELETE /api/v1/tenant/members/:memberId`
  - `GET /api/v1/tenant/invitations`
  - `POST /api/v1/tenant/invitations`
  - `DELETE /api/v1/tenant/invitations/:invitationId`
- **`schemas/team.schemas.ts`:** `inviteSchema` (`email`, `role: "owner" | "manager" | "employee"`).
- **`pages/TeamPage.tsx`:**
  - If `!has("employees.view")`, show a clean permission-denied card (do not fire blocked queries).
  - **Members Table** (responsive `overflow-x-auto` wrapper): Name, Email, Role badge, Status badge, Actions (only when `has("employees.manage")`):
    - Role dropdown (hide `owner` option if `!isOwner`; disable editing an `owner` row if `!isOwner`).
    - Suspend / Activate button (disabled on your own row).
    - Remove button (with a confirm step; disabled on your own row).
  - **Invite Form / Modal** (only when `has("employees.manage")`):
    - Email + Role selector (`employee`, `manager`, and `owner` only if `isOwner`).
    - Show backend `409` / `403` errors inline via `Alert`.
  - **Invitations Table:** Email, Role, Status (`Pending` / `Accepted` / `Revoked` / `Expired` derived from `acceptedAt`, `revokedAt`, `expiresAt`), Expires date, and **Revoke** button on pending rows when `has("employees.manage")`.
  - Invalidate `["tenant", "members"]` and `["tenant", "invitations"]` after mutations.

---

## Step 5 — Public Accept Invite Page (`/accept-invite?token=...`)

Create `frontend/src/features/auth/pages/AcceptInvitePage.tsx` (reusing `AuthLayout`, `FormField`, `Input`, `Button`, `Alert`):

- Read `token` from `useSearchParams()`. If missing, show an invalid-link `Alert` with a link to `/login`.
- Form fields: `name`, `password` (8–72 chars), `confirmPassword` (validated via Zod `.refine()`).
- Submit `POST /api/v1/tenant/invitations/accept` with `{ token, name, password }`.
- On `201`: show success state naming the workspace + role with a button to `/login`.
- On `400` / `403` / `409`: display the exact server message clearly via `Alert`.

---

## Step 6 — Verification & Phase 2 Sign-Off

1. **Static checks (`frontend/`):**
   ```powershell
   npm run lint
   npm run build
   ```
2. **Backend sanity check (`backend/`):**
   ```powershell
   npm test
   ```
3. **Manual / Playwright Visual QA (Desktop `1440×900` + Mobile `375×812`):**
   - Check `/`, `/team`, `/settings`, and `/accept-invite?token=invalid`.
   - Verify mobile drawer opens/closes, tables scroll cleanly without page overflow, and zero console errors.
   - Verify role UX:
     - `owner`: sees & can edit Settings, Invite (`owner`/`manager`/`employee`), edit/remove members, revoke invites.
     - `manager`: Settings read-only; Team allows inviting/managing `employee`/`manager` only (no `owner` option).
     - `employee`: no Team nav link; Settings read-only.
4. **Update docs to close Phase 2:**
   - `docs/IMPLEMENTATION_PLAN.md` (mark `2.5` Done)
   - `docs/IMPLEMENTATION_TRACKER.md` (`REQ-TEN-004..006`, `REQ-UI-001`)
   - Commit & push to `feat/phase-2-tenancy`, then open your PR into `main`.
