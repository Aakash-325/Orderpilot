import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { PgTransaction } from "drizzle-orm/pg-core";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { config } from "../../config/config.js";
import { ROLE_CODES, type PermissionCode } from "../../constants/rbac.js";
import { db } from "../../db/index.js";
import { withUserTx } from "../../db/rls.js";
import {
  authTokens,
  permissions,
  rolePermissions,
  roles,
  tenant,
  tenantMemberships,
  users,
  type AuthTokenType,
} from "../../db/schema.js";
import { setTenantContext } from "../../middleware/auth.middleware.js";
import {
  resetPasswordEmail,
  sendVerificationEmail,
} from "../../services/email.service.js";
import { AppError } from "../../utils/errors.js";
import { generateOpaqueToken, hashToken } from "../../utils/token.js";
import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResendVerificationInput,
  ResetPasswordInput,
  VerifyEmailInput,
} from "./auth.validation.js";

const DUMMY_HASH =
  "$2b$12$e80M4v9Zl0zZzZzZzZzZz.zZzZzZzZzZzZzZzZzZzZzZzZzZzZzZ";
const RESEND_GENERIC_MESSAGE =
  "If an unverified account exists for this email, a verification link has been sent.";
const PASSWORD_RESET_GENERIC_MESSAGE =
  "If an account exists for this email, a password reset link has been sent.";

export function generateSlug(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "business";
}

function createAccessToken(payload: {
  userId: string;
  email: string;
  tenantId: string;
  role: string;
}): string {
  const expiresIn = (config.jwt_expires_in || "15m") as NonNullable<
    jwt.SignOptions["expiresIn"]
  >;

  return jwt.sign(payload, config.jwt_secret, { expiresIn });
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

function assertResetEligible(status: string): void {
  if (status === "suspended") {
    throw new AppError(
      403,
      "Account has been suspended. Please contact support.",
    );
  }
  if (status !== "active") {
    throw new AppError(
      403,
      "Please verify your email address before resetting your password.",
    );
  }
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

async function issueAuthToken(
  tx: PgTransaction<any, any, any>,
  userId: string,
  type: AuthTokenType,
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
  const ttlMs =
    type === "password_reset"
      ? config.password_reset_ttl_minutes * 60 * 1000
      : config.email_verification_ttl_hours * 60 * 60 * 1000;

  await tx.insert(authTokens).values({
    userId,
    type,
    tokenHash,
    expiresAt: new Date(now.getTime() + ttlMs),
  });

  return rawToken;
}

async function getRolePermissions(
  tx: PgTransaction<any, any, any>,
  roleId: string,
): Promise<PermissionCode[]> {
  const rows = await tx
    .select({ code: permissions.code })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(eq(rolePermissions.roleId, roleId));

  return rows.map((row) => row.code as PermissionCode);
}

async function findActiveMembership(userId: string, tenantId?: string) {
  const condition = tenantId
    ? and(
        eq(tenantMemberships.userId, userId),
        eq(tenantMemberships.tenantId, tenantId),
        eq(tenantMemberships.status, "active"),
      )
    : and(
        eq(tenantMemberships.userId, userId),
        eq(tenantMemberships.status, "active"),
      );

  return withUserTx(userId, async (tx) => {
    const [membership] = await tx
      .select({
        membershipId: tenantMemberships.id,
        roleId: roles.id,
        role: roles.code,
        status: tenantMemberships.status,
        tenantId: tenant.id,
        tenantName: tenant.name,
        tenantSlug: tenant.slug,
        tenantStatus: tenant.status,
        tenantCurrency: tenant.currency,
        tenantTimezone: tenant.timezone,
      })
      .from(tenantMemberships)
      .innerJoin(tenant, eq(tenantMemberships.tenantId, tenant.id))
      .innerJoin(roles, eq(tenantMemberships.roleId, roles.id))
      .where(condition)
      .limit(1);

    if (!membership) {
      return undefined;
    }

    const permissionCodes = await getRolePermissions(tx, membership.roleId);
    return {
      ...membership,
      permissions: permissionCodes,
    };
  });
}

export async function registerBusiness(input: RegisterInput) {
  const { name, email, password, businessName } = input;

  const [existingUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existingUser) {
    throw new AppError(409, "An account with this email already exists");
  }

  const hashedPassword = await bcrypt.hash(password, 12);

  try {
    const result = await db.transaction(async (tx) => {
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
        counter += 1;
      }

      const [newTenant] = await tx
        .insert(tenant)
        .values({ name: businessName, slug })
        .returning();

      if (!newTenant) {
        throw new Error("Failed to create business workspace");
      }

      // Public registration always creates business_user with pending_verification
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

      const [ownerRole] = await tx
        .select({ id: roles.id, code: roles.code })
        .from(roles)
        .where(eq(roles.code, ROLE_CODES.OWNER))
        .limit(1);

      if (!ownerRole) {
        throw new Error("System role 'owner' is not seeded");
      }

      // Set transaction-local tenant context so RLS allows inserting the owner membership
      await setTenantContext(tx, newTenant.id);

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

      const verificationToken = await issueAuthToken(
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

    return {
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
    };
  } catch (error: unknown) {
    if (isUniqueViolation(error)) {
      throw new AppError(409, "Email or business name already exists");
    }
    throw error;
  }
}

export async function loginUser(input: LoginInput) {
  const { email, password } = input;

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw new AppError(401, "Invalid email or password");
  }

  const isValidPassword = await bcrypt.compare(password, user.passwordHash);
  if (!isValidPassword) {
    throw new AppError(401, "Invalid email or password");
  }

  if (user.status === "suspended") {
    throw new AppError(
      403,
      "Account has been suspended. Please contact support.",
    );
  }

  if (user.status === "pending_verification") {
    throw new AppError(
      403,
      "Please verify your email address before logging in.",
    );
  }

  const activeMembership = await findActiveMembership(user.id);
  if (!activeMembership || activeMembership.status !== "active") {
    throw new AppError(403, "No active business workspace found for this user");
  }
  if (activeMembership.tenantStatus !== "active") {
    throw new AppError(
      403,
      "Business workspace has been suspended. Please contact support.",
    );
  }

  const token = createAccessToken({
    userId: user.id,
    email: user.email,
    tenantId: activeMembership.tenantId,
    role: activeMembership.role,
  });

  return {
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
      currency: activeMembership.tenantCurrency,
      timezone: activeMembership.tenantTimezone,
    },
    membership: {
      id: activeMembership.membershipId,
      role: activeMembership.role,
      status: activeMembership.status,
    },
    permissions: activeMembership.permissions,
  };
}

export async function getCurrentUser(userId: string, tenantId?: string) {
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
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) {
    throw new AppError(404, "User not found");
  }

  if (user.status !== "active") {
    throw new AppError(
      403,
      user.status === "pending_verification"
        ? "Please verify your email address before logging in."
        : "Account is not active",
    );
  }

  const activeMembership = await findActiveMembership(user.id, tenantId);
  if (activeMembership && activeMembership.tenantStatus !== "active") {
    throw new AppError(
      403,
      "Business workspace has been suspended. Please contact support.",
    );
  }

  return {
    user,
    tenant: activeMembership
      ? {
          id: activeMembership.tenantId,
          name: activeMembership.tenantName,
          slug: activeMembership.tenantSlug,
          currency: activeMembership.tenantCurrency,
          timezone: activeMembership.tenantTimezone,
        }
      : null,
    membership: activeMembership
      ? {
          id: activeMembership.membershipId,
          role: activeMembership.role,
          status: activeMembership.status,
        }
      : null,
    permissions: activeMembership ? activeMembership.permissions : [],
  };
}

export async function verifyUserEmail(input: VerifyEmailInput) {
  const tokenHash = hashToken(input.token);
  const now = new Date();

  await db.transaction(async (tx) => {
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
      .returning({ userId: authTokens.userId });

    if (!claimedToken) {
      throw new AppError(400, "Invalid or expired verification token");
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
      throw new AppError(400, "Invalid or expired verification token");
    }

    if (user.status === "suspended") {
      throw new AppError(
        403,
        "Account has been suspended. Please contact support.",
      );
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
  });

  return { message: "Email verified successfully. You can now log in." };
}

export async function resendUserVerification(input: ResendVerificationInput) {
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      status: users.status,
    })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);

  if (!user || user.status !== "pending_verification") {
    return { message: RESEND_GENERIC_MESSAGE };
  }

  if (await isTokenInCooldown(user.id, "email_verification")) {
    return { message: RESEND_GENERIC_MESSAGE };
  }

  const rawToken = await db.transaction(async (tx) =>
    issueAuthToken(tx, user.id, "email_verification"),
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

  return { message: RESEND_GENERIC_MESSAGE };
}

