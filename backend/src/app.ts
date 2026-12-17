import express from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config/config.js";
import { sql } from "./db/index.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/error.middleware.js";
import authRouter from "./modules/auth/auth.routes.js";
import { sendError, sendSuccess } from "./utils/response.js";

/**
 * Safe request logger that records method, path (without query strings/tokens),
 * HTTP status code, and response duration without exposing headers or bodies.
 */
function requestLogger(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  if (config.node_env === "test") {
    return next();
  }

  const start = process.hrtime.bigint();
  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    console.log(
      `[HTTP] ${req.method} ${req.path} ${res.statusCode} ${durationMs.toFixed(1)}ms`,
    );
  });

  return next();
}

async function healthCheck(req: express.Request, res: express.Response) {
  const timestamp = new Date().toISOString();

  try {
    await sql`SELECT 1`;
    return sendSuccess(
      req,
      res,
      200,
      "OrderPilot API is healthy",
      {
        status: "healthy",
        application: "OrderPilot API",
        timestamp,
      },
      { omitLegacyMessage: true },
    );
  } catch {
    if (req.originalUrl.startsWith("/api/v1")) {
      return sendError(req, res, 503, "OrderPilot API is unhealthy");
    }

    return res.status(503).json({
      status: "unhealthy",
      application: "OrderPilot API",
      timestamp,
    });
  }
}

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(
    cors({
      origin: config.cors_origin,
      credentials: true,
    }),
  );
  app.use(requestLogger);
  app.use(express.json());

  app.get("/", (_req, res) => {
    res.send("Welcome to the OrderPilot API!");
  });

  // Standardized v1 endpoints
  app.get("/api/v1/health", healthCheck);
  app.use("/api/v1/auth", authRouter);

  // Legacy compatibility aliases for existing frontend until Phase 1.3–1.4 migration
  app.get("/api/health", healthCheck);
  app.use("/api/auth", authRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
export default app;
