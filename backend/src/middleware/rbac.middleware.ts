import type { NextFunction, Response } from "express";
import { and, eq } from "drizzle-orm";
import type { PermissionCode } from "../constants/rbac.js";
import { db } from "../db/index.js";
import {
  permissions,
  rolePermissions,
  roles,
  tenantMemberships,
  users,
} from "../db/schema.js";
import type { AuthenticatedRequest } from "./auth.middleware.js";

/**
 * Enforces database-backed RBAC for tenant routes.
 * Must run after `authenticateToken`.
 * Verifies active user, active tenant membership, and assigned role permission.
 */
export function requirePermission(permissionCode: PermissionCode) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      if (!req.auth?.userId || !req.auth.tenantId) {
        return res.status(401).json({
          message: "Authentication token required",
        });
      }

      const [membership] = await db
        .select({
          userStatus: users.status,
          accountType: users.accountType,
          tenantId: tenantMemberships.tenantId,
          membershipStatus: tenantMemberships.status,
          roleId: roles.id,
          roleCode: roles.code,
        })
        .from(tenantMemberships)
        .innerJoin(users, eq(tenantMemberships.userId, users.id))
        .innerJoin(roles, eq(tenantMemberships.roleId, roles.id))
        .where(
          and(
            eq(tenantMemberships.userId, req.auth.userId),
            eq(tenantMemberships.tenantId, req.auth.tenantId),
          ),
        )
        .limit(1);

      if (
        !membership ||
        membership.accountType !== "business_user" ||
        membership.userStatus !== "active" ||
        membership.membershipStatus !== "active"
      ) {
        return res.status(403).json({
          message: "Forbidden: no active business membership",
        });
      }

      const [allowed] = await db
        .select({ permissionId: rolePermissions.permissionId })
        .from(rolePermissions)
        .innerJoin(
          permissions,
          eq(rolePermissions.permissionId, permissions.id),
        )
        .where(
          and(
            eq(rolePermissions.roleId, membership.roleId),
            eq(permissions.code, permissionCode),
          ),
        )
        .limit(1);

      if (!allowed) {
        return res.status(403).json({
          message: "Forbidden: insufficient permissions",
        });
      }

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
  };
}
