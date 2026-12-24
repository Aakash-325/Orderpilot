import bcrypt from "bcrypt";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { PgTransaction } from "drizzle-orm/pg-core";
import { config } from "../../config/config.js";
import { ROLE_CODES, type RoleCode } from "../../constants/rbac.js";
import { db } from "../../db/index.js";
import {
  withInviteTokenTx,
  withTenantTx,
  withUserTx,
} from "../../db/rls.js";
import {
  roles,
  tenant,
  tenantInvitation,
  tenantMemberships,
  users,
} from "../../db/schema.js";
import { setTenantContext } from "../../middleware/auth.middleware.js";
import { sendInvitationEmail } from "../../services/email.service.js";
import { AppError } from "../../utils/errors.js";
import { generateOpaqueToken, hashToken } from "../../utils/token.js";
import type {
  AcceptInvitationInput,
  CreateInvitationInput,
  UpdateMemberInput,
  UpdateTenantInput,
} from "./tenants.validation.js";

const TENANT_COLUMNS = {
  id: tenant.id,
  name: tenant.name,
  slug: tenant.slug,
  status: tenant.status,
  currency: tenant.currency,
  timezone: tenant.timezone,
  settings: tenant.settings,
  createdAt: tenant.createdAt,
  updatedAt: tenant.updatedAt,
};

function isPgErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === code
  );
}

async function getRoleByCode(
  tx: PgTransaction<any, any, any>,
  roleCode: RoleCode,
) {
  const [role] = await tx
    .select({ id: roles.id, code: roles.code, name: roles.name })
    .from(roles)
    .where(eq(roles.code, roleCode))
    .limit(1);

  if (!role) {
    throw new AppError(500, `System role "${roleCode}" is not seeded`);
  }

  return role;
}

/**
 * Prevents removing, suspending, or demoting the last active owner in a tenant.
 * Uses FOR UPDATE so concurrent owner changes serialize inside the transaction.
 */
async function ensureNotLastActiveOwner(
  tx: PgTransaction<any, any, any>,
  tenantId: string,
) {
  const activeOwners = await tx
    .select({ id: tenantMemberships.id })
    .from(tenantMemberships)
    .innerJoin(roles, eq(tenantMemberships.roleId, roles.id))
    .where(
      and(
        eq(tenantMemberships.tenantId, tenantId),
        eq(tenantMemberships.status, "active"),
        eq(roles.code, ROLE_CODES.OWNER),
      ),
    )
    .for("update");

  if (activeOwners.length <= 1) {
    throw new AppError(409, "Cannot remove or demote the last active owner");
  }
}

export async function getTenantById(tenantId: string) {
  const [result] = await db
    .select(TENANT_COLUMNS)
    .from(tenant)
    .where(eq(tenant.id, tenantId))
    .limit(1);

  if (!result) {
    throw new AppError(404, "Tenant not found");
  }

  return result;
}

export async function updateTenantById(
  tenantId: string,
  input: UpdateTenantInput,
) {
  const updates: Partial<typeof tenant.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.name !== undefined) updates.name = input.name;
  if (input.currency !== undefined) updates.currency = input.currency;
  if (input.timezone !== undefined) updates.timezone = input.timezone;
  if (input.settings !== undefined) updates.settings = input.settings;

  const [updated] = await withTenantTx(tenantId, (tx) =>
    tx
      .update(tenant)
      .set(updates)
      .where(eq(tenant.id, tenantId))
      .returning(TENANT_COLUMNS),
  );

  if (!updated) {
    throw new AppError(404, "Tenant not found");
  }

  return updated;
}

export async function listMembers(tenantId: string) {
  return withTenantTx(tenantId, (tx) =>
    tx
      .select({
        id: tenantMemberships.id,
        userId: users.id,
        name: users.name,
        email: users.email,
        roleCode: roles.code,
        roleName: roles.name,
        status: tenantMemberships.status,
        createdAt: tenantMemberships.createdAt,
        updatedAt: tenantMemberships.updatedAt,
      })
      .from(tenantMemberships)
      .innerJoin(users, eq(tenantMemberships.userId, users.id))
      .innerJoin(roles, eq(tenantMemberships.roleId, roles.id))
      .where(eq(tenantMemberships.tenantId, tenantId))
      .orderBy(tenantMemberships.createdAt),
  );
}

