import express from "express";
import { config } from "../config/config.js";

/**
 * Safe request logger that records method, path (without query strings/tokens),
 * HTTP status code, and response duration without exposing headers or bodies.
 */

export default function requestLogger(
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
