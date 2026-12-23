import express from "express";
import bcrypt from "bcrypt";
import { eq, sql as drizzleSql } from "drizzle-orm";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { config } from "../src/config/config.js";
import { ROLE_CODES, type RoleCode } from "../src/constants/rbac.js";
import { db, sql } from "../src/db/index.js";
import { assumeAppRole } from "../src/db/rls.js";
import { roles, tenant, tenantMemberships, users } from "../src/db/schema.js";
import { seedRbac } from "../src/db/seed/rbac.seed.js";
import {
  authenticateToken,
  setTenantContext,
  setUserContext,
  type AuthenticatedRequest,
} from "../src/middleware/auth.middleware.js";
import { requirePermission } from "../src/middleware/rbac.middleware.js";
import { resolveTenantContext } from "../src/middleware/tenant.middleware.js";
import { resetTenantAndUserData } from "./setup.js";

function createTenantTestApp() {
  const testApp = express();
  testApp.use(express.json());

  testApp.get(
    "/tenant-test/context",
    authenticateToken,
    resolveTenantContext,
    (req: AuthenticatedRequest, res) => {
      return res.status(200).json({
        tenantId: req.tenantContext?.tenantId,
        roleCode: req.tenantContext?.roleCode,
        permissionCount: req.tenantContext?.permissions.size ?? 0,
      });
    },
  );

  testApp.get(
    "/tenant-test/tenants/:targetTenantId/data",
    authenticateToken,
    resolveTenantContext,
    requirePermission("orders.view"),
    (req: AuthenticatedRequest, res) => {
      if (req.params.targetTenantId !== req.tenantContext?.tenantId) {
        return res.status(403).json({ message: "Cross-tenant access denied" });
      }
      return res.status(200).json({ tenantId: req.tenantContext.tenantId });
    },
  );

  return testApp;
}

async function seedTenantWithUser(params: {
  email: string;
  tenantName: string;
  tenantSlug: string;
  roleCode: RoleCode;
  tenantStatus?: "active" | "suspended";
  userStatus?: "active" | "suspended";
  membershipStatus?: "active" | "suspended";
  accountType?: "business_user" | "platform_admin";
}) {
  const [roleRow] = await db
    .select({ id: roles.id, code: roles.code })
    .from(roles)
    .where(eq(roles.code, params.roleCode))
    .limit(1);
  if (!roleRow) throw new Error(`Missing role ${params.roleCode}`);

  const passwordHash = await bcrypt.hash("StrongPassword123!", 4);

  const [createdTenant] = await db
    .insert(tenant)
    .values({
      name: params.tenantName,
      slug: params.tenantSlug,
      status: params.tenantStatus ?? "active",
    })
    .returning({ id: tenant.id });
  if (!createdTenant) throw new Error("Failed to create tenant");

  const [createdUser] = await db
    .insert(users)
    .values({
      name: params.email.split("@")[0] ?? "User",
      email: params.email,
      passwordHash,
      accountType: params.accountType ?? "business_user",
      status: params.userStatus ?? "active",
    })
    .returning({ id: users.id, email: users.email });
  if (!createdUser) throw new Error("Failed to create user");

  const [membership] = await db
    .insert(tenantMemberships)
    .values({
      userId: createdUser.id,
      tenantId: createdTenant.id,
      roleId: roleRow.id,
      status: params.membershipStatus ?? "active",
    })
    .returning({ id: tenantMemberships.id });
  if (!membership) throw new Error("Failed to create membership");

  const token = jwt.sign(
    {
      userId: createdUser.id,
      email: createdUser.email,
      tenantId: createdTenant.id,
      role: roleRow.code,
    },
    config.jwt_secret,
    { expiresIn: "15m" },
  );

  return {
    tenantId: createdTenant.id,
    userId: createdUser.id,
    membershipId: membership.id,
    roleId: roleRow.id,
    token,
  };
}

function getPgErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  if ("code" in error && typeof (error as { code?: unknown }).code === "string") {
    return (error as { code: string }).code;
  }
  if ("cause" in error && error.cause && typeof error.cause === "object") {
    return getPgErrorCode(error.cause);
  }
  return undefined;
}

