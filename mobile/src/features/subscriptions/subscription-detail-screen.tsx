import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { z } from "zod";
import { ApiHttpError, ApiNetworkError, apiRequest } from "../../shared/api/client";
import { formatMoneyMinor } from "../../shared/money";
import { colors, radii, spacing } from "../../shared/theme";
import { useSession } from "../auth/session-context";
import {
  fetchPresetsForCancel,
  fetchSubscription,
  formatBillingCycle,
  invalidateSubscriptionData,
  isHttpsUrl,
  resolveCancelUrl,
  trialDaysLeftLabel,
} from "./subscriptions.api";
import {
  QUERY_KEYS,
  SubscriptionCancelResponseSchema,
  SubscriptionResponseSchema,
  SubscriptionStatusUpdateRequestSchema,
  SubscriptionUpdateRequestSchema,
  type Subscription,
  type ValueRating,
} from "./subscriptions.schemas";
import { RatingControl } from "./rating-control";

function describeError(error: unknown): string {
  if (error instanceof ApiNetworkError) return error.message;
  if (error instanceof ApiHttpError) return error.message;
  return "Please try again.";
}

function formatInstant(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function statusLabel(subscription: Subscription): string {
  if (subscription.status === "canceled") return "Canceled";
  if (subscription.is_trial) return "Trial";
  if (subscription.status === "paused") return "Paused";
  return "Active";
}

export function SubscriptionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const subscriptionId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useSession();
  const currencyCode = user?.currency_code ?? "USD";

  const [menuVisible, setMenuVisible] = useState(false);
  const [cancelVisible, setCancelVisible] = useState(false);
  const [cancelResult, setCancelResult] = useState<{
    estimated_cumulative_savings_minor: number;
  } | null>(null);

  const detailQuery = useQuery({
    queryKey: QUERY_KEYS.subscription(subscriptionId ?? ""),
    queryFn: () => fetchSubscription(subscriptionId ?? ""),
    enabled: Boolean(subscriptionId),
    retry: false,
  });

  const presetsQuery = useQuery({
    queryKey: [...QUERY_KEYS.presets, "cancel"],
    queryFn: fetchPresetsForCancel,
    enabled: cancelVisible,
    retry: false,
  });

  const pauseResume = useMutation({
    mutationFn: (status: "active" | "paused") =>
      apiRequest(
        `/subscriptions/${encodeURIComponent(subscriptionId ?? "")}/status`,
        SubscriptionResponseSchema,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(SubscriptionStatusUpdateRequestSchema.parse({ status })),
        },
        { authenticated: true },
      ),
  });

  const rateSubscription = useMutation({
    mutationFn: (value_rating: ValueRating | null) =>
      apiRequest(
        `/subscriptions/${encodeURIComponent(subscriptionId ?? "")}`,
        SubscriptionResponseSchema,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(SubscriptionUpdateRequestSchema.parse({ value_rating })),
        },
        { authenticated: true },
      ),
  });

  const cancelSubscription = useMutation({
    mutationFn: () =>
      apiRequest(
        `/subscriptions/${encodeURIComponent(subscriptionId ?? "")}/cancel`,
        SubscriptionCancelResponseSchema,
        { method: "POST" },
        { authenticated: true },
      ),
  });

  const deleteSubscription = useMutation({
    mutationFn: () =>
      apiRequest(
        `/subscriptions/${encodeURIComponent(subscriptionId ?? "")}`,
        z.undefined(),
        { method: "DELETE" },
        { authenticated: true },
      ),
  });

  const refreshAll = async () => {
    await invalidateSubscriptionData(queryClient);
    void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.simulator });
  };

  const handleApiFailure = (error: unknown, fallbackTitle: string) => {
    if (error instanceof ApiHttpError && error.status === 409) {
      Alert.alert("This subscription changed", "The latest details have been refreshed.");
      void detailQuery.refetch();
      void refreshAll();
      return;
    }
    if (error instanceof ApiHttpError && error.status === 404) {
      Alert.alert("Subscription not found", "It may have been removed already.");
      void refreshAll();
      router.back();
      return;
    }
    Alert.alert(fallbackTitle, describeError(error));
  };

  const subscription = detailQuery.data;
  const notFound =
    detailQuery.error instanceof ApiHttpError && detailQuery.error.status === 404;

  const askPause = () => {
    Alert.alert(
      "Pause subscription?",
      "Pausing stops tracking here and does NOT stop the provider from billing you.",
      [
        { text: "Keep active", style: "cancel" },
        {
          text: "Pause",
          onPress: () => {
            void pauseResume
              .mutateAsync("paused")
              .then(async (updated) => {
                if (updated) {
                  queryClient.setQueryData(
                    QUERY_KEYS.subscription(subscriptionId ?? ""),
                    updated,
                  );
                }
                await refreshAll();
              })
              .catch((error) => handleApiFailure(error, "Couldn't pause subscription"));
          },
        },
      ],
    );
  };

  const resume = () => {
    void pauseResume
      .mutateAsync("active")
      .then(async (updated) => {
        if (updated) {
          queryClient.setQueryData(
            QUERY_KEYS.subscription(subscriptionId ?? ""),
            updated,
          );
        }
        await refreshAll();
      })
      .catch((error) => handleApiFailure(error, "Couldn't resume subscription"));
  };

  const askCancel = () => {
    Alert.alert(
      "Mark as cancelled?",
      "This archives the record in your tracker. It does not contact the provider or cancel billing for you.",
      [
        { text: "Not now", style: "cancel" },
        {
          text: "Mark as cancelled",
          style: "destructive",
          onPress: () => {
            void cancelSubscription
              .mutateAsync()
              .then(async (result) => {
                if (result) {
                  queryClient.setQueryData(
                    QUERY_KEYS.subscription(subscriptionId ?? ""),
                    result.subscription,
                  );
                  setCancelResult({
                    estimated_cumulative_savings_minor:
                      result.archive.estimated_cumulative_savings_minor,
                  });
                }
                setCancelVisible(false);
                await refreshAll();
              })
              .catch((error) => handleApiFailure(error, "Couldn't cancel subscription"));
          },
        },
      ],
    );
  };

  const askDelete = () => {
    setMenuVisible(false);
    Alert.alert(
      "Remove (added by mistake)",
      "Permanently remove this subscription from your tracker? This is not the same as cancelling: nothing is archived and the provider is not contacted.",
      [
        { text: "Keep it", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            void deleteSubscription
              .mutateAsync()
              .then(async () => {
                await refreshAll();
                if (router.canGoBack()) router.back();
                else router.replace("/(app)/subs");
              })
              .catch((error) => handleApiFailure(error, "Couldn't remove subscription"));
          },
        },
      ],
    );
  };

  const saveRating = (nextRating: ValueRating | null) => {
    if (rateSubscription.isPending || nextRating === subscription?.value_rating) return;
    void rateSubscription
      .mutateAsync(nextRating)
      .then(async (updated) => {
        if (updated) {
          queryClient.setQueryData(
            QUERY_KEYS.subscription(subscriptionId ?? ""),
            updated,
          );
        }
        await refreshAll();
      })
      .catch((error) => handleApiFailure(error, "Couldn't save rating"));
  };

  const openCancelUrl = async (url: string) => {
    if (!isHttpsUrl(url)) return;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("Couldn't open the link", "Copy the address from your provider and open it in a browser.");
    }
  };

  const resolvedCancelUrl = subscription && presetsQuery.data
    ? resolveCancelUrl(subscription, presetsQuery.data)
    : subscription && isHttpsUrl(subscription.cancel_url_override)
      ? subscription.cancel_url_override
      : null;

  const isBusy =
    pauseResume.isPending ||
    cancelSubscription.isPending ||
    deleteSubscription.isPending ||
    rateSubscription.isPending;
  const isCanceled = subscription?.status === "canceled";

  return (
    <SafeAreaView edges={["top"]} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            colors={[colors.primary]}
            onRefresh={() => void detailQuery.refetch()}
            refreshing={detailQuery.isRefetching && !detailQuery.isPending}
          />
        }
      >
        <View style={styles.header}>
          <Pressable
            accessibilityLabel="Go back"
            accessibilityRole="button"
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/(app)/subs"))}
            style={styles.iconButton}
          >
            <Text style={styles.backText}>‹</Text>
          </Pressable>
          <Text style={styles.heading}>Details</Text>
          <Pressable
            accessibilityLabel="More actions"
            accessibilityRole="button"
            disabled={!subscription}
            onPress={() => setMenuVisible(true)}
            style={styles.iconButton}
          >
            <Text style={styles.menuText}>⋯</Text>
          </Pressable>
        </View>

        {detailQuery.isPending ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color={colors.primary} />
            <Text style={styles.stateText}>Loading subscription…</Text>
          </View>
        ) : notFound ? (
          <View style={styles.stateCard}>
            <Text style={styles.stateTitle}>Subscription not found</Text>
            <Text style={styles.stateText}>It may have been removed or belongs to another account.</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => (router.canGoBack() ? router.back() : router.replace("/(app)/subs"))}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Go back</Text>
            </Pressable>
          </View>
        ) : detailQuery.isError && !subscription ? (
          <View style={styles.stateCard}>
            <Text style={styles.stateTitle}>Couldn&apos;t load subscription</Text>
            <Text style={styles.stateText}>{describeError(detailQuery.error)}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void detailQuery.refetch()}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Try again</Text>
            </Pressable>
          </View>
        ) : subscription ? (
          <>
            {cancelResult ? (
              <View style={styles.successCard}>
                <Text style={styles.successTitle}>Marked as cancelled in your tracker</Text>
                <Text style={styles.successText}>
                  This did not contact the provider. Estimated savings so far: {formatMoneyMinor(cancelResult.estimated_cumulative_savings_minor, currencyCode)}.
                </Text>
              </View>
            ) : null}

            <View style={styles.card}>
              <View style={styles.titleRow}>
                <Text style={styles.name}>{subscription.name}</Text>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{statusLabel(subscription)}</Text>
                </View>
              </View>
              <Text style={styles.category}>{subscription.category}</Text>
              {subscription.notes ? <Text style={styles.notes}>{subscription.notes}</Text> : null}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Terms</Text>
              <DetailRow
                label={subscription.is_trial ? "Price after trial" : "Price"}
                value={`${formatMoneyMinor(
                  subscription.is_trial
                    ? subscription.post_trial_price_minor ?? 0
                    : subscription.price_minor ?? 0,
                  currencyCode,
                )} / ${formatBillingCycle(
                  subscription.is_trial ? subscription.post_trial_cycle : subscription.billing_cycle,
                )}`}
              />
              {subscription.is_trial ? (
                <>
                  <DetailRow
                    label="Trial ends"
                    value={subscription.trial_ends_at ? formatInstant(subscription.trial_ends_at) : "—"}
                  />
                  <DetailRow
                    label="Days left"
                    value={subscription.status === "active"
                      ? trialDaysLeftLabel(subscription.trial_ends_at) ?? "—"
                      : "Trial archived"}
                  />
                  <DetailRow label="Billing starts" value={subscription.current_period_end} />
                </>
              ) : (
                <DetailRow label="Next charge" value={subscription.current_period_end} />
              )}
              <DetailRow
                label="Status"
                value={isCanceled && subscription.canceled_at
                  ? `Canceled ${formatInstant(subscription.canceled_at)}`
                  : statusLabel(subscription)}
              />
            </View>

            {!isCanceled ? (
              <View style={styles.card}>
                <RatingControl
                  disabled={isBusy}
                  label="Your rating"
                  onChange={saveRating}
                  value={subscription.value_rating}
                />
                {rateSubscription.isPending ? (
                  <Text style={styles.ratingSaving}>Saving rating…</Text>
                ) : null}
              </View>
            ) : null}

            {!isCanceled ? (
              <View style={styles.actions}>
                <Pressable
                  accessibilityRole="button"
                  disabled={isBusy}
                  onPress={() =>
                    router.push({
                      pathname: "/(app)/edit/[id]",
                      params: { id: subscription.id },
                    })
                  }
                  style={[styles.secondaryButton, isBusy ? styles.disabled : null]}
                >
                  <Text style={styles.secondaryButtonText}>Edit</Text>
                </Pressable>

                {!subscription.is_trial ? (
                  <>
                    {subscription.status === "paused" ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={isBusy}
                        onPress={resume}
                        style={[styles.primaryButton, isBusy ? styles.disabled : null]}
                      >
                        <Text style={styles.primaryButtonText}>Resume tracking</Text>
                      </Pressable>
                    ) : (
                      <>
                        <Pressable
                          accessibilityRole="button"
                          disabled={isBusy}
                          onPress={askPause}
                          style={[styles.primaryButton, isBusy ? styles.disabled : null]}
                        >
                          <Text style={styles.primaryButtonText}>Pause tracking</Text>
                        </Pressable>
                        <Text style={styles.pauseCopy}>
                          Pausing stops tracking here and does NOT stop the provider from billing you.
                        </Text>
                      </>
                    )}
                  </>
                ) : null}

                <Pressable
                  accessibilityRole="button"
                  disabled={isBusy}
                  onPress={() => setCancelVisible(true)}
                  style={[styles.dangerButton, isBusy ? styles.disabled : null]}
                >
                  <Text style={styles.dangerButtonText}>
                    {subscription.is_trial ? "Cancel trial" : "Cancel subscription"}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Archived in your tracker</Text>
                <Text style={styles.stateTextLeft}>
                  This record is in your archive. Nothing here contacts the provider.
                </Text>
              </View>
            )}

            {!isCanceled && subscription.is_trial ? (
              <Text style={styles.pauseCopy}>
                Canceling archives this trial in your tracker. It does not stop billing with the provider.
              </Text>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      <Modal
        animationType="fade"
        onRequestClose={() => setMenuVisible(false)}
        transparent
        visible={menuVisible}
      >
        <Pressable style={styles.backdrop} onPress={() => setMenuVisible(false)}>
          <Pressable style={styles.menuSheet} onPress={() => undefined}>
            <Text style={styles.sheetTitle}>More actions</Text>
            <Pressable
              accessibilityRole="button"
              onPress={askDelete}
              style={styles.menuDangerRow}
            >
              <Text style={styles.dangerButtonText}>Remove (added by mistake)</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setMenuVisible(false)}
              style={styles.menuCancelRow}
            >
              <Text style={styles.secondaryButtonText}>Close</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        animationType="slide"
        onRequestClose={() => setCancelVisible(false)}
        transparent
        visible={cancelVisible}
      >
        <View style={styles.backdrop}>
          <View style={styles.cancelSheet}>
            <ScrollView contentContainerStyle={styles.cancelSheetContent}>
              <Text style={styles.sheetTitle}>
                Cancel {subscription?.name ? `“${subscription.name}”` : "subscription"}
              </Text>
              <Text style={styles.cancelIntro}>
                Cancelling a provider service is separate from archiving it in Subscription Tracker.
                Opening a provider page never changes your tracker status.
              </Text>

              <Text style={styles.cancelSectionTitle}>1. Cancel with the provider (optional)</Text>
              {presetsQuery.isPending && !subscription?.cancel_url_override ? (
                <View style={styles.inlineLoading}>
                  <ActivityIndicator color={colors.primary} />
                  <Text style={styles.stateText}>Checking for a cancellation page…</Text>
                </View>
              ) : resolvedCancelUrl ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void openCancelUrl(resolvedCancelUrl)}
                    style={styles.primaryButton}
                  >
                    <Text style={styles.primaryButtonText}>Open cancellation page</Text>
                  </Pressable>
                  <Text style={styles.smallNote}>
                    Opens in your browser. {resolvedCancelUrl}
                  </Text>
                </>
              ) : (
                <View style={styles.manualCard}>
                  <Text style={styles.manualTitle}>No direct cancellation link is available</Text>
                  <Text style={styles.manualStep}>1. Sign in to the provider&apos;s website or app.</Text>
                  <Text style={styles.manualStep}>2. Open account, plan or billing settings.</Text>
                  <Text style={styles.manualStep}>3. Find this subscription and follow the provider&apos;s cancellation steps.</Text>
                  <Text style={styles.manualStep}>4. Keep any confirmation the provider sends you.</Text>
                  {presetsQuery.isError ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void presetsQuery.refetch()}
                      style={styles.linkButton}
                    >
                      <Text style={styles.linkButtonText}>Retry checking for a link</Text>
                    </Pressable>
                  ) : null}
                </View>
              )}

              <Text style={styles.cancelSectionTitle}>2. Mark it cancelled in your tracker</Text>
              <Text style={styles.cancelIntro}>
                This only archives the record here and estimates future skipped charges. It does not contact the provider.
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={isBusy}
                onPress={askCancel}
                style={[styles.dangerButton, isBusy ? styles.disabled : null]}
              >
                <Text style={styles.dangerButtonText}>Mark as cancelled</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isBusy}
                onPress={() => setCancelVisible(false)}
                style={styles.closeButton}
              >
                <Text style={styles.secondaryButtonText}>Close</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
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
  iconButton: { alignItems: "center", height: 48, justifyContent: "center", width: 48 },
  backText: { color: colors.text, fontSize: 34, lineHeight: 36 },
  menuText: { color: colors.text, fontSize: 28, fontWeight: "700", lineHeight: 30 },
  heading: { color: colors.text, fontSize: 20, fontWeight: "700" },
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
  stateTextLeft: { color: colors.mutedText, fontSize: 13, lineHeight: 19 },
  successCard: {
    backgroundColor: colors.successBackground,
    borderRadius: radii.banner,
    marginBottom: spacing.medium,
    padding: spacing.medium,
  },
  successTitle: { color: colors.successText, fontSize: 14, fontWeight: "700", marginBottom: 4 },
  successText: { color: colors.successText, fontSize: 13, lineHeight: 18 },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    marginBottom: spacing.medium,
    padding: spacing.section,
  },
  titleRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  name: { color: colors.text, flex: 1, fontSize: 22, fontWeight: "700", marginRight: 10 },
  badge: { backgroundColor: colors.input, borderRadius: radii.pill, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { color: colors.text, fontSize: 11, fontWeight: "700" },
  category: { color: colors.mutedText, fontSize: 13, marginTop: 4 },
  ratingSaving: { color: colors.mutedText, fontSize: 12, marginTop: -6 },
  notes: { color: colors.text, fontSize: 14, lineHeight: 20, marginTop: 12 },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: "700", marginBottom: 8 },
  detailRow: {
    borderTopColor: colors.divider,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 10,
    paddingTop: 10,
  },
  detailLabel: { color: colors.mutedText, fontSize: 12, fontWeight: "600" },
  detailValue: { color: colors.text, fontSize: 15, marginTop: 3 },
  actions: { gap: 10 },
  primaryButton: {
    alignItems: "center",
    backgroundColor: colors.primary,
    borderRadius: radii.button,
    justifyContent: "center",
    minHeight: 50,
    paddingHorizontal: 18,
  },
  primaryButtonText: { color: colors.onPrimary, fontSize: 15, fontWeight: "700" },
  secondaryButton: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.button,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 50,
    paddingHorizontal: 18,
  },
  secondaryButtonText: { color: colors.text, fontSize: 15, fontWeight: "700" },
  dangerButton: {
    alignItems: "center",
    backgroundColor: colors.errorBackground,
    borderColor: "#F1C9C7",
    borderRadius: radii.button,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 50,
    paddingHorizontal: 18,
  },
  dangerButtonText: { color: colors.errorText, fontSize: 15, fontWeight: "700" },
  disabled: { opacity: 0.6 },
  pauseCopy: { color: colors.mutedText, fontSize: 12, lineHeight: 17, textAlign: "center" },
  backdrop: { backgroundColor: "#00000055", flex: 1, justifyContent: "flex-end" },
  menuSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: spacing.section,
  },
  sheetTitle: { color: colors.text, fontSize: 18, fontWeight: "700", marginBottom: 12 },
  menuDangerRow: {
    alignItems: "center",
    borderColor: "#F1C9C7",
    borderRadius: radii.button,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 50,
    marginBottom: 10,
  },
  menuCancelRow: { alignItems: "center", justifyContent: "center", minHeight: 48 },
  cancelSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: "88%",
  },
  cancelSheetContent: { padding: spacing.section, paddingBottom: 32 },
  cancelIntro: { color: colors.mutedText, fontSize: 13, lineHeight: 19, marginBottom: 14 },
  cancelSectionTitle: { color: colors.text, fontSize: 15, fontWeight: "700", marginBottom: 8, marginTop: 6 },
  inlineLoading: { alignItems: "center", paddingVertical: 14 },
  smallNote: { color: colors.mutedText, fontSize: 11, marginTop: 6, marginBottom: 10 },
  manualCard: {
    backgroundColor: colors.input,
    borderRadius: radii.input,
    marginBottom: 12,
    padding: spacing.medium,
  },
  manualTitle: { color: colors.text, fontSize: 13, fontWeight: "700", marginBottom: 8 },
  manualStep: { color: colors.text, fontSize: 13, lineHeight: 20 },
  linkButton: { alignItems: "center", justifyContent: "center", minHeight: 44 },
  linkButtonText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  closeButton: { alignItems: "center", justifyContent: "center", marginTop: 8, minHeight: 48 },
});
