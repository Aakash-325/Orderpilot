import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().default(5000),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    REDIS_URL: z.string().default("redis://127.0.0.1:6379"),
    JWT_SECRET: z
      .string()
      .min(32, "JWT_SECRET must be at least 32 characters")
      .default("default_dev_secret_orderpilot_min32chars"),
    JWT_EXPIRES_IN: z.string().default("15m"),
    CORS_ORIGIN: z.string().default("http://localhost:5173"),
    FRONTEND_URL: z.string().url().default("http://localhost:5173"),
    BREVO_SMTP_USER: z.string().optional(),
    BREVO_SMTP_KEY: z.string().optional(),
    EMAIL_FROM: z
      .string()
      .min(1)
      .default("OrderPilot <no-reply@orderpilot.local>"),
    EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().positive().default(24),
    EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS: z.coerce
      .number()
      .nonnegative()
      .default(60),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().positive().default(30),
    PASSWORD_RESET_COOLDOWN_SECONDS: z.coerce
      .number()
      .nonnegative()
      .default(60),
    TENANT_INVITATION_TTL_HOURS: z.coerce.number().positive().default(72),
  })
  .refine(
    (data) =>
      data.NODE_ENV !== "production" ||
      (data.JWT_SECRET !== "default_dev_secret_orderpilot_min32chars" &&
        Boolean(process.env.JWT_SECRET)),
    {
      message:
        "JWT_SECRET must be explicitly set and not use default dev secret in production",
      path: ["JWT_SECRET"],
    },
  )
  .refine(
    (data) =>
      data.NODE_ENV !== "production" ||
      (Boolean(data.BREVO_SMTP_USER) &&
        Boolean(data.BREVO_SMTP_KEY) &&
        Boolean(process.env.EMAIL_FROM)),
    {
      message:
        "BREVO_SMTP_USER, BREVO_SMTP_KEY, and EMAIL_FROM must be set in production",
      path: ["BREVO_SMTP_USER"],
    },
  );

const env = envSchema.parse(process.env);

export const config = {
  node_env: env.NODE_ENV,
  port: env.PORT,
  database_url: env.DATABASE_URL,
  redis_url: env.REDIS_URL,
  jwt_secret: env.JWT_SECRET,
  jwt_expires_in: env.JWT_EXPIRES_IN,
  cors_origin: env.CORS_ORIGIN,
  frontend_url: env.FRONTEND_URL.replace(/\/+$/, ""),
  brevo_user: env.BREVO_SMTP_USER,
  brevo_key: env.BREVO_SMTP_KEY,
  email_from: env.EMAIL_FROM,
  email_verification_ttl_hours: env.EMAIL_VERIFICATION_TTL_HOURS,
  email_verification_resend_cooldown_seconds:
    env.EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS,
  password_reset_ttl_minutes: env.PASSWORD_RESET_TTL_MINUTES,
  password_reset_cooldown_seconds: env.PASSWORD_RESET_COOLDOWN_SECONDS,
  tenant_invitation_ttl_hours: env.TENANT_INVITATION_TTL_HOURS,
};
