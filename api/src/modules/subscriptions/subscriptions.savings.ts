import { localDateAtInstant } from "../../lib/date-time.js";
import {
  addCycles,
  cycleIndexAtOrBefore,
  daysInMonth,
  parseLocalDate,
} from "../../lib/billing-dates.js";

const MAX_SAFE_MINOR_AMOUNT = BigInt(Number.MAX_SAFE_INTEGER);

export type SavingsBillingCycle = "monthly" | "yearly";

export interface SavingsSubscription {
  is_trial: boolean;
  price_minor: string | null;
  billing_cycle: SavingsBillingCycle | null;
  billing_anchor_date: string;
  trial_ends_at: Date | string | null;
  post_trial_price_minor: string | null;
  post_trial_cycle: SavingsBillingCycle | null;
  canceled_at: Date | string | null;
}

export function estimateCumulativeSavingsMinor(
  subscription: SavingsSubscription,
  timezone: string,
  estimateAsOf: Date,
): number {
  if (subscription.canceled_at === null) {
    throw new Error("Canceled subscription is missing canceled_at");
  }

  const canceledAt = toInstant(subscription.canceled_at);
  const canceledLocalDate = localDateAtInstant(canceledAt, timezone);
  const todayLocalDate = localDateAtInstant(estimateAsOf, timezone);
  const { anchor, cycle, price } = effectiveTerms(subscription, timezone);

  if (canceledLocalDate >= todayLocalDate) {
    return 0;
  }

  const firstCycle = Math.max(
    0,
    cycleIndexAtOrBefore(anchor, canceledLocalDate, cycle) + 1,
  );
  const lastCycle = cycleIndexAtOrBefore(anchor, todayLocalDate, cycle);
  if (lastCycle < firstCycle) {
    return 0;
  }

  const chargeCount = BigInt(lastCycle - firstCycle + 1);
  const estimate = price * chargeCount;
  if (estimate > MAX_SAFE_MINOR_AMOUNT) {
    throw new RangeError("Estimated savings exceed the safe integer range");
  }
  return Number(estimate);
}

function effectiveTerms(
  subscription: SavingsSubscription,
  timezone: string,
): { anchor: string; cycle: SavingsBillingCycle; price: bigint } {
  if (subscription.is_trial) {
    if (
      subscription.trial_ends_at === null ||
      subscription.post_trial_cycle === null
    ) {
      throw new Error("Stored trial terms are inconsistent");
    }
    return {
      anchor: localDateAtInstant(toInstant(subscription.trial_ends_at), timezone),
      cycle: subscription.post_trial_cycle,
      price: toSafeMinorAmount(subscription.post_trial_price_minor),
    };
  }

  if (subscription.billing_cycle === null) {
    throw new Error("Stored paid subscription terms are inconsistent");
  }
  parseLocalDate(subscription.billing_anchor_date);
  return {
    anchor: subscription.billing_anchor_date,
    cycle: subscription.billing_cycle,
    price: toSafeMinorAmount(subscription.price_minor),
  };
}

function toSafeMinorAmount(value: string | null): bigint {
  if (value === null || !/^\d+$/.test(value)) {
    throw new Error("Stored subscription pricing is inconsistent");
  }
  const amount = BigInt(value);
  if (amount > MAX_SAFE_MINOR_AMOUNT) {
    throw new RangeError("Stored subscription amount is outside the safe integer range");
  }
  return amount;
}

function toInstant(value: Date | string): Date {
  const instant = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(instant.getTime())) {
    throw new Error("Stored subscription timestamp is invalid");
  }
  return instant;
}


