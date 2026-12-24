import type { NextFunction, Request, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.middleware.js";
import { AppError } from "../../utils/errors.js";
import { sendSuccess } from "../../utils/response.js";
import * as tenantsService from "./tenants.service.js";
import { uuidSchema } from "./tenants.validation.js";

function requireTenantContext(req: AuthenticatedRequest) {
  if (!req.tenantContext) {
    throw new AppError(401, "Authentication token required");
  }
  return req.tenantContext;
}

function parseUuidParam(value: string | string[] | undefined, label: string): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(400, `Invalid ${label}`);
  }
  return parsed.data;
}

export async function getTenant(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const ctx = requireTenantContext(req);
    const data = await tenantsService.getTenantById(ctx.tenantId);
    return sendSuccess(res, 200, "Tenant fetched successfully", data);
  } catch (error) {
    return next(error);
  }
}

export async function updateTenant(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const ctx = requireTenantContext(req);
    const data = await tenantsService.updateTenantById(ctx.tenantId, req.body);
    return sendSuccess(res, 200, "Tenant updated successfully", data);
  } catch (error) {
    return next(error);
  }
}

export async function listMembers(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const ctx = requireTenantContext(req);
    const members = await tenantsService.listMembers(ctx.tenantId);
    return sendSuccess(res, 200, "Team members fetched successfully", {
      members,
    });
  } catch (error) {
    return next(error);
  }
}

export async function updateMember(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const ctx = requireTenantContext(req);
    const memberId = parseUuidParam(req.params.memberId, "member ID");
    const member = await tenantsService.updateMember({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.roleCode,
      memberId,
      input: req.body,
    });
    return sendSuccess(res, 200, "Team member updated successfully", {
      member,
    });
  } catch (error) {
    return next(error);
  }
}

export async function removeMember(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const ctx = requireTenantContext(req);
    const memberId = parseUuidParam(req.params.memberId, "member ID");
    await tenantsService.removeMember({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.roleCode,
      memberId,
    });
    return sendSuccess(res, 200, "Team member removed successfully");
  } catch (error) {
    return next(error);
  }
}

export async function listInvitations(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const ctx = requireTenantContext(req);
    const invitations = await tenantsService.listInvitations(ctx.tenantId);
    return sendSuccess(res, 200, "Invitations fetched successfully", {
      invitations,
    });
  } catch (error) {
    return next(error);
  }
}

export async function createInvitation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const ctx = requireTenantContext(req);
    const invitation = await tenantsService.createInvitation({
      tenantId: ctx.tenantId,
      actorUserId: ctx.userId,
      actorRole: ctx.roleCode,
      input: req.body,
    });
    return sendSuccess(res, 201, "Invitation sent successfully", {
      invitation,
    });
  } catch (error) {
    return next(error);
  }
}

export async function revokeInvitation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const ctx = requireTenantContext(req);
    const invitationId = parseUuidParam(
      req.params.invitationId,
      "invitation ID",
    );
    const invitation = await tenantsService.revokeInvitation(
      ctx.tenantId,
      invitationId,
    );
    return sendSuccess(res, 200, "Invitation revoked successfully", {
      invitation,
    });
  } catch (error) {
    return next(error);
  }
}

export async function acceptInvitation(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const data = await tenantsService.acceptInvitation(req.body);
    return sendSuccess(res, 201, "Invitation accepted successfully", data);
  } catch (error) {
    return next(error);
  }
}
