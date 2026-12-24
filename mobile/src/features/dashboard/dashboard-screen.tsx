import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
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
import { formatMoneyMinor } from "../../shared/money";
import { colors, radii, spacing } from "../../shared/theme";
import {
  DashboardResponseSchema,
  QUERY_KEYS,
  type Subscription,
} from "../subscriptions/subscriptions.schemas";
import { trialDaysLeftLabel } from "../subscriptions/subscriptions.api";

function describeError(error: unknown): string {
  if (error instanceof ApiNetworkError) return error.message;
  if (error instanceof ApiHttpError) return error.message;
  return "Couldn't load your dashboard. Please try again.";
}

function shortDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function trialEndLabel(instant: string): string {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return instant;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function SubscriptionRow({
  subscription,
  currencyCode,
  detail,
  onPress,
}: {
  subscription: Subscription;
  currencyCode: string;
  detail: string;
  onPress: () => void;
}) {
  const amount = subscription.is_trial
    ? formatMoneyMinor(subscription.post_trial_price_minor ?? 0, currencyCode)
    : formatMoneyMinor(subscription.price_minor ?? 0, currencyCode);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.rowCard, pressed ? styles.pressed : null]}
    >
      <View style={styles.rowMain}>
        <Text style={styles.rowTitle}>{subscription.name}</Text>
        <Text style={styles.rowMuted}>{subscription.category} · {detail}</Text>
      </View>
      <View style={styles.rowAmount}>
        <Text style={styles.rowAmountText}>{amount}</Text>
        <Text style={styles.rowMuted}>
          {subscription.is_trial
            ? "after trial"
            : subscription.billing_cycle === "yearly" ? "yearly" : "monthly"}
        </Text>
      </View>
    </Pressable>
  );
}

