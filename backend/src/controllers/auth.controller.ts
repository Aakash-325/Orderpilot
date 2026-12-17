import type { Request, Response } from "express";
import { and, desc, eq, gt, isNull, min } from "drizzle-orm";
import type { PgTransaction } from "drizzle-orm/pg-core";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { db } from "../db/index.js";
import {
  authTokens,
  roles,
  users,
  tenant,
  tenantMemberships,
  type AuthTokenType,
} from "../db/schema.js";
import { ROLE_CODES } from "../constants/rbac.js";
import { config } from "../config/config.js";
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js";
import {
  resetPasswordEmail,
  sendVerificationEmail,
} from "../services/email.service.js";
import { generateOpaqueToken, hashToken } from "../utils/token.js";

const DUMMY_HASH =
  "$2b$12$e80M4v9Zl0zZzZzZzZzZz.zZzZzZzZzZzZzZzZzZzZzZzZzZzZzZ";
const RESEND_GENERIC_MESSAGE =
  "If an unverified account exists for this email, a verification link has been sent.";
const PASSWORD_RESET_GENERIC_MESSAGE =
  "If an account exists for this email, a password reset link has been sent.";

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .email("Invalid email address");

// Zod schemas for input validation
export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name must not exceed 100 characters"),
  email: emailField,
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must not exceed 72 characters"),
  businessName: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters")
    .max(100, "Business name must not exceed 100 characters"),
});

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Password is required"),
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(1, "Verification token is required"),
});

export const resendVerificationSchema = z.object({
  email: emailField,
});

export const forgotPasswordSchema = z.object({
  email: emailField,
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, "Reset token is required"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must not exceed 72 characters"),
});

export function generateSlug(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "business";
}

function createToken(payload: {
  userId: string;
  email: string;
  tenantId: string;
  role: string;
}): string {
  if (!config.jwt_secret) {
    throw new Error("JWT_SECRET is not configured");
  }

  const expiresIn = (config.jwt_expires_in || "15m") as unknown as NonNullable<
    jwt.SignOptions["expiresIn"]
  >;

  return jwt.sign(payload, config.jwt_secret, {
    expiresIn,
  });
}

async function isTokenInCooldown(
  userId: string,
  type: AuthTokenType,
): Promise<boolean> {
  const cooldownSeconds =
    type === "password_reset"
      ? config.password_reset_cooldown_seconds
      : config.email_verification_resend_cooldown_seconds;
  const cooldownMs = cooldownSeconds * 1000;
  if (cooldownMs <= 0) {
    return false;
  }

  const [latestToken] = await db
    .select({ createdAt: authTokens.createdAt })
    .from(authTokens)
    .where(and(eq(authTokens.userId, userId), eq(authTokens.type, type)))
    .orderBy(desc(authTokens.createdAt))
    .limit(1);

  return Boolean(
    latestToken && Date.now() - latestToken.createdAt.getTime() < cooldownMs,
  );
}

async function issueEmailVerificationToken(
  tx: PgTransaction<any, any, any>,
  userId: string,
  type: AuthTokenType = "email_verification",
): Promise<string> {
  const now = new Date();
  await tx
    .update(authTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(authTokens.userId, userId),
        eq(authTokens.type, type),
        isNull(authTokens.usedAt),
      ),
    );

  const { rawToken, tokenHash } = generateOpaqueToken();

  const expiresAt = new Date(
    now.getTime() +
      (type === "password_reset"
        ? config.password_reset_ttl_minutes * 60 * 1000
        : config.email_verification_ttl_hours * 60 * 60 * 1000),
  );

  await tx.insert(authTokens).values({
    userId,
    type,
    tokenHash,
    expiresAt,
  });

  return rawToken;
}

