A. Forgot Password – POST /api/auth/forgot-password

User enters their registered email.
Backend checks whether the user exists.
Generate a secure reset token using the existing generateOpaqueToken().
Hash the token using hashToken() and store it in auth_tokens.
Set an expiry time (e.g. 15–60 minutes).
Send an email containing a password reset link.
Always return the same generic success message, even if the email doesn't exist.
Apply rate limiting to prevent email spam.

B. Reset Password – POST /api/auth/reset-password

User opens the reset link.
Frontend sends the token and new password to the backend.
Backend validates the token (correct type, not expired, not already used).
Atomically marks the token as used.
Hash the new password using bcrypt (12 rounds).
Update the user's passwordHash in the database.
Reject invalid, expired, or previously used tokens.

Create two new pages:

A. Forgot Password Page (/forgot-password)

Email input field.
Submit button.
Show a generic success message after submission.

B. Reset Password Page (/reset-password)

Read the token from the URL.
Provide New Password and Confirm Password fields.
Add password strength validation.
Show an error if the token is invalid or expired.
Show success confirmation with a link to Login after resetting.

Flow: Login Page → Forgot Password → Enter Email → Receive Reset Email → Open Link → Enter New Password → Password Updated → Login


------------------------------------ steps ---------------------------------

Analyzed .env.example:L1-17
Analyzed auth.middleware.ts:L1-107

Great call—building it yourself using the patterns already in OrderPilot is the best way to lock in Drizzle, Zod, Express, and React Hook Form.

Here is a **no-code, step-by-step blueprint** with the key concepts and hints to guide your implementation.

---

