import {
  pgTable,
  text,
  timestamp,
  uuid,
  uniqueIndex,
  boolean,
  index,
  primaryKey,
} from "drizzle-orm/pg-core";

// 1. Tenants (businesses)
export const tenant = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  createdAt: timestamp("created_at", {
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", {
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
});

// Alias for plural export consistency
export const tenants = tenant;

// 2. Users
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  accountType: text("account_type").notNull().default("business_user"),
  status: text("status").notNull().default("active"),
  emailVerifiedAt: timestamp("email_verified_at", {
    withTimezone: true,
  }),
  createdAt: timestamp("created_at", {
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", {
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
});

// 3. Tenant memberships
export const tenantMemberships = pgTable(
  "tenant_memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, {
        onDelete: "cascade",
      }),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenant.id, {
        onDelete: "cascade",
      }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("tenant_memberships_tenant_id_idx").on(table.tenantId),
    index("tenant_memberships_role_id_idx").on(table.roleId),
  ],
);

export type AuthTokenType = "email_verification" | "password_reset";

// 4. Auth tokens (email verification & future password reset)
export const authTokens = pgTable(
  "auth_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, {
        onDelete: "cascade",
      }),
    type: text("type").$type<AuthTokenType>().notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", {
      withTimezone: true,
    }).notNull(),
    usedAt: timestamp("used_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", {
      withTimezone: true,
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("auth_tokens_user_id_type_idx").on(table.userId, table.type),
  ],
);

// 1. Roles
export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom(),

  code: text("code").notNull().unique(),

  name: text("name").notNull(),

  description: text("description").notNull().default(""),

  isSystem: boolean("is_system").notNull().default(true),

  createdAt: timestamp("created_at", {
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),

  updatedAt: timestamp("updated_at", {
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
});

// 2. Permissions
export const permissions = pgTable("permissions", {
  id: uuid("id").primaryKey().defaultRandom(),

  code: text("code").notNull().unique(),

  name: text("name").notNull(),

  description: text("description").notNull().default(""),

  module: text("module").notNull(),

  createdAt: timestamp("created_at", {
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
});

// 3. Role Permissions (Junction Table)
export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),

    permissionId: uuid("permission_id")
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({
      columns: [table.roleId, table.permissionId],
    }),

    index("role_permissions_permission_id_idx").on(table.permissionId),
  ],
);
