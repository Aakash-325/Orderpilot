import { sql } from "drizzle-orm";
import type { PgTransaction } from "drizzle-orm/pg-core";
import { db } from "./index.js";
import {
  setInviteTokenHash,
  setTenantContext,
  setUserContext,
} from "../middleware/auth.middleware.js";

/**
 * Executes a callback inside a PostgreSQL transaction scoped to `tenantId`.
 * Sets `app.current_tenant_id` transaction-locally so RLS policies enforce
 * tenant isolation and cannot leak across pooled connections.
 */
export async function withTenantTx<T>(
  tenantId: string,
  fn: (tx: PgTransaction<any, any, any>) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await setTenantContext(tx, tenantId);
    return fn(tx);
  });
}

/**
 * Executes a callback inside a PostgreSQL transaction scoped to `userId`.
 * Used strictly for pre-tenant auth lookups (e.g., resolving a user's active
 * tenant membership during login or middleware context resolution).
 */
export async function withUserTx<T>(
  userId: string,
  fn: (tx: PgTransaction<any, any, any>) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await setUserContext(tx, userId);
    return fn(tx);
  });
}

/**
 * Executes a callback inside a PostgreSQL transaction scoped to an invitation token hash.
 * Used strictly for pre-tenant lookup when accepting an invitation.
 */
export async function withInviteTokenTx<T>(
  tokenHash: string,
  fn: (tx: PgTransaction<any, any, any>) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await setInviteTokenHash(tx, tokenHash);
    return fn(tx);
  });
}

/**
 * Switches the current transaction to the restricted non-superuser role
 * (`orderpilot_app`) when present, ensuring PostgreSQL enforces FORCE RLS.
 * Intended for RLS verification tests and defense-in-depth contexts.
 */
export async function assumeAppRole(tx: PgTransaction<any, any, any>) {
  await tx.execute(sql`SET LOCAL ROLE orderpilot_app`);
}