export async function updateMember(params: {
  tenantId: string;
  actorUserId: string;
  actorRole: RoleCode;
  memberId: string;
  input: UpdateMemberInput;
}) {
  const { tenantId, actorUserId, actorRole, memberId, input } = params;

  if (actorRole !== ROLE_CODES.OWNER && input.role === ROLE_CODES.OWNER) {
    throw new AppError(403, "Only owners can assign the owner role");
  }

  return withTenantTx(tenantId, async (tx) => {
    const [target] = await tx
      .select({
        id: tenantMemberships.id,
        userId: tenantMemberships.userId,
        roleId: tenantMemberships.roleId,
        roleCode: roles.code,
        status: tenantMemberships.status,
      })
      .from(tenantMemberships)
      .innerJoin(roles, eq(tenantMemberships.roleId, roles.id))
      .where(
        and(
          eq(tenantMemberships.id, memberId),
          eq(tenantMemberships.tenantId, tenantId),
        ),
      )
      .limit(1);

    if (!target) {
      throw new AppError(404, "Team member not found");
    }

    if (actorRole !== ROLE_CODES.OWNER && target.roleCode === ROLE_CODES.OWNER) {
      throw new AppError(403, "Only owners can modify an owner");
    }

    if (target.userId === actorUserId && input.status === "suspended") {
      throw new AppError(400, "You cannot suspend your own membership");
    }

    const demotingOwner =
      target.roleCode === ROLE_CODES.OWNER &&
      target.status === "active" &&
      input.role !== undefined &&
      input.role !== ROLE_CODES.OWNER;
    const suspendingOwner =
      target.roleCode === ROLE_CODES.OWNER &&
      target.status === "active" &&
      input.status === "suspended";

    if (demotingOwner || suspendingOwner) {
      await ensureNotLastActiveOwner(tx, tenantId);
    }

    const updates: Partial<typeof tenantMemberships.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (input.role !== undefined) {
      const nextRole = await getRoleByCode(tx, input.role);
      updates.roleId = nextRole.id;
    }

    if (input.status !== undefined) {
      updates.status = input.status;
    }

    const [updated] = await tx
      .update(tenantMemberships)
      .set(updates)
      .where(
        and(
          eq(tenantMemberships.id, memberId),
          eq(tenantMemberships.tenantId, tenantId),
        ),
      )
      .returning({
        id: tenantMemberships.id,
        userId: tenantMemberships.userId,
        roleId: tenantMemberships.roleId,
        status: tenantMemberships.status,
        updatedAt: tenantMemberships.updatedAt,
      });

    const [roleRow] = await tx
      .select({ code: roles.code, name: roles.name })
      .from(roles)
      .where(eq(roles.id, updated!.roleId))
      .limit(1);

    return {
      id: updated!.id,
      userId: updated!.userId,
      roleCode: roleRow!.code,
      roleName: roleRow!.name,
      status: updated!.status,
      updatedAt: updated!.updatedAt,
    };
  });
}

export async function removeMember(params: {
  tenantId: string;
  actorUserId: string;
  actorRole: RoleCode;
  memberId: string;
}) {
  const { tenantId, actorUserId, actorRole, memberId } = params;

  await withTenantTx(tenantId, async (tx) => {
    const [target] = await tx
      .select({
        id: tenantMemberships.id,
        userId: tenantMemberships.userId,
        roleCode: roles.code,
        status: tenantMemberships.status,
      })
      .from(tenantMemberships)
      .innerJoin(roles, eq(tenantMemberships.roleId, roles.id))
      .where(
        and(
          eq(tenantMemberships.id, memberId),
          eq(tenantMemberships.tenantId, tenantId),
        ),
      )
      .limit(1);

    if (!target) {
      throw new AppError(404, "Team member not found");
    }

    if (actorRole !== ROLE_CODES.OWNER && target.roleCode === ROLE_CODES.OWNER) {
      throw new AppError(403, "Only owners can remove an owner");
    }

    if (target.userId === actorUserId) {
      throw new AppError(400, "You cannot remove yourself from the workspace");
    }

    if (target.roleCode === ROLE_CODES.OWNER && target.status === "active") {
      await ensureNotLastActiveOwner(tx, tenantId);
    }

    await tx
      .delete(tenantMemberships)
      .where(
        and(
          eq(tenantMemberships.id, memberId),
          eq(tenantMemberships.tenantId, tenantId),
        ),
      );
  });
}

