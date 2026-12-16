import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq, notInArray, sql as drizzleSql } from "drizzle-orm";
import {
  PERMISSIONS,
  ROLE_PERMISSION_MAP,
  SYSTEM_ROLES,
} from "../../constants/rbac.js";
import { db, sql } from "../index.js";
import { permissions, rolePermissions, roles } from "../schema.js";

export interface RbacSeedSummary {
  rolesCount: number;
  permissionsCount: number;
  rolePermissionsCount: number;
}

/**
 * Idempotently seeds predefined system roles, permission codes, and role-permission mappings.
 * Safe to invoke repeatedly across environments and test suites.
 */
export async function seedRbac(): Promise<RbacSeedSummary> {
  return db.transaction(async (tx) => {
    const now = new Date();

    // 1. Upsert system roles by stable code
    await tx
      .insert(roles)
      .values(
        SYSTEM_ROLES.map((role) => ({
          code: role.code,
          name: role.name,
          description: role.description,
          isSystem: role.isSystem,
          updatedAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: roles.code,
        set: {
          name: drizzleSql`excluded.name`,
          description: drizzleSql`excluded.description`,
          isSystem: drizzleSql`excluded.is_system`,
          updatedAt: now,
        },
      });

    // 2. Upsert permissions by stable code
    await tx
      .insert(permissions)
      .values(
        PERMISSIONS.map((permission) => ({
          code: permission.code,
          name: permission.name,
          description: permission.description,
          module: permission.module,
        })),
      )
      .onConflictDoUpdate({
        target: permissions.code,
        set: {
          name: drizzleSql`excluded.name`,
          description: drizzleSql`excluded.description`,
          module: drizzleSql`excluded.module`,
        },
      });

    // 3. Resolve generated DB UUIDs from stable codes
    const dbRoles = await tx
      .select({ id: roles.id, code: roles.code, isSystem: roles.isSystem })
      .from(roles);
    const dbPermissions = await tx
      .select({ id: permissions.id, code: permissions.code })
      .from(permissions);

    const roleIdByCode = new Map(dbRoles.map((row) => [row.code, row.id]));
    const permissionIdByCode = new Map(
      dbPermissions.map((row) => [row.code, row.id]),
    );

    const desiredPairs: Array<{ roleId: string; permissionId: string }> = [];

    for (const systemRole of SYSTEM_ROLES) {
      const roleId = roleIdByCode.get(systemRole.code);
      if (!roleId) {
        throw new Error(`System role missing after upsert: ${systemRole.code}`);
      }

      const allowedCodes = ROLE_PERMISSION_MAP[systemRole.code];
      const allowedPermissionIds: string[] = [];

      for (const permCode of allowedCodes) {
        const permissionId = permissionIdByCode.get(permCode);
        if (!permissionId) {
          throw new Error(`Permission missing after upsert: ${permCode}`);
        }
        allowedPermissionIds.push(permissionId);
        desiredPairs.push({ roleId, permissionId });
      }

      // Keep system role mappings synchronized if permissions are removed from ROLE_PERMISSION_MAP
      if (allowedPermissionIds.length === 0) {
        await tx
          .delete(rolePermissions)
          .where(eq(rolePermissions.roleId, roleId));
      } else {
        await tx
          .delete(rolePermissions)
          .where(
            and(
              eq(rolePermissions.roleId, roleId),
              notInArray(rolePermissions.permissionId, allowedPermissionIds),
            ),
          );
      }
    }

    if (desiredPairs.length > 0) {
      await tx
        .insert(rolePermissions)
        .values(desiredPairs)
        .onConflictDoNothing();
    }

    return {
      rolesCount: SYSTEM_ROLES.length,
      permissionsCount: PERMISSIONS.length,
      rolePermissionsCount: desiredPairs.length,
    };
  });
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]!) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  seedRbac()
    .then((summary) => {
      console.log(
        `[RBAC Seed] Completed: ${summary.rolesCount} roles, ${summary.permissionsCount} permissions, ${summary.rolePermissionsCount} role-permission mappings.`,
      );
    })
    .catch((error) => {
      console.error("[RBAC Seed] Failed:", error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await sql.end();
    });
}
