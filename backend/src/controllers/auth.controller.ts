import type { Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { db } from "../db/index.js";
import { users, tenant, tenantMemberships } from "../db/schema.js";
import { config } from "../config/config.js";
import type { AuthenticatedRequest } from "../middleware/auth.middleware.js";

const DUMMY_HASH = "$2b$12$e80M4v9Zl0zZzZzZzZzZz.zZzZzZzZzZzZzZzZzZzZzZzZzZzZzZ";

// Zod schemas for input validation
export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name must not exceed 100 characters"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Invalid email address"),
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
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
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

/**
 * Register handler:
 * - Accepts name, email, password, and businessName.
 * - Enforces business_user account type (never allows public platform admin creation).
 * - Executes within a single atomic database transaction:
 *   1. Creates tenant record with unique slug.
 *   2. Creates user record with hashed password.
 *   3. Creates tenant_memberships record with 'owner' role.
 * - Generates JWT access token with user ID, tenant ID, and role.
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

      // 2. Create user (always business_user, never platform admin)
      const [newUser] = await tx
        .insert(users)
        .values({
          name,
          email,
          passwordHash: hashedPassword,
          accountType: "business_user",
          status: "active",
        })
        .returning();

      if (!newUser) {
        throw new Error("Failed to create user");
      }

      // 3. Create tenant membership with role 'owner'
      const [membership] = await tx
        .insert(tenantMemberships)
        .values({
          userId: newUser.id,
          tenantId: newTenant.id,
          role: "owner",
          status: "active",
        })
        .returning();

      if (!membership) {
        throw new Error("Failed to create tenant membership");
      }

      return {
        user: newUser,
        tenant: newTenant,
        membership,
      };
    });

    const token = createToken({
      userId: result.user.id,
      email: result.user.email,
      tenantId: result.tenant.id,
      role: result.membership.role,
    });

    return res.status(201).json({
      message: "Registration successful",
      token,
      user: {
        id: result.user.id,
        name: result.user.name,
        email: result.user.email,
        accountType: result.user.accountType,
        status: result.user.status,
      },
      tenant: {
        id: result.tenant.id,
        name: result.tenant.name,
        slug: result.tenant.slug,
      },
      membership: {
        id: result.membership.id,
        role: result.membership.role,
        status: result.membership.status,
      },
    });
  } catch (error: any) {
    if (
      error &&
      typeof error === "object" &&
      ("code" in error && error.code === "23505")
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

    const isValidPassword = await bcrypt.compare(password, user.passwordHash);

    if (!isValidPassword) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    // Resolve tenant membership from DB (MVP: 1 membership per user)
    const memberships = await db
      .select({
        membershipId: tenantMemberships.id,
        role: tenantMemberships.role,
        status: tenantMemberships.status,
        tenantId: tenant.id,
        tenantName: tenant.name,
        tenantSlug: tenant.slug,
      })
      .from(tenantMemberships)
      .innerJoin(tenant, eq(tenantMemberships.tenantId, tenant.id))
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
        role: tenantMemberships.role,
        status: tenantMemberships.status,
        tenantId: tenant.id,
        tenantName: tenant.name,
        tenantSlug: tenant.slug,
      })
      .from(tenantMemberships)
      .innerJoin(tenant, eq(tenantMemberships.tenantId, tenant.id))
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
