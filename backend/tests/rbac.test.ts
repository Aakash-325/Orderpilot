import express from "express";
import bcrypt from "bcrypt";
import { and, eq } from "drizzle-orm";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { config } from "../src/config/config.js";
import { ROLE_CODES, type RoleCode } from "../src/constants/rbac.js";
import { db, sql } from "../src/db/index.js";
import {
  permissions,
  rolePermissions,
  roles,
  tenant,
  tenantMemberships,
  users,
} from "../src/db/schema.js";
import { seedRbac } from "../src/db/seed/rbac.seed.js";
import {
  authenticateToken,
  type AuthenticatedRequest,
} from "../src/middleware/auth.middleware.js";
import { requirePermission } from "../src/middleware/rbac.middleware.js";

function createRbacTestApp() {
  const testApp = express();
  testApp.use(express.json());

  testApp.post(
    "/rbac-test/orders",
    authenticateToken,
    requirePermission("orders.create"),
    (req: AuthenticatedRequest, res) => {
      res.status(200).json({
        ok: true,
        tenantId: req.tenantId,
        role: req.auth?.role,
      });
    },
  );

  testApp.post(
    "/rbac-test/orders/cancel",
    authenticateToken,
    requirePermission("orders.cancel"),
    (_req, res) => {
      res.status(200).json({ ok: true });
    },
  );

  testApp.patch(
    "/rbac-test/settings",
    authenticateToken,
    requirePermission("settings.manage"),
    (_req, res) => {
      res.status(200).json({ ok: true });
    },
  );

  testApp.post(
    "/rbac-test/employees",
    authenticateToken,
    requirePermission("employees.manage"),
    (_req, res) => {
      res.status(200).json({ ok: true });
    },
  );

  // Simulates a tenant-scoped resource lookup verifying ownership via req.tenantId
  testApp.get(
    "/rbac-test/tenants/:targetTenantId/resource",
    authenticateToken,
    requirePermission("orders.view"),
    (req: AuthenticatedRequest, res) => {
      if (req.params.targetTenantId !== req.tenantId) {
        return res.status(403).json({ message: "Forbidden: cross-tenant access denied" });
      }
      return res.status(200).json({ tenantId: req.tenantId });
    },
  );

  return testApp;
}

async function createSeededMember(params: {
  email: string;
  tenantName: string;
  tenantSlug: string;
  roleCode: RoleCode;
  accountType?: "business_user" | "platform_admin";
  userStatus?: "active" | "suspended";
  membershipStatus?: "active" | "suspended";
  existingTenantId?: string;
}) {
  const passwordHash = await bcrypt.hash("StrongPassword123!", 4);

  const [roleRow] = await db
    .select({ id: roles.id, code: roles.code })
    .from(roles)
    .where(eq(roles.code, params.roleCode))
    .limit(1);

  if (!roleRow) {
    throw new Error(`Missing seeded role: ${params.roleCode}`);
  }

  let tenantId = params.existingTenantId;
  if (!tenantId) {
    const [createdTenant] = await db
      .insert(tenant)
      .values({ name: params.tenantName, slug: params.tenantSlug })
      .returning({ id: tenant.id });
    if (!createdTenant) throw new Error("Failed to create test tenant");
    tenantId = createdTenant.id;
  }

  const [createdUser] = await db
    .insert(users)
    .values({
      name: params.email.split("@")[0] ?? "Test User",
      email: params.email,
      passwordHash,
      accountType: params.accountType ?? "business_user",
      status: params.userStatus ?? "active",
    })
    .returning({ id: users.id, email: users.email });

  if (!createdUser) throw new Error("Failed to create test user");

  await db.insert(tenantMemberships).values({
    userId: createdUser.id,
    tenantId,
    roleId: roleRow.id,
    status: params.membershipStatus ?? "active",
  });

  const token = jwt.sign(
    {
      userId: createdUser.id,
      email: createdUser.email,
      tenantId,
      role: roleRow.code,
    },
    config.jwt_secret,
    { expiresIn: "15m" },
  );

  return {
    userId: createdUser.id,
    tenantId,
    roleId: roleRow.id,
    token,
  };
}

