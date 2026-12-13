import { z } from "zod";

export const EnvSchema = z.strictObject({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.url(),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  APP_ORIGIN: z.url().default("http://localhost:8081"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});