export async function requestPasswordReset(input: ForgotPasswordInput) {
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      status: users.status,
    })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);

  if (!user || user.status !== "active") {
    return { message: PASSWORD_RESET_GENERIC_MESSAGE };
  }

  if (await isTokenInCooldown(user.id, "password_reset")) {
    return { message: PASSWORD_RESET_GENERIC_MESSAGE };
  }

  const resetToken = await db.transaction(async (tx) =>
    issueAuthToken(tx, user.id, "password_reset"),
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

  return { message: PASSWORD_RESET_GENERIC_MESSAGE };
}

export async function confirmPasswordReset(input: ResetPasswordInput) {
  const tokenHash = hashToken(input.token);
  const now = new Date();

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
    throw new AppError(400, "Invalid or expired reset token");
  }

  assertResetEligible(candidate.userStatus);

  // Hash outside transaction so slow bcrypt work never holds DB locks
  const passwordHash = await bcrypt.hash(input.password, 12);
  const claimTime = new Date();

  await db.transaction(async (tx) => {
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
      .returning({ userId: authTokens.userId });

    if (!markToken) {
      throw new AppError(400, "Invalid or expired reset token");
    }

    const [user] = await tx
      .select({ id: users.id, status: users.status })
      .from(users)
      .where(eq(users.id, markToken.userId))
      .limit(1);

    if (!user) {
      throw new AppError(400, "Invalid or expired reset token");
    }

    assertResetEligible(user.status);

    await tx
      .update(users)
      .set({ passwordHash, updatedAt: claimTime })
      .where(eq(users.id, user.id));
  });

  return { message: "Password reset successful. You can now log in." };
}
