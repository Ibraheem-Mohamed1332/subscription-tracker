import { z } from "zod";
import {
  CurrencyCodeSchema,
  IsoDateSchema,
  MoneyMinorSchema,
  PaginationSchema,
  UtcInstantSchema,
  UuidSchema,
} from "./common.schema.js";

export const SubscriptionStatusSchema = z.enum(["active", "paused", "canceled"]);
export const BillingCycleSchema = z.enum(["monthly", "yearly"]);
export const ValueRatingSchema = z.enum(["essential", "occasional", "unused"]);

const SubscriptionBaseFields = {
  preset_id: UuidSchema.nullable().optional(),
  name: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(80),
  notes: z.string().nullable().optional(),
  cancel_url_override: z.url().startsWith("https://").nullable().optional(),
  value_rating: ValueRatingSchema.nullable().optional(),
};

export const SubscriptionCreateRequestSchema = z.discriminatedUnion("is_trial", [
  z.strictObject({
    ...SubscriptionBaseFields,
    is_trial: z.literal(false),
    current_period_end: IsoDateSchema,
    billing_cycle: BillingCycleSchema,
    price_minor: MoneyMinorSchema,
  }),
  z.strictObject({
    ...SubscriptionBaseFields,
    is_trial: z.literal(true),
    trial_ends_at: UtcInstantSchema,
    post_trial_price_minor: MoneyMinorSchema,
    post_trial_cycle: BillingCycleSchema,
  }),
]);

export const SubscriptionUpdateRequestSchema = z.strictObject({
  preset_id: UuidSchema.nullable().optional(),
  name: SubscriptionBaseFields.name.optional(),
  category: SubscriptionBaseFields.category.optional(),
  notes: SubscriptionBaseFields.notes,
  cancel_url_override: SubscriptionBaseFields.cancel_url_override,
  current_period_end: IsoDateSchema.optional(),
  billing_cycle: BillingCycleSchema.nullable().optional(),
  price_minor: MoneyMinorSchema.nullable().optional(),
  trial_ends_at: UtcInstantSchema.nullable().optional(),
  post_trial_price_minor: MoneyMinorSchema.nullable().optional(),
  post_trial_cycle: BillingCycleSchema.nullable().optional(),
  value_rating: ValueRatingSchema.nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, {
  message: "At least one mutable field must be provided",
});

export const SubscriptionStatusUpdateRequestSchema = z.strictObject({
  status: z.enum(["active", "paused"]),
});

export const SubscriptionListQuerySchema = z.strictObject({
  status: SubscriptionStatusSchema.optional(),
  category: z.string().trim().min(1).max(80).optional(),
  is_trial: z.union([z.boolean(), z.enum(["true", "false"])]).transform(
    (value) => value === true || value === "true",
  ).optional(),
  value_rating: ValueRatingSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).max(1024).optional(),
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

export const SubscriptionListResponseSchema = z.strictObject({
  data: z.array(SubscriptionResponseSchema),
  pagination: PaginationSchema,
});

export const SavingsEstimateSchema = z.strictObject({
  estimated_cumulative_savings_minor: MoneyMinorSchema,
  currency_code: CurrencyCodeSchema,
  estimate_as_of: UtcInstantSchema,
});

export const ArchiveItemSchema = z.strictObject({
  subscription: SubscriptionResponseSchema,
  savings: SavingsEstimateSchema,
});

export const ArchiveResponseSchema = z.strictObject({
  data: z.array(ArchiveItemSchema),
});

export const SubscriptionCancelResponseSchema = z.strictObject({
  subscription: SubscriptionResponseSchema,
  archive: SavingsEstimateSchema,
});

export const SubscriptionSimulatorRequestSchema = z.strictObject({
  subscription_ids: z.array(UuidSchema).min(1).max(100).superRefine((ids, context) => {
    const seen = new Set<string>();
    ids.forEach((id, index) => {
      const normalizedId = id.toLowerCase();
      if (seen.has(normalizedId)) {
        context.addIssue({
          code: "custom",
          message: "Subscription IDs must be unique.",
          path: [index],
        });
      } else {
        seen.add(normalizedId);
      }
    });
  }),
});

export const SubscriptionSimulatorResponseSchema = z.strictObject({
  selected_count: z.number().int().min(1).max(100),
  currency_code: CurrencyCodeSchema,
  monthly_savings_minor: MoneyMinorSchema,
  annual_savings_minor: MoneyMinorSchema,
  remaining_monthly_spend_minor: MoneyMinorSchema,
});
