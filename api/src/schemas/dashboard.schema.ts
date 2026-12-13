import { z } from "zod";
import { MoneyMinorSchema, UtcInstantSchema } from "./common.schema.js";
import { SubscriptionResponseSchema } from "./subscription.schema.js";

export const DashboardResponseSchema = z.strictObject({
  current_month_spend_minor: MoneyMinorSchema,
  currency_code: z.string().regex(/^[A-Z]{3}$/),
  upcoming_renewals: z.array(SubscriptionResponseSchema),
  generated_at: UtcInstantSchema,
});
