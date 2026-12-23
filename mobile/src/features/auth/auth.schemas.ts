import { z } from "zod";

export const UserSchema = z.strictObject({
  id: z.uuid(),
  email: z.email(),
  currency_code: z.string().regex(/^[A-Z]{3}$/),
  timezone: z.string(),
  created_at: z.iso.datetime(),
});

export const AuthResponseSchema = z.strictObject({
  user: UserSchema,
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  token_type: z.literal("Bearer"),
  expires_in: z.number().int().positive(),
});

export const RefreshResponseSchema = z.strictObject({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  token_type: z.literal("Bearer"),
  expires_in: z.number().int().positive(),
});

export const LoginRequestSchema = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(1).max(128),
});

export const RegisterRequestSchema = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(8).max(128),
  currency_code: z.enum(["EGP", "USD", "EUR", "GBP", "SAR"]),
  timezone: z.string().min(1).max(64),
});

export type User = z.infer<typeof UserSchema>;
export type AuthResponse = z.infer<typeof AuthResponseSchema>;
