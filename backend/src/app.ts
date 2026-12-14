import express from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config/config.js";
import { sql } from "./db/index.js";
import authRouter from "./routes/auth.routes.js";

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

  app.get("/api/health", async (_req, res) => {
    try {
      await sql`SELECT 1`;
      res.status(200).json({
        status: "healthy",
        application: "OrderPilot API",
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        status: "unhealthy",
        application: "OrderPilot API",
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.use("/api/auth", authRouter);

  // Catch-all 404 handler for unmatched routes
  app.use((_req, res) => {
    res.status(404).json({ message: "Resource not found" });
  });

  // Centralized error handling middleware
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      console.error("Unhandled application error:", err);
      res.status(500).json({ message: "Internal server error" });
    },
  );

  return app;
}

export const app = createApp();
export default app;
