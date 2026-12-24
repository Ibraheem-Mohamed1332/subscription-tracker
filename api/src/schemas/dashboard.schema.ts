import { z } from "zod";
import { MoneyMinorSchema } from "./common.schema.js";
import { SubscriptionResponseSchema } from "./subscription.schema.js";

export const DashboardSummarySchema = z.strictObject({
  monthly_spend_minor: MoneyMinorSchema,
  annualized_spend_minor: MoneyMinorSchema,
  potential_monthly_spend_minor: MoneyMinorSchema,
  potential_annualized_spend_minor: MoneyMinorSchema,
  active_count: z.number().int().min(0),
  trial_count: z.number().int().min(0),
});

export const DashboardCategorySchema = z.strictObject({
  category: z.string(),
  monthly_spend_minor: MoneyMinorSchema,
});

export const DashboardExceptionsSchema = z.strictObject({
  expiring_trials: z.array(SubscriptionResponseSchema),
  upcoming_renewals: z.array(SubscriptionResponseSchema),
  low_value_subscriptions: z.array(SubscriptionResponseSchema),
});

export const DashboardResponseSchema = z.strictObject({
  currency_code: z.string().regex(/^[A-Z]{3}$/),
  summary: DashboardSummarySchema,
  categories: z.array(DashboardCategorySchema),
  exceptions: DashboardExceptionsSchema,
});
