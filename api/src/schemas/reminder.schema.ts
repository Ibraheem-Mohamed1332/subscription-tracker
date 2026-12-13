import { z } from "zod";
import { IsoDateSchema, UtcInstantSchema, UuidSchema } from "./common.schema.js";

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
  items: z.array(ReminderResponseSchema),
});
