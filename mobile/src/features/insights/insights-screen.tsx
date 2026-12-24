import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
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
import { ApiHttpError, ApiNetworkError, apiRequest } from "../../shared/api/client";
import { useDebouncedValue } from "../../shared/hooks/use-debounced-value";
import { formatMoneyMinor } from "../../shared/money";
import { colors, radii, spacing } from "../../shared/theme";
import { useSession } from "../auth/session-context";
import {
  fetchAllSubscriptions,
  formatBillingCycle,
  ratingLabel,
} from "../subscriptions/subscriptions.api";
import {
  DashboardResponseSchema,
  QUERY_KEYS,
  SubscriptionSimulatorRequestSchema,
  SubscriptionSimulatorResponseSchema,
  type Subscription,
  type ValueRating,
} from "../subscriptions/subscriptions.schemas";

function describeError(error: unknown): string {
  if (error instanceof ApiNetworkError) return error.message;
  if (error instanceof ApiHttpError) return error.message;
  return "Please try again.";
}

function ratingPriority(rating: ValueRating | null): number {
  if (rating === "unused") return 0;
  if (rating === "occasional") return 1;
  if (rating === null) return 2;
  return 3;
}

function sortLowValueFirst(subscriptions: Subscription[]): Subscription[] {
  return [...subscriptions].sort((left, right) =>
    ratingPriority(left.value_rating) - ratingPriority(right.value_rating) ||
    left.name.localeCompare(right.name) ||
    left.id.localeCompare(right.id),
  );
}

