import { localDateAtInstant } from "../../lib/date-time.js";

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

interface LocalDateParts {
  year: number;
  month: number;
  day: number;
}

export function addCycles(
  anchor: string,
  cycle: SavingsBillingCycle,
  k: number,
): string {
  const { year, month, day } = parseLocalDate(anchor);
  if (!Number.isSafeInteger(k) || k < 0) {
    throw new RangeError("Cycle count must be a non-negative safe integer");
  }
  if (cycle !== "monthly" && cycle !== "yearly") {
    throw new RangeError("Billing cycle is invalid");
  }

  const monthsToAdvance = cycle === "monthly" ? k : k * 12;
  if (!Number.isSafeInteger(monthsToAdvance)) {
    throw new RangeError("Cycle count exceeds the supported date range");
  }
  const targetMonthIndex = year * 12 + month - 1 + monthsToAdvance;
  const targetYear = Math.floor(targetMonthIndex / 12);
  const targetMonth = (targetMonthIndex % 12) + 1;
  if (targetYear < 1 || targetYear > 9999) {
    throw new RangeError("Cycle date is outside the supported calendar range");
  }

  const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
  return [
    String(targetYear).padStart(4, "0"),
    String(targetMonth).padStart(2, "0"),
    String(targetDay).padStart(2, "0"),
  ].join("-");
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

function cycleIndexAtOrBefore(
  anchor: string,
  date: string,
  cycle: SavingsBillingCycle,
): number {
  const anchorParts = parseLocalDate(anchor);
  const dateParts = parseLocalDate(date);
  if (date < anchor) {
    return -1;
  }

  let k = cycle === "monthly"
    ? (dateParts.year - anchorParts.year) * 12 + dateParts.month - anchorParts.month
    : dateParts.year - anchorParts.year;
  while (k > 0 && addCycles(anchor, cycle, k) > date) {
    k -= 1;
  }
  const maximumCycleIndex = cycle === "monthly"
    ? (9999 - anchorParts.year) * 12 + 12 - anchorParts.month
    : 9999 - anchorParts.year;
  while (k < maximumCycleIndex && addCycles(anchor, cycle, k + 1) <= date) {
    k += 1;
  }
  return k;
}

function parseLocalDate(value: string): LocalDateParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    throw new RangeError("Billing dates must use YYYY-MM-DD");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month)
  ) {
    throw new RangeError("Billing date is invalid");
  }
  return { year, month, day };
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leapYear ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}
