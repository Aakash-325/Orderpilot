import type { NextFunction, Response } from "express";
import type { PermissionCode } from "../constants/rbac.js";
import { sendError } from "../utils/response.js";
import type { AuthenticatedRequest } from "./auth.middleware.js";
import { resolveTenantContext } from "./tenant.middleware.js";

/**
 * Enforces database-backed RBAC for tenant routes.
 * Uses `req.tenantContext` when `resolveTenantContext` ran earlier in the chain;
 * otherwise resolves it first so standalone usage stays safe.
 */
export function requirePermission(permissionCode: PermissionCode) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) => {
    const checkPermission = (err?: unknown) => {
      if (err) {
        return next(err);
      }

      if (
        !req.tenantContext ||
        !req.tenantContext.permissions.has(permissionCode)
      ) {
        return sendError(res, 403, "Forbidden: insufficient permissions");
      }

      return next();
    };

    if (!req.tenantContext) {
      return resolveTenantContext(req, res, checkPermission);
    }

    return checkPermission();
  };
}