describe("Phase 0.8 — RBAC Seed, Auth Role Resolution & Permission Enforcement", () => {
  const rbacTestApp = createRbacTestApp();

  beforeAll(async () => {
    await seedRbac();
  });

  beforeEach(async () => {
    // Reset tenant/user tables between tests while preserving seeded RBAC tables
    await sql`TRUNCATE TABLE tenants, users RESTART IDENTITY CASCADE`;
  });

  afterAll(async () => {
    await sql.end();
  });

  it("seeds roles, permissions, and mappings idempotently across repeated runs", async () => {
    const firstRun = await seedRbac();
    const secondRun = await seedRbac();

    expect(firstRun).toEqual({
      rolesCount: 3,
      permissionsCount: 21,
      rolePermissionsCount: 50,
    });
    expect(secondRun).toEqual(firstRun);

    const dbRoles = await db.select({ code: roles.code }).from(roles);
    const dbPermissions = await db
      .select({ code: permissions.code })
      .from(permissions);
    const dbRolePermissions = await db
      .select({ roleId: rolePermissions.roleId })
      .from(rolePermissions);

    expect(dbRoles).toHaveLength(3);
    expect(dbPermissions).toHaveLength(21);
    expect(dbRolePermissions).toHaveLength(50);
  });

  it("assigns the seeded owner role_id when registering a new business workspace", async () => {
    const response = await request(app).post("/api/v1/auth/register").send({
      name: "Aarav Mehta",
      email: "aarav@fashionhub.in",
      password: "StrongPassword123!",
      businessName: "FashionHub",
    });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.membership).toMatchObject({
      role: ROLE_CODES.OWNER,
      status: "active",
    });

    const userId = response.body.data.user?.id as string;
    expect(userId).toBeTruthy();

    const [membershipRow] = await db
      .select({
        roleId: tenantMemberships.roleId,
        roleCode: roles.code,
      })
      .from(tenantMemberships)
      .innerJoin(roles, eq(tenantMemberships.roleId, roles.id))
      .where(eq(tenantMemberships.userId, userId))
      .limit(1);

    expect(membershipRow).toBeDefined();
    expect(membershipRow?.roleCode).toBe(ROLE_CODES.OWNER);
    expect(membershipRow?.roleId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it("resolves role from roles via role_id during login and GET /api/v1/auth/me", async () => {
    const registerRes = await request(app).post("/api/v1/auth/register").send({
      name: "Priya Sharma",
      email: "priya@craftstore.in",
      password: "StrongPassword123!",
      businessName: "CraftStore",
    });
    expect(registerRes.status).toBe(201);

    // Mark user email verified so login succeeds
    await db
      .update(users)
      .set({ status: "active", emailVerifiedAt: new Date() })
      .where(eq(users.id, registerRes.body.data.user.id));

    const loginRes = await request(app).post("/api/v1/auth/login").send({
      email: "priya@craftstore.in",
      password: "StrongPassword123!",
    });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.token).toBeTruthy();
    expect(loginRes.body.data.membership.role).toBe(ROLE_CODES.OWNER);

    const meRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${loginRes.body.data.token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.data.membership.role).toBe(ROLE_CODES.OWNER);
    expect(meRes.body.data.tenant.id).toBe(registerRes.body.data.tenant.id);
  });

  it("allows permitted actions and denies forbidden actions for owner, manager, and employee", async () => {
    const owner = await createSeededMember({
      email: "owner@acme.in",
      tenantName: "Acme Store",
      tenantSlug: "acme-store",
      roleCode: ROLE_CODES.OWNER,
    });
    const manager = await createSeededMember({
      email: "manager@acme.in",
      tenantName: "Acme Store",
      tenantSlug: "acme-store",
      roleCode: ROLE_CODES.MANAGER,
      existingTenantId: owner.tenantId,
    });
    const employee = await createSeededMember({
      email: "employee@acme.in",
      tenantName: "Acme Store",
      tenantSlug: "acme-store",
      roleCode: ROLE_CODES.EMPLOYEE,
      existingTenantId: owner.tenantId,
    });

    // Owner: permitted everywhere
    expect(
      (
        await request(rbacTestApp)
          .post("/rbac-test/orders")
          .set("Authorization", `Bearer ${owner.token}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(rbacTestApp)
          .patch("/rbac-test/settings")
          .set("Authorization", `Bearer ${owner.token}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(rbacTestApp)
          .post("/rbac-test/employees")
          .set("Authorization", `Bearer ${owner.token}`)
      ).status,
    ).toBe(200);

    // Manager: allowed orders.create & orders.cancel, denied settings.manage & employees.manage
    expect(
      (
        await request(rbacTestApp)
          .post("/rbac-test/orders")
          .set("Authorization", `Bearer ${manager.token}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(rbacTestApp)
          .post("/rbac-test/orders/cancel")
          .set("Authorization", `Bearer ${manager.token}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(rbacTestApp)
          .patch("/rbac-test/settings")
          .set("Authorization", `Bearer ${manager.token}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(rbacTestApp)
          .post("/rbac-test/employees")
          .set("Authorization", `Bearer ${manager.token}`)
      ).status,
    ).toBe(403);

    // Employee: allowed orders.create, denied orders.cancel, settings.manage & employees.manage
    expect(
      (
        await request(rbacTestApp)
          .post("/rbac-test/orders")
          .set("Authorization", `Bearer ${employee.token}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(rbacTestApp)
          .post("/rbac-test/orders/cancel")
          .set("Authorization", `Bearer ${employee.token}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(rbacTestApp)
          .patch("/rbac-test/settings")
          .set("Authorization", `Bearer ${employee.token}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(rbacTestApp)
          .post("/rbac-test/employees")
          .set("Authorization", `Bearer ${employee.token}`)
      ).status,
    ).toBe(403);
  });

  it("enforces live DB role changes and blocks platform_admin or suspended memberships", async () => {
    const member = await createSeededMember({
      email: "promoted@beta.in",
      tenantName: "Beta Store",
      tenantSlug: "beta-store",
      roleCode: ROLE_CODES.OWNER,
    });

    // Demote user in DB to employee while they still hold an old owner JWT
    const [employeeRole] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.code, ROLE_CODES.EMPLOYEE))
      .limit(1);

    await db
      .update(tenantMemberships)
      .set({ roleId: employeeRole!.id })
      .where(eq(tenantMemberships.userId, member.userId));

    const demotedRes = await request(rbacTestApp)
      .patch("/rbac-test/settings")
      .set("Authorization", `Bearer ${member.token}`);
    expect(demotedRes.status).toBe(403);

    // Suspended membership is denied even for allowed employee permissions
    await db
      .update(tenantMemberships)
      .set({ status: "suspended" })
      .where(
        and(
          eq(tenantMemberships.userId, member.userId),
          eq(tenantMemberships.tenantId, member.tenantId),
        ),
      );

    const suspendedRes = await request(rbacTestApp)
      .post("/rbac-test/orders")
      .set("Authorization", `Bearer ${member.token}`);
    expect(suspendedRes.status).toBe(403);

    // Platform admin accounts must be rejected from tenant RBAC routes
    const platformAdmin = await createSeededMember({
      email: "admin@orderpilot.internal",
      tenantName: "Internal",
      tenantSlug: "internal-op",
      roleCode: ROLE_CODES.OWNER,
      accountType: "platform_admin",
    });

    const adminOnTenantRoute = await request(rbacTestApp)
      .post("/rbac-test/orders")
      .set("Authorization", `Bearer ${platformAdmin.token}`);
    expect(adminOnTenantRoute.status).toBe(403);
  });

  it("denies cross-tenant access even when the user has owner permissions", async () => {
    const tenantAOwner = await createSeededMember({
      email: "owner@tenant-a.in",
      tenantName: "Tenant A",
      tenantSlug: "tenant-a",
      roleCode: ROLE_CODES.OWNER,
    });
    const tenantBOwner = await createSeededMember({
      email: "owner@tenant-b.in",
      tenantName: "Tenant B",
      tenantSlug: "tenant-b",
      roleCode: ROLE_CODES.OWNER,
    });

    // Tenant A owner can access Tenant A's resource
    const ownRes = await request(rbacTestApp)
      .get(`/rbac-test/tenants/${tenantAOwner.tenantId}/resource`)
      .set("Authorization", `Bearer ${tenantAOwner.token}`);
    expect(ownRes.status).toBe(200);
    expect(ownRes.body.tenantId).toBe(tenantAOwner.tenantId);

    // Tenant A owner cannot access Tenant B's resource
    const crossTenantRes = await request(rbacTestApp)
      .get(`/rbac-test/tenants/${tenantBOwner.tenantId}/resource`)
      .set("Authorization", `Bearer ${tenantAOwner.token}`);
    expect(crossTenantRes.status).toBe(403);

    // Forging Tenant B's tenantId in a token signed for Tenant A's user is rejected by DB membership check
    const forgedToken = jwt.sign(
      {
        userId: tenantAOwner.userId,
        email: "owner@tenant-a.in",
        tenantId: tenantBOwner.tenantId,
        role: ROLE_CODES.OWNER,
      },
      config.jwt_secret,
      { expiresIn: "15m" },
    );

    const forgedRes = await request(rbacTestApp)
      .get(`/rbac-test/tenants/${tenantBOwner.tenantId}/resource`)
      .set("Authorization", `Bearer ${forgedToken}`);
    expect(forgedRes.status).toBe(403);
  });
});
