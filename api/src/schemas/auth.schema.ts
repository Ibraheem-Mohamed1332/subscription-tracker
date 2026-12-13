import { z } from "zod";
import { UtcInstantSchema, UuidSchema } from "./common.schema.js";

export const RegisterRequestSchema = z.strictObject({
  email: z.email().max(254).transform((email) => email.trim().toLowerCase()),
  password: z.string().min(12).max(128),
  currency_code: z.string().regex(/^[A-Z]{3}$/),
  timezone: z.string().min(1).max(64),
});

export const LoginRequestSchema = z.strictObject({
  email: z.email().max(254).transform((email) => email.trim().toLowerCase()),
  password: z.string().min(1).max(128),
});

export const UserResponseSchema = z.strictObject({
  id: UuidSchema,
  email: z.email(),
  currency_code: z.string().regex(/^[A-Z]{3}$/),
  timezone: z.string(),
  created_at: UtcInstantSchema,
});

export const AuthResponseSchema = z.strictObject({
  access_token: z.string(),
  token_type: z.literal("Bearer"),
  expires_in: z.number().int().positive(),
  user: UserResponseSchema,
});
