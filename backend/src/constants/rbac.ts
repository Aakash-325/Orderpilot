export const ROLE_CODES = {
  OWNER: "owner",
  MANAGER: "manager",
  EMPLOYEE: "employee",
} as const;

export type RoleCode = (typeof ROLE_CODES)[keyof typeof ROLE_CODES];

export interface SystemRoleDefinition {
  code: RoleCode;
  name: string;
  description: string;
  isSystem: true;
}

export const SYSTEM_ROLES: readonly SystemRoleDefinition[] = [
  {
    code: ROLE_CODES.OWNER,
    name: "Owner",
    description: "Full control over the business workspace, team, and settings",
    isSystem: true,
  },
  {
    code: ROLE_CODES.MANAGER,
    name: "Manager",
    description:
      "Manages daily business operations across orders, catalog, inventory, and fulfillment",
    isSystem: true,
  },
  {
    code: ROLE_CODES.EMPLOYEE,
    name: "Employee",
    description:
      "Handles assigned order processing, customer lookup, and fulfillment tasks",
    isSystem: true,
  },
] as const;

export const PERMISSIONS = [
  // Orders
  {
    code: "orders.view",
    name: "View Orders",
    description: "View orders, order line items, and order history",
    module: "orders",
  },
  {
    code: "orders.create",
    name: "Create Orders",
    description: "Create new manual or channel orders",
    module: "orders",
  },
  {
    code: "orders.update",
    name: "Update Orders",
    description: "Update order details and advance active order statuses",
    module: "orders",
  },
  {
    code: "orders.cancel",
    name: "Cancel Orders",
    description: "Cancel eligible orders",
    module: "orders",
  },

  // Products
  {
    code: "products.view",
    name: "View Products",
    description: "View product catalog, SKUs, and variants",
    module: "products",
  },
  {
    code: "products.create",
    name: "Create Products",
    description: "Create products and variants",
    module: "products",
  },
  {
    code: "products.update",
    name: "Update Products",
    description: "Edit product details, pricing, and variants",
    module: "products",
  },
  {
    code: "products.delete",
    name: "Archive Products",
    description: "Archive or deactivate products",
    module: "products",
  },

  // Customers
  {
    code: "customers.view",
    name: "View Customers",
    description: "View customer profiles and purchase history",
    module: "customers",
  },
  {
    code: "customers.create",
    name: "Create Customers",
    description: "Create new customer records",
    module: "customers",
  },
  {
    code: "customers.update",
    name: "Update Customers",
    description: "Edit customer details and internal notes",
    module: "customers",
  },

  // Inventory
  {
    code: "inventory.view",
    name: "View Inventory",
    description: "View stock quantities and movement history",
    module: "inventory",
  },
  {
    code: "inventory.update",
    name: "Adjust Inventory",
    description: "Perform manual stock adjustments and restocks",
    module: "inventory",
  },

  // Payments
  {
    code: "payments.view",
    name: "View Payments",
    description: "View order payment records and balances",
    module: "payments",
  },
  {
    code: "payments.manage",
    name: "Manage Payments",
    description: "Record payments and process refunds",
    module: "payments",
  },

  // Shipments
  {
    code: "shipments.view",
    name: "View Shipments",
    description: "View fulfillment and shipment tracking details",
    module: "shipments",
  },
  {
    code: "shipments.manage",
    name: "Manage Shipments",
    description: "Create shipments and update fulfillment/tracking statuses",
    module: "shipments",
  },

  // Employees / Team
  {
    code: "employees.view",
    name: "View Team Members",
    description: "View workspace team members and pending invitations",
    module: "employees",
  },
  {
    code: "employees.manage",
    name: "Manage Team Members",
    description:
      "Invite employees, change member roles, and suspend or remove members",
    module: "employees",
  },

  // Reports
  {
    code: "reports.view",
    name: "View Reports",
    description: "View business overview KPIs, sales, and operational reports",
    module: "reports",
  },

  // Settings
  {
    code: "settings.manage",
    name: "Manage Business Settings",
    description: "Update business workspace profile and operational settings",
    module: "settings",
  },
] as const;

export type PermissionCode = (typeof PERMISSIONS)[number]["code"];

const ALL_PERMISSION_CODES: readonly PermissionCode[] = PERMISSIONS.map(
  (permission) => permission.code,
);

export const ROLE_PERMISSION_MAP: Record<RoleCode, readonly PermissionCode[]> =
  {
    [ROLE_CODES.OWNER]: ALL_PERMISSION_CODES,
    [ROLE_CODES.MANAGER]: [
      "orders.view",
      "orders.create",
      "orders.update",
      "orders.cancel",
      "products.view",
      "products.create",
      "products.update",
      "products.delete",
      "customers.view",
      "customers.create",
      "customers.update",
      "inventory.view",
      "inventory.update",
      "payments.view",
      "payments.manage",
      "shipments.view",
      "shipments.manage",
      "employees.view",
      "employees.manage",
      "reports.view",
    ],
    [ROLE_CODES.EMPLOYEE]: [
      "orders.view",
      "orders.create",
      "orders.update",
      "products.view",
      "customers.view",
      "customers.create",
      "inventory.view",
      "payments.view",
      "shipments.view",
      "shipments.manage",
    ],
  };
