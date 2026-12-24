import type { QueryClient } from "@tanstack/react-query";
import { ApiResponseError, apiRequest } from "../../shared/api/client";
import { daysUntilInstant } from "../../shared/dates";
import {
  PresetListResponseSchema,
  QUERY_KEYS,
  SubscriptionListResponseSchema,
  SubscriptionResponseSchema,
  type Preset,
  type Subscription,
} from "./subscriptions.schemas";

export async function fetchAllSubscriptions(): Promise<Subscription[]> {
  const subscriptions: Subscription[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | null = null;

  for (;;) {
    const params = new URLSearchParams({ limit: "50" });
    if (cursor) params.set("cursor", cursor);
    const page = await apiRequest(
      `/subscriptions?${params.toString()}`,
      SubscriptionListResponseSchema,
      {},
      { authenticated: true },
    );
    if (!page) break;
    subscriptions.push(...page.data);
    if (!page.pagination.has_more) break;
    const nextCursor = page.pagination.next_cursor;
    if (!nextCursor || seenCursors.has(nextCursor)) {
      throw new ApiResponseError("The subscription list could not be paginated.");
    }
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }
  return subscriptions;
}

export function fetchSubscription(id: string): Promise<Subscription | undefined> {
  return apiRequest(
    `/subscriptions/${encodeURIComponent(id)}`,
    SubscriptionResponseSchema,
    {},
    { authenticated: true },
  );
}

export async function fetchPresetsForCancel(): Promise<Preset[]> {
  const response = await apiRequest(
    "/presets?limit=50",
    PresetListResponseSchema,
    {},
    { authenticated: false },
  );
  return response?.data ?? [];
}

export async function invalidateSubscriptionData(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.subscriptions }),
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard }),
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.archive }),
    queryClient.invalidateQueries({ queryKey: QUERY_KEYS.reminders }),
  ]);
}

export function isHttpsUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function resolveCancelUrl(
  subscription: Pick<Subscription, "cancel_url_override" | "preset_id">,
  presets: Preset[],
): string | null {
  if (isHttpsUrl(subscription.cancel_url_override)) {
    return subscription.cancel_url_override;
  }
  if (!subscription.preset_id) return null;
  const preset = presets.find((item) => item.id === subscription.preset_id);
  return isHttpsUrl(preset?.cancel_url) ? preset.cancel_url : null;
}

export function ratingLabel(rating: "essential" | "occasional" | "unused" | null): string {
  if (rating === "essential") return "Essential";
  if (rating === "occasional") return "Occasional";
  if (rating === "unused") return "Unused";
  return "Unrated";
}

export function formatBillingCycle(cycle: "monthly" | "yearly" | null): string {
  return cycle === "yearly" ? "yearly" : cycle === "monthly" ? "monthly" : "—";
}

export function trialDaysLeftLabel(instant: string | null): string | null {
  const days = daysUntilInstant(instant);
  if (days === null) return null;
  if (days <= 0) return "Ends today";
  return `${days} day${days === 1 ? "" : "s"} left`;
}

export function monthlyEquivalentMinor(subscription: Subscription): number {
  const amount = subscription.is_trial
    ? subscription.post_trial_price_minor ?? 0
    : subscription.price_minor ?? 0;
  const cycle = subscription.is_trial
    ? subscription.post_trial_cycle
    : subscription.billing_cycle;
  return cycle === "yearly" ? Math.floor(amount / 12) : amount;
}

export type SubscriptionFilter = "all" | "active" | "trial" | "paused";
export type SubscriptionSort = "renewal" | "price" | "name";

export function matchesFilter(subscription: Subscription, filter: SubscriptionFilter): boolean {
  if (filter === "all") return true;
  if (filter === "active") return subscription.status === "active" && !subscription.is_trial;
  if (filter === "trial") return subscription.status === "active" && subscription.is_trial;
  return subscription.status === "paused";
}

export function subscriptionFilterCounts(subscriptions: Subscription[]): Record<SubscriptionFilter, number> {
  return {
    all: subscriptions.length,
    active: subscriptions.filter((item) => matchesFilter(item, "active")).length,
    trial: subscriptions.filter((item) => matchesFilter(item, "trial")).length,
    paused: subscriptions.filter((item) => matchesFilter(item, "paused")).length,
  };
}

export function sortSubscriptions(
  subscriptions: Subscription[],
  sort: SubscriptionSort,
): Subscription[] {
  const copy = [...subscriptions];
  if (sort === "price") {
    copy.sort((left, right) =>
      monthlyEquivalentMinor(right) - monthlyEquivalentMinor(left) ||
      left.name.localeCompare(right.name) ||
      left.id.localeCompare(right.id),
    );
  } else if (sort === "name") {
    copy.sort((left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id));
  } else {
    copy.sort((left, right) =>
      left.current_period_end.localeCompare(right.current_period_end) ||
      left.name.localeCompare(right.name) ||
      left.id.localeCompare(right.id),
    );
  }
  return copy;
}
