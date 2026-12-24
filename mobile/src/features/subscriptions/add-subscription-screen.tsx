import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiHttpError, ApiNetworkError, apiRequest } from "../../shared/api/client";
import { DatePickerField, localTodayIsoDate } from "../../shared/components/date-picker";
import { localDateTimeToUtcIso } from "../../shared/dates";
import {
  ErrorBanner,
  FormField,
  SelectField,
  SubmitButton,
} from "../../shared/components/form-controls";
import { parseMoneyToMinor, minorUnitDigits } from "../../shared/money";
import { colors, radii, spacing } from "../../shared/theme";
import { useSession } from "../auth/session-context";
import {
  CATEGORIES,
  PresetListResponseSchema,
  QUERY_KEYS,
  SubscriptionCreateRequestSchema,
  SubscriptionResponseSchema,
  type Preset,
  type ValueRating,
} from "./subscriptions.schemas";
import { RatingControl } from "./rating-control";

interface FormErrors {
  name?: string;
  category?: string;
  price?: string;
  current_period_end?: string;
  trial_ends_at?: string;
  billing_cycle?: string;
  notes?: string;
}

const categoryOptions = CATEGORIES.map((category) => ({ value: category, label: category }));

function bannerMessage(error: unknown): { title: string; message: string } {
  if (error instanceof ApiNetworkError) {
    return { title: "Couldn't reach the server", message: error.message };
  }
  if (error instanceof ApiHttpError) {
    return { title: "Couldn't save subscription", message: error.message };
  }
  return { title: "Couldn't save subscription", message: "Please try again." };
}

function mapServerErrors(error: unknown): FormErrors {
  if (!(error instanceof ApiHttpError)) return {};
  const result: FormErrors = {};
  for (const detail of error.details) {
    if (detail.field === "price_minor") result.price = detail.message;
    else if (
      detail.field === "name" ||
      detail.field === "category" ||
      detail.field === "current_period_end" ||
      detail.field === "trial_ends_at" ||
      detail.field === "billing_cycle" ||
      detail.field === "post_trial_cycle" ||
      detail.field === "notes"
    ) {
      result[detail.field === "post_trial_cycle" ? "billing_cycle" : detail.field] = detail.message;
    }
  }
  return result;
}

