import type { SubscriptionRecord } from "../subscriptions/subscriptions.repository.js";

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;
const MAX_SAFE_MINOR_AMOUNT = BigInt(Number.MAX_SAFE_INTEGER);

export interface DashboardSnapshot {
  currency_code: string;
  timezone: string;
  subscriptions: SubscriptionRecord[];
}

export interface DashboardAggregation {
  currency_code: string;
  summary: {
    monthly_spend_minor: number;
    annualized_spend_minor: number;
    potential_monthly_spend_minor: number;
    potential_annualized_spend_minor: number;
  };
  categories: Array<{ category: string; monthly_spend_minor: number }>;
  exceptions: {
    expiring_trials: SubscriptionRecord[];
    upcoming_renewals: SubscriptionRecord[];
    low_value_subscriptions: SubscriptionRecord[];
  };
}

export function aggregateDashboard(
  snapshot: DashboardSnapshot,
  now: Date,
): DashboardAggregation {
  const activePaid = snapshot.subscriptions.filter(
    (subscription) => subscription.status === "active" && !subscription.is_trial,
  );
  const eligible = snapshot.subscriptions.filter(
    (subscription) => subscription.status === "active",
  );

  let monthlySpend = 0n;
  let potentialMonthlySpend = 0n;
  const categoryTotals = new Map<string, bigint>();
  for (const subscription of activePaid) {
    const monthlyAmount = monthlyEquivalent(
      subscription.price_minor,
      subscription.billing_cycle,
    );
    monthlySpend += monthlyAmount;
    categoryTotals.set(
      subscription.category,
      (categoryTotals.get(subscription.category) ?? 0n) + monthlyAmount,
    );
  }
  for (const subscription of eligible) {
    potentialMonthlySpend += subscription.is_trial
      ? monthlyEquivalent(subscription.post_trial_price_minor, subscription.post_trial_cycle)
      : monthlyEquivalent(subscription.price_minor, subscription.billing_cycle);
  }

  const today = localDate(now, snapshot.timezone);
  const endDate = addCalendarDays(today, 7);
  const trialWindowEnd = now.getTime() + 7 * DAY_IN_MILLISECONDS;
  const expiringTrials = eligible
    .filter((subscription) =>
      subscription.is_trial &&
      subscription.trial_ends_at !== null &&
      subscription.trial_ends_at.getTime() >= now.getTime() &&
      subscription.trial_ends_at.getTime() < trialWindowEnd
    )
    .sort((left, right) =>
      (left.trial_ends_at?.getTime() ?? 0) - (right.trial_ends_at?.getTime() ?? 0) ||
      compareText(left.id, right.id)
    );
  const upcomingRenewals = activePaid
    .filter((subscription) =>
      subscription.current_period_end >= today &&
      subscription.current_period_end < endDate
    )
    .sort((left, right) =>
      compareText(left.current_period_end, right.current_period_end) ||
      compareText(left.id, right.id)
    );
  const lowValueSubscriptions = snapshot.subscriptions
    .filter((subscription) =>
      subscription.status !== "canceled" &&
      (subscription.value_rating === "occasional" ||
        subscription.value_rating === "unused")
    )
    .sort((left, right) =>
      compareText(left.category, right.category) ||
      compareText(left.name, right.name) ||
      compareText(left.id, right.id)
    );

  const monthlySpendMinor = toSafeMinorAmount(monthlySpend);
  const potentialMonthlySpendMinor = toSafeMinorAmount(potentialMonthlySpend);
  return {
    currency_code: snapshot.currency_code,
    summary: {
      monthly_spend_minor: monthlySpendMinor,
      annualized_spend_minor: toSafeMinorAmount(BigInt(monthlySpendMinor) * 12n),
      potential_monthly_spend_minor: potentialMonthlySpendMinor,
      potential_annualized_spend_minor: toSafeMinorAmount(
        BigInt(potentialMonthlySpendMinor) * 12n,
      ),
    },
    categories: [...categoryTotals.entries()]
      .map(([category, amount]) => ({
        category,
        monthly_spend_minor: toSafeMinorAmount(amount),
      }))
      .sort((left, right) =>
        right.monthly_spend_minor - left.monthly_spend_minor ||
        compareText(left.category, right.category)
      ),
    exceptions: {
      expiring_trials: expiringTrials,
      upcoming_renewals: upcomingRenewals,
      low_value_subscriptions: lowValueSubscriptions,
    },
  };
}

function monthlyEquivalent(
  amount: string | null,
  cycle: "monthly" | "yearly" | null,
): bigint {
  if (amount === null || cycle === null || !/^\d+$/.test(amount)) {
    throw new Error("Stored subscription pricing is inconsistent");
  }
  const minorAmount = BigInt(amount);
  if (minorAmount > MAX_SAFE_MINOR_AMOUNT) {
    throw new Error("Stored subscription amount is outside the safe integer range");
  }
  return cycle === "yearly" ? (minorAmount + 6n) / 12n : minorAmount;
}

function toSafeMinorAmount(amount: bigint): number {
  if (amount < 0n || amount > MAX_SAFE_MINOR_AMOUNT) {
    throw new Error("Dashboard amount is outside the safe integer range");
  }
  return Number(amount);
}

function localDate(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  return `${values.get("year")}-${values.get("month")}-${values.get("day")}`;
}

function addCalendarDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00.000Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
