import dotenv from "dotenv";

dotenv.config();

export const config = {
  node_env: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 5000,
  database_url: process.env.DATABASE_URL,
  redis_url: process.env.REDIS_URL,
  jwt_secret: process.env.JWT_SECRET || "default_dev_secret_orderpilot_min32chars",
  jwt_expires_in: process.env.JWT_EXPIRES_IN || "15m",
};
