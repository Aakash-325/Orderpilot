import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { sql } from "drizzle-orm";
import type { PgTransaction } from "drizzle-orm/pg-core";
import { config } from "../config/config.js";

export interface AuthContext {
  userId: string;
  email: string;
  tenantId: string;
  role: string;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
  tenantId?: string;
}

export interface TokenPayload extends jwt.JwtPayload {
  userId: string;
  email: string;
  tenantId: string;
  role: string;
}

/**
 * Validates JWT access token from Authorization header (Bearer <token>).
 * Attaches verified user, tenant, and role context to `req.auth` and `req.tenantId`.
 * Returns consistent 401 response for missing, invalid, or expired tokens.
 */
export function authenticateToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Authentication token required",
    });
  }

  const token = authHeader.split(" ")[1];
  if (!token) {
    return res.status(401).json({
      message: "Authentication token required",
    });
  }

  try {
    const decoded = jwt.verify(token, config.jwt_secret) as TokenPayload;

    if (!decoded || !decoded.userId || !decoded.tenantId || !decoded.role) {
      return res.status(401).json({
        message: "Invalid token payload",
      });
    }

    req.auth = {
      userId: decoded.userId,
      email: decoded.email,
      tenantId: decoded.tenantId,
      role: decoded.role,
    };
    req.tenantId = decoded.tenantId;

    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return res.status(401).json({
        message: "Authentication token has expired",
      });
    }

    return res.status(401).json({
      message: "Invalid or expired token",
    });
  }
}

/**
 * Middleware to enforce specific tenant membership roles.
 */
export function requireRole(allowedRoles: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.auth || !allowedRoles.includes(req.auth.role)) {
      return res.status(403).json({
        message: "Forbidden: insufficient permissions",
      });
    }
    next();
  };
}

/**
 * Helper to set PostgreSQL transaction-level tenant context for Row-Level Security (RLS).
 * When executing queries inside a transaction, call this to set `app.current_tenant_id`.
 */
export async function setTenantContext(
  tx: PgTransaction<any, any, any>,
  tenantId: string,
) {
  await tx.execute(
    sql`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`,
  );
}
