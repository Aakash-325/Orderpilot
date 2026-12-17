import type { NextFunction, Request, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.middleware.js";
import { AppError } from "../../utils/errors.js";
import { sendSuccess } from "../../utils/response.js";
import {
  confirmPasswordReset,
  getCurrentUser,
  loginUser,
  registerBusiness,
  requestPasswordReset,
  resendUserVerification,
  verifyUserEmail,
} from "./auth.service.js";
import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResendVerificationInput,
  ResetPasswordInput,
  VerifyEmailInput,
} from "./auth.validation.js";

export async function register(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const data = await registerBusiness(req.body as RegisterInput);
    return sendSuccess(
      req,
      res,
      201,
      "Registration successful. Please check your email to verify your account.",
      data,
    );
  } catch (error) {
    return next(error);
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await loginUser(req.body as LoginInput);
    return sendSuccess(req, res, 200, "Login successful", data);
  } catch (error) {
    return next(error);
  }
}

export async function getMe(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    if (!req.auth?.userId) {
      throw new AppError(401, "Authentication token required");
    }

    const data = await getCurrentUser(req.auth.userId, req.auth.tenantId);
    return sendSuccess(req, res, 200, "Authenticated user fetched", data, {
      omitLegacyMessage: true,
    });
  } catch (error) {
    return next(error);
  }
}

export async function verifyEmail(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const result = await verifyUserEmail(req.body as VerifyEmailInput);
    return sendSuccess(req, res, 200, result.message);
  } catch (error) {
    return next(error);
  }
}

export async function resendVerification(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const result = await resendUserVerification(
      req.body as ResendVerificationInput,
    );
    return sendSuccess(req, res, 200, result.message);
  } catch (error) {
    return next(error);
  }
}

export async function forgotPassword(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const result = await requestPasswordReset(req.body as ForgotPasswordInput);
    return sendSuccess(req, res, 200, result.message);
  } catch (error) {
    return next(error);
  }
}

export async function resetPassword(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const result = await confirmPasswordReset(req.body as ResetPasswordInput);
    return sendSuccess(req, res, 200, result.message);
  } catch (error) {
    return next(error);
  }
}
