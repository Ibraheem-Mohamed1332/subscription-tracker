import { z } from "zod";
import { UtcInstantSchema, UuidSchema } from "./common.schema.js";

export const DeviceRegisterRequestSchema = z.strictObject({
  device_id: UuidSchema,
  platform: z.literal("android"),
  push_token: z.string().min(1),
});

export const DeviceResponseSchema = z.strictObject({
  id: UuidSchema,
  device_id: UuidSchema,
  platform: z.literal("android"),
  is_active: z.boolean(),
  last_seen_at: UtcInstantSchema.nullable(),
  invalidated_at: UtcInstantSchema.nullable(),
});

export const DeviceListResponseSchema = z.strictObject({
  data: z.array(DeviceResponseSchema),
});
