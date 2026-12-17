import type { Request, Response } from "express";
import type { ValidationErrors } from "./errors.js";

export function isV1Request(req: Request): boolean {
  const pathToCheck = req.originalUrl || req.baseUrl || req.path || "";
  return pathToCheck === "/api/v1" || pathToCheck.startsWith("/api/v1/");
}

export function sendSuccess<T extends Record<string, unknown>>(
  req: Request,
  res: Response,
  statusCode: number,
  message: string,
  data?: T,
  options?: { omitLegacyMessage?: boolean },
) {
  if (isV1Request(req)) {
    return res.status(statusCode).json({
      success: true,
      message,
      ...(data !== undefined ? { data } : {}),
    });
  }

  return res.status(statusCode).json({
    ...(!options?.omitLegacyMessage ? { message } : {}),
    ...(data ?? {}),
  });
}

export function sendError(
  req: Request,
  res: Response,
  statusCode: number,
  message: string,
  errors?: ValidationErrors,
) {
  if (isV1Request(req)) {
    return res.status(statusCode).json({
      success: false,
      message,
      ...(errors !== undefined ? { errors } : {}),
    });
  }

  return res.status(statusCode).json({
    message,
    ...(errors !== undefined ? { errors } : {}),
  });
}
