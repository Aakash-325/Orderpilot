import { createClient } from "redis";
import { config } from "./config.js";

export const redis = createClient({
  url: config.redis_url,
  socket: {
    reconnectStrategy: (retries) => {
      if (retries >= 5) {
        return new Error("Redis reconnect limit reached");
      }

      return Math.min(retries * 500, 3000);
    },
  },
});

redis.on("error", (error) => {
  console.error("Redis connection error:", error.message);
});

redis.on("connect", () => {
  console.log("Connecting to Redis...");
});

redis.on("ready", () => {
  console.log("Redis client is ready");
});