export function AddSubscriptionScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useSession();
  const currencyCode = user?.currency_code ?? "USD";

  const [mode, setMode] = useState<"pick" | "form">("pick");
  const [selectedPreset, setSelectedPreset] = useState<Preset | null>(null);
  const [presetSearch, setPresetSearch] = useState("");
  const [presetCategory, setPresetCategory] = useState<string | null>(null);
  const deferredSearch = useDeferredValue(presetSearch.trim());

  const [isTrial, setIsTrial] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Entertainment");
  const [priceInput, setPriceInput] = useState("");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");
  const [renewalDate, setRenewalDate] = useState(localTodayIsoDate);
  const [trialDate, setTrialDate] = useState(localTodayIsoDate);
  const [trialTime, setTrialTime] = useState("12:00");
  const [rating, setRating] = useState<ValueRating | null>(null);
  const [notes, setNotes] = useState("");
  const [fields, setFields] = useState<FormErrors>({});
  const [error, setError] = useState<unknown>(null);

  const presetsQuery = useQuery({
    queryKey: [...QUERY_KEYS.presets, deferredSearch, presetCategory],
    queryFn: () => {
      const params = new URLSearchParams({ limit: "50" });
      if (deferredSearch.length > 0) params.set("search", deferredSearch);
      if (presetCategory) params.set("category", presetCategory);
      return apiRequest(
        `/presets?${params.toString()}`,
        PresetListResponseSchema,
        {},
        { authenticated: false },
      );
    },
    enabled: mode === "pick",
  });

  const createSubscription = useMutation({
    mutationFn: (payload: unknown) =>
      apiRequest(
        "/subscriptions",
        SubscriptionResponseSchema,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        { authenticated: true },
      ),
  });

  const choosePreset = (preset: Preset) => {
    setSelectedPreset(preset);
    setName(preset.name);
    const presetCategoryValue = CATEGORIES.includes(preset.category as typeof CATEGORIES[number])
      ? preset.category
      : "Other";
    setCategory(presetCategoryValue);
    setIsTrial(false);
    setRating(null);
    setMode("form");
    setFields({});
    setError(null);
  };

  const chooseManual = () => {
    setSelectedPreset(null);
    setIsTrial(false);
    setName("");
    setCategory("Other");
    setPriceInput("");
    setBillingCycle("monthly");
    setRenewalDate(localTodayIsoDate());
    setTrialDate(localTodayIsoDate());
    setTrialTime("12:00");
    setRating(null);
    setNotes("");
    setMode("form");
    setFields({});
    setError(null);
  };

  const submit = async () => {
    if (createSubscription.isPending) return;
    setError(null);
    const nextFields: FormErrors = {};
    if (name.trim().length === 0) nextFields.name = "Enter a name.";
    if (!CATEGORIES.includes(category as typeof CATEGORIES[number])) {
      nextFields.category = "Choose a category.";
    }
    const price = parseMoneyToMinor(priceInput, currencyCode);
    if (!price.ok) nextFields.price = price.message;
    let trialEndsAt: string | null = null;
    if (isTrial) {
      trialEndsAt = localDateTimeToUtcIso(trialDate, trialTime);
      if (!trialEndsAt) {
        nextFields.trial_ends_at = "Enter a valid trial end date and time (HH:MM).";
      }
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(renewalDate)) {
      nextFields.current_period_end = "Choose a renewal date.";
    }
    if (Object.keys(nextFields).length > 0 || !price.ok) {
      setFields(nextFields);
      return;
    }
    setFields({});

    const base = {
      preset_id: selectedPreset?.id ?? null,
      name: name.trim(),
      category,
      value_rating: rating,
      ...(notes.trim().length > 0 ? { notes: notes.trim() } : {}),
    };
    const payload = isTrial
      ? {
          ...base,
          is_trial: true as const,
          trial_ends_at: trialEndsAt as string,
          post_trial_price_minor: price.minor,
          post_trial_cycle: billingCycle,
        }
      : {
          ...base,
          is_trial: false as const,
          price_minor: price.minor,
          billing_cycle: billingCycle,
          current_period_end: renewalDate,
        };
    const parsed = SubscriptionCreateRequestSchema.safeParse(payload);
    if (!parsed.success) {
      const next: FormErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "name") next.name = issue.message;
        if (field === "category") next.category = issue.message;
        if (field === "price_minor" || field === "post_trial_price_minor") next.price = issue.message;
        if (field === "current_period_end") next.current_period_end = issue.message;
        if (field === "trial_ends_at") next.trial_ends_at = issue.message;
      }
      setFields(next);
      return;
    }

    try {
      await createSubscription.mutateAsync(parsed.data);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.subscriptions }),
        queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard }),
      ]);
      if (router.canGoBack()) router.back();
      else router.replace("/(app)");
    } catch (requestError) {
      setError(requestError);
      setFields(mapServerErrors(requestError));
    }
  };

  const banner = error === null ? null : bannerMessage(error);
  const digits = minorUnitDigits(currencyCode);

  return (
    <SafeAreaView edges={["top"]} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Pressable
            accessibilityLabel="Go back"
            accessibilityRole="button"
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/(app)"))}
            style={styles.backButton}
          >
            <Text style={styles.backText}>‹</Text>
          </Pressable>
          <Text style={styles.heading}>
            {mode === "pick" ? "Add subscription" : selectedPreset ? selectedPreset.name : "Custom subscription"}
          </Text>
        </View>

        {mode === "pick" ? (
          <>
            <Pressable
              accessibilityRole="button"
              onPress={chooseManual}
              style={styles.manualCard}
            >
              <Text style={styles.manualTitle}>Enter manually</Text>
              <Text style={styles.manualSub}>Any service not listed below</Text>
            </Pressable>

            <TextInput
              accessibilityLabel="Search services"
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setPresetSearch}
              placeholder="Search services"
              placeholderTextColor={colors.mutedText}
              style={styles.searchInput}
              value={presetSearch}
            />

            <ScrollView
              contentContainerStyle={styles.chipRow}
              horizontal
              showsHorizontalScrollIndicator={false}
            >
              <Pressable
                accessibilityRole="button"
                onPress={() => setPresetCategory(null)}
                style={[styles.chip, presetCategory === null ? styles.chipActive : null]}
              >
                <Text style={[styles.chipText, presetCategory === null ? styles.chipTextActive : null]}>
                  All
                </Text>
              </Pressable>
              {CATEGORIES.map((option) => {
                const active = presetCategory === option;
                return (
                  <Pressable
                    accessibilityRole="button"
                    key={option}
                    onPress={() => setPresetCategory(option)}
                    style={[styles.chip, active ? styles.chipActive : null]}
                  >
                    <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>
                      {option}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {presetsQuery.isPending ? (
              <View style={styles.stateCard}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.stateText}>Loading services…</Text>
              </View>
            ) : presetsQuery.isError ? (
              <View style={styles.stateCard}>
                <Text style={styles.stateTitle}>Couldn&apos;t load services</Text>
                <Text style={styles.stateText}>
                  You can still enter a subscription manually above.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void presetsQuery.refetch()}
                  style={styles.retryButton}
                >
                  <Text style={styles.retryText}>Try again</Text>
                </Pressable>
              </View>
            ) : presetsQuery.data && presetsQuery.data.data.length === 0 ? (
              <View style={styles.stateCard}>
                <Text style={styles.stateTitle}>No matching services</Text>
                <Text style={styles.stateText}>
                  Try another search or category, or enter it manually.
                </Text>
              </View>
            ) : (
              <View style={styles.presetList}>
                {presetsQuery.data?.data.map((preset) => (
                  <Pressable
                    accessibilityRole="button"
                    key={preset.id}
                    onPress={() => choosePreset(preset)}
                    style={({ pressed }) => [styles.presetRow, pressed ? styles.pressed : null]}
                  >
                    <View style={styles.presetText}>
                      <Text style={styles.presetName}>{preset.name}</Text>
                      <Text style={styles.presetCategory}>{preset.category}</Text>
                    </View>
                    <Text style={styles.chevron}>›</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </>
        ) : (
          <View style={styles.formCard}>
            <ErrorBanner
              message={banner?.message ?? ""}
              title={banner?.title ?? ""}
              visible={banner !== null}
            />
            {selectedPreset ? (
              <Text style={styles.selectedNote}>
                Using preset: {selectedPreset.name}. Price is entered by you.
              </Text>
            ) : null}
            <View style={styles.trialRow}>
              <View style={styles.trialText}>
                <Text style={styles.trialLabel}>Free trial</Text>
                <Text style={styles.trialHelper}>
                  Track the trial now; its expected price counts as potential spend, not current spend.
                </Text>
              </View>
              <Switch
                accessibilityLabel="Free trial"
                onValueChange={(value) => {
                  setIsTrial(value);
                  setFields({});
                }}
                thumbColor={colors.surface}
                trackColor={{ false: colors.disabled, true: colors.primary }}
                value={isTrial}
              />
            </View>
            <FormField
              autoCapitalize="words"
              error={fields.name}
              label="Name"
              maxLength={120}
              onChangeText={setName}
              placeholder="e.g. Netflix"
              value={name}
            />
            <SelectField
              error={fields.category}
              label="Category"
              onChange={setCategory}
              options={categoryOptions}
              value={category}
            />
            <FormField
              error={fields.price}
              helper={
                isTrial
                  ? `Expected price after the trial in ${currencyCode}. Up to ${digits} decimal place${digits === 1 ? "" : "s"}; use a dot, not a comma.`
                  : digits === 0
                    ? `Enter the amount in ${currencyCode}. ${currencyCode} has no decimal places.`
                    : `Enter the amount in ${currencyCode}. Up to ${digits} decimal places; use a dot, not a comma.`
              }
              keyboardType="decimal-pad"
              label={isTrial ? "Price after trial" : "Price"}
              onChangeText={setPriceInput}
              placeholder={digits === 0 ? "0" : "0.00"}
              value={priceInput}
            />
            <SelectField
              error={fields.billing_cycle}
              label={isTrial ? "Billing cycle after trial" : "Billing cycle"}
              onChange={(value) => setBillingCycle(value as "monthly" | "yearly")}
              options={[
                { value: "monthly", label: "Monthly" },
                { value: "yearly", label: "Yearly" },
              ]}
              value={billingCycle}
            />
            {isTrial ? (
              <>
                <DatePickerField
                  error={fields.trial_ends_at}
                  helper={`Trial ends at ${trialTime || "--:--"} local time. Saved as a UTC instant.`}
                  label="Trial end date"
                  onChange={(value) => setTrialDate(value)}
                  value={trialDate}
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
                helper="The date of the next charge, as a calendar date."
                label="Next renewal date"
                onChange={(value) => setRenewalDate(value)}
                value={renewalDate}
              />
            )}
            <RatingControl onChange={setRating} value={rating} />
            <FormField
              error={fields.notes}
              label="Notes (optional)"
              multiline
              onChangeText={setNotes}
              placeholder="Anything you want to remember"
              style={styles.notesInput}
              value={notes}
            />
            <SubmitButton
              label="Save subscription"
              onPress={() => void submit()}
              pending={createSubscription.isPending}
              pendingLabel="Saving…"
            />
            <Pressable
              accessibilityRole="button"
              disabled={createSubscription.isPending}
              onPress={() => {
                setMode("pick");
                setError(null);
                setFields({});
              }}
              style={styles.changeButton}
            >
              <Text style={styles.changeText}>Choose a different service</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: colors.background, flex: 1 },
  content: { paddingBottom: spacing.large, paddingHorizontal: spacing.page, paddingTop: spacing.small },
  header: { alignItems: "center", flexDirection: "row", marginBottom: spacing.medium },
  backButton: {
    alignItems: "center",
    height: 48,
    justifyContent: "center",
    marginRight: 4,
    width: 48,
  },
  backText: { color: colors.text, fontSize: 34, lineHeight: 36 },
  heading: { color: colors.text, fontSize: 24, fontWeight: "700", flex: 1 },
  manualCard: {
    backgroundColor: colors.surface,
    borderColor: colors.primary,
    borderRadius: radii.card,
    borderWidth: 1,
    marginBottom: spacing.medium,
    minHeight: 64,
    padding: spacing.medium,
    justifyContent: "center",
  },
  manualTitle: { color: colors.primary, fontSize: 15, fontWeight: "700" },
  manualSub: { color: colors.mutedText, fontSize: 12, marginTop: 2 },
  searchInput: {
    backgroundColor: colors.input,
    borderColor: colors.inputBorder,
    borderRadius: radii.input,
    borderWidth: 1,
    color: colors.text,
    fontSize: 15,
    marginBottom: spacing.medium,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  chipRow: { gap: 8, paddingBottom: spacing.medium },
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
  stateCard: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    padding: spacing.section,
  },
  stateTitle: { color: colors.text, fontSize: 16, fontWeight: "700", marginBottom: 6 },
  stateText: { color: colors.mutedText, fontSize: 13, lineHeight: 19, marginTop: 8, textAlign: "center" },
  retryButton: {
    alignItems: "center",
    backgroundColor: colors.primary,
    borderRadius: radii.button,
    justifyContent: "center",
    marginTop: 12,
    minHeight: 48,
    paddingHorizontal: 20,
  },
  retryText: { color: colors.onPrimary, fontSize: 14, fontWeight: "700" },
  presetList: { gap: 10 },
  presetRow: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.input,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 60,
    paddingHorizontal: spacing.medium,
    paddingVertical: 10,
  },
  pressed: { opacity: 0.7 },
  presetText: { flex: 1 },
  presetName: { color: colors.text, fontSize: 15, fontWeight: "600" },
  presetCategory: { color: colors.mutedText, fontSize: 12, marginTop: 2 },
  chevron: { color: colors.mutedText, fontSize: 24 },
  formCard: {
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    padding: spacing.section,
  },
  selectedNote: { color: colors.mutedText, fontSize: 13, marginBottom: 14 },
  trialRow: {
    alignItems: "center",
    backgroundColor: colors.input,
    borderRadius: radii.input,
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 16,
    padding: spacing.medium,
  },
  trialText: { flex: 1, marginRight: 12 },
  trialLabel: { color: colors.text, fontSize: 14, fontWeight: "700" },
  trialHelper: { color: colors.mutedText, fontSize: 12, lineHeight: 17, marginTop: 2 },
  notesInput: { minHeight: 84, paddingTop: 12, textAlignVertical: "top" },
  changeButton: { alignItems: "center", justifyContent: "center", marginTop: 12, minHeight: 48 },
  changeText: { color: colors.primary, fontSize: 14, fontWeight: "700" },
});
