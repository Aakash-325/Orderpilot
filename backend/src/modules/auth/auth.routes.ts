import express from "express";
import { authenticateToken } from "../../middleware/auth.middleware.js";
import { rateLimiter } from "../../middleware/rateLimit.middleware.js";
import { validateBody } from "../../middleware/validate.middleware.js";
import {
  forgotPassword,
  getMe,
  login,
  register,
  resendVerification,
  resetPassword,
  verifyEmail,
} from "./auth.controller.js";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "./auth.validation.js";

const authRouter = express.Router();

const authRateLimit = rateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many authentication attempts, please try again later",
});

const resendVerificationRateLimit = rateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: "Too many verification email requests, please try again later",
});

const forgotPasswordRateLimit = rateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: "Too many password reset requests, please try again later",
});

authRouter.post(
  "/register",
  authRateLimit,
  validateBody(registerSchema),
  register,
);
authRouter.post("/login", authRateLimit, validateBody(loginSchema), login);
authRouter.post(
  "/verify-email",
  authRateLimit,
  validateBody(verifyEmailSchema),
  verifyEmail,
);
authRouter.post(
  "/resend-verification",
  resendVerificationRateLimit,
  validateBody(resendVerificationSchema),
  resendVerification,
);
authRouter.post(
  "/forgot-password",
  forgotPasswordRateLimit,
  validateBody(forgotPasswordSchema),
  forgotPassword,
);
authRouter.post(
  "/reset-password",
  authRateLimit,
  validateBody(resetPasswordSchema),
  resetPassword,
);
authRouter.get("/me", authenticateToken, getMe);

export default authRouter;