export function DashboardScreen() {
  const router = useRouter();
  const dashboardQuery = useQuery({
    queryKey: QUERY_KEYS.dashboard,
    queryFn: () =>
      apiRequest("/dashboard", DashboardResponseSchema, {}, { authenticated: true }),
  });

  const dashboard = dashboardQuery.data;
  const refreshing = dashboardQuery.isRefetching && !dashboardQuery.isPending;

  return (
    <SafeAreaView edges={["top"]} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            colors={[colors.primary]}
            onRefresh={() => void dashboardQuery.refetch()}
            refreshing={refreshing}
          />
        }
      >
        <View style={styles.header}>
          <Text style={styles.heading}>Home</Text>
          <Pressable
            accessibilityLabel="Add subscription"
            accessibilityRole="button"
            onPress={() => router.push("/(app)/add")}
            style={styles.addButton}
          >
            <Text style={styles.addButtonText}>+ Add</Text>
          </Pressable>
        </View>

        {dashboardQuery.isPending ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.stateText}>Loading your dashboard…</Text>
          </View>
        ) : dashboardQuery.isError && !dashboard ? (
          <View style={styles.stateCard}>
            <Text style={styles.stateTitle}>Couldn&apos;t load dashboard</Text>
            <Text style={styles.stateText}>{describeError(dashboardQuery.error)}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void dashboardQuery.refetch()}
              style={styles.retryButton}
            >
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : dashboard ? (
          <>
            {dashboardQuery.isError ? (
              <View style={styles.staleBanner}>
                <Text style={styles.staleText}>
                  Showing the last confirmed totals. Pull to refresh.
                </Text>
              </View>
            ) : null}

            {dashboard.summary.monthly_spend_minor === 0 &&
            dashboard.summary.potential_monthly_spend_minor === 0 &&
            dashboard.exceptions.upcoming_renewals.length === 0 &&
            dashboard.exceptions.expiring_trials.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No subscriptions yet</Text>
                <Text style={styles.stateText}>
                  Add a paid plan to track your monthly spend and see upcoming renewals.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push("/(app)/add")}
                  style={styles.retryButton}
                >
                  <Text style={styles.retryText}>Add a subscription</Text>
                </Pressable>
              </View>
            ) : null}

            <View style={styles.spendCard}>
              <Text style={styles.cardLabel}>Monthly spend</Text>
              <Text style={styles.bigAmount}>
                {formatMoneyMinor(dashboard.summary.monthly_spend_minor, dashboard.currency_code)}
              </Text>
              <Text style={styles.cardSub}>
                {formatMoneyMinor(dashboard.summary.annualized_spend_minor, dashboard.currency_code)} per year
              </Text>
            </View>

            <View style={styles.spendCard}>
              <Text style={styles.cardLabel}>Potential spend</Text>
              <Text style={styles.bigAmount}>
                {formatMoneyMinor(dashboard.summary.potential_monthly_spend_minor, dashboard.currency_code)}
              </Text>
              <Text style={styles.cardSub}>
                {formatMoneyMinor(dashboard.summary.potential_annualized_spend_minor, dashboard.currency_code)} per year
                {dashboard.summary.trial_count > 0 ? " · includes active trials" : ""}
              </Text>
            </View>

            <View style={styles.countRow}>
              <View style={styles.countCard}>
                <Text style={styles.countNumber}>{dashboard.summary.active_count}</Text>
                <Text style={styles.countLabel}>Active paid</Text>
              </View>
              <View style={styles.countCard}>
                <Text style={styles.countNumber}>{dashboard.summary.trial_count}</Text>
                <Text style={styles.countLabel}>Trials</Text>
              </View>
            </View>

            {dashboard.exceptions.expiring_trials.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Expiring trials</Text>
                {dashboard.exceptions.expiring_trials.map((subscription) => (
                  <SubscriptionRow
                    currencyCode={dashboard.currency_code}
                    detail={subscription.trial_ends_at
                      ? `Trial ends ${trialEndLabel(subscription.trial_ends_at)}${trialDaysLeftLabel(subscription.trial_ends_at) ? ` · ${trialDaysLeftLabel(subscription.trial_ends_at)}` : ""}`
                      : "Trial ending soon"}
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
            ) : null}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Upcoming renewals (7 days)</Text>
              {dashboard.exceptions.upcoming_renewals.length === 0 ? (
                <Text style={styles.stateText}>Nothing renews in the next 7 days.</Text>
              ) : (
                dashboard.exceptions.upcoming_renewals.map((subscription) => (
                  <SubscriptionRow
                    currencyCode={dashboard.currency_code}
                    detail={`Renews ${shortDate(subscription.current_period_end)}`}
                    key={subscription.id}
                    onPress={() =>
                      router.push({
                        pathname: "/(app)/subscription/[id]",
                        params: { id: subscription.id },
                      })
                    }
                    subscription={subscription}
                  />
                ))
              )}
            </View>
          </>
        ) : null}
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
    marginBottom: spacing.section,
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
  stateCard: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    padding: spacing.section,
  },
  stateTitle: { color: colors.text, fontSize: 16, fontWeight: "700", marginBottom: 6 },
  stateText: { color: colors.mutedText, fontSize: 14, lineHeight: 20, textAlign: "center" },
  emptyCard: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    marginBottom: spacing.medium,
    padding: spacing.section,
  },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: "700", marginBottom: 6 },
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
  staleBanner: {
    backgroundColor: colors.successBackground,
    borderRadius: radii.banner,
    marginBottom: spacing.medium,
    padding: spacing.medium,
  },
  staleText: { color: colors.successText, fontSize: 13 },
  spendCard: {
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    marginBottom: spacing.medium,
    padding: spacing.section,
  },
  cardLabel: { color: colors.mutedText, fontSize: 13, fontWeight: "600", marginBottom: 6 },
  bigAmount: { color: colors.text, fontSize: 30, fontWeight: "700" },
  cardSub: { color: colors.mutedText, fontSize: 13, marginTop: 5 },
  countRow: { flexDirection: "row", gap: spacing.medium, marginBottom: spacing.medium },
  countCard: {
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    flex: 1,
    padding: spacing.section,
  },
  countNumber: { color: colors.text, fontSize: 24, fontWeight: "700" },
  countLabel: { color: colors.mutedText, fontSize: 13, marginTop: 3 },
  section: { marginTop: spacing.small, marginBottom: spacing.medium },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: "700", marginBottom: 10 },
  rowCard: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.input,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 10,
    minHeight: 60,
    padding: spacing.medium,
  },
  pressed: { opacity: 0.7 },
  rowMain: { flex: 1, marginRight: 10 },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: "600" },
  rowMuted: { color: colors.mutedText, fontSize: 12, marginTop: 2 },
  rowAmount: { alignItems: "flex-end" },
  rowAmountText: { color: colors.text, fontSize: 14, fontWeight: "700" },
});