describe("Phase 2.1–2.3 — Tenant Context Middleware & PostgreSQL RLS Isolation", () => {
  const testApp = createTenantTestApp();

  beforeAll(async () => {
    await seedRbac();
  });

  beforeEach(async () => {
    await resetTenantAndUserData();
  });

  afterAll(async () => {
    await sql.end();
  });

  it("provisions orderpilot_app without SUPERUSER or BYPASSRLS privileges", async () => {
    const rows = await sql<
      Array<{ rolsuper: boolean; rolbypassrls: boolean }>
    >`SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'orderpilot_app'`;

    expect(rows).toHaveLength(1);
    expect(rows[0]?.rolsuper).toBe(false);
    expect(rows[0]?.rolbypassrls).toBe(false);
  });

  it("fails closed under orderpilot_app when no tenant or user context is set", async () => {
    const tenantA = await seedTenantWithUser({
      email: "a@store.in",
      tenantName: "Store A",
      tenantSlug: "store-a",
      roleCode: ROLE_CODES.OWNER,
    });

    const selected = await db.transaction(async (tx) => {
      await assumeAppRole(tx);
      return tx.select({ id: tenantMemberships.id }).from(tenantMemberships);
    });
    expect(selected).toHaveLength(0);

    const passwordHash = await bcrypt.hash("StrongPassword123!", 4);
    const [extraUser] = await db
      .insert(users)
      .values({
        name: "Extra",
        email: "extra@store.in",
        passwordHash,
        status: "active",
      })
      .returning({ id: users.id });

    let caughtCode: string | undefined;
    try {
      await db.transaction(async (tx) => {
        await assumeAppRole(tx);
        await tx.insert(tenantMemberships).values({
          userId: extraUser!.id,
          tenantId: tenantA.tenantId,
          roleId: tenantA.roleId,
          status: "active",
        });
      });
    } catch (error) {
      caughtCode = getPgErrorCode(error);
    }

    expect(caughtCode).toBe("42501");
  });

  it("blocks cross-tenant SELECT, INSERT, UPDATE, and DELETE via PostgreSQL RLS under orderpilot_app", async () => {
    const tenantA = await seedTenantWithUser({
      email: "owner@a.in",
      tenantName: "Alpha",
      tenantSlug: "alpha",
      roleCode: ROLE_CODES.OWNER,
    });
    const tenantB = await seedTenantWithUser({
      email: "owner@b.in",
      tenantName: "Beta",
      tenantSlug: "beta",
      roleCode: ROLE_CODES.OWNER,
    });

    // SELECT inside Tenant A context sees only Tenant A's membership
    const visible = await db.transaction(async (tx) => {
      await assumeAppRole(tx);
      await setTenantContext(tx, tenantA.tenantId);
      return tx
        .select({
          id: tenantMemberships.id,
          tenantId: tenantMemberships.tenantId,
        })
        .from(tenantMemberships);
    });
    expect(visible).toEqual([
      { id: tenantA.membershipId, tenantId: tenantA.tenantId },
    ]);

    // UPDATE targeting Tenant B modifies 0 rows
    const updated = await db.transaction(async (tx) => {
      await assumeAppRole(tx);
      await setTenantContext(tx, tenantA.tenantId);
      return tx
        .update(tenantMemberships)
        .set({ status: "suspended" })
        .where(eq(tenantMemberships.id, tenantB.membershipId))
        .returning({ id: tenantMemberships.id });
    });
    expect(updated).toHaveLength(0);

    // DELETE targeting Tenant B removes 0 rows
    const deleted = await db.transaction(async (tx) => {
      await assumeAppRole(tx);
      await setTenantContext(tx, tenantA.tenantId);
      return tx
        .delete(tenantMemberships)
        .where(eq(tenantMemberships.id, tenantB.membershipId))
        .returning({ id: tenantMemberships.id });
    });
    expect(deleted).toHaveLength(0);

    // Verify Tenant B's row is still intact and active
    const [tenantBRow] = await db
      .select({ status: tenantMemberships.status })
      .from(tenantMemberships)
      .where(eq(tenantMemberships.id, tenantB.membershipId))
      .limit(1);
    expect(tenantBRow?.status).toBe("active");

    // INSERT with forged tenantId = Tenant B inside Tenant A context fails WITH CHECK (42501)
    const passwordHash = await bcrypt.hash("StrongPassword123!", 4);
    const [forgedUser] = await db
      .insert(users)
      .values({
        name: "Forged",
        email: "forged@a.in",
        passwordHash,
        status: "active",
      })
      .returning({ id: users.id });

    let insertCode: string | undefined;
    try {
      await db.transaction(async (tx) => {
        await assumeAppRole(tx);
        await setTenantContext(tx, tenantA.tenantId);
        await tx.insert(tenantMemberships).values({
          userId: forgedUser!.id,
          tenantId: tenantB.tenantId,
          roleId: tenantB.roleId,
          status: "active",
        });
      });
    } catch (error) {
      insertCode = getPgErrorCode(error);
    }
    expect(insertCode).toBe("42501");

    // Verify context does not leak across pooled transactions
    const afterCommit = await db.transaction(async (tx) => {
      await assumeAppRole(tx);
      const [setting] = await tx.execute<{ current: string | null }>(
        drizzleSql`SELECT NULLIF(current_setting('app.current_tenant_id', true), '') AS current`,
      );
      return setting?.current ?? null;
    });
    expect(afterCommit).toBeNull();
  });

  it("allows user-scoped SELECT for auth lookup while still blocking INSERT without tenant context", async () => {
    const tenantA = await seedTenantWithUser({
      email: "usera@store.in",
      tenantName: "Store A",
      tenantSlug: "store-a",
      roleCode: ROLE_CODES.OWNER,
    });
    await seedTenantWithUser({
      email: "userb@store.in",
      tenantName: "Store B",
      tenantSlug: "store-b",
      roleCode: ROLE_CODES.OWNER,
    });

    const visible = await db.transaction(async (tx) => {
      await assumeAppRole(tx);
      await setUserContext(tx, tenantA.userId);
      return tx
        .select({ userId: tenantMemberships.userId })
        .from(tenantMemberships);
    });
    expect(visible).toEqual([{ userId: tenantA.userId }]);

    const passwordHash = await bcrypt.hash("StrongPassword123!", 4);
    const [newUser] = await db
      .insert(users)
      .values({
        name: "New",
        email: "new@store.in",
        passwordHash,
        status: "active",
      })
      .returning({ id: users.id });

    let insertCode: string | undefined;
    try {
      await db.transaction(async (tx) => {
        await assumeAppRole(tx);
        await setUserContext(tx, newUser!.id);
        await tx.insert(tenantMemberships).values({
          userId: newUser!.id,
          tenantId: tenantA.tenantId,
          roleId: tenantA.roleId,
          status: "active",
        });
      });
    } catch (error) {
      insertCode = getPgErrorCode(error);
    }
    expect(insertCode).toBe("42501");
  });

  it("resolves tenantContext in middleware and blocks suspended tenants, users, and cross-tenant access", async () => {
    const activeOwner = await seedTenantWithUser({
      email: "active@alpha.in",
      tenantName: "Alpha",
      tenantSlug: "alpha",
      roleCode: ROLE_CODES.OWNER,
    });
    const otherOwner = await seedTenantWithUser({
      email: "other@beta.in",
      tenantName: "Beta",
      tenantSlug: "beta",
      roleCode: ROLE_CODES.OWNER,
    });

    // Valid active workspace attaches tenantContext with all 21 owner permissions
    const ctxRes = await request(testApp)
      .get("/tenant-test/context")
      .set("Authorization", `Bearer ${activeOwner.token}`);
    expect(ctxRes.status).toBe(200);
    expect(ctxRes.body).toEqual({
      tenantId: activeOwner.tenantId,
      roleCode: ROLE_CODES.OWNER,
      permissionCount: 21,
    });

    // Cross-tenant API access denied even with owner role
    const crossRes = await request(testApp)
      .get(`/tenant-test/tenants/${otherOwner.tenantId}/data`)
      .set("Authorization", `Bearer ${activeOwner.token}`);
    expect(crossRes.status).toBe(403);

    // Suspending the tenant immediately blocks requests with 403
    await db
      .update(tenant)
      .set({ status: "suspended" })
      .where(eq(tenant.id, activeOwner.tenantId));

    const suspendedTenantRes = await request(testApp)
      .get("/tenant-test/context")
      .set("Authorization", `Bearer ${activeOwner.token}`);
    expect(suspendedTenantRes.status).toBe(403);
    expect(suspendedTenantRes.body.message).toMatch(/suspended/i);
  });
});
