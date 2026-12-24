import express from "express";
import { authenticateToken } from "../../middleware/auth.middleware.js";
import { rateLimiter } from "../../middleware/rateLimit.middleware.js";
import { requirePermission } from "../../middleware/rbac.middleware.js";
import { resolveTenantContext } from "../../middleware/tenant.middleware.js";
import { validateBody } from "../../middleware/validate.middleware.js";
import {
  acceptInvitation,
  createInvitation,
  getTenant,
  listInvitations,
  listMembers,
  removeMember,
  revokeInvitation,
  updateMember,
  updateTenant,
} from "./tenants.controller.js";
import {
  acceptInvitationSchema,
  createInvitationSchema,
  updateMemberSchema,
  updateTenantSchema,
} from "./tenants.validation.js";

const tenantRouter = express.Router();

const acceptInvitationRateLimit = rateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many invitation acceptance attempts, please try again later",
});

// Public endpoint authenticated by the one-time invitation token
tenantRouter.post(
  "/invitations/accept",
  acceptInvitationRateLimit,
  validateBody(acceptInvitationSchema),
  acceptInvitation,
);

// Protected workspace routes
tenantRouter.use(authenticateToken, resolveTenantContext);

tenantRouter.get("/", getTenant);
tenantRouter.patch(
  "/",
  requirePermission("settings.manage"),
  validateBody(updateTenantSchema),
  updateTenant,
);

tenantRouter.get("/members", requirePermission("employees.view"), listMembers);
tenantRouter.patch(
  "/members/:memberId",
  requirePermission("employees.manage"),
  validateBody(updateMemberSchema),
  updateMember,
);
tenantRouter.delete(
  "/members/:memberId",
  requirePermission("employees.manage"),
  removeMember,
);

tenantRouter.get(
  "/invitations",
  requirePermission("employees.view"),
  listInvitations,
);
tenantRouter.post(
  "/invitations",
  requirePermission("employees.manage"),
  validateBody(createInvitationSchema),
  createInvitation,
);
tenantRouter.delete(
  "/invitations/:invitationId",
  requirePermission("employees.manage"),
  revokeInvitation,
);

export default tenantRouter;
