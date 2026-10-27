import express from "express";
import cors from "cors";
import { config } from "./config/config.js";
import { sql } from "./db/index.js";
import { redis } from "./config/redis.js";
import authRouter from "./routes/auth.routes.js";

const app = express();

app.use(
  cors({
    origin: "http://localhost:5173",
  }),
);

app.use(express.json());

app.get("/", (_req, res) => {
  res.send("Welcome to the OrderPilot API!");
});

app.use("/api/auth", authRouter);

async function closeConnections() {
  await Promise.allSettled([sql.end(), redis.quit()]);
  console.log("Database and Redis connections closed");
}

async function startServer() {
  try {
    await sql`SELECT 1`;
    console.log("PostgreSQL connected successfully");
    await redis.connect();
    await redis.ping();
    console.log("Redis connected successfully");
    const server = app.listen(config.port, () => {
      console.log(`OrderPilot API running on port ${config.port}`);
    });

    async function shutdown(signal: string) {
      console.log(`${signal} received. Shutting down...`);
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