export async function listInvitations(tenantId: string) {
  return withTenantTx(tenantId, (tx) =>
    tx
      .select({
        id: tenantInvitation.id,
        email: tenantInvitation.email,
        roleCode: roles.code,
        roleName: roles.name,
        invitedBy: tenantInvitation.invitedBy,
        expiresAt: tenantInvitation.expiresAt,
        acceptedAt: tenantInvitation.acceptedAt,
        revokedAt: tenantInvitation.revokedAt,
        createdAt: tenantInvitation.createdAt,
      })
      .from(tenantInvitation)
      .innerJoin(roles, eq(tenantInvitation.roleId, roles.id))
      .where(eq(tenantInvitation.tenantId, tenantId))
      .orderBy(desc(tenantInvitation.createdAt)),
  );
}

export async function createInvitation(params: {
  tenantId: string;
  actorUserId: string;
  actorRole: RoleCode;
  input: CreateInvitationInput;
}) {
  const { tenantId, actorUserId, actorRole, input } = params;
  const email = input.email.trim().toLowerCase();

  if (actorRole !== ROLE_CODES.OWNER && input.role === ROLE_CODES.OWNER) {
    throw new AppError(403, "Only owners can invite another owner");
  }

  // Respect the one-user-one-business rule across tenants (RLS-safe via withUserTx)
  const [existingUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existingUser) {
    const existingMembership = await withUserTx(existingUser.id, async (tx) => {
      const [row] = await tx
        .select({ tenantId: tenantMemberships.tenantId })
        .from(tenantMemberships)
        .where(eq(tenantMemberships.userId, existingUser.id))
        .limit(1);
      return row;
    });

    if (existingMembership?.tenantId === tenantId) {
      throw new AppError(409, "This user is already a member of your workspace");
    }

    throw new AppError(
      409,
      "An account with this email already belongs to another workspace",
    );
  }

  const [inviter] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, actorUserId))
    .limit(1);

  const [business] = await db
    .select({ name: tenant.name })
    .from(tenant)
    .where(eq(tenant.id, tenantId))
    .limit(1);

  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + config.tenant_invitation_ttl_hours * 60 * 60 * 1000,
  );
  const { rawToken, tokenHash } = generateOpaqueToken();

  let created: {
    id: string;
    email: string;
    roleCode: string;
    roleName: string;
    expiresAt: Date;
    createdAt: Date;
  };

  try {
    created = await withTenantTx(tenantId, async (tx) => {
      const role = await getRoleByCode(tx, input.role);

      const [pendingInvite] = await tx
        .select({
          id: tenantInvitation.id,
          expiresAt: tenantInvitation.expiresAt,
        })
        .from(tenantInvitation)
        .where(
          and(
            eq(tenantInvitation.tenantId, tenantId),
            eq(tenantInvitation.email, email),
            isNull(tenantInvitation.acceptedAt),
            isNull(tenantInvitation.revokedAt),
          ),
        )
        .limit(1);

      if (pendingInvite) {
        if (pendingInvite.expiresAt > now) {
          throw new AppError(
            409,
            "A pending invitation already exists for this email",
          );
        }

        // Free up the partial unique index when the previous invite has expired
        await tx
          .update(tenantInvitation)
          .set({ revokedAt: now })
          .where(eq(tenantInvitation.id, pendingInvite.id));
      }

      const [inserted] = await tx
        .insert(tenantInvitation)
        .values({
          tenantId,
          email,
          roleId: role.id,
          tokenHash,
          invitedBy: actorUserId,
          expiresAt,
        })
        .returning({
          id: tenantInvitation.id,
          email: tenantInvitation.email,
          expiresAt: tenantInvitation.expiresAt,
          createdAt: tenantInvitation.createdAt,
        });

      return {
        ...inserted!,
        roleCode: role.code,
        roleName: role.name,
      };
    });
  } catch (error) {
    if (isPgErrorCode(error, "23505")) {
      throw new AppError(
        409,
        "A pending invitation already exists for this email",
      );
    }
    throw error;
  }

  // Send email outside the DB transaction so SMTP latency never holds locks
  await sendInvitationEmail({
    to: created.email,
    businessName: business?.name ?? "OrderPilot Workspace",
    inviterName: inviter?.name ?? "A workspace admin",
    roleName: created.roleName,
    rawToken,
  });

  return created;
}

