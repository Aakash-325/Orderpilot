import type { Response } from "express";
import type { ValidationErrors } from "./errors.js";

export function sendSuccess<T extends Record<string, unknown>>(
  res: Response,
  statusCode: number,
  message: string,
  data?: T,
) {
  return res.status(statusCode).json({
    success: true,
    message,
    ...(data !== undefined ? { data } : {}),
  });
}

export function sendError(
  res: Response,
  statusCode: number,
  message: string,
  errors?: ValidationErrors,
) {
  return res.status(statusCode).json({
    success: false,
    message,
    ...(errors !== undefined ? { errors } : {}),
  });
}
