import { z } from "zod";
import { IsoDateSchema, MoneyMinorSchema, UtcInstantSchema, UuidSchema } from "./common.schema.js";

export const SubscriptionStatusSchema = z.enum(["active", "paused", "canceled"]);
export const BillingCycleSchema = z.enum(["monthly", "yearly"]);
export const ValueRatingSchema = z.enum(["essential", "occasional", "unused"]);

const SubscriptionBaseFields = {
  preset_id: UuidSchema.nullable().optional(),
  name: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(80),
  notes: z.string().nullable().optional(),
  cancel_url_override: z.url().startsWith("https://").nullable().optional(),
  current_period_end: IsoDateSchema,
  billing_anchor_date: IsoDateSchema,
  value_rating: ValueRatingSchema.nullable().optional(),
};

export const SubscriptionCreateRequestSchema = z.discriminatedUnion("is_trial", [
  z.strictObject({
    ...SubscriptionBaseFields,
    is_trial: z.literal(true),
    status: z.literal("active"),
    billing_cycle: z.null(),
    price_minor: z.null(),
    trial_ends_at: UtcInstantSchema,
    post_trial_price_minor: MoneyMinorSchema,
    post_trial_cycle: BillingCycleSchema,
  }),
  z.strictObject({
    ...SubscriptionBaseFields,
    is_trial: z.literal(false),
    status: z.enum(["active", "paused"]),
    billing_cycle: BillingCycleSchema,
    price_minor: MoneyMinorSchema,
    trial_ends_at: z.null(),
    post_trial_price_minor: z.null(),
    post_trial_cycle: z.null(),
  }).superRefine((value, context) => {
    if (value.current_period_end < value.billing_anchor_date) {
      context.addIssue({ code: "custom", message: "Period end must not precede the billing anchor date", path: ["current_period_end"] });
    }
  }),
]);

export const SubscriptionUpdateRequestSchema = z.strictObject({
  name: SubscriptionBaseFields.name.optional(),
  category: SubscriptionBaseFields.category.optional(),
  notes: SubscriptionBaseFields.notes,
  cancel_url_override: SubscriptionBaseFields.cancel_url_override,
  status: SubscriptionStatusSchema.optional(),
  value_rating: ValueRatingSchema.nullable().optional(),
});

export const SubscriptionResponseSchema = z.strictObject({
  id: UuidSchema,
  user_id: UuidSchema,
  preset_id: UuidSchema.nullable(),
  name: z.string(),
  category: z.string(),
  notes: z.string().nullable(),
  cancel_url_override: z.string().nullable(),
  status: SubscriptionStatusSchema,
  billing_cycle: BillingCycleSchema.nullable(),
  price_minor: MoneyMinorSchema.nullable(),
  current_period_end: IsoDateSchema,
  billing_anchor_date: IsoDateSchema,
  is_trial: z.boolean(),
  trial_ends_at: UtcInstantSchema.nullable(),
  post_trial_price_minor: MoneyMinorSchema.nullable(),
  post_trial_cycle: BillingCycleSchema.nullable(),
  value_rating: ValueRatingSchema.nullable(),
  canceled_at: UtcInstantSchema.nullable(),
  created_at: UtcInstantSchema,
  updated_at: UtcInstantSchema,
});

export const ArchiveItemSchema = z.strictObject({
  subscription: SubscriptionResponseSchema,
  estimated_cumulative_savings_minor: MoneyMinorSchema,
});

export const ArchiveResponseSchema = z.strictObject({
  items: z.array(ArchiveItemSchema),
  pagination: z.strictObject({
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});
