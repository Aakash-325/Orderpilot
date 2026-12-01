import type { Request, Response, NextFunction } from "express";
import { redis } from "../config/redis.js";

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
}

export function rateLimiter(options: RateLimitOptions) {
  const {
    windowMs,
    max,
    message = "Too many requests, please try again later.",
  } = options;

  return async (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const key = `ratelimit:${req.baseUrl || ""}${req.path}:${ip}`;

    const current = await redis.incr(key);

    if (current === 1) {
      await redis.pExpire(key, windowMs);
    }

    if (current > max) {
      return res.status(429).json({ message });
    }

    return next();
  };
}