import type { NextFunction, Response } from "express";
import { and, eq } from "drizzle-orm";
import type { PermissionCode, RoleCode } from "../constants/rbac.js";
import { withUserTx } from "../db/rls.js";
import {
  permissions,
  rolePermissions,
  roles,
  tenant,
  tenantMemberships,
  users,
} from "../db/schema.js";
import { sendError } from "../utils/response.js";
import type { AuthenticatedRequest } from "./auth.middleware.js";

/**
 * Resolves and verifies the authenticated user's active business workspace,
 * active membership, active tenant, role, and permission set directly from PostgreSQL.
 * Must run after `authenticateToken`.
 */
export async function resolveTenantContext(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    if (!req.auth?.userId || !req.auth.tenantId) {
      return sendError(res, 401, "Authentication token required");
    }

    const { userId, tenantId } = req.auth;

    const resolved = await withUserTx(userId, async (tx) => {
      const [membership] = await tx
        .select({
          membershipId: tenantMemberships.id,
          membershipStatus: tenantMemberships.status,
          userStatus: users.status,
          accountType: users.accountType,
          tenantId: tenant.id,
          tenantStatus: tenant.status,
          roleId: roles.id,
          roleCode: roles.code,
        })
        .from(tenantMemberships)
        .innerJoin(users, eq(tenantMemberships.userId, users.id))
        .innerJoin(tenant, eq(tenantMemberships.tenantId, tenant.id))
        .innerJoin(roles, eq(tenantMemberships.roleId, roles.id))
        .where(
          and(
            eq(tenantMemberships.userId, userId),
            eq(tenantMemberships.tenantId, tenantId),
          ),
        )
        .limit(1);

      if (
        !membership ||
        membership.accountType !== "business_user" ||
        membership.userStatus !== "active" ||
        membership.membershipStatus !== "active"
      ) {
        return { error: "Forbidden: no active business membership" as const };
      }

      if (membership.tenantStatus !== "active") {
        return {
          error:
            "Forbidden: business workspace has been suspended" as const,
        };
      }

      const assignedPermissions = await tx
        .select({ code: permissions.code })
        .from(rolePermissions)
        .innerJoin(
          permissions,
          eq(rolePermissions.permissionId, permissions.id),
        )
        .where(eq(rolePermissions.roleId, membership.roleId));

      return {
        membership,
        permissions: new Set(
          assignedPermissions.map((row) => row.code as PermissionCode),
        ),
      };
    });

    if ("error" in resolved) {
      return sendError(res, 403, resolved.error);
    }

    const { membership, permissions: permissionSet } = resolved;

    req.tenantContext = {
      userId,
      tenantId: membership.tenantId,
      membershipId: membership.membershipId,
      roleId: membership.roleId,
      roleCode: membership.roleCode as RoleCode,
      permissions: permissionSet,
    };
    req.auth = {
      ...req.auth,
      tenantId: membership.tenantId,
      role: membership.roleCode,
    };
    req.tenantId = membership.tenantId;

    return next();
  } catch (error) {
    return next(error);
  }
}
