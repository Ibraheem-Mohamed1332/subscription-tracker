import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiHttpError, ApiNetworkError } from "../../shared/api/client";
import { SelectField } from "../../shared/components/form-controls";
import { formatMoneyMinor } from "../../shared/money";
import { colors, radii, spacing } from "../../shared/theme";
import { useSession } from "../auth/session-context";
import {
  QUERY_KEYS,
  type Subscription,
} from "./subscriptions.schemas";
import {
  fetchAllSubscriptions,
  formatBillingCycle,
  matchesFilter,
  sortSubscriptions,
  subscriptionFilterCounts,
  trialDaysLeftLabel,
  type SubscriptionFilter,
  type SubscriptionSort,
} from "./subscriptions.api";

const FILTERS: Array<{ value: SubscriptionFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "trial", label: "Trial" },
  { value: "paused", label: "Paused" },
];

const SORT_OPTIONS = [
  { value: "renewal", label: "Renewal date" },
  { value: "price", label: "Price" },
  { value: "name", label: "Name" },
];

function describeError(error: unknown): string {
  if (error instanceof ApiNetworkError) return error.message;
  if (error instanceof ApiHttpError) return error.message;
  return "Couldn't load your subscriptions. Please try again.";
}

function statusLabel(subscription: Subscription): string {
  if (subscription.is_trial) return subscription.status === "active" ? "Trial" : "Trial · Paused";
  if (subscription.status === "paused") return "Paused";
  if (subscription.status === "canceled") return "Canceled";
  return "Active";
}

function SubscriptionCard({
  subscription,
  currencyCode,
  onPress,
}: {
  subscription: Subscription;
  currencyCode: string;
  onPress: () => void;
}) {
  const amount = subscription.is_trial
    ? formatMoneyMinor(subscription.post_trial_price_minor ?? 0, currencyCode)
    : formatMoneyMinor(subscription.price_minor ?? 0, currencyCode);
  const cycle = subscription.is_trial
    ? subscription.post_trial_cycle
    : subscription.billing_cycle;
  const dateLabel = subscription.is_trial ? "Trial ends" : "Renews";
  const daysLeft = subscription.is_trial ? trialDaysLeftLabel(subscription.trial_ends_at) : null;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed ? styles.pressed : null]}
    >
      <View style={styles.cardTop}>
        <Text style={styles.name} numberOfLines={1}>{subscription.name}</Text>
        <View style={[styles.badge, subscription.is_trial ? styles.trialBadge : null]}>
          <Text style={[styles.badgeText, subscription.is_trial ? styles.trialBadgeText : null]}>
            {statusLabel(subscription)}
          </Text>
        </View>
      </View>
      <Text style={styles.meta}>{subscription.category}</Text>
      <View style={styles.cardBottom}>
        <View>
          <Text style={styles.amount}>{amount} <Text style={styles.cycle}>{cycle ? `/ ${formatBillingCycle(cycle)}` : ""}</Text></Text>
          {subscription.is_trial ? <Text style={styles.meta}>after trial</Text> : null}
        </View>
        <Text style={styles.date}>
          {dateLabel} {subscription.current_period_end}{daysLeft ? ` · ${daysLeft}` : ""}
        </Text>
      </View>
    </Pressable>
  );
}

