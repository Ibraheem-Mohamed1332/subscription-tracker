import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiHttpError, ApiNetworkError, apiRequest } from "../../shared/api/client";
import { DatePickerField } from "../../shared/components/date-picker";
import {
  ErrorBanner,
  FormField,
  SelectField,
  SubmitButton,
} from "../../shared/components/form-controls";
import { isoInstantToLocalParts, localDateTimeToUtcIso } from "../../shared/dates";
import { formatMinorAsInput, minorUnitDigits, parseMoneyToMinor } from "../../shared/money";
import { colors, radii, spacing } from "../../shared/theme";
import { useSession } from "../auth/session-context";
import {
  fetchSubscription,
  invalidateSubscriptionData,
} from "./subscriptions.api";
import {
  CATEGORIES,
  QUERY_KEYS,
  SubscriptionResponseSchema,
  SubscriptionUpdateRequestSchema,
  type Subscription,
  type ValueRating,
} from "./subscriptions.schemas";
import { RatingControl } from "./rating-control";

interface FormErrors {
  name?: string;
  category?: string;
  price?: string;
  current_period_end?: string;
  trial_ends_at?: string;
  notes?: string;
}

const categoryOptions = CATEGORIES.map((category) => ({ value: category, label: category }));
const cycleOptions = [
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];

function bannerMessage(error: unknown): { title: string; message: string } {
  if (error instanceof ApiNetworkError) return { title: "Couldn't reach the server", message: error.message };
  if (error instanceof ApiHttpError) return { title: "Couldn't save changes", message: error.message };
  return { title: "Couldn't save changes", message: "Please try again." };
}

function mapFieldDetails(details: ReadonlyArray<{ field: string; message: string }>): FormErrors {
  const result: FormErrors = {};
  for (const detail of details) {
    if (detail.field === "price_minor" || detail.field === "post_trial_price_minor") result.price = detail.message;
    else if (detail.field === "name") result.name = detail.message;
    else if (detail.field === "category") result.category = detail.message;
    else if (detail.field === "current_period_end") result.current_period_end = detail.message;
    else if (detail.field === "trial_ends_at") result.trial_ends_at = detail.message;
    else if (detail.field === "notes") result.notes = detail.message;
  }
  return result;
}

function mapServerErrors(error: unknown): FormErrors {
  if (!(error instanceof ApiHttpError)) return {};
  return mapFieldDetails(error.details);
}

export function EditSubscriptionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const subscriptionId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const detailQuery = useQuery({
    queryKey: QUERY_KEYS.subscription(subscriptionId ?? ""),
    queryFn: () => fetchSubscription(subscriptionId ?? ""),
    enabled: Boolean(subscriptionId),
    retry: false,
  });

  return (
    <SafeAreaView edges={["top"]} style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable
          accessibilityLabel="Go back"
          accessibilityRole="button"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/(app)/subs"))}
          style={styles.iconButton}
        >
          <Text style={styles.backText}>‹</Text>
        </Pressable>
        <Text style={styles.heading}>Edit subscription</Text>
      </View>
      {detailQuery.isPending ? (
        <View style={styles.stateCard}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.stateText}>Loading subscription…</Text>
        </View>
      ) : detailQuery.isError || !detailQuery.data ? (
        <View style={styles.stateCard}>
          <Text style={styles.stateTitle}>Couldn&apos;t load subscription</Text>
          <Text style={styles.stateText}>
            {detailQuery.error instanceof ApiHttpError ? detailQuery.error.message : "Please try again."}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void detailQuery.refetch()}
            style={styles.retryButton}
          >
            <Text style={styles.primaryButtonText}>Try again</Text>
          </Pressable>
        </View>
      ) : detailQuery.data.status === "canceled" ? (
        <View style={styles.stateCard}>
          <Text style={styles.stateTitle}>This subscription is archived</Text>
          <Text style={styles.stateText}>Canceled subscriptions can&apos;t be edited.</Text>
        </View>
      ) : (
        <EditForm router={router} subscription={detailQuery.data} />
      )}
    </SafeAreaView>
  );
}

