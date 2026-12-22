import express from "express";
import { sendError, sendSuccess } from "../utils/response.js";
import { sql } from "../db/index.js";

export async function healthCheck(
  _req: express.Request,
  res: express.Response,
) {
  const timestamp = new Date().toISOString();

  try {
    await sql`SELECT 1`;

    return sendSuccess(res, 200, "OrderPilot API is healthy", {
      status: "healthy",
      application: "OrderPilot API",
      timestamp,
    });
  } catch {
    return sendError(res, 503, "OrderPilot API is unhealthy");
  }
}
