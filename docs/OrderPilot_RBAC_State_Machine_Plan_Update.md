# OrderPilot Implementation Plan Update

## RBAC and State-Machine Design

**Purpose:** Give Antigravity clear instructions for updating the
existing OrderPilot implementation plan.

**Scope:** Update only these two areas:

1.  Role-Based Access Control (RBAC)
2.  Separate order, payment, and fulfillment state machines

Do not add the other architecture recommendations from the earlier
review in this update. In particular, do not add multi-business
membership, a separate session-management system, or unrelated
inventory/integration changes.

------------------------------------------------------------------------

# 1. Role-Based Access Control (RBAC)

## 1.1 Current implementation

The current plan uses a `tenant_memberships` table to connect a user to
a business (tenant). The membership record stores the user's role
directly, for example:

-   Owner
-   Manager
-   Employee

This is simple and can work initially. However, storing only a role name
does not provide a centralized way to define exactly what each role is
allowed to do. The backend would otherwise need role-specific checks
spread across different modules and API routes.

## 1.2 Planned update

Replace the plain-text role value in `tenant_memberships` with a
`role_id` foreign key and introduce three RBAC tables:

-   `roles`
-   `permissions`
-   `role_permissions`

The MVP will have three predefined roles: **Owner, Manager, and
Employee**. These roles and their permissions will be seeded by the
application. A custom-role creation or role-management interface is
**not** part of the MVP.

### Table: `roles`

Stores the roles available in the application.

Suggested columns:

  -----------------------------------------------------------------------
  Column                              Purpose
  ----------------------------------- -----------------------------------
  `id`                                Primary key

  `code`                              Stable unique identifier, such as
                                      `owner`, `manager`, `employee`

  `name`                              Display name

  `description`                       Short explanation of the role

  `is_system`                         Identifies predefined system roles

  `created_at`                        Record creation timestamp

  `updated_at`                        Last update timestamp
  -----------------------------------------------------------------------

For the MVP, these are system-defined roles shared by tenants. Do not
build tenant-specific custom roles yet.

### Table: `permissions`

Stores individual actions that a user may be allowed to perform.

Suggested columns:

  Column          Purpose
  --------------- ----------------------------------------------------------
  `id`            Primary key
  `code`          Unique permission identifier, such as `orders.create`
  `name`          Human-readable permission name
  `description`   What the permission allows
  `module`        Module/resource grouping, such as `orders` or `products`
  `created_at`    Record creation timestamp

Use stable permission codes. Examples to consider:

-   `orders.view`
-   `orders.create`
-   `orders.update`
-   `orders.cancel`
-   `products.view`
-   `products.create`
-   `products.update`
-   `products.delete`
-   `customers.view`
-   `customers.create`
-   `customers.update`
-   `employees.view`
-   `employees.manage`
-   `reports.view`
-   `settings.manage`

Finalize the exact permission list against the actual MVP modules and
API actions. Do not create permissions for features that are not in the
product scope.

### Table: `role_permissions`

A many-to-many mapping table connecting roles to permissions.

Suggested columns:

  Column            Purpose
  ----------------- ---------------------------------
  `role_id`         Foreign key to `roles.id`
  `permission_id`   Foreign key to `permissions.id`

Use a composite primary key or unique constraint on (`role_id`,
`permission_id`) so the same permission cannot be assigned to the same
role more than once.

### Update: `tenant_memberships`

Replace the current role text/enum column with:

  Column      Purpose
  ----------- ----------------------------------------------------------
  `role_id`   Foreign key to `roles.id`, identifying the member's role

Keep the existing membership identity and tenant/user relationships.
This project decision assumes one user belongs to one business; do
**not** add multi-tenant membership or business-switching functionality.

## 1.3 How authorization should work

When a user calls a protected API:

1.  Authenticate the user.
2.  Identify the user's business membership.
3.  Read the role assigned through `tenant_memberships.role_id`.
4.  Resolve the permissions assigned to that role through
    `role_permissions`.
5.  Check whether the required permission is present.
6.  Allow the action or return `403 Forbidden`.

Authorization must be enforced on the backend. Hiding a button in the
frontend is not security.

Use reusable authorization middleware or service helpers, for example
`requirePermission("orders.create")`. Avoid scattering hard-coded checks
such as `if (role === "Manager")` throughout route handlers.