function SimulatorRow({
  subscription,
  currencyCode,
  selected,
  onToggle,
  onOpenDetail,
}: {
  subscription: Subscription;
  currencyCode: string;
  selected: boolean;
  onToggle: () => void;
  onOpenDetail: () => void;
}) {
  return (
    <View style={styles.simRow}>
      <Pressable
        accessibilityLabel={`Select ${subscription.name}`}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        onPress={onToggle}
        style={styles.checkboxHit}
      >
        <View style={[styles.checkbox, selected ? styles.checkboxChecked : null]}>
          {selected ? <Text style={styles.checkboxMark}>✓</Text> : null}
        </View>
      </Pressable>
      <View style={styles.simRowText}>
        <Text style={styles.simName}>{subscription.name}</Text>
        <Text style={styles.simMeta}>
          {formatMoneyMinor(subscription.price_minor ?? 0, currencyCode)} / {formatBillingCycle(subscription.billing_cycle)} · {ratingLabel(subscription.value_rating)}
        </Text>
        {subscription.value_rating === "unused" ? (
          <Text style={styles.lowValueTag}>Low-value: marked Unused</Text>
        ) : null}
        {selected ? (
          <Pressable
            accessibilityRole="button"
            onPress={onOpenDetail}
            style={styles.detailLink}
          >
            <Text style={styles.detailLinkText}>View details ›</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function InsightsScreen() {
  const router = useRouter();
  const { user } = useSession();
  const fallbackCurrency = user?.currency_code ?? "USD";
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const dashboardQuery = useQuery({
    queryKey: QUERY_KEYS.dashboard,
    queryFn: () =>
      apiRequest("/dashboard", DashboardResponseSchema, {}, { authenticated: true }),
  });
  const subscriptionsQuery = useQuery({
    queryKey: QUERY_KEYS.subscriptions,
    queryFn: fetchAllSubscriptions,
  });

  const candidates = useMemo(
    () =>
      sortLowValueFirst(
        (subscriptionsQuery.data ?? []).filter(
          (subscription) => subscription.status === "active" && !subscription.is_trial,
        ),
      ),
    [subscriptionsQuery.data],
  );

  useEffect(() => {
    if (!subscriptionsQuery.data) return;
    const activePaidIds = new Set(candidates.map((subscription) => subscription.id));
    setSelectedIds((current) => {
      const next = current.filter((id) => activePaidIds.has(id));
      return next.length === current.length ? current : next;
    });
  }, [candidates, subscriptionsQuery.data]);

  const selectionKey = useMemo(() => [...selectedIds].sort().join(","), [selectedIds]);
  const debouncedSelectionKey = useDebouncedValue(selectionKey, 450);
  const requestIds = useMemo(
    () => debouncedSelectionKey.length > 0 ? debouncedSelectionKey.split(",") : [],
    [debouncedSelectionKey],
  );
  const pendingDebounce = selectionKey !== debouncedSelectionKey;

  const simulatorQuery = useQuery({
    queryKey: [...QUERY_KEYS.simulator, requestIds],
    queryFn: () => {
      const payload = SubscriptionSimulatorRequestSchema.parse({
        subscription_ids: requestIds,
      });
      return apiRequest(
        "/subscriptions/simulator",
        SubscriptionSimulatorResponseSchema,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        { authenticated: true },
      );
    },
    enabled: requestIds.length > 0,
    retry: false,
  });

  const toggle = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const refresh = () => {
    void dashboardQuery.refetch();
    void subscriptionsQuery.refetch();
  };

  const categories = dashboardQuery.data?.categories ?? [];
  const currency = dashboardQuery.data?.currency_code ?? fallbackCurrency;
  const maxCategorySpend = categories.reduce(
    (max, item) => Math.max(max, item.monthly_spend_minor),
    0,
  );
  const simulator = simulatorQuery.data;
  const simulatorError =
    requestIds.length > 0 && simulatorQuery.isError && !simulatorQuery.isFetching
      ? simulatorQuery.error
      : null;

  return (
    <SafeAreaView edges={["top"]} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            colors={[colors.primary]}
            onRefresh={refresh}
            refreshing={(dashboardQuery.isRefetching || subscriptionsQuery.isRefetching) &&
              !dashboardQuery.isPending && !subscriptionsQuery.isPending}
          />
        }
      >
        <Text style={styles.heading}>Insights</Text>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Spend by category</Text>
          {dashboardQuery.isPending ? (
            <View style={styles.inlineState}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.stateText}>Loading categories…</Text>
            </View>
          ) : dashboardQuery.isError && !dashboardQuery.data ? (
            <View>
              <Text style={styles.stateText}>{describeError(dashboardQuery.error)}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void dashboardQuery.refetch()}
                style={styles.smallButton}
              >
                <Text style={styles.smallButtonText}>Try again</Text>
              </Pressable>
            </View>
          ) : categories.length === 0 ? (
            <Text style={styles.stateText}>
              No active paid subscriptions yet. Category totals appear here once you add one.
            </Text>
          ) : (
            categories.map((item) => {
              const percent = maxCategorySpend > 0
                ? Math.max(4, Math.round((item.monthly_spend_minor / maxCategorySpend) * 100))
                : 0;
              return (
                <View key={item.category} style={styles.categoryRow}>
                  <View style={styles.categoryHeader}>
                    <Text style={styles.categoryName}>{item.category}</Text>
                    <Text style={styles.categoryAmount}>
                      {formatMoneyMinor(item.monthly_spend_minor, currency)} / mo
                    </Text>
                  </View>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${percent}%` }]} />
                  </View>
                </View>
              );
            })
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Savings simulator</Text>
          <Text style={styles.helper}>
            Choose subscriptions you might cancel. Nothing is cancelled or changed here.
            Low-value subscriptions are listed first and nothing is pre-selected.
          </Text>

          {subscriptionsQuery.isPending ? (
            <View style={styles.inlineState}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.stateText}>Loading subscriptions…</Text>
            </View>
          ) : subscriptionsQuery.isError && !subscriptionsQuery.data ? (
            <View>
              <Text style={styles.stateText}>{describeError(subscriptionsQuery.error)}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void subscriptionsQuery.refetch()}
                style={styles.smallButton}
              >
                <Text style={styles.smallButtonText}>Try again</Text>
              </Pressable>
            </View>
          ) : candidates.length === 0 ? (
            <Text style={styles.stateText}>
              No active paid subscriptions to simulate. Trials, paused and canceled subscriptions are not eligible.
            </Text>
          ) : (
            <>
              <View style={styles.simList}>
                {candidates.map((subscription) => (
                  <SimulatorRow
                    currencyCode={currency}
                    key={subscription.id}
                    onOpenDetail={() =>
                      router.push({
                        pathname: "/(app)/subscription/[id]",
                        params: { id: subscription.id },
                      })
                    }
                    onToggle={() => toggle(subscription.id)}
                    selected={selectedIds.includes(subscription.id)}
                    subscription={subscription}
                  />
                ))}
              </View>
              {selectedIds.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setSelectedIds([])}
                  style={styles.clearButton}
                >
                  <Text style={styles.clearButtonText}>Clear selection</Text>
                </Pressable>
              ) : null}
            </>
          )}

          {selectedIds.length === 0 ? (
            <Text style={styles.stateText}>
              Select at least one subscription to see an estimate.
            </Text>
          ) : simulatorError ? (
            <View style={styles.simError}>
              <Text style={styles.stateText}>{describeError(simulatorError)}</Text>
              <Text style={styles.stateText}>
                The list may be stale. Refresh and choose again.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  void subscriptionsQuery.refetch();
                  void dashboardQuery.refetch();
                }}
                style={styles.smallButton}
              >
                <Text style={styles.smallButtonText}>Refresh list</Text>
              </Pressable>
            </View>
          ) : simulatorQuery.isPending || simulatorQuery.isFetching || pendingDebounce ? (
            <View style={styles.inlineState}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.stateText}>Calculating estimate…</Text>
            </View>
          ) : simulator ? (
            <View style={styles.results}>
              <Text style={styles.resultsTitle}>
                Estimates for {simulator.selected_count} selected
              </Text>
              <View style={styles.resultRow}>
                <Text style={styles.resultLabel}>Monthly savings (estimate)</Text>
                <Text style={styles.resultValue}>
                  {formatMoneyMinor(simulator.monthly_savings_minor, simulator.currency_code)}
                </Text>
              </View>
              <View style={styles.resultRow}>
                <Text style={styles.resultLabel}>Annual savings (estimate)</Text>
                <Text style={styles.resultValue}>
                  {formatMoneyMinor(simulator.annual_savings_minor, simulator.currency_code)}
                </Text>
              </View>
              <View style={styles.resultRow}>
                <Text style={styles.resultLabel}>Remaining monthly spend (estimate)</Text>
                <Text style={styles.resultValue}>
                  {formatMoneyMinor(simulator.remaining_monthly_spend_minor, simulator.currency_code)}
                </Text>
              </View>
              <Text style={styles.disclaimer}>
                Estimates assume those charges would otherwise be billed. The simulator never cancels a subscription.
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: colors.background, flex: 1 },
  content: { paddingBottom: spacing.large, paddingHorizontal: spacing.page, paddingTop: spacing.small },
  heading: { color: colors.text, fontSize: 28, fontWeight: "700", marginBottom: spacing.section },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    marginBottom: spacing.medium,
    padding: spacing.section,
  },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: "700", marginBottom: 10 },
  helper: { color: colors.mutedText, fontSize: 13, lineHeight: 19, marginBottom: 12 },
  inlineState: { alignItems: "center", paddingVertical: 14 },
  stateText: { color: colors.mutedText, fontSize: 13, lineHeight: 19, marginTop: 6, textAlign: "center" },
  smallButton: {
    alignItems: "center",
    alignSelf: "center",
    backgroundColor: colors.primary,
    borderRadius: radii.button,
    justifyContent: "center",
    marginTop: 12,
    minHeight: 44,
    paddingHorizontal: 18,
  },
  smallButtonText: { color: colors.onPrimary, fontSize: 13, fontWeight: "700" },
  categoryRow: { marginBottom: 14 },
  categoryHeader: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  categoryName: { color: colors.text, fontSize: 14, fontWeight: "600" },
  categoryAmount: { color: colors.mutedText, fontSize: 13 },
  barTrack: { backgroundColor: colors.input, borderRadius: 4, height: 8, overflow: "hidden" },
  barFill: { backgroundColor: colors.primary, borderRadius: 4, height: 8 },
  simList: { marginTop: 4 },
  simRow: {
    alignItems: "flex-start",
    borderTopColor: colors.divider,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    paddingVertical: 10,
  },
  checkboxHit: { alignItems: "center", height: 48, justifyContent: "center", width: 48 },
  checkbox: {
    alignItems: "center",
    borderColor: colors.mutedText,
    borderRadius: 6,
    borderWidth: 2,
    height: 24,
    justifyContent: "center",
    width: 24,
  },
  checkboxChecked: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkboxMark: { color: colors.onPrimary, fontSize: 15, fontWeight: "700" },
  simRowText: { flex: 1, paddingTop: 3 },
  simName: { color: colors.text, fontSize: 15, fontWeight: "600" },
  simMeta: { color: colors.mutedText, fontSize: 12, marginTop: 2 },
  lowValueTag: { color: colors.errorText, fontSize: 12, marginTop: 3, fontWeight: "600" },
  detailLink: { justifyContent: "center", marginTop: 2, minHeight: 36 },
  detailLinkText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  clearButton: { alignItems: "center", justifyContent: "center", marginTop: 8, minHeight: 44 },
  clearButtonText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  simError: { marginTop: 12 },
  results: { marginTop: 16, borderTopColor: colors.divider, borderTopWidth: 1, paddingTop: 14 },
  resultsTitle: { color: colors.text, fontSize: 14, fontWeight: "700", marginBottom: 10 },
  resultRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 8, gap: 10 },
  resultLabel: { color: colors.mutedText, flex: 1, fontSize: 13 },
  resultValue: { color: colors.text, fontSize: 14, fontWeight: "700" },
  disclaimer: { color: colors.mutedText, fontSize: 12, lineHeight: 17, marginTop: 6 },
});