/**
 * Register handler:
 * - Accepts name, email, password, and businessName.
 * - Enforces business_user account type (never allows public platform admin creation).
 * - Executes within a single atomic database transaction:
 *   1. Creates tenant record with unique slug.
 *   2. Creates user record with hashed password and 'pending_verification' status.
 *   3. Creates tenant_memberships record with 'owner' role.
 *   4. Issues an email verification token.
 * - Sends verification email after transaction commit.
 */
export const register = async (req: Request, res: Response) => {
  try {
    const parseResult = registerSchema.safeParse(req.body);

    if (!parseResult.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: parseResult.error.flatten().fieldErrors,
      });
    }

    const { name, email, password, businessName } = parseResult.data;

    // Check if user already exists
    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existingUser) {
      return res.status(409).json({
        message: "An account with this email already exists",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    // Atomic transaction for Tenant + User + TenantMembership
    const result = await db.transaction(async (tx) => {
      // 1. Generate unique tenant slug
      const baseSlug = generateSlug(businessName);
      let slug = baseSlug;
      let counter = 2;

      while (true) {
        const [existingSlug] = await tx
          .select({ id: tenant.id })
          .from(tenant)
          .where(eq(tenant.slug, slug))
          .limit(1);

        if (!existingSlug) {
          break;
        }

        slug = `${baseSlug}-${counter}`;
        counter++;
      }

      const [newTenant] = await tx
        .insert(tenant)
        .values({
          name: businessName,
          slug,
        })
        .returning();

      if (!newTenant) {
        throw new Error("Failed to create business workspace");
      }

      // 2. Create user (always business_user, pending email verification)
      const [newUser] = await tx
        .insert(users)
        .values({
          name,
          email,
          passwordHash: hashedPassword,
          accountType: "business_user",
          status: "pending_verification",
        })
        .returning();

      if (!newUser) {
        throw new Error("Failed to create user");
      }

      // 3. Create tenant membership with seeded 'owner' role
      const [ownerRole] = await tx
        .select({ id: roles.id, code: roles.code })
        .from(roles)
        .where(eq(roles.code, ROLE_CODES.OWNER))
        .limit(1);

      if (!ownerRole) {
        throw new Error("System role 'owner' is not seeded");
      }

      const [membership] = await tx
        .insert(tenantMemberships)
        .values({
          userId: newUser.id,
          tenantId: newTenant.id,
          roleId: ownerRole.id,
          status: "active",
        })
        .returning();

      if (!membership) {
        throw new Error("Failed to create tenant membership");
      }

      // 4. Issue email verification token
      const verificationToken = await issueEmailVerificationToken(
        tx,
        newUser.id,
        "email_verification",
      );

      return {
        user: newUser,
        tenant: newTenant,
        membership,
        roleCode: ownerRole.code,
        verificationToken,
      };
    });

    try {
      await sendVerificationEmail({
        to: result.user.email,
        name: result.user.name,
        rawToken: result.verificationToken,
      });
    } catch (emailError) {
      console.error("Failed to send verification email:", emailError);
    }

    return res.status(201).json({
      message:
        "Registration successful. Please check your email to verify your account.",
      requiresVerification: true,
      user: {
        id: result.user.id,
        name: result.user.name,
        email: result.user.email,
        accountType: result.user.accountType,
        status: result.user.status,
        emailVerifiedAt: result.user.emailVerifiedAt,
      },
      tenant: {
        id: result.tenant.id,
        name: result.tenant.name,
        slug: result.tenant.slug,
      },
      membership: {
        id: result.membership.id,
        role: result.roleCode,
        status: result.membership.status,
      },
    });
  } catch (error: any) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "23505"
    ) {
      return res.status(409).json({
        message: "Email or business name already exists",
      });
    }

    console.error("Registration error:", error);
    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

/**
 * Login handler:
 * - Validates credentials.
 * - Resolves active business membership and role directly from the database.
 * - Never trusts client-supplied tenant IDs or roles.
 * - Returns JWT access token with user ID, tenant ID, and membership role.
 */
export const login = async (req: Request, res: Response) => {
  try {
    const parseResult = loginSchema.safeParse(req.body);

    if (!parseResult.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: parseResult.error.flatten().fieldErrors,
      });
    }

    const { email, password } = parseResult.data;

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH);
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const isValidPassword = await bcrypt.compare(password, user.passwordHash);

    if (!isValidPassword) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    if (user.status === "suspended") {
      return res.status(403).json({
        message: "Account has been suspended. Please contact support.",
      });
    }

    if (user.status === "pending_verification") {
      return res.status(403).json({
        message: "Please verify your email address before logging in.",
      });
    }

    // Resolve tenant membership from DB (MVP: 1 membership per user)
    const memberships = await db
      .select({
        membershipId: tenantMemberships.id,
        role: roles.code,
        status: tenantMemberships.status,
        tenantId: tenant.id,
        tenantName: tenant.name,
        tenantSlug: tenant.slug,
      })
      .from(tenantMemberships)
      .innerJoin(tenant, eq(tenantMemberships.tenantId, tenant.id))
      .innerJoin(roles, eq(tenantMemberships.roleId, roles.id))
      .where(
        and(
          eq(tenantMemberships.userId, user.id),
          eq(tenantMemberships.status, "active"),
        ),
      )
      .limit(1);

    const activeMembership = memberships[0];

    if (!activeMembership || activeMembership.status !== "active") {
      return res.status(403).json({
        message: "No active business workspace found for this user",
      });
    }

    const token = createToken({
      userId: user.id,
      email: user.email,
      tenantId: activeMembership.tenantId,
      role: activeMembership.role,
    });

    return res.status(200).json({
      message: "Login successful",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        accountType: user.accountType,
        status: user.status,
        emailVerifiedAt: user.emailVerifiedAt,
      },
      tenant: {
        id: activeMembership.tenantId,
        name: activeMembership.tenantName,
        slug: activeMembership.tenantSlug,
      },
      membership: {
        id: activeMembership.membershipId,
        role: activeMembership.role,
        status: activeMembership.status,
      },
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

/**
 * Protected GET /api/auth/me:
 * Returns current authenticated user profile, active business workspace, and role.
 */
export const getMe = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.auth?.userId) {
      return res.status(401).json({
        message: "Authentication token required",
      });
    }

    const [user] = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        accountType: users.accountType,
        status: users.status,
        emailVerifiedAt: users.emailVerifiedAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, req.auth.userId))
      .limit(1);

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      });
    }

    if (user.status !== "active") {
      return res.status(403).json({
        message:
          user.status === "pending_verification"
            ? "Please verify your email address before logging in."
            : "Account is not active",
      });
    }

    const whereConditions = req.auth?.tenantId
      ? and(
          eq(tenantMemberships.userId, user.id),
          eq(tenantMemberships.tenantId, req.auth.tenantId),
          eq(tenantMemberships.status, "active"),
        )
      : and(
          eq(tenantMemberships.userId, user.id),
          eq(tenantMemberships.status, "active"),
        );

    const memberships = await db
      .select({
        membershipId: tenantMemberships.id,
        role: roles.code,
        status: tenantMemberships.status,
        tenantId: tenant.id,
        tenantName: tenant.name,
        tenantSlug: tenant.slug,
      })
      .from(tenantMemberships)
      .innerJoin(tenant, eq(tenantMemberships.tenantId, tenant.id))
      .innerJoin(roles, eq(tenantMemberships.roleId, roles.id))
      .where(whereConditions)
      .limit(1);

    const activeMembership = memberships[0];

    return res.status(200).json({
      user,
      tenant: activeMembership
        ? {
            id: activeMembership.tenantId,
            name: activeMembership.tenantName,
            slug: activeMembership.tenantSlug,
          }
        : null,
      membership: activeMembership
        ? {
            id: activeMembership.membershipId,
            role: activeMembership.role,
            status: activeMembership.status,
          }
        : null,
    });
  } catch (error) {
    console.error("GetMe error:", error);
    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

/**
 * Verify email handler (POST /api/auth/verify-email):
 * - Validates and hashes the submitted verification token.
 * - Atomically claims an unused, unexpired email_verification token.
 * - Activates the user account and records emailVerifiedAt.
 */
export const verifyEmail = async (req: Request, res: Response) => {
  try {
    const parseResult = verifyEmailSchema.safeParse(req.body);

    if (!parseResult.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: parseResult.error.flatten().fieldErrors,
      });
    }

    const tokenHash = hashToken(parseResult.data.token);
    const now = new Date();

    const outcome = await db.transaction(async (tx) => {
      const [claimedToken] = await tx
        .update(authTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(authTokens.tokenHash, tokenHash),
            eq(authTokens.type, "email_verification"),
            isNull(authTokens.usedAt),
            gt(authTokens.expiresAt, now),
          ),
        )
        .returning({
          userId: authTokens.userId,
        });

      if (!claimedToken) {
        return {
          status: 400 as const,
          message: "Invalid or expired verification token",
        };
      }

      const [user] = await tx
        .select({
          id: users.id,
          status: users.status,
          emailVerifiedAt: users.emailVerifiedAt,
        })
        .from(users)
        .where(eq(users.id, claimedToken.userId))
        .limit(1);

      if (!user) {
        return {
          status: 400 as const,
          message: "Invalid or expired verification token",
        };
      }

      if (user.status === "suspended") {
        return {
          status: 403 as const,
          message: "Account has been suspended. Please contact support.",
        };
      }

      if (user.status === "pending_verification") {
        await tx
          .update(users)
          .set({
            status: "active",
            emailVerifiedAt: user.emailVerifiedAt ?? now,
            updatedAt: now,
          })
          .where(eq(users.id, user.id));
      }

      return {
        status: 200 as const,
        message: "Email verified successfully. You can now log in.",
      };
    });

    return res.status(outcome.status).json({ message: outcome.message });
  } catch (error) {
    console.error("VerifyEmail error:", error);
    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

/**
 * Resend verification email handler (POST /api/auth/resend-verification):
 * - Always returns a generic 200 response to prevent user enumeration.
 * - Enforces a per-account resend cooldown before issuing a new token.
 */
export const resendVerification = async (req: Request, res: Response) => {
  try {
    const parseResult = resendVerificationSchema.safeParse(req.body);

    if (!parseResult.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: parseResult.error.flatten().fieldErrors,
      });
    }

    const { email } = parseResult.data;

    const [user] = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        status: users.status,
      })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!user || user.status !== "pending_verification") {
      return res.status(200).json({ message: RESEND_GENERIC_MESSAGE });
    }

    if (await isTokenInCooldown(user.id, "email_verification")) {
      return res.status(200).json({ message: RESEND_GENERIC_MESSAGE });
    }

    const rawToken = await db.transaction(async (tx) =>
      issueEmailVerificationToken(tx, user.id),
    );

    try {
      await sendVerificationEmail({
        to: user.email,
        name: user.name,
        rawToken,
      });
    } catch (emailError) {
      console.error("Failed to resend verification email:", emailError);
    }

    return res.status(200).json({ message: RESEND_GENERIC_MESSAGE });
  } catch (error) {
    console.error("ResendVerification error:", error);
    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

export const forgotPassword = async (req: Request, res: Response) => {
  try {
    const parseResult = forgotPasswordSchema.safeParse(req.body);

    if (!parseResult.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: parseResult.error.flatten().fieldErrors,
      });
    }

    const { email } = parseResult.data;

    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        status: users.status,
      })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!user || user.status !== "active") {
      return res.status(200).json({ message: PASSWORD_RESET_GENERIC_MESSAGE });
    }

    if (await isTokenInCooldown(user.id, "password_reset")) {
      return res.status(200).json({ message: PASSWORD_RESET_GENERIC_MESSAGE });
    }

    const resetToken = await db.transaction(async (tx) =>
      issueEmailVerificationToken(tx, user.id, "password_reset"),
    );

    try {
      await resetPasswordEmail({
        to: user.email,
        name: user.name,
        rawToken: resetToken,
      });
    } catch (emailError) {
      console.error("Failed to send password reset email:", emailError);
    }

    return res.status(200).json({ message: PASSWORD_RESET_GENERIC_MESSAGE });
  } catch (error) {
    console.error("ForgotPassword error:", error);
    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

class ResetPasswordOutcomeError extends Error {
  readonly status: 400 | 403;

  constructor(status: 400 | 403, message: string) {
    super(message);
    this.status = status;
  }
}

export const resetPassword = async (req: Request, res: Response) => {
  try {
    const parseResult = resetPasswordSchema.safeParse(req.body);

    if (!parseResult.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: parseResult.error.flatten().fieldErrors,
      });
    }

    const { token, password } = parseResult.data;
    const tokenHash = hashToken(token);
    const now = new Date();

    // Pre-check token and user status before CPU-heavy bcrypt hashing
    const [candidate] = await db
      .select({
        userId: users.id,
        userStatus: users.status,
      })
      .from(authTokens)
      .innerJoin(users, eq(authTokens.userId, users.id))
      .where(
        and(
          eq(authTokens.tokenHash, tokenHash),
          eq(authTokens.type, "password_reset"),
          gt(authTokens.expiresAt, now),
          isNull(authTokens.usedAt),
        ),
      )
      .limit(1);

    if (!candidate) {
      return res.status(400).json({
        message: "Invalid or expired reset token",
      });
    }

    if (candidate.userStatus === "suspended") {
      return res.status(403).json({
        message: "Account has been suspended. Please contact support.",
      });
    }

    if (candidate.userStatus !== "active") {
      return res.status(403).json({
        message: "Please verify your email address before resetting your password.",
      });
    }

    // Hash outside transaction so slow bcrypt work never holds DB locks
    const passwordHash = await bcrypt.hash(password, 12);
    const claimTime = new Date();

    const result = await db.transaction(async (tx) => {
      const [markToken] = await tx
        .update(authTokens)
        .set({ usedAt: claimTime })
        .where(
          and(
            eq(authTokens.tokenHash, tokenHash),
            eq(authTokens.type, "password_reset"),
            gt(authTokens.expiresAt, claimTime),
            isNull(authTokens.usedAt),
          ),
        )
        .returning({
          userId: authTokens.userId,
        });

      if (!markToken) {
        throw new ResetPasswordOutcomeError(
          400,
          "Invalid or expired reset token",
        );
      }

      const [user] = await tx
        .select({
          id: users.id,
          status: users.status,
        })
        .from(users)
        .where(eq(users.id, markToken.userId))
        .limit(1);

      if (!user) {
        throw new ResetPasswordOutcomeError(
          400,
          "Invalid or expired reset token",
        );
      }

      if (user.status === "suspended") {
        throw new ResetPasswordOutcomeError(
          403,
          "Account has been suspended. Please contact support.",
        );
      }

      if (user.status !== "active") {
        throw new ResetPasswordOutcomeError(
          403,
          "Please verify your email address before resetting your password.",
        );
      }

      await tx
        .update(users)
        .set({ passwordHash, updatedAt: claimTime })
        .where(eq(users.id, user.id));

      return {
        status: 200 as const,
        message: "Password reset successful. You can now log in.",
      };
    });

    return res.status(result.status).json({ message: result.message });
  } catch (error) {
    if (error instanceof ResetPasswordOutcomeError) {
      return res.status(error.status).json({ message: error.message });
    }

    console.error("ResetPassword error:", error);
    return res.status(500).json({
      message: "Internal server error",
    });
  }
};
