import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { sendError } from "../utils/response.js";

/**
 * Validates `req.body` against a Zod schema and replaces `req.body` with parsed data.
 */
export function validateBody<TSchema extends z.ZodType>(schema: TSchema) {
  return (req: Request, res: Response, next: NextFunction) => {
    const parseResult = schema.safeParse(req.body);

    if (!parseResult.success) {
      return sendError(
        req,
        res,
        400,
        "Validation failed",
        parseResult.error.flatten().fieldErrors,
      );
    }

    req.body = parseResult.data;
    return next();
  };
}
