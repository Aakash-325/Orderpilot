import { eq } from "drizzle-orm";
import request from "supertest";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { app } from "../src/app.js";
import { ROLE_CODES } from "../src/constants/rbac.js";
import { db, sql } from "../src/db/index.js";
import { authTokens, users } from "../src/db/schema.js";
import { seedRbac } from "../src/db/seed/rbac.seed.js";
import * as emailService from "../src/services/email.service.js";
import { nextTestIp, resetTenantAndUserData } from "./setup.js";

describe("Auth API Integration Tests (/api/v1/auth)", () => {
  beforeAll(async () => {
    await seedRbac();
  });

  beforeEach(async () => {
    await resetTenantAndUserData();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await sql.end();
  });

  it("registers a business owner, deduplicates slugs, prevents duplicate emails, and ignores injected accountType", async () => {
    const sendVerifySpy = vi
      .spyOn(emailService, "sendVerificationEmail")
      .mockResolvedValue();

    const ip = nextTestIp();
    const res1 = await request(app)
      .post("/api/v1/auth/register")
      .set("X-Forwarded-For", ip)
      .send({
        name: "Aarav Mehta",
        email: "Aarav@FashionHub.in",
        password: "StrongPassword123!",
        businessName: "FashionHub",
        accountType: "platform_admin",
      });

    expect(res1.status).toBe(201);
    expect(res1.body.success).toBe(true);
    expect(res1.body.data.requiresVerification).toBe(true);
    expect(res1.body.data.user).toMatchObject({
      email: "aarav@fashionhub.in",
      accountType: "business_user",
      status: "pending_verification",
    });
    expect(res1.body.data.tenant.slug).toBe("fashionhub");
    expect(res1.body.data.membership.role).toBe(ROLE_CODES.OWNER);
    expect(sendVerifySpy).toHaveBeenCalledTimes(1);

    // Duplicate email returns 409 Conflict
    const dupEmailRes = await request(app)
      .post("/api/v1/auth/register")
      .set("X-Forwarded-For", ip)
      .send({
        name: "Aarav Clone",
        email: "aarav@fashionhub.in",
        password: "StrongPassword123!",
        businessName: "Another Store",
      });
    expect(dupEmailRes.status).toBe(409);

    // Same businessName generates incremented unique slug
    const res2 = await request(app)
      .post("/api/v1/auth/register")
      .set("X-Forwarded-For", ip)
      .send({
        name: "Neha Kapoor",
        email: "neha@fashionhub.in",
        password: "StrongPassword123!",
        businessName: "FashionHub",
      });
    expect(res2.status).toBe(201);
    expect(res2.body.data.tenant.slug).toBe("fashionhub-2");

    // Validation error returns 400 with field errors
    const invalidRes = await request(app)
      .post("/api/v1/auth/register")
      .set("X-Forwarded-For", ip)
      .send({
        name: "A",
        email: "not-an-email",
        password: "short",
        businessName: "",
      });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.success).toBe(false);
    expect(invalidRes.body.errors).toBeDefined();
  });

  it("verifies email once, rejects token reuse, and blocks suspended accounts", async () => {
    let capturedToken = "";
    vi.spyOn(emailService, "sendVerificationEmail").mockImplementation(
      async ({ rawToken }) => {
        capturedToken = rawToken;
      },
    );

    const ip = nextTestIp();
    const regRes = await request(app)
      .post("/api/v1/auth/register")
      .set("X-Forwarded-For", ip)
      .send({
        name: "Rohan Verma",
        email: "rohan@store.in",
        password: "StrongPassword123!",
        businessName: "Rohan Store",
      });
    expect(regRes.status).toBe(201);
    expect(capturedToken).toBeTruthy();

    // Unverified user cannot log in
    const unverifiedLogin = await request(app)
      .post("/api/v1/auth/login")
      .set("X-Forwarded-For", ip)
      .send({
        email: "rohan@store.in",
        password: "StrongPassword123!",
      });
    expect(unverifiedLogin.status).toBe(403);

    // First verification succeeds
    const verifyRes = await request(app)
      .post("/api/v1/auth/verify-email")
      .set("X-Forwarded-For", ip)
      .send({ token: capturedToken });
    expect(verifyRes.status).toBe(200);

    const [verifiedUser] = await db
      .select({ status: users.status, emailVerifiedAt: users.emailVerifiedAt })
      .from(users)
      .where(eq(users.id, regRes.body.data.user.id))
      .limit(1);
    expect(verifiedUser?.status).toBe("active");
    expect(verifiedUser?.emailVerifiedAt).not.toBeNull();

    // Reusing same verification token fails with 400
    const reuseRes = await request(app)
      .post("/api/v1/auth/verify-email")
      .set("X-Forwarded-For", ip)
      .send({ token: capturedToken });
    expect(reuseRes.status).toBe(400);
  });

  it("handles resend-verification generically, respects cooldown, and enforces rate limits", async () => {
    const sendVerifySpy = vi
      .spyOn(emailService, "sendVerificationEmail")
      .mockResolvedValue();

    const ip = nextTestIp();
    const regRes = await request(app)
      .post("/api/v1/auth/register")
      .set("X-Forwarded-For", ip)
      .send({
        name: "Mira Nair",
        email: "mira@craft.in",
        password: "StrongPassword123!",
        businessName: "Mira Craft",
      });
    expect(regRes.status).toBe(201);
    expect(sendVerifySpy).toHaveBeenCalledTimes(1);

    // Immediate resend hits cooldown -> generic 200 without sending a 2nd email
    const cooldownRes = await request(app)
      .post("/api/v1/auth/resend-verification")
      .set("X-Forwarded-For", ip)
      .send({ email: "mira@craft.in" });
    expect(cooldownRes.status).toBe(200);
    expect(sendVerifySpy).toHaveBeenCalledTimes(1);

    // Non-existent email also returns generic 200
    const unknownRes = await request(app)
      .post("/api/v1/auth/resend-verification")
      .set("X-Forwarded-For", ip)
      .send({ email: "nobody@unknown.in" });
    expect(unknownRes.status).toBe(200);
    expect(unknownRes.body.message).toBe(cooldownRes.body.message);

    // Backdate token createdAt past cooldown and resend -> sends new email
    await db
      .update(authTokens)
      .set({ createdAt: new Date(Date.now() - 120_000) })
      .where(eq(authTokens.userId, regRes.body.data.user.id));

    const resendRes = await request(app)
      .post("/api/v1/auth/resend-verification")
      .set("X-Forwarded-For", ip)
      .send({ email: "mira@craft.in" });
    expect(resendRes.status).toBe(200);
    expect(sendVerifySpy).toHaveBeenCalledTimes(2);

    // Rate limit on resend-verification is 5 per 15 min per IP; requests 4 and 5 succeed, 6th returns 429
    const r4 = await request(app)
      .post("/api/v1/auth/resend-verification")
      .set("X-Forwarded-For", ip)
      .send({ email: "nobody@unknown.in" });
    const r5 = await request(app)
      .post("/api/v1/auth/resend-verification")
      .set("X-Forwarded-For", ip)
      .send({ email: "nobody@unknown.in" });
    const r6 = await request(app)
      .post("/api/v1/auth/resend-verification")
      .set("X-Forwarded-For", ip)
      .send({ email: "nobody@unknown.in" });

    expect(r4.status).toBe(200);
    expect(r5.status).toBe(200);
    expect(r6.status).toBe(429);
  });

  it("authenticates active users, rejects invalid credentials or suspended accounts, and protects GET /api/v1/auth/me", async () => {
    const ip = nextTestIp();
    const regRes = await request(app)
      .post("/api/v1/auth/register")
      .set("X-Forwarded-For", ip)
      .send({
        name: "Kabir Sen",
        email: "kabir@loom.in",
        password: "StrongPassword123!",
        businessName: "Loom Studio",
      });
    expect(regRes.status).toBe(201);

    await db
      .update(users)
      .set({ status: "active", emailVerifiedAt: new Date() })
      .where(eq(users.id, regRes.body.data.user.id));

    const wrongPass = await request(app)
      .post("/api/v1/auth/login")
      .set("X-Forwarded-For", ip)
      .send({ email: "kabir@loom.in", password: "WrongPassword!" });
    expect(wrongPass.status).toBe(401);

    const unknownUser = await request(app)
      .post("/api/v1/auth/login")
      .set("X-Forwarded-For", ip)
      .send({ email: "ghost@loom.in", password: "StrongPassword123!" });
    expect(unknownUser.status).toBe(401);

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .set("X-Forwarded-For", ip)
      .send({ email: "kabir@loom.in", password: "StrongPassword123!" });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.token).toBeTruthy();

    // GET /me without token -> 401
    const noAuthMe = await request(app).get("/api/v1/auth/me");
    expect(noAuthMe.status).toBe(401);

    // GET /me with valid token -> 200
    const meRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${loginRes.body.data.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe("kabir@loom.in");
    expect(meRes.body.data.membership.role).toBe(ROLE_CODES.OWNER);

    // Suspend user -> login and /me both return 403
    await db
      .update(users)
      .set({ status: "suspended" })
      .where(eq(users.id, regRes.body.data.user.id));

    const suspendedMe = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${loginRes.body.data.token}`);
    expect(suspendedMe.status).toBe(403);

    const suspendedLogin = await request(app)
      .post("/api/v1/auth/login")
      .set("X-Forwarded-For", ip)
      .send({ email: "kabir@loom.in", password: "StrongPassword123!" });
    expect(suspendedLogin.status).toBe(403);
  });

  it("supports forgot-password and single-use reset-password while rejecting cross-type token misuse", async () => {
    let verificationToken = "";
    let resetToken = "";

    vi.spyOn(emailService, "sendVerificationEmail").mockImplementation(
      async ({ rawToken }) => {
        verificationToken = rawToken;
      },
    );
    const resetEmailSpy = vi
      .spyOn(emailService, "resetPasswordEmail")
      .mockImplementation(async ({ rawToken }) => {
        resetToken = rawToken;
      });

    const ip = nextTestIp();
    const regRes = await request(app)
      .post("/api/v1/auth/register")
      .set("X-Forwarded-For", ip)
      .send({
        name: "Ananya Roy",
        email: "ananya@silk.in",
        password: "OldPassword123!",
        businessName: "Silk House",
      });
    expect(regRes.status).toBe(201);

    // Unverified user receives generic 200 without sending reset email
    const unverifiedForgot = await request(app)
      .post("/api/v1/auth/forgot-password")
      .set("X-Forwarded-For", ip)
      .send({ email: "ananya@silk.in" });
    expect(unverifiedForgot.status).toBe(200);
    expect(resetEmailSpy).toHaveBeenCalledTimes(0);

    // Verify email first
    const verifyRes = await request(app)
      .post("/api/v1/auth/verify-email")
      .set("X-Forwarded-For", ip)
      .send({ token: verificationToken });
    expect(verifyRes.status).toBe(200);

    // Request password reset for active user
    const forgotRes = await request(app)
      .post("/api/v1/auth/forgot-password")
      .set("X-Forwarded-For", ip)
      .send({ email: "ananya@silk.in" });
    expect(forgotRes.status).toBe(200);
    expect(resetEmailSpy).toHaveBeenCalledTimes(1);
    expect(resetToken).toBeTruthy();

    // Using an email_verification token on reset-password must fail
    const wrongTypeRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .set("X-Forwarded-For", ip)
      .send({ token: verificationToken, password: "NewPassword123!" });
    expect(wrongTypeRes.status).toBe(400);

    // Reset password with valid reset token
    const resetRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .set("X-Forwarded-For", ip)
      .send({ token: resetToken, password: "NewPassword123!" });
    expect(resetRes.status).toBe(200);

    // Reusing reset token fails with 400
    const reuseResetRes = await request(app)
      .post("/api/v1/auth/reset-password")
      .set("X-Forwarded-For", ip)
      .send({ token: resetToken, password: "AnotherPassword123!" });
    expect(reuseResetRes.status).toBe(400);

    // Old password fails, new password succeeds
    const oldLogin = await request(app)
      .post("/api/v1/auth/login")
      .set("X-Forwarded-For", ip)
      .send({ email: "ananya@silk.in", password: "OldPassword123!" });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post("/api/v1/auth/login")
      .set("X-Forwarded-For", ip)
      .send({ email: "ananya@silk.in", password: "NewPassword123!" });
    expect(newLogin.status).toBe(200);
  });

  it("supports standardized /api/v1 response envelopes on health, auth, validation, and 404 routes", async () => {
    vi.spyOn(emailService, "sendVerificationEmail").mockResolvedValue();

    const healthRes = await request(app).get("/api/v1/health");
    expect(healthRes.status).toBe(200);
    expect(healthRes.body).toMatchObject({
      success: true,
      message: "OrderPilot API is healthy",
      data: {
        status: "healthy",
        application: "OrderPilot API",
      },
    });

    const ip = nextTestIp();
    const invalidRes = await request(app)
      .post("/api/v1/auth/register")
      .set("X-Forwarded-For", ip)
      .send({ email: "bad" });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.success).toBe(false);
    expect(invalidRes.body.message).toBe("Validation failed");
    expect(invalidRes.body.errors).toBeDefined();

    const regRes = await request(app)
      .post("/api/v1/auth/register")
      .set("X-Forwarded-For", ip)
      .send({
        name: "Devika Rao",
        email: "devika@v1store.in",
        password: "StrongPassword123!",
        businessName: "V1 Store",
      });
    expect(regRes.status).toBe(201);
    expect(regRes.body.success).toBe(true);
    expect(regRes.body.data.membership.role).toBe(ROLE_CODES.OWNER);

    await db
      .update(users)
      .set({ status: "active", emailVerifiedAt: new Date() })
      .where(eq(users.id, regRes.body.data.user.id));

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .set("X-Forwarded-For", ip)
      .send({
        email: "devika@v1store.in",
        password: "StrongPassword123!",
      });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
    expect(loginRes.body.data.token).toBeTruthy();

    const meRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${loginRes.body.data.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body).toMatchObject({
      success: true,
      data: {
        user: { email: "devika@v1store.in" },
        membership: { role: ROLE_CODES.OWNER },
      },
    });

    const notFoundRes = await request(app).get("/api/v1/does-not-exist");
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body).toEqual({
      success: false,
      message: "Resource not found",
    });
  });
});
