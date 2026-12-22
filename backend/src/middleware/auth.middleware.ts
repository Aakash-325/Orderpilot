import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { sql } from "drizzle-orm";
import type { PgTransaction } from "drizzle-orm/pg-core";
import { config } from "../config/config.js";
import { sendError } from "../utils/response.js";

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
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!token) {
    return sendError(res, 401, "Authentication token required");
  }

  try {
    const decoded = jwt.verify(token, config.jwt_secret) as TokenPayload;

    if (!decoded?.userId || !decoded.tenantId || !decoded.role) {
      return sendError(res, 401, "Invalid token payload");
    }

    req.auth = {
      userId: decoded.userId,
      email: decoded.email,
      tenantId: decoded.tenantId,
      role: decoded.role,
    };
    req.tenantId = decoded.tenantId;

    return next();
  } catch (error) {
    const message =
      error instanceof jwt.TokenExpiredError
        ? "Authentication token has expired"
        : "Invalid or expired token";
    return sendError(res, 401, message);
  }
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
