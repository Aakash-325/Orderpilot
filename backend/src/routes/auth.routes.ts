import express from "express";
import {
  register,
  login,
  getMe,
  verifyEmail,
  resendVerification,
} from "../controllers/auth.controller.js";
import { authenticateToken } from "../middleware/auth.middleware.js";
import { rateLimiter } from "../middleware/rateLimit.middleware.js";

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

authRouter.post("/register", authRateLimit, register);
authRouter.post("/login", authRateLimit, login);
authRouter.post("/verify-email", authRateLimit, verifyEmail);
authRouter.post(
  "/resend-verification",
  resendVerificationRateLimit,
  resendVerification,
);
authRouter.get("/me", authenticateToken, getMe);

export default authRouter;