function EditForm({
  subscription,
  router,
}: {
  subscription: Subscription;
  router: ReturnType<typeof useRouter>;
}) {
  const queryClient = useQueryClient();
  const { user } = useSession();
  const currencyCode = user?.currency_code ?? "USD";
  const digits = minorUnitDigits(currencyCode);

  const [name, setName] = useState(subscription.name);
  const [category, setCategory] = useState(subscription.category);
  const [priceInput, setPriceInput] = useState(
    formatMinorAsInput(
      subscription.is_trial ? subscription.post_trial_price_minor : subscription.price_minor,
      currencyCode,
    ),
  );
  const [cycle, setCycle] = useState<"monthly" | "yearly">(
    (subscription.is_trial ? subscription.post_trial_cycle : subscription.billing_cycle) ?? "monthly",
  );
  const [renewalDate, setRenewalDate] = useState(subscription.current_period_end);
  const initialTrialParts = isoInstantToLocalParts(subscription.trial_ends_at);
  const [trialDate, setTrialDate] = useState(initialTrialParts.date);
  const [trialTime, setTrialTime] = useState(initialTrialParts.time);
  const [rating, setRating] = useState<ValueRating | null>(subscription.value_rating);
  const [notes, setNotes] = useState(subscription.notes ?? "");
  const [fields, setFields] = useState<FormErrors>({});
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    setError(null);
  }, [subscription.updated_at]);

  const updateSubscription = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiRequest(
        `/subscriptions/${encodeURIComponent(subscription.id)}`,
        SubscriptionResponseSchema,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        { authenticated: true },
      ),
  });

  const submit = async () => {
    if (updateSubscription.isPending) return;
    setError(null);
    const nextFields: FormErrors = {};
    if (name.trim().length === 0) nextFields.name = "Enter a name.";
    if (!CATEGORIES.includes(category as typeof CATEGORIES[number])) {
      nextFields.category = "Choose a category.";
    }
    const price = parseMoneyToMinor(priceInput, currencyCode);
    if (!price.ok) nextFields.price = price.message;

    let trialEndsAt: string | undefined;
    if (subscription.is_trial) {
      const parsedInstant = localDateTimeToUtcIso(trialDate, trialTime);
      if (!parsedInstant) {
        nextFields.trial_ends_at = "Enter a valid date and time (HH:MM).";
      } else {
        trialEndsAt = parsedInstant;
      }
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(renewalDate)) {
      nextFields.current_period_end = "Choose a renewal date.";
    }
    if (Object.keys(nextFields).length > 0 || !price.ok) {
      setFields(nextFields);
      return;
    }
    setFields({});

    const payload: Record<string, unknown> = {};
    if (name.trim() !== subscription.name) payload.name = name.trim();
    if (category !== subscription.category) payload.category = category;
    const normalizedNotes = notes.trim().length > 0 ? notes.trim() : null;
    if (normalizedNotes !== subscription.notes) payload.notes = normalizedNotes;
    if (rating !== subscription.value_rating) payload.value_rating = rating;

    if (subscription.is_trial) {
      if (price.minor !== subscription.post_trial_price_minor) payload.post_trial_price_minor = price.minor;
      if (cycle !== subscription.post_trial_cycle) payload.post_trial_cycle = cycle;
      if (trialEndsAt !== undefined && trialEndsAt !== subscription.trial_ends_at) {
        payload.trial_ends_at = trialEndsAt;
      }
    } else {
      if (price.minor !== subscription.price_minor) payload.price_minor = price.minor;
      if (cycle !== subscription.billing_cycle) payload.billing_cycle = cycle;
      if (renewalDate !== subscription.current_period_end) payload.current_period_end = renewalDate;
    }

    if (Object.keys(payload).length === 0) {
      if (router.canGoBack()) router.back();
      return;
    }

    const parsed = SubscriptionUpdateRequestSchema.safeParse(payload);
    if (!parsed.success) {
      setFields(mapFieldDetails(parsed.error.issues.map((issue) => ({
        field: String(issue.path[0] ?? ""),
        message: issue.message,
      }))));
      return;
    }

    try {
      const updated = await updateSubscription.mutateAsync(parsed.data);
      if (updated) {
        queryClient.setQueryData(QUERY_KEYS.subscription(subscription.id), updated);
      }
      await invalidateSubscriptionData(queryClient);
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: "/(app)/subscription/[id]", params: { id: subscription.id } });
    } catch (requestError) {
      setError(requestError);
      setFields(mapServerErrors(requestError));
    }
  };

  const banner = error !== null && Object.values(fields).every((value) => !value)
    ? bannerMessage(error)
    : null;
  const warning =
    Object.values(fields).some((value) => Boolean(value)) && error instanceof ApiNetworkError
      ? bannerMessage(error)
      : null;

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.formCard}>
        <ErrorBanner
          message={(banner ?? warning)?.message ?? ""}
          title={(banner ?? warning)?.title ?? ""}
          visible={banner !== null || warning !== null}
        />
        {subscription.is_trial ? (
          <Text style={styles.trialNote}>
            Free trial. Trial end uses your device&apos;s local date and time and is saved as UTC.
          </Text>
        ) : null}
        <FormField
          autoCapitalize="words"
          error={fields.name}
          label="Name"
          maxLength={120}
          onChangeText={setName}
          value={name}
        />
        <SelectField
          error={fields.category}
          label="Category"
          onChange={setCategory}
          options={
            CATEGORIES.includes(category as typeof CATEGORIES[number]) || category.length === 0
              ? categoryOptions
              : [...categoryOptions, { value: category, label: category }]
          }
          value={category}
        />
        <FormField
          error={fields.price}
          helper={
            subscription.is_trial
              ? `Price after the trial in ${currencyCode}.${digits === 2 ? " Up to 2 decimal places." : ""}`
              : `Amount in ${currencyCode}.${digits === 2 ? " Up to 2 decimal places; use a dot." : digits === 0 ? " No decimal places." : ""}`
          }
          keyboardType="decimal-pad"
          label={subscription.is_trial ? "Price after trial" : "Price"}
          onChangeText={setPriceInput}
          value={priceInput}
        />
        <SelectField
          label={subscription.is_trial ? "Billing cycle after trial" : "Billing cycle"}
          onChange={(value) => setCycle(value as "monthly" | "yearly")}
          options={cycleOptions}
          value={cycle}
        />
        {subscription.is_trial ? (
          <>
            <DatePickerField
              error={fields.trial_ends_at}
              helper={`Trial ends at ${trialTime || "--:--"} local time.`}
              label="Trial end date"
              onChange={setTrialDate}
              value={trialDate || "1970-01-01"}
            />
            <FormField
              autoCapitalize="none"
              error={fields.trial_ends_at}
              helper="24-hour local time, e.g. 14:30."
              label="Trial end time"
              maxLength={5}
              onChangeText={setTrialTime}
              placeholder="HH:MM"
              value={trialTime}
            />
          </>
        ) : (
          <DatePickerField
            error={fields.current_period_end}
            helper="Next charge date as a calendar date."
            label="Next renewal date"
            onChange={setRenewalDate}
            value={renewalDate}
          />
        )}
        <RatingControl onChange={setRating} value={rating} />
        <FormField
          error={fields.notes}
          label="Notes (optional)"
          multiline
          onChangeText={setNotes}
          style={styles.notesInput}
          value={notes}
        />
        <SubmitButton
          label="Save changes"
          onPress={() => void submit()}
          pending={updateSubscription.isPending}
          pendingLabel="Saving…"
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: colors.background, flex: 1 },
  header: { alignItems: "center", flexDirection: "row", marginBottom: spacing.small, paddingHorizontal: spacing.page, paddingTop: spacing.small },
  iconButton: { alignItems: "center", height: 48, justifyContent: "center", marginRight: 4, width: 48 },
  backText: { color: colors.text, fontSize: 34, lineHeight: 36 },
  heading: { color: colors.text, flex: 1, fontSize: 22, fontWeight: "700" },
  content: { paddingBottom: spacing.large, paddingHorizontal: spacing.page, paddingTop: spacing.small },
  stateCard: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    margin: spacing.page,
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
  primaryButtonText: { color: colors.onPrimary, fontSize: 15, fontWeight: "700" },
  formCard: {
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    padding: spacing.section,
  },
  trialNote: { color: colors.mutedText, fontSize: 13, lineHeight: 18, marginBottom: 14 },
  notesInput: { minHeight: 84, paddingTop: 12, textAlignVertical: "top" },
});
