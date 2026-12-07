import express from "express";
import cors from "cors";
import { config } from "./config/config.js";
import { sql } from "./db/index.js";
import { redis } from "./config/redis.js";
import authRouter from "./routes/auth.routes.js";

const app = express();

app.use(
  cors({
    origin: config.cors_origin,
    credentials: true,
  }),
);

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

async function closeConnections() {
  const closers: Promise<unknown>[] = [sql.end()];
  if (redis.isOpen) {
    closers.push(redis.quit());
  }
  await Promise.allSettled(closers);
  console.log("Database and Redis connections closed");
}

async function startServer() {
  try {
    await sql`SELECT 1`;
    console.log("PostgreSQL connected successfully");

    try {
      await redis.connect();
      await redis.ping();
      console.log("Redis connected successfully");
    } catch (redisError) {
      console.warn(
        "Redis connection failed; continuing in fallback mode:",
        (redisError as Error).message,
      );
    }

    const server = app.listen(config.port, () => {
      console.log(`OrderPilot API running on port ${config.port}`);
    });

    async function shutdown(signal: string) {
      console.log(`${signal} received. Shutting down...`);

      if ("closeIdleConnections" in server) {
        server.closeIdleConnections();
      }

      setTimeout(() => {
        console.error("Shutdown watchdog timeout reached, forcing exit.");
        process.exit(1);
      }, 10000).unref();

      server.close(async (error) => {
        if (error) {
          console.error("HTTP server shutdown error:", error);
          process.exitCode = 1;
        }
        await closeConnections();
        if (!error) {
          process.exitCode = 0;
        }
      });
    }

    process.on("SIGINT", () => void shutdown("SIGINT"));
    process.on("SIGTERM", () => void shutdown("SIGTERM"));
  } catch (error) {
    console.error("Application startup failed:", error);
    await closeConnections();
    process.exitCode = 1;
  }
}

void startServer();