The backend must also verify that the requested data belongs to the
user's tenant. Having a permission does not allow access to another
tenant's records.

## 1.4 Initial role policy

Seed the three roles and assign permissions centrally.

Suggested starting policy (confirm against the actual product
requirements before finalizing):

  Capability                   Owner             Manager       Employee
  -------------------------- ------- ------------------- --------------
  View business data             Yes                 Yes   As permitted
  Manage business settings       Yes       No by default             No
  Manage employees               Yes   Yes, if permitted             No
  Manage products                Yes                 Yes   As permitted
  Manage orders                  Yes                 Yes   As permitted
  View reports                   Yes                 Yes   As permitted

The table is a policy starting point, not a reason to grant every
permission automatically. Define the exact permission-to-role mapping in
seed data. The Owner role should receive all tenant-level permissions.
Manager and Employee should receive only the permissions required for
their responsibilities.

Do not rely on frontend role names to decide access.

## 1.5 RBAC implementation requirements

-   Seed roles and permissions through repeatable, idempotent seed
    logic.
-   Use stable role and permission codes; do not rely on database IDs in
    application logic.
-   Add foreign keys and uniqueness constraints.
-   Make `tenant_memberships.role_id` required for active memberships.
-   Update registration and invitation flows to assign the correct role
    ID (for example, Owner during business registration and the selected
    permitted role during an invitation).
-   Keep platform-administrator access separate from tenant roles. Do
    not let public tenant registration create platform administrators.
-   Add tests proving that each role can perform permitted actions and
    is denied forbidden actions.
-   Add tests proving that a user cannot access another tenant's data
    even when they have the relevant permission.

------------------------------------------------------------------------

# 2. Separate Order, Payment, and Fulfillment State Machines

## 2.1 Planned design

An order, its payment, and its fulfillment describe different parts of
the business process. They must not share one status column.

For example, an order can be confirmed, fully paid, and not yet shipped.
These are three valid and independent facts.

The order model must therefore maintain three separate status fields:

-   `order_status`
-   `payment_status`
-   `fulfillment_status`

Each lifecycle has its own allowed transitions and validation rules.
Implement the rules in backend services for the MVP; do not build a
generic workflow engine.

## 2.2 Order state machine

The order state machine controls the business lifecycle of the order.

Suggested MVP statuses:

-   `pending`
-   `confirmed`
-   `processing`
-   `completed`
-   `cancelled`

Suggested transitions:

``` text
pending -> confirmed
pending -> cancelled

confirmed -> processing
confirmed -> cancelled

processing -> completed
processing -> cancelled   (only if business rules allow it)

completed -> no further order-status transition
cancelled -> no further order-status transition
```

A transition must be explicitly allowed. For example,
`pending -> completed` should be rejected unless a future, documented
business rule deliberately supports it.

Before allowing cancellation, validate related payment and fulfillment
activity. Cancellation must not silently erase a successful payment,
shipment, or stock activity. Any required refund, fulfillment
cancellation, or inventory release must be handled through its own
business operation.

## 2.3 Payment state machine

Payment status describes how much of the order's payable amount has
successfully been collected or refunded.

Suggested order-level payment statuses:

-   `unpaid`
-   `partially_paid`
-   `paid`
-   `partially_refunded`
-   `refunded`

The payment status should be derived/reconciled from successful payment
and refund records, rather than being freely set by a client request.

Conceptual transitions:

``` text
unpaid -> partially_paid
unpaid -> paid

partially_paid -> paid

paid -> partially_refunded
paid -> refunded

partially_refunded -> refunded
```

The exact resulting status depends on successful captured payments and
successful refunds compared with the order's amount due. Failed or
pending payment attempts must not count as collected money. A failed
attempt should not automatically make an otherwise unpaid order's
payment status `paid` or `partially_paid`.

Support partial payments and partial refunds in the data model, even if
the first payment methods are simple/manual.

Keep individual payment transaction/attempt status separate from the
order-level `payment_status` where payment-provider or retry workflows
are implemented. For example, a payment attempt can be pending,
successful, or failed while the order-level payment status remains
unpaid.

Never treat cancellation as an automatic refund. A refund is a separate
financial operation and must be recorded.

## 2.4 Fulfillment state machine

Fulfillment status describes how much of the order has been
prepared/dispatched/fulfilled.

Suggested order-level statuses:

