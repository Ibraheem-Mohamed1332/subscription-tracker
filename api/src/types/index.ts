import type { z } from "zod";
import type {
  ArchiveItemSchema,
  ArchiveResponseSchema,
  AuthResponseSchema,
  DashboardResponseSchema,
  DeviceRegisterRequestSchema,
  DeviceResponseSchema,
  LoginRequestSchema,
  PresetListResponseSchema,
  PresetResponseSchema,
  RegisterRequestSchema,
  ReminderListResponseSchema,
  ReminderResponseSchema,
  SubscriptionCreateRequestSchema,
  SubscriptionResponseSchema,
  SubscriptionUpdateRequestSchema,
  UserResponseSchema,
} from "../schemas/index.js";

export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;
export type LoginRequest = z.infer<typeof LoginRequestSchema>;
export type UserResponse = z.infer<typeof UserResponseSchema>;
export type AuthResponse = z.infer<typeof AuthResponseSchema>;
export type SubscriptionCreateRequest = z.infer<typeof SubscriptionCreateRequestSchema>;
export type SubscriptionUpdateRequest = z.infer<typeof SubscriptionUpdateRequestSchema>;
export type SubscriptionResponse = z.infer<typeof SubscriptionResponseSchema>;
export type ArchiveItem = z.infer<typeof ArchiveItemSchema>;
export type ArchiveResponse = z.infer<typeof ArchiveResponseSchema>;
export type PresetResponse = z.infer<typeof PresetResponseSchema>;
export type PresetListResponse = z.infer<typeof PresetListResponseSchema>;
export type DashboardResponse = z.infer<typeof DashboardResponseSchema>;
export type ReminderResponse = z.infer<typeof ReminderResponseSchema>;
export type ReminderListResponse = z.infer<typeof ReminderListResponseSchema>;
export type DeviceRegisterRequest = z.infer<typeof DeviceRegisterRequestSchema>;
export type DeviceResponse = z.infer<typeof DeviceResponseSchema>;
