import { z } from "zod";
import {
  CurrencyCodeSchema,
  IanaTimezoneSchema,
  UtcInstantSchema,
  UuidSchema,
} from "./common.schema.js";

export const RegisterRequestSchema = z.strictObject({
  email: z.email().max(254).transform((email) => email.trim().toLowerCase()),
  password: z.string().min(8).max(128),
  currency_code: CurrencyCodeSchema,
  timezone: IanaTimezoneSchema,
});

export const LoginRequestSchema = z.strictObject({
  email: z.email().max(254).transform((email) => email.trim().toLowerCase()),
  password: z.string().min(1).max(128),
});

export const RefreshRequestSchema = z.strictObject({
  refresh_token: z.string().min(1),
});

export const UpdateProfileRequestSchema = z.strictObject({
  timezone: IanaTimezoneSchema.optional(),
});

export const UserResponseSchema = z.strictObject({
  id: UuidSchema,
  email: z.email(),
  currency_code: CurrencyCodeSchema,
  timezone: z.string(),
  created_at: UtcInstantSchema,
});

export const AuthResponseSchema = z.strictObject({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  token_type: z.literal("Bearer"),
  expires_in: z.number().int().positive(),
  user: UserResponseSchema,
});

export const RefreshResponseSchema = z.strictObject({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  token_type: z.literal("Bearer"),
  expires_in: z.number().int().positive(),
});