export function SubsScreen() {
  const router = useRouter();
  const { user } = useSession();
  const [filter, setFilter] = useState<SubscriptionFilter>("all");
  const [sort, setSort] = useState<SubscriptionSort>("renewal");
  const subscriptionsQuery = useQuery({
    queryKey: QUERY_KEYS.subscriptions,
    queryFn: fetchAllSubscriptions,
  });

  const subscriptions = subscriptionsQuery.data ?? [];
  const counts = useMemo(() => subscriptionFilterCounts(subscriptions), [subscriptions]);
  const visible = useMemo(
    () => sortSubscriptions(subscriptions.filter((item) => matchesFilter(item, filter)), sort),
    [subscriptions, filter, sort],
  );
  const currencyCode = user?.currency_code ?? "USD";
  const refreshing = subscriptionsQuery.isRefetching && !subscriptionsQuery.isPending;

  return (
    <SafeAreaView edges={["top"]} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            colors={[colors.primary]}
            onRefresh={() => void subscriptionsQuery.refetch()}
            refreshing={refreshing}
          />
        }
      >
        <View style={styles.header}>
          <Text style={styles.heading}>Subscriptions</Text>
          <Pressable
            accessibilityLabel="Add subscription"
            accessibilityRole="button"
            onPress={() => router.push("/(app)/add")}
            style={styles.addButton}
          >
            <Text style={styles.addButtonText}>+ Add</Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.filterRow}
          horizontal
          showsHorizontalScrollIndicator={false}
        >
          {FILTERS.map((item) => {
            const active = filter === item.value;
            return (
              <Pressable
                accessibilityRole="button"
                key={item.value}
                onPress={() => setFilter(item.value)}
                style={[styles.chip, active ? styles.chipActive : null]}
              >
                <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>
                  {item.label} ({counts[item.value]})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.sortRow}>
          <Text style={styles.sortLabel}>Sort by</Text>
          <View style={styles.sortControl}>
            <SelectField
              label="Sort subscriptions"
              onChange={(value) => setSort(value as SubscriptionSort)}
              options={SORT_OPTIONS}
              value={sort}
            />
          </View>
        </View>

        {subscriptionsQuery.isPending ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.stateText}>Loading subscriptions…</Text>
          </View>
        ) : subscriptionsQuery.isError && !subscriptionsQuery.data ? (
          <View style={styles.stateCard}>
            <Text style={styles.stateTitle}>Couldn&apos;t load subscriptions</Text>
            <Text style={styles.stateText}>{describeError(subscriptionsQuery.error)}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void subscriptionsQuery.refetch()}
              style={styles.retryButton}
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : visible.length === 0 ? (
          <View style={styles.stateCard}>
            <Text style={styles.stateTitle}>
              {subscriptions.length === 0 ? "No subscriptions yet" : `No ${filter === "all" ? "" : FILTERS.find((item) => item.value === filter)?.label.toLowerCase() + " "}subscriptions`}
            </Text>
            <Text style={styles.stateText}>
              {subscriptions.length === 0
                ? "Add a plan to start tracking renewals."
                : "Try another filter."}
            </Text>
            {subscriptions.length === 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/(app)/add")}
                style={styles.retryButton}
              >
                <Text style={styles.retryText}>Add a subscription</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={styles.list}>
            {visible.map((subscription) => (
              <SubscriptionCard
                currencyCode={currencyCode}
                key={subscription.id}
                onPress={() =>
                  router.push({
                    pathname: "/(app)/subscription/[id]",
                    params: { id: subscription.id },
                  })
                }
                subscription={subscription}
              />
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: colors.background, flex: 1 },
  content: { paddingBottom: spacing.large, paddingHorizontal: spacing.page, paddingTop: spacing.small },
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: spacing.medium,
  },
  heading: { color: colors.text, fontSize: 28, fontWeight: "700" },
  addButton: {
    alignItems: "center",
    backgroundColor: colors.primary,
    borderRadius: radii.button,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 18,
  },
  addButtonText: { color: colors.onPrimary, fontSize: 15, fontWeight: "700" },
  filterRow: { gap: 8, paddingBottom: spacing.medium },
  chip: {
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.pill,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 40,
    paddingHorizontal: 14,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: colors.onPrimary },
  sortRow: { alignItems: "flex-start", flexDirection: "row", marginBottom: 4 },
  sortLabel: { color: colors.mutedText, fontSize: 13, marginRight: 10, marginTop: 4 },
  sortControl: { flex: 1 },
  list: { gap: 10, marginTop: spacing.small },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    padding: spacing.medium,
  },
  pressed: { opacity: 0.7 },
  cardTop: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  name: { color: colors.text, flex: 1, fontSize: 16, fontWeight: "700", marginRight: 8 },
  badge: {
    backgroundColor: colors.successBackground,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  trialBadge: { backgroundColor: "#FCE7DC" },
  badgeText: { color: colors.successText, fontSize: 11, fontWeight: "700" },
  trialBadgeText: { color: colors.primary },
  meta: { color: colors.mutedText, fontSize: 12, marginTop: 3 },
  cardBottom: {
    alignItems: "flex-end",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 10,
  },
  amount: { color: colors.text, fontSize: 15, fontWeight: "700" },
  cycle: { color: colors.mutedText, fontSize: 12, fontWeight: "400" },
  date: { color: colors.mutedText, fontSize: 12 },
  stateCard: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    padding: spacing.section,
  },
  stateTitle: { color: colors.text, fontSize: 16, fontWeight: "700", marginBottom: 6, textAlign: "center" },
  stateText: { color: colors.mutedText, fontSize: 13, lineHeight: 19, marginTop: 6, textAlign: "center" },
  retryButton: {
    alignItems: "center",
    backgroundColor: colors.primary,
    borderRadius: radii.button,
    justifyContent: "center",
    marginTop: 14,
    minHeight: 48,
    paddingHorizontal: 20,
  },
  retryText: { color: colors.onPrimary, fontSize: 14, fontWeight: "700" },
});
