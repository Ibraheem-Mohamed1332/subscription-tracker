import { useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiHttpError, ApiNetworkError, apiRequest } from "../../shared/api/client";
import {
  ErrorBanner,
  FormField,
  SelectField,
  SubmitButton,
} from "../../shared/components/form-controls";
import { colors, radii, spacing } from "../../shared/theme";
import { detectedTimezone, timezoneOptions } from "../../shared/timezones";
import {
  UpdateProfileRequestSchema,
  UserSchema,
  type User,
} from "../auth/auth.schemas";
import { useSession } from "../auth/session-context";

interface FormErrors {
  display_name?: string;
  timezone?: string;
}

function errorDetails(error: unknown): FormErrors {
  if (!(error instanceof ApiHttpError)) return {};
  const details: FormErrors = {};
  for (const detail of error.details) {
    if (detail.field === "display_name" || detail.field === "timezone") {
      details[detail.field] = detail.message;
    }
  }
  return details;
}

function bannerMessage(error: unknown): { title: string; message: string } {
  if (error instanceof ApiNetworkError) {
    return { title: "Couldn't save changes", message: error.message };
  }
  if (error instanceof ApiHttpError) {
    return { title: "Couldn't save changes", message: error.message };
  }
  return { title: "Couldn't save changes", message: "Please try again." };
}

function initials(displayName: string | null, email: string): string {
  const source = (displayName ?? "").trim() || email;
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function SettingsScreen() {
  const session = useSession();
  if (!session.user) {
    return null;
  }
  return (
    <SettingsForm
      signOut={session.signOut}
      updateUser={session.updateUser}
      user={session.user}
    />
  );
}

function SettingsForm({
  user,
  updateUser,
  signOut,
}: {
  user: User;
  updateUser: (user: User) => void;
  signOut: () => Promise<boolean>;
}) {
  const [displayName, setDisplayName] = useState(user.display_name ?? "");
  const [timezone, setTimezone] = useState(user.timezone);
  const [fields, setFields] = useState<FormErrors>({});
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const timezoneChoices = useMemo(
    () => timezoneOptions([user.timezone, detectedTimezone()]),
    [user.timezone],
  );

  const updateProfile = useMutation({
    mutationFn: (payload: { display_name: string; timezone: string }) =>
      apiRequest(
        "/auth/me",
        UserSchema,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        { authenticated: true },
      ),
  });

  const save = async () => {
    setError(null);
    setFields({});
    setSaved(false);
    const parsed = UpdateProfileRequestSchema.safeParse({
      display_name: displayName,
      timezone,
    });
    if (!parsed.success) {
      const nextFields: FormErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "display_name" || field === "timezone") {
          nextFields[field] = issue.message;
        }
      }
      setFields(nextFields);
      return;
    }
    try {
      const updated = await updateProfile.mutateAsync(parsed.data);
      if (!updated) throw new Error("The profile response was empty.");
      updateUser(updated);
      setDisplayName(updated.display_name ?? "");
      setTimezone(updated.timezone);
      setSaved(true);
    } catch (requestError) {
      setError(requestError);
      setFields(errorDetails(requestError));
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const logoutSucceeded = await signOut();
      if (!logoutSucceeded) {
        Alert.alert(
          "Signed out on this device",
          "The server could not confirm sign-out. Your local session was cleared.",
        );
      }
    } finally {
      setSigningOut(false);
    }
  };

  const banner = error === null ? null : bannerMessage(error);
  const profileName = user.display_name?.trim() || "Your account";

  return (
    <SafeAreaView edges={["top"]} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.heading}>Settings</Text>

        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials(user.display_name, user.email)}</Text>
          </View>
          <View style={styles.profileText}>
            <Text style={styles.profileName}>{profileName}</Text>
            <Text style={styles.profileEmail}>{user.email}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Account</Text>
          <ErrorBanner
            message={banner?.message ?? ""}
            title={banner?.title ?? ""}
            visible={banner !== null}
          />
          <FormField
            autoCapitalize="words"
            autoComplete="name"
            error={fields.display_name}
            label="Name"
            maxLength={80}
            onChangeText={(value) => {
              setDisplayName(value);
              setSaved(false);
            }}
            placeholder="Enter your name"
            textContentType="name"
            value={displayName}
          />

          <View style={styles.readOnlyRow}>
            <Text style={styles.readOnlyLabel}>Email</Text>
            <Text style={styles.readOnlyValue}>{user.email}</Text>
          </View>

          <View style={styles.readOnlyRow}>
            <Text style={styles.readOnlyLabel}>Currency</Text>
            <Text style={styles.readOnlyValue}>{user.currency_code}</Text>
            <Text style={styles.helper}>
              Chosen at sign-up. It can&apos;t be changed later.
            </Text>
          </View>

          <SelectField
            error={fields.timezone}
            helper="Used for billing dates and renewal reminders."
            label="Time zone"
            onChange={(value) => {
              setTimezone(value);
              setSaved(false);
            }}
            options={timezoneChoices}
            value={timezone}
          />

          {saved ? (
            <Text accessibilityRole="alert" style={styles.savedBanner}>
              Changes saved.
            </Text>
          ) : null}

          <SubmitButton
            label="Save changes"
            onPress={() => void save()}
            pending={updateProfile.isPending}
            pendingLabel="Saving..."
          />
        </View>

        <Pressable
          accessibilityRole="button"
          disabled={signingOut}
          onPress={() => void handleSignOut()}
          style={[styles.logoutButton, signingOut ? styles.logoutDisabled : null]}
        >
          {signingOut ? (
            <ActivityIndicator color={colors.errorText} />
          ) : (
            <Text style={styles.logoutText}>Log out</Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: colors.background,
    flex: 1,
  },
  content: {
    paddingBottom: spacing.large,
    paddingHorizontal: spacing.page,
    paddingTop: spacing.small,
  },
  heading: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "700",
    marginBottom: spacing.section,
  },
  profileCard: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    flexDirection: "row",
    marginBottom: spacing.medium,
    padding: spacing.section,
  },
  avatar: {
    alignItems: "center",
    backgroundColor: colors.avatarBackground,
    borderRadius: 26,
    height: 52,
    justifyContent: "center",
    marginRight: 14,
    width: 52,
  },
  avatarText: {
    color: colors.primary,
    fontSize: 17,
    fontWeight: "700",
  },
  profileText: {
    flex: 1,
  },
  profileName: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 3,
  },
  profileEmail: {
    color: colors.mutedText,
    fontSize: 13,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    marginBottom: spacing.medium,
    padding: spacing.section,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
    marginBottom: spacing.medium,
  },
  readOnlyRow: {
    borderTopColor: colors.divider,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginBottom: 16,
    paddingTop: 12,
  },
  readOnlyLabel: {
    color: colors.mutedText,
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 4,
    textTransform: "uppercase",
  },
  readOnlyValue: {
    color: colors.text,
    fontSize: 15,
  },
  helper: {
    color: colors.mutedText,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
  savedBanner: {
    backgroundColor: colors.successBackground,
    borderRadius: radii.banner,
    color: colors.successText,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 12,
    overflow: "hidden",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  logoutButton: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: "#F1C9C7",
    borderRadius: radii.button,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 52,
  },
  logoutDisabled: {
    opacity: 0.65,
  },
  logoutText: {
    color: colors.errorText,
    fontSize: 15,
    fontWeight: "700",
  },
});
