
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";
import { config } from "../config/config.js";

export const sql = postgres(config.database_url, {
  max: 10,
  connect_timeout: 10,
});

export const db = drizzle(sql, { schema });