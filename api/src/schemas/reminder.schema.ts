import { z } from "zod";
import {
  IsoDateSchema,
  PaginationSchema,
  UtcInstantSchema,
  UuidSchema,
} from "./common.schema.js";
import { SubscriptionResponseSchema } from "./subscription.schema.js";

export const ReminderTypeSchema = z.enum(["trial_48h", "trial_24h", "renewal_7d", "renewal_2d", "renewal_1d"]);
export const ReminderStatusSchema = z.enum(["pending", "delivered", "canceled"]);

export const ReminderResponseSchema = z.strictObject({
  id: UuidSchema,
  subscription_id: UuidSchema,
  reminder_type: ReminderTypeSchema,
  target_cycle_date: IsoDateSchema,
  scheduled_at: UtcInstantSchema,
  status: ReminderStatusSchema,
  delivered_at: UtcInstantSchema.nullable(),
  read_at: UtcInstantSchema.nullable(),
  canceled_at: UtcInstantSchema.nullable(),
});

export const ReminderListResponseSchema = z.strictObject({
  data: z.array(ReminderResponseSchema),
  pagination: PaginationSchema,
});

export const ReminderListQuerySchema = z.strictObject({
  unread_only: z.union([z.boolean(), z.enum(["true", "false"])]).transform(
    (value) => value === true || value === "true",
  ).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).max(1024).optional(),
});

export const ReminderReadResponseSchema = z.strictObject({
  id: UuidSchema,
  read_at: UtcInstantSchema,
});

export const ReminderActionRequestSchema = z.strictObject({
  action: z.enum(["keep", "cancel"]),
});

export const ReminderActionResponseSchema = z.strictObject({
  reminder: ReminderResponseSchema,
  subscription: SubscriptionResponseSchema,
});
