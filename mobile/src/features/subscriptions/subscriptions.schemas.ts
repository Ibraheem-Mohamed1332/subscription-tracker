import { z } from "zod";

export const CATEGORIES = [
  "Entertainment",
  "Shopping",
  "Productivity",
  "Health & Fitness",
  "Education",
  "Gaming",
  "Other",
] as const;

export const SubscriptionStatusSchema = z.enum(["active", "paused", "canceled"]);
export const BillingCycleSchema = z.enum(["monthly", "yearly"]);
export const ValueRatingSchema = z.enum(["essential", "occasional", "unused"]);
export type ValueRating = z.infer<typeof ValueRatingSchema>;

export const SubscriptionResponseSchema = z.object({
  id: z.uuid(),
  user_id: z.uuid(),
  preset_id: z.uuid().nullable(),
  name: z.string(),
  category: z.string(),
  notes: z.string().nullable(),
  cancel_url_override: z.string().nullable(),
  status: SubscriptionStatusSchema,
  billing_cycle: BillingCycleSchema.nullable(),
  price_minor: z.number().int().nonnegative().nullable(),
  current_period_end: z.string(),
  billing_anchor_date: z.string(),
  is_trial: z.boolean(),
  trial_ends_at: z.iso.datetime().nullable(),
  post_trial_price_minor: z.number().int().nonnegative().nullable(),
  post_trial_cycle: BillingCycleSchema.nullable(),
  value_rating: ValueRatingSchema.nullable(),
  canceled_at: z.iso.datetime().nullable(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
});
export type Subscription = z.infer<typeof SubscriptionResponseSchema>;

export const SubscriptionListResponseSchema = z.object({
  data: z.array(SubscriptionResponseSchema),
  pagination: z.object({
    next_cursor: z.string().nullable(),
    has_more: z.boolean(),
  }),
});
export type SubscriptionPage = z.infer<typeof SubscriptionListResponseSchema>;

export const SubscriptionCreateRequestSchema = z.discriminatedUnion("is_trial", [
  z.strictObject({
    is_trial: z.literal(false),
    preset_id: z.uuid().nullable().optional(),
    name: z.string().trim().min(1, "Enter a name.").max(120),
    category: z.string().trim().min(1, "Choose a category.").max(80),
    price_minor: z.number().int().nonnegative(),
    billing_cycle: BillingCycleSchema,
    current_period_end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a renewal date."),
    notes: z.string().nullable().optional(),
    cancel_url_override: z.url().startsWith("https://").nullable().optional(),
    value_rating: ValueRatingSchema.nullable().optional(),
  }),
  z.strictObject({
    is_trial: z.literal(true),
    preset_id: z.uuid().nullable().optional(),
    name: z.string().trim().min(1, "Enter a name.").max(120),
    category: z.string().trim().min(1, "Choose a category.").max(80),
    trial_ends_at: z.iso.datetime(),
    post_trial_price_minor: z.number().int().nonnegative(),
    post_trial_cycle: BillingCycleSchema,
    notes: z.string().nullable().optional(),
    cancel_url_override: z.url().startsWith("https://").nullable().optional(),
    value_rating: ValueRatingSchema.nullable().optional(),
  }),
]);

export const SubscriptionUpdateRequestSchema = z.strictObject({
  preset_id: z.uuid().nullable().optional(),
  name: z.string().trim().min(1).max(120).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  notes: z.string().nullable().optional(),
  cancel_url_override: z.url().startsWith("https://").nullable().optional(),
  current_period_end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  billing_cycle: BillingCycleSchema.nullable().optional(),
  price_minor: z.number().int().nonnegative().nullable().optional(),
  trial_ends_at: z.iso.datetime().nullable().optional(),
  post_trial_price_minor: z.number().int().nonnegative().nullable().optional(),
  post_trial_cycle: BillingCycleSchema.nullable().optional(),
  value_rating: ValueRatingSchema.nullable().optional(),
});

export const SubscriptionStatusUpdateRequestSchema = z.strictObject({
  status: z.enum(["active", "paused"]),
});

export const SavingsEstimateSchema = z.object({
  estimated_cumulative_savings_minor: z.number().int().nonnegative(),
  currency_code: z.string().regex(/^[A-Z]{3}$/),
  estimate_as_of: z.iso.datetime(),
});

export const ArchiveItemSchema = z.object({
  subscription: SubscriptionResponseSchema,
  savings: SavingsEstimateSchema,
});

export const ArchiveResponseSchema = z.object({
  data: z.array(ArchiveItemSchema),
  total_estimated_savings_minor: z.number().int().nonnegative(),
  canceled_count: z.number().int().nonnegative(),
});

export const SubscriptionCancelResponseSchema = z.object({
  subscription: SubscriptionResponseSchema,
  archive: SavingsEstimateSchema,
});

export const SubscriptionSimulatorRequestSchema = z.strictObject({
  subscription_ids: z.array(z.uuid()).min(1).max(100),
});

export const SubscriptionSimulatorResponseSchema = z.object({
  selected_count: z.number().int().min(1).max(100),
  currency_code: z.string().regex(/^[A-Z]{3}$/),
  monthly_savings_minor: z.number().int().nonnegative(),
  annual_savings_minor: z.number().int().nonnegative(),
  remaining_monthly_spend_minor: z.number().int().nonnegative(),
});

export const PresetSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  icon: z.string(),
  category: z.string(),
  cancel_url: z.string().nullable(),
  last_verified_date: z.string().nullable(),
});
export type Preset = z.infer<typeof PresetSchema>;

export const PresetListResponseSchema = z.object({
  data: z.array(PresetSchema),
});

export const DashboardResponseSchema = z.object({
  currency_code: z.string().regex(/^[A-Z]{3}$/),
  summary: z.object({
    monthly_spend_minor: z.number().int().nonnegative(),
    annualized_spend_minor: z.number().int().nonnegative(),
    potential_monthly_spend_minor: z.number().int().nonnegative(),
    potential_annualized_spend_minor: z.number().int().nonnegative(),
    active_count: z.number().int().nonnegative(),
    trial_count: z.number().int().nonnegative(),
  }),
  categories: z.array(z.object({
    category: z.string(),
    monthly_spend_minor: z.number().int().nonnegative(),
  })),
  exceptions: z.object({
    expiring_trials: z.array(SubscriptionResponseSchema),
    upcoming_renewals: z.array(SubscriptionResponseSchema),
    low_value_subscriptions: z.array(SubscriptionResponseSchema),
  }),
});
export type Dashboard = z.infer<typeof DashboardResponseSchema>;

export const QUERY_KEYS = {
  dashboard: ["dashboard"] as const,
  subscriptions: ["subscriptions"] as const,
  subscription: (id: string) => ["subscriptions", "detail", id] as const,
  simulator: ["simulator"] as const,
  archive: ["archive"] as const,
  reminders: ["reminders"] as const,
  presets: ["presets"] as const,
};
