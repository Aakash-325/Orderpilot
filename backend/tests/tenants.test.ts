import bcrypt from "bcrypt";
import { eq, sql as drizzleSql } from "drizzle-orm";
import jwt from "jsonwebtoken";
import request from "supertest";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { app } from "../src/app.js";
import { config } from "../src/config/config.js";
import { ROLE_CODES, type RoleCode } from "../src/constants/rbac.js";
import { db, sql } from "../src/db/index.js";
import { assumeAppRole } from "../src/db/rls.js";
import {
  roles,
  tenant,
  tenantInvitation,
  tenantMemberships,
  users,
} from "../src/db/schema.js";
import { seedRbac } from "../src/db/seed/rbac.seed.js";
import {
  setInviteTokenHash,
  setTenantContext,
} from "../src/middleware/auth.middleware.js";
import * as emailService from "../src/services/email.service.js";
import { hashToken } from "../src/utils/token.js";
import { resetTenantAndUserData } from "./setup.js";

async function seedWorkspaceMember(params: {
  email: string;
  name?: string;
  password?: string;
  tenantName?: string;
  tenantSlug?: string;
  roleCode: RoleCode;
  existingTenantId?: string;
  tenantStatus?: "active" | "suspended";
}) {
  const password = params.password ?? "StrongPassword123!";
  const passwordHash = await bcrypt.hash(password, 4);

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
      .values({
        name: params.tenantName ?? "Test Store",
        slug: params.tenantSlug ?? `test-store-${Date.now()}`,
        status: params.tenantStatus ?? "active",
      })
      .returning({ id: tenant.id });
    tenantId = createdTenant!.id;
  }

  const [createdUser] = await db
    .insert(users)
    .values({
      name: params.name ?? params.email.split("@")[0] ?? "User",
      email: params.email,
      passwordHash,
      accountType: "business_user",
      status: "active",
      emailVerifiedAt: new Date(),
    })
    .returning({ id: users.id, email: users.email });

  const [membership] = await db
    .insert(tenantMemberships)
    .values({
      userId: createdUser!.id,
      tenantId,
      roleId: roleRow.id,
      status: "active",
    })
    .returning({ id: tenantMemberships.id });

  const token = jwt.sign(
    {
      userId: createdUser!.id,
      email: createdUser!.email,
      tenantId,
      role: roleRow.code,
    },
    config.jwt_secret,
    { expiresIn: "15m" },
  );

  return {
    userId: createdUser!.id,
    membershipId: membership!.id,
    tenantId,
    roleId: roleRow.id,
    email: createdUser!.email,
    password,
    token,
  };
}