export async function revokeInvitation(tenantId: string, invitationId: string) {
  const now = new Date();

  const [revoked] = await withTenantTx(tenantId, (tx) =>
    tx
      .update(tenantInvitation)
      .set({ revokedAt: now })
      .where(
        and(
          eq(tenantInvitation.id, invitationId),
          eq(tenantInvitation.tenantId, tenantId),
          isNull(tenantInvitation.acceptedAt),
          isNull(tenantInvitation.revokedAt),
        ),
      )
      .returning({
        id: tenantInvitation.id,
        email: tenantInvitation.email,
        revokedAt: tenantInvitation.revokedAt,
      }),
  );

  if (!revoked) {
    throw new AppError(404, "Pending invitation not found");
  }

  return revoked;
}

export async function acceptInvitation(input: AcceptInvitationInput) {
  const tokenHash = hashToken(input.token);
  const now = new Date();

  // Pre-tenant lookup scoped by app.invite_token_hash RLS policy
  const candidate = await withInviteTokenTx(tokenHash, async (tx) => {
    const [row] = await tx
      .select({
        id: tenantInvitation.id,
        tenantId: tenantInvitation.tenantId,
        email: tenantInvitation.email,
        roleId: tenantInvitation.roleId,
        roleCode: roles.code,
        tenantName: tenant.name,
        tenantSlug: tenant.slug,
        tenantStatus: tenant.status,
        expiresAt: tenantInvitation.expiresAt,
        acceptedAt: tenantInvitation.acceptedAt,
        revokedAt: tenantInvitation.revokedAt,
      })
      .from(tenantInvitation)
      .innerJoin(tenant, eq(tenantInvitation.tenantId, tenant.id))
      .innerJoin(roles, eq(tenantInvitation.roleId, roles.id))
      .where(eq(tenantInvitation.tokenHash, tokenHash))
      .limit(1);

    return row;
  });

  if (
    !candidate ||
    candidate.acceptedAt ||
    candidate.revokedAt ||
    candidate.expiresAt <= now
  ) {
    throw new AppError(400, "Invalid or expired invitation token");
  }

  if (candidate.tenantStatus !== "active") {
    throw new AppError(403, "Business workspace has been suspended");
  }

  const [existingUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, candidate.email))
    .limit(1);

  if (existingUser) {
    throw new AppError(409, "An account with this email already exists");
  }

  // Hash outside the DB transaction so slow bcrypt work never holds locks
  const passwordHash = await bcrypt.hash(input.password, 12);
  const claimTime = new Date();

  try {
    return await db.transaction(async (tx) => {
      await setTenantContext(tx, candidate.tenantId);

      // Atomically claim the invitation to prevent double acceptance
      const [claimed] = await tx
        .update(tenantInvitation)
        .set({ acceptedAt: claimTime })
        .where(
          and(
            eq(tenantInvitation.id, candidate.id),
            eq(tenantInvitation.tenantId, candidate.tenantId),
            isNull(tenantInvitation.acceptedAt),
            isNull(tenantInvitation.revokedAt),
            gt(tenantInvitation.expiresAt, claimTime),
          ),
        )
        .returning({ id: tenantInvitation.id });

      if (!claimed) {
        throw new AppError(400, "Invalid or expired invitation token");
      }

      const [newUser] = await tx
        .insert(users)
        .values({
          name: input.name,
          email: candidate.email,
          passwordHash,
          accountType: "business_user",
          status: "active",
          emailVerifiedAt: claimTime,
        })
        .returning({
          id: users.id,
          name: users.name,
          email: users.email,
          accountType: users.accountType,
          status: users.status,
          emailVerifiedAt: users.emailVerifiedAt,
        });

      const [newMembership] = await tx
        .insert(tenantMemberships)
        .values({
          userId: newUser!.id,
          tenantId: candidate.tenantId,
          roleId: candidate.roleId,
          status: "active",
        })
        .returning({
          id: tenantMemberships.id,
          status: tenantMemberships.status,
        });

      return {
        user: newUser!,
        tenant: {
          id: candidate.tenantId,
          name: candidate.tenantName,
          slug: candidate.tenantSlug,
        },
        membership: {
          id: newMembership!.id,
          role: candidate.roleCode,
          status: newMembership!.status,
        },
      };
    });
  } catch (error) {
    if (isPgErrorCode(error, "23505")) {
      throw new AppError(409, "An account with this email already exists");
    }
    throw error;
  }
}