-   `unfulfilled`
-   `partially_fulfilled`
-   `fulfilled`

Suggested transitions:

``` text
unfulfilled -> partially_fulfilled
unfulfilled -> fulfilled

partially_fulfilled -> fulfilled
```

For an order with multiple items or quantities, fulfillment can be
partial. The order becomes `fulfilled` only when all fulfillable
quantities have been fulfilled according to the application's
fulfillment rules.

Do not mark an order as fulfilled merely because it has been paid.
Payment and fulfillment are independent.

If shipment tracking later needs more detailed statuses such as shipped
or delivered, model those in the shipment/fulfillment records as
appropriate. Do not overload the order-level fulfillment status with
every carrier tracking event.

## 2.5 How state transitions should work

All status changes must go through backend business logic, not arbitrary
direct database updates from API handlers or frontend requests.

For each requested transition, the backend should:

1.  Load the current record and its current status.
2.  Verify the requested next status is an allowed transition.
3.  Check additional business conditions (for example, payment/refund or
    fulfillment constraints).
4.  Perform the business operation and status update in a database
    transaction.
5.  Record who or what caused the transition, when it happened, and why
    where applicable.
6.  Return the updated state.

Use a database transaction and concurrency protection (such as row
locking or a conditional update) so simultaneous requests cannot both
apply conflicting transitions.

External integrations and background jobs must use the same transition
services and validation rules. They must not bypass the state machine.

## 2.6 State history

Keep an audit trail for each lifecycle. The existing
`order_status_history` table should record order-status transitions. Add
corresponding payment and fulfillment history tables, or use a carefully
designed generic status-history structure that clearly identifies the
lifecycle and entity.

At minimum, each history record should capture:

-   The affected order (and payment/fulfillment record where applicable)
-   Previous status
-   New status
-   Actor/user or system source
-   Timestamp
-   Optional reason or metadata

History should be append-only for normal application operations. Do not
overwrite old history when a status changes.

## 2.7 State-machine implementation requirements

-   Keep order, payment, and fulfillment status fields independent.
-   Define allowed transitions centrally in backend services.
-   Validate every transition on the server.
-   Do not accept arbitrary status values from clients without
    transition validation.
-   Reconcile order-level payment status from successful payment/refund
    records.
-   Support partial payments, partial refunds, and partial fulfillment
    in the design.
-   Record every status transition in history.
-   Make transitions safe under concurrent requests.
-   Add tests for valid transitions, invalid transitions, cancellation
    edge cases, partial payments/refunds, and partial fulfillment.
-   Ensure integrations and background jobs use the same
    state-transition logic.

------------------------------------------------------------------------

# 3. Explicitly Out of Scope for This Plan Update

Do not add these items as part of this change:

-   A user belonging to multiple businesses.
-   Business switching.
-   A separate full session-management module.
-   Custom role creation or role-management UI.
-   A generic visual workflow/state-machine builder.
-   Other previously discussed recommendations such as warehouses,
    inventory reservations, background queues, or additional
    integrations.

Refresh-token management may be handled in a separate
implementation-plan update. It is not part of the RBAC and state-machine
changes specified in this document.

------------------------------------------------------------------------

# 4. Required Changes to the Existing Implementation Plan

Antigravity should update the existing OrderPilot implementation plan
rather than replacing the whole architecture.

1.  Update the database design section with `roles`, `permissions`, and
    `role_permissions`.
2.  Change `tenant_memberships.role` to `tenant_memberships.role_id`.
3.  Update registration and invitation workflows to assign seeded role
    IDs.
4.  Add the backend permission-checking approach and RBAC tests.
5.  Update the order schema to show three independent statuses: order,
    payment, and fulfillment.
6.  Document the three separate state machines, their allowed
    transitions, and validation rules.
7.  Update status-history design to preserve changes for all three
    lifecycles.
8.  Update the implementation roadmap so RBAC is implemented with
    authentication/authorization, and state machines are implemented
    with the order/payment/fulfillment modules.
9.  Preserve all other existing architecture and implementation-plan
    decisions unless they directly conflict with these changes.
10. Do not silently decide unresolved business rules. Mark them as open
    decisions for confirmation.

**Expected result:** The existing OrderPilot plan should clearly
describe a centralized RBAC system with three predefined roles, plus
independent and validated order, payment, and fulfillment lifecycles.