### Good News: What You Already Have
Before creating new files, look at what is already built in your codebase that you can reuse:
1. **Database schema ([schema.ts](file:///D:/Hackthon/dev/Orderpilot/backend/src/db/schema.ts#L85-L114)):** `auth_tokens` already supports `type: "password_reset"` (`AuthTokenType`), so you don't even need a database migration.
2. **Token utilities ([token.ts](file:///D:/Hackthon/dev/Orderpilot/backend/src/utils/token.ts)):** `generateOpaqueToken()` and `hashToken()` already handle generating 256-bit random tokens and SHA-256 hashing.
3. **Email sender ([email.service.ts](file:///D:/Hackthon/dev/Orderpilot/backend/src/services/email.service.ts)):** `sendEmail()` and `escapeHtml()` are ready to reuse for a new email template.
4. **Rate limiter ([rateLimit.middleware.ts](file:///D:/Hackthon/dev/Orderpilot/backend/src/middleware/rateLimit.middleware.ts)):** Ready to plug into your new routes.

---

### The Big Picture: Two Endpoints, Two Screens

Password reset mirrors your email verification flow, split into two halves:
1. **Request Reset ("Forgot Password"):** User enters their email → backend generates a short-lived reset token → emails a link to `/reset-password?token=...`.
2. **Confirm Reset ("Reset Password"):** User opens the link → types a new password → backend validates & consumes the token → updates `passwordHash` in `users`.

---

### Part 1: Backend Roadmap

#### 1. Configuration ([config.ts](file:///D:/Hackthon/dev/Orderpilot/backend/src/config/config.ts) & [.env.example](file:///D:/Hackthon/dev/Orderpilot/backend/.env.example))
- Add environment config for **reset token lifetime** and **resend cooldown**.
- **Key concept:** Unlike email verification (24 hours), password reset tokens are high-risk, so their TTL should be much shorter (for example, **15–60 minutes** rather than 24 hours).

#### 2. Validation Schemas ([auth.controller.ts](file:///D:/Hackthon/dev/Orderpilot/backend/src/controllers/auth.controller.ts))
Create two Zod schemas:
- **Request schema:** Just the normalized `emailField` you already defined.
- **Confirm schema:** A non-empty `token` string plus `password` matching the exact same length rules as `registerSchema` (8–72 characters—important because `bcrypt` silently truncates passwords longer than 72 bytes).

#### 3. Token Issuance ([auth.controller.ts](file:///D:/Hackthon/dev/Orderpilot/backend/src/controllers/auth.controller.ts#L84-L113))
- Look closely at `issueEmailVerificationToken(tx, userId)`. Notice how the only things specific to verification are `"email_verification"` and `email_verification_ttl_hours`.
- **Hint:** You can generalize that helper to accept a token `type` and TTL (or create a sibling helper) so issuing a `"password_reset"` token:
  - Marks all older unused `"password_reset"` tokens for that user as used (`usedAt = now`), **without** touching `"email_verification"` tokens.
  - Inserts the new `tokenHash` with the shorter reset `expiresAt`.

#### 4. Email Template ([email.service.ts](file:///D:/Hackthon/dev/Orderpilot/backend/src/services/email.service.ts))
- Add a new function (similar to `sendVerificationEmail`) that builds `<FRONTEND_URL>/reset-password?token=...` (URL-encoded) and calls `sendEmail()`.
- **Security reminders:** Use `escapeHtml()` on user-provided values like `name` in the HTML body, state the expiration time clearly, and include a line telling the user they can ignore the email if they didn't request it.

#### 5. Handler 1: Request Password Reset (`POST /api/auth/forgot-password`)
Model this closely after `resendVerification` in [auth.controller.ts](file:///D:/Hackthon/dev/Orderpilot/backend/src/controllers/auth.controller.ts#L590-L663):
1. Validate `req.body` with Zod (`400` on failure).
2. Look up the user by email.
3. **Anti-enumeration:** Always return the **same generic `200` message** whether the email exists or not, so attackers can't discover registered accounts.
4. **Status check (design decision to think through):**
   - Definitely do **not** send a reset link if `user.status === "suspended"`.
   - Think about `pending_verification`: should an unverified user be able to reset their password? (Hint: if you allow it, make sure resetting their password doesn't accidentally bypass email verification unless clicking the reset email is explicitly treated as verifying ownership—usually skipping `pending_verification` and letting them use verification/resend is cleaner and safer.)
5. **Cooldown check:** Query the newest `"password_reset"` token for that user. If it's within your cooldown window, quietly return the same generic `200` message without emailing.
6. Inside `db.transaction`, issue the token, then send the email inside a `try/catch` (logging failures server-side without exposing them).

#### 6. Handler 2: Complete Password Reset (`POST /api/auth/reset-password`)
Model this closely after `verifyEmail` in [auth.controller.ts](file:///D:/Hackthon/dev/Orderpilot/backend/src/controllers/auth.controller.ts#L498-L583):
1. Validate `{ token, password }` with Zod.
2. Hash the incoming `token` with `hashToken()`.
3. **Atomic one-time claim:** Inside `db.transaction`, run a single `UPDATE ... SET usedAt = now WHERE ... RETURNING userId` checking all four conditions at once:
   - `tokenHash` matches
   - `type = "password_reset"`
   - `usedAt IS NULL`
   - `expiresAt > now`
   - *Why?* Prevents race conditions if someone submits the form twice at the same millisecond.
4. If nothing was returned, respond with `400` (`Invalid or expired reset token`).
5. Fetch the user and check `user.status`:
   - Reject `"suspended"` with `403`.
6. Hash the new password with `bcrypt.hash(password, 12)` and update `passwordHash` and `updatedAt` on `users`.
   - *Bonus thought:* Should you hash the password **before** or **inside** the transaction? (Hint: `bcrypt` is CPU-heavy; keeping slow work minimal inside a DB transaction is good practice, or if done inside, make sure you only hash *after* confirming the token and user are valid.)

#### 7. Routes ([auth.routes.ts](file:///D:/Hackthon/dev/Orderpilot/backend/src/routes/auth.routes.ts))
- Register `POST /forgot-password` with a **strict rate limit** (like `resendVerificationRateLimit`—e.g. 5 per 15 min per IP) to stop email bombing.
- Register `POST /reset-password` with `authRateLimit`.

---

### Part 2: Frontend Roadmap

Follow the exact same folder structure in `frontend/src/features/auth/`:

1. **Zod Schemas ([auth.schemas.ts](file:///D:/Hackthon/dev/Orderpilot/frontend/src/features/auth/schemas/auth.schemas.ts)):**
   - Add a `forgotPasswordSchema` (email) and `resetPasswordSchema` (`password` + `confirmPassword`).
   - **Hint for matching passwords:** Look into Zod's `.refine()` method to check `password === confirmPassword` and attach the error message specifically to `path: ["confirmPassword"]`.

2. **API Functions ([auth.api.ts](file:///D:/Hackthon/dev/Orderpilot/frontend/src/features/auth/api/auth.api.ts)) & Hooks ([useAuthMutations.ts](file:///D:/Hackthon/dev/Orderpilot/frontend/src/features/auth/hooks/useAuthMutations.ts)):**
   - Add two POST functions calling `/api/auth/forgot-password` and `/api/auth/reset-password` (returning `MessageResponse`), plus two `useMutation` hooks.
   - Use your existing `parseAuthApiError()` in the UI to handle validation, rate-limit (`429`), and network errors consistently.

3. **Two New Pages + Routing ([router.tsx](file:///D:/Hackthon/dev/Orderpilot/frontend/src/app/router.tsx)):**
   - **Forgot Password Page (`/forgot-password`):**
     - Simple email form wrapped in `AuthLayout`.
     - After submit, show the server's generic success `Alert` (and optionally a cooldown on resubmitting, like `VerificationPendingView`).
   - **Reset Password Page (`/reset-password`):**
     - Read `token` from the URL using `useSearchParams()`.
     - Handle **three states**:
       1. **Missing token in URL:** Show an error/warning state with a link to `/forgot-password` to request a new link.
       2. **Form state:** Password + Confirm Password inputs (with show/hide toggle and your existing `PasswordStrengthIndicator` component!).
       3. **Success state:** Confirmation card with a link to `/login`.
     - If the backend returns `400` (expired/used token), show the error clearly and offer a link to `/forgot-password`.

4. **Link from Sign In ([LoginPage.tsx](file:///D:/Hackthon/dev/Orderpilot/frontend/src/features/auth/pages/LoginPage.tsx)):**
   - Add a `"Forgot password?"` `<Link to="/forgot-password">` near the password field.

---

### Checklist to Test Your Implementation Once Built
- Requesting a reset for a non-existent email still returns `200` with the exact same message.
- Requesting twice within 60 seconds does not send a second email.
- Requesting a second link (after cooldown) immediately invalidates the first link.
- Using a valid link changes the password, **old password stops working**, **new password logs in**, and **reusing the same link fails with `400`**.
- Trying to use an `email_verification` token on `/reset-password` (or vice versa) fails because `type` is checked.

Start with whichever layer you prefer (I'd recommend **Backend → test with curl/Postman → Frontend**), and let me know whenever you hit a snag or want a hint on a specific library API!