describe("Phase 2.4 — Tenant Profile, Invitations, Members & RLS", () => {
  beforeAll(async () => {
    await seedRbac();
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await resetTenantAndUserData();
  });

  afterAll(async () => {
    await sql.end();
  });

  it("allows all active members to read tenant profile and only owner to update it", async () => {
    const owner = await seedWorkspaceMember({
      email: "owner@alpha.in",
      tenantName: "Alpha Store",
      tenantSlug: "alpha-store",
      roleCode: ROLE_CODES.OWNER,
    });
    const manager = await seedWorkspaceMember({
      email: "manager@alpha.in",
      existingTenantId: owner.tenantId,
      roleCode: ROLE_CODES.MANAGER,
    });
    const employee = await seedWorkspaceMember({
      email: "emp@alpha.in",
      existingTenantId: owner.tenantId,
      roleCode: ROLE_CODES.EMPLOYEE,
    });

    for (const member of [owner, manager, employee]) {
      const res = await request(app)
        .get("/api/v1/tenant")
        .set("Authorization", `Bearer ${member.token}`);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        id: owner.tenantId,
        name: "Alpha Store",
        currency: "INR",
        timezone: "Asia/Kolkata",
      });
    }

    expect(
      (
        await request(app)
          .patch("/api/v1/tenant")
          .set("Authorization", `Bearer ${manager.token}`)
          .send({ name: "Nope" })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch("/api/v1/tenant")
          .set("Authorization", `Bearer ${employee.token}`)
          .send({ name: "Nope" })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch("/api/v1/tenant")
          .set("Authorization", `Bearer ${owner.token}`)
          .send({})
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .patch("/api/v1/tenant")
          .set("Authorization", `Bearer ${owner.token}`)
          .send({ currency: "invalid", timezone: "Not/A_Zone" })
      ).status,
    ).toBe(400);

    const updated = await request(app)
      .patch("/api/v1/tenant")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({
        name: "Alpha Commerce",
        currency: "USD",
        timezone: "America/New_York",
        settings: { invoicePrefix: "ALP" },
      });

    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      name: "Alpha Commerce",
      currency: "USD",
      timezone: "America/New_York",
      settings: { invoicePrefix: "ALP" },
    });
  });

  it("handles invitations, role-escalation guards, duplicates, revocation, and expiry", async () => {
    const sentTokens: string[] = [];
    vi.spyOn(emailService, "sendInvitationEmail").mockImplementation(
      async (params) => {
        sentTokens.push(params.rawToken);
      },
    );

    const owner = await seedWorkspaceMember({
      email: "owner@beta.in",
      tenantName: "Beta Store",
      tenantSlug: "beta-store",
      roleCode: ROLE_CODES.OWNER,
    });
    const manager = await seedWorkspaceMember({
      email: "manager@beta.in",
      existingTenantId: owner.tenantId,
      roleCode: ROLE_CODES.MANAGER,
    });
    const employee = await seedWorkspaceMember({
      email: "employee@beta.in",
      existingTenantId: owner.tenantId,
      roleCode: ROLE_CODES.EMPLOYEE,
    });

    // Employee denied
    expect(
      (
        await request(app)
          .get("/api/v1/tenant/invitations")
          .set("Authorization", `Bearer ${employee.token}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post("/api/v1/tenant/invitations")
          .set("Authorization", `Bearer ${employee.token}`)
          .send({ email: "x@beta.in", role: "employee" })
      ).status,
    ).toBe(403);

    // Manager cannot invite owner
    expect(
      (
        await request(app)
          .post("/api/v1/tenant/invitations")
          .set("Authorization", `Bearer ${manager.token}`)
          .send({ email: "coowner@beta.in", role: "owner" })
      ).status,
    ).toBe(403);

    // Manager can invite employee; rawToken and tokenHash never leak
    const managerInvite = await request(app)
      .post("/api/v1/tenant/invitations")
      .set("Authorization", `Bearer ${manager.token}`)
      .send({ email: "newemp@beta.in", role: "employee" });
    expect(managerInvite.status).toBe(201);
    expect(managerInvite.body.data.invitation.tokenHash).toBeUndefined();
    expect(managerInvite.body.data.invitation.rawToken).toBeUndefined();
    const empRawToken = sentTokens[0]!;

    // Duplicate pending invite blocked
    expect(
      (
        await request(app)
          .post("/api/v1/tenant/invitations")
          .set("Authorization", `Bearer ${owner.token}`)
          .send({ email: "newemp@beta.in", role: "employee" })
      ).status,
    ).toBe(409);

    // Existing user already in workspace blocked
    expect(
      (
        await request(app)
          .post("/api/v1/tenant/invitations")
          .set("Authorization", `Bearer ${owner.token}`)
          .send({ email: employee.email, role: "employee" })
      ).status,
    ).toBe(409);

    // Revoking prevents acceptance
    const revokeRes = await request(app)
      .delete(
        `/api/v1/tenant/invitations/${managerInvite.body.data.invitation.id}`,
      )
      .set("Authorization", `Bearer ${owner.token}`);
    expect(revokeRes.status).toBe(200);

    const revokedAccept = await request(app)
      .post("/api/v1/tenant/invitations/accept")
      .send({
        token: empRawToken,
        name: "New Employee",
        password: "StrongPassword123!",
      });
    expect(revokedAccept.status).toBe(400);

    // Owner invites manager and accepts -> assigns exact role_id, single-use
    const inviteRes = await request(app)
      .post("/api/v1/tenant/invitations")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ email: "newmgr@beta.in", role: "manager" });
    expect(inviteRes.status).toBe(201);
    const mgrRawToken = sentTokens[1]!;

    const acceptRes = await request(app)
      .post("/api/v1/tenant/invitations/accept")
      .send({
        token: mgrRawToken,
        name: "New Manager",
        password: "StrongPassword123!",
      });
    expect(acceptRes.status).toBe(201);
    expect(acceptRes.body.data.membership.role).toBe(ROLE_CODES.MANAGER);
    expect(acceptRes.body.data.user.emailVerifiedAt).toBeTruthy();

    // Reuse fails
    expect(
      (
        await request(app)
          .post("/api/v1/tenant/invitations/accept")
          .send({
            token: mgrRawToken,
            name: "Again",
            password: "StrongPassword123!",
          })
      ).status,
    ).toBe(400);

    // Expired invite fails
    const expInvite = await request(app)
      .post("/api/v1/tenant/invitations")
      .set("Authorization", `Bearer ${owner.token}`)
      .send({ email: "expired@beta.in", role: "employee" });
    const expRawToken = sentTokens[2]!;
    await db
      .update(tenantInvitation)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(tenantInvitation.id, expInvite.body.data.invitation.id));

    expect(
      (
        await request(app)
          .post("/api/v1/tenant/invitations/accept")
          .send({
            token: expRawToken,
            name: "Late User",
            password: "StrongPassword123!",
          })
      ).status,
    ).toBe(400);
  });

  it("blocks cross-workspace invite, suspended tenant accept, and enforces one-user-one-business", async () => {
    const sentTokens: string[] = [];
    vi.spyOn(emailService, "sendInvitationEmail").mockImplementation(
      async (params) => {
        sentTokens.push(params.rawToken);
      },
    );

    const ownerA = await seedWorkspaceMember({
      email: "owner@t1.in",
      tenantName: "Tenant One",
      tenantSlug: "tenant-one",
      roleCode: ROLE_CODES.OWNER,
    });
    const ownerB = await seedWorkspaceMember({
      email: "owner@t2.in",
      tenantName: "Tenant Two",
      tenantSlug: "tenant-two",
      roleCode: ROLE_CODES.OWNER,
    });

    // Cannot invite someone belonging to another tenant
    expect(
      (
        await request(app)
          .post("/api/v1/tenant/invitations")
          .set("Authorization", `Bearer ${ownerA.token}`)
          .send({ email: ownerB.email, role: "employee" })
      ).status,
    ).toBe(409);

    // Suspended tenant blocks accepting a pending invite
    await request(app)
      .post("/api/v1/tenant/invitations")
      .set("Authorization", `Bearer ${ownerA.token}`)
      .send({ email: "suspended-join@t1.in", role: "employee" });

    await db
      .update(tenant)
      .set({ status: "suspended" })
      .where(eq(tenant.id, ownerA.tenantId));

    const acceptOnSuspended = await request(app)
      .post("/api/v1/tenant/invitations/accept")
      .send({
        token: sentTokens[0]!,
        name: "Joiner",
        password: "StrongPassword123!",
      });
    expect(acceptOnSuspended.status).toBe(403);
  });

  it("enforces member management permissions, self-action guard, and last-owner protection", async () => {
    const owner1 = await seedWorkspaceMember({
      email: "owner1@gamma.in",
      tenantName: "Gamma Store",
      tenantSlug: "gamma-store",
      roleCode: ROLE_CODES.OWNER,
    });
    const manager = await seedWorkspaceMember({
      email: "mgr@gamma.in",
      existingTenantId: owner1.tenantId,
      roleCode: ROLE_CODES.MANAGER,
    });
    const employee = await seedWorkspaceMember({
      email: "emp@gamma.in",
      existingTenantId: owner1.tenantId,
      roleCode: ROLE_CODES.EMPLOYEE,
    });

    // Invalid UUID -> 400
    expect(
      (
        await request(app)
          .patch("/api/v1/tenant/members/not-a-uuid")
          .set("Authorization", `Bearer ${owner1.token}`)
          .send({ role: "manager" })
      ).status,
    ).toBe(400);

    // Manager cannot promote to owner or modify/remove owner
    expect(
      (
        await request(app)
          .patch(`/api/v1/tenant/members/${employee.membershipId}`)
          .set("Authorization", `Bearer ${manager.token}`)
          .send({ role: "owner" })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/tenant/members/${owner1.membershipId}`)
          .set("Authorization", `Bearer ${manager.token}`)
          .send({ role: "employee" })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/v1/tenant/members/${owner1.membershipId}`)
          .set("Authorization", `Bearer ${manager.token}`)
      ).status,
    ).toBe(403);

    // Self-suspend and self-remove blocked
    expect(
      (
        await request(app)
          .patch(`/api/v1/tenant/members/${owner1.membershipId}`)
          .set("Authorization", `Bearer ${owner1.token}`)
          .send({ status: "suspended" })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .delete(`/api/v1/tenant/members/${owner1.membershipId}`)
          .set("Authorization", `Bearer ${owner1.token}`)
      ).status,
    ).toBe(400);

    // Last active owner cannot be demoted
    expect(
      (
        await request(app)
          .patch(`/api/v1/tenant/members/${owner1.membershipId}`)
          .set("Authorization", `Bearer ${owner1.token}`)
          .send({ role: "manager" })
      ).status,
    ).toBe(409);

    // Promote manager to owner -> now demoting owner1 succeeds, then demoting owner2 fails
    expect(
      (
        await request(app)
          .patch(`/api/v1/tenant/members/${manager.membershipId}`)
          .set("Authorization", `Bearer ${owner1.token}`)
          .send({ role: "owner" })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/v1/tenant/members/${owner1.membershipId}`)
          .set("Authorization", `Bearer ${owner1.token}`)
          .send({ role: "manager" })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/v1/tenant/members/${manager.membershipId}`)
          .set("Authorization", `Bearer ${manager.token}`)
          .send({ role: "employee" })
      ).status,
    ).toBe(409);

    // Remove employee deletes membership only, keeps user row
    expect(
      (
        await request(app)
          .delete(`/api/v1/tenant/members/${employee.membershipId}`)
          .set("Authorization", `Bearer ${manager.token}`)
      ).status,
    ).toBe(200);

    const [stillExists] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, employee.userId))
      .limit(1);
    expect(stillExists).toBeTruthy();
  });

  it("isolates tenant_invitations and members across tenants via API and PostgreSQL RLS", async () => {
    vi.spyOn(emailService, "sendInvitationEmail").mockResolvedValue(undefined);

    const ownerA = await seedWorkspaceMember({
      email: "a@rls.in",
      tenantName: "RLS Store A",
      tenantSlug: "rls-store-a",
      roleCode: ROLE_CODES.OWNER,
    });
    const ownerB = await seedWorkspaceMember({
      email: "b@rls.in",
      tenantName: "RLS Store B",
      tenantSlug: "rls-store-b",
      roleCode: ROLE_CODES.OWNER,
    });

    const inviteB = await request(app)
      .post("/api/v1/tenant/invitations")
      .set("Authorization", `Bearer ${ownerB.token}`)
      .send({ email: "invite-b@rls.in", role: "employee" });
    const inviteBId = inviteB.body.data.invitation.id as string;

    const [inviteBRow] = await db
      .select({ tokenHash: tenantInvitation.tokenHash })
      .from(tenantInvitation)
      .where(eq(tenantInvitation.id, inviteBId))
      .limit(1);

    // API cross-tenant access denied (404 because scoped by tenantId)
    expect(
      (
        await request(app)
          .patch(`/api/v1/tenant/members/${ownerB.membershipId}`)
          .set("Authorization", `Bearer ${ownerA.token}`)
          .send({ role: "employee" })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .delete(`/api/v1/tenant/invitations/${inviteBId}`)
          .set("Authorization", `Bearer ${ownerA.token}`)
      ).status,
    ).toBe(404);

    // RLS: unset context returns 0 rows
    const unsetRows = await db.transaction(async (tx) => {
      await assumeAppRole(tx);
      return tx.select({ id: tenantInvitation.id }).from(tenantInvitation);
    });
    expect(unsetRows).toHaveLength(0);

    // RLS: tenant A context cannot see tenant B's invitation
    const crossTenantRows = await db.transaction(async (tx) => {
      await assumeAppRole(tx);
      await setTenantContext(tx, ownerA.tenantId);
      return tx.select({ id: tenantInvitation.id }).from(tenantInvitation);
    });
    expect(crossTenantRows).toHaveLength(0);

    // RLS: app.invite_token_hash allows SELECT only
    const tokenLookup = await db.transaction(async (tx) => {
      await assumeAppRole(tx);
      await setInviteTokenHash(tx, inviteBRow!.tokenHash);
      return tx.select({ id: tenantInvitation.id }).from(tenantInvitation);
    });
    expect(tokenLookup).toHaveLength(1);
    expect(tokenLookup[0]!.id).toBe(inviteBId);

    const [empRole] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.code, ROLE_CODES.EMPLOYEE))
      .limit(1);

    await expect(
      db.transaction(async (tx) => {
        await assumeAppRole(tx);
        await setInviteTokenHash(tx, inviteBRow!.tokenHash);
        await tx.execute(
          drizzleSql`INSERT INTO tenant_invitations (tenant_id, email, role_id, token_hash, invited_by, expires_at) VALUES (${ownerB.tenantId}, 'evil@rls.in', ${empRole!.id}, ${hashToken("evil")}, ${ownerB.userId}, now() + interval '1 hour')`,
        );
      }),
    ).rejects.toThrow();
  });

  it("returns permissions and tenant locale in login and /me responses", async () => {
    const owner = await seedWorkspaceMember({
      email: "owner@perm.in",
      tenantName: "Perm Store",
      tenantSlug: "perm-store",
      roleCode: ROLE_CODES.OWNER,
    });
    const manager = await seedWorkspaceMember({
      email: "manager@perm.in",
      existingTenantId: owner.tenantId,
      roleCode: ROLE_CODES.MANAGER,
    });
    const employee = await seedWorkspaceMember({
      email: "employee@perm.in",
      existingTenantId: owner.tenantId,
      roleCode: ROLE_CODES.EMPLOYEE,
    });

    const loginOwner = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: owner.email, password: owner.password });
    expect(loginOwner.status).toBe(200);
    expect(loginOwner.body.data.tenant).toMatchObject({
      currency: "INR",
      timezone: "Asia/Kolkata",
    });
    expect(loginOwner.body.data.permissions).toHaveLength(21);

    const meManager = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${manager.token}`);
    expect(meManager.status).toBe(200);
    expect(meManager.body.data.permissions).toHaveLength(20);
    expect(meManager.body.data.permissions).toContain("employees.manage");

    const meEmployee = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${employee.token}`);
    expect(meEmployee.status).toBe(200);
    expect(meEmployee.body.data.permissions).toHaveLength(10);
  });
});
