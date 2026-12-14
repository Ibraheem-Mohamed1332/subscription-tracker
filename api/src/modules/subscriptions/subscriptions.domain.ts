import type { z } from "zod";
import {
  SubscriptionCreateRequestSchema,
  SubscriptionStatusSchema,
  SubscriptionUpdateRequestSchema,
} from "../../schemas/subscriptions.schema.js";

export type SubscriptionStatus = z.infer<typeof SubscriptionStatusSchema>;
export type SubscriptionCreateInput = z.infer<typeof SubscriptionCreateRequestSchema>;
export type SubscriptionUpdateInput = z.infer<typeof SubscriptionUpdateRequestSchema>;

export interface SubscriptionInvariantState {
  is_trial: boolean;
  status: SubscriptionStatus;
  billing_cycle: "monthly" | "yearly" | null;
  price_minor: number | string | null;
  current_period_end: string;
  billing_anchor_date: string;
  trial_ends_at: string | Date | null;
  post_trial_price_minor: number | string | null;
  post_trial_cycle: "monthly" | "yearly" | null;
  canceled_at: string | Date | null;
}

export class SubscriptionInvariantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SubscriptionInvariantError";
  }
}

export class InvalidSubscriptionTransitionError extends Error {
  constructor(from: SubscriptionStatus, to: SubscriptionStatus) {
    super(`Subscription cannot transition from ${from} to ${to}`);
    this.name = "InvalidSubscriptionTransitionError";
  }
}

export function assertSubscriptionInvariant(
  subscription: SubscriptionInvariantState,
): void {
  const canceledAtIsSet = subscription.canceled_at !== null;
  if ((subscription.status === "canceled") !== canceledAtIsSet) {
    throw new SubscriptionInvariantError(
      "Canceled subscriptions must have canceled_at, and other statuses must not",
    );
  }

  if (subscription.is_trial) {
    if (
      (subscription.status !== "active" && subscription.status !== "canceled") ||
      subscription.billing_cycle !== null ||
      subscription.price_minor !== null ||
      subscription.trial_ends_at === null ||
      !isSafeMinorAmount(subscription.post_trial_price_minor) ||
      subscription.post_trial_cycle === null
    ) {
      throw new SubscriptionInvariantError("Trial subscription terms are inconsistent");
    }
    return;
  }

  if (
    subscription.billing_cycle === null ||
    !isSafeMinorAmount(subscription.price_minor) ||
    subscription.trial_ends_at !== null ||
    subscription.post_trial_price_minor !== null ||
    subscription.post_trial_cycle !== null
  ) {
    throw new SubscriptionInvariantError("Paid subscription terms are inconsistent");
  }

  const periodEnd = dateValue(subscription.current_period_end);
  const anchorDate = dateValue(subscription.billing_anchor_date);
  if (periodEnd === null || anchorDate === null || periodEnd < anchorDate) {
    throw new SubscriptionInvariantError(
      "Paid subscription period end must not precede its billing anchor date",
    );
  }
}

export function transitionSubscriptionStatus(
  currentStatus: SubscriptionStatus,
  nextStatus: SubscriptionStatus,
  isTrial = false,
): SubscriptionStatus {
  if (currentStatus === nextStatus) {
    return currentStatus;
  }

  if (
    (isTrial && (currentStatus === "paused" || nextStatus === "paused")) ||
    currentStatus === "canceled" ||
    (currentStatus !== "active" && currentStatus !== "paused") ||
    (nextStatus !== "active" && nextStatus !== "paused" && nextStatus !== "canceled")
  ) {
    throw new InvalidSubscriptionTransitionError(currentStatus, nextStatus);
  }

  return nextStatus;
}

export function assertUpdatedSubscriptionInvariant(
  current: SubscriptionInvariantState,
  update: SubscriptionUpdateInput,
): void {
  assertSubscriptionInvariant({ ...current, ...update });
}

function isSafeMinorAmount(value: number | string | null): boolean {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0;
  }
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    return false;
  }
  return BigInt(value) <= BigInt(Number.MAX_SAFE_INTEGER);
}

function dateValue(value: string | Date): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value
    ? null
    : value;
}
