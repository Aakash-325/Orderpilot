import type { NextFunction, Request, Response } from "express";
import { AppError } from "../utils/errors.js";
import { sendError } from "../utils/response.js";

export function notFoundHandler(_req: Request, res: Response) {
  return sendError(res, 404, "Resource not found");
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.message, err.errors);
  }

  if (
    err instanceof SyntaxError &&
    typeof err === "object" &&
    err !== null &&
    "status" in err &&
    (err as { status?: number }).status === 400
  ) {
    return sendError(res, 400, "Invalid JSON payload");
  }

  console.error("Unhandled application error:", err);
  return sendError(res, 500, "Internal server error");
}
