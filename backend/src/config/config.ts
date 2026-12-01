import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().default(5000),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    REDIS_URL: z.string().default("redis://127.0.0.1:6379"),
    JWT_SECRET: z
      .string()
      .min(32, "JWT_SECRET must be at least 32 characters")
      .default("default_dev_secret_orderpilot_min32chars"),
    JWT_EXPIRES_IN: z.string().default("15m"),
    CORS_ORIGIN: z.string().default("http://localhost:5173"),
    BREVO_SMTP_USER: z.string().optional(),
    BREVO_SMTP_KEY: z.string().optional(),
  })
  .refine(
    (data) =>
      data.NODE_ENV !== "production" ||
      (data.JWT_SECRET !== "default_dev_secret_orderpilot_min32chars" &&
        Boolean(process.env.JWT_SECRET)),
    {
      message: "JWT_SECRET must be explicitly set and not use default dev secret in production",
      path: ["JWT_SECRET"],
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
  brevo_user: env.BREVO_SMTP_USER,
  brevo_key: env.BREVO_SMTP_KEY,
};
