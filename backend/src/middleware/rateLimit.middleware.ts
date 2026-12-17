import type { Request, Response, NextFunction } from "express";
import { redis } from "../config/redis.js";
import { sendError } from "../utils/response.js";

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
  keyPrefix?: string;
  keyGenerator?: (req: Request) => string;
}

interface MemoryBucket {
  count: number;
  resetAt: number;
}

const memoryBuckets = new Map<string, MemoryBucket>();
const MAX_MEMORY_BUCKETS = 10_000;

function incrementMemoryBucket(key: string, windowMs: number): number {
  const now = Date.now();

  if (memoryBuckets.size > MAX_MEMORY_BUCKETS) {
    for (const [entryKey, bucket] of memoryBuckets) {
      if (bucket.resetAt <= now) {
        memoryBuckets.delete(entryKey);
      }
    }
  }

  const existing = memoryBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return 1;
  }

  existing.count += 1;
  return existing.count;
}

export function rateLimiter(options: RateLimitOptions) {
  const {
    windowMs,
    max,
    message = "Too many requests, please try again later.",
    keyPrefix = "ratelimit",
    keyGenerator,
  } = options;

  return async (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const keyPart = keyGenerator ? keyGenerator(req) : ip;
    const key = `${keyPrefix}:${req.baseUrl || ""}${req.path}:${keyPart}`;

    let current: number;

    if (redis.isReady) {
      try {
        current = await redis.incr(key);
        if (current === 1) {
          await redis.pExpire(key, windowMs);
        }
      } catch (error) {
        console.warn(
          "Redis rate limit check failed; using in-memory fallback:",
          (error as Error).message,
        );
        current = incrementMemoryBucket(key, windowMs);
      }
    } else {
      current = incrementMemoryBucket(key, windowMs);
    }

    if (current > max) {
      return sendError(req, res, 429, message);
    }

    return next();
  };
}
