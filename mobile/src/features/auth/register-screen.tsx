import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  ApiHttpError,
  ApiNetworkError,
  apiRequest,
} from "../../shared/api/client";
import { detectedTimezone } from "../../shared/timezones";
import { colors } from "../../shared/theme";
import { AuthResponseSchema, RegisterRequestSchema } from "./auth.schemas";
import {
  AuthLink,
  AuthPage,
  ErrorBanner,
  FormField,
  PrivacyNote,
  SelectField,
  SubmitButton,
  type SelectOption,
} from "./auth-components";
import { useSession } from "./session-context";

interface FormErrors {
  display_name?: string;
  email?: string;
  password?: string;
  currency_code?: string;
  timezone?: string;
}

const currencyOptions: SelectOption[] = [
  { value: "EGP", label: "EGP · Egyptian Pound" },
  { value: "USD", label: "USD · US Dollar" },
  { value: "EUR", label: "EUR · Euro" },
  { value: "GBP", label: "GBP · British Pound" },
  { value: "SAR", label: "SAR · Saudi Riyal" },
];

function errorDetails(error: unknown): FormErrors {
  if (!(error instanceof ApiHttpError)) return {};
  const details: FormErrors = {};
  for (const detail of error.details) {
    if (
      detail.field === "display_name" ||
      detail.field === "email" ||
      detail.field === "password" ||
      detail.field === "currency_code" ||
      detail.field === "timezone"
    ) {
      details[detail.field] = detail.message;
    }
  }
  return details;
}

function bannerMessage(error: unknown): { title: string; message: string } {
  if (error instanceof ApiHttpError && error.code === "EMAIL_ALREADY_EXISTS") {
    return {
      title: "Account already exists",
      message: "An account with this email already exists. Try logging in instead.",
    };
  }
  if (error instanceof ApiNetworkError) {
    return { title: "Couldn't connect", message: error.message };
  }
  if (error instanceof ApiHttpError) {
    return { title: "Couldn't create account", message: error.message };
  }
  return { title: "Couldn't create account", message: "Please check your details and try again." };
}

export function RegisterScreen() {
  const router = useRouter();
  const { establishSession } = useSession();
  const [timezone] = useState(detectedTimezone);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [currencyCode, setCurrencyCode] = useState("EGP");
  const [error, setError] = useState<unknown>(null);
  const [fields, setFields] = useState<FormErrors>({});

  const register = useMutation({
    mutationFn: (payload: {
      display_name: string;
      email: string;
      password: string;
      currency_code: string;
      timezone: string;
    }) => apiRequest("/auth/register", AuthResponseSchema, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
  });

  const submit = async () => {
    setError(null);
    setFields({});
    try {
      const request = RegisterRequestSchema.safeParse({
        display_name: displayName,
        email,
        password,
        currency_code: currencyCode,
        timezone,
      });
      if (!request.success) {
        const nextFields: FormErrors = {};
        for (const issue of request.error.issues) {
          const field = issue.path[0];
          if (
            field === "display_name" ||
            field === "email" ||
            field === "password" ||
            field === "currency_code" ||
            field === "timezone"
          ) {
            nextFields[field] = issue.message;
          }
        }
        setFields(nextFields);
        return;
      }
      const response = await register.mutateAsync(request.data);
      if (!response) throw new Error("The registration response was empty.");
      await establishSession(response);
    } catch (requestError) {
      setError(requestError);
      setFields(errorDetails(requestError));
    }
  };
  const banner = error === null ? null : bannerMessage(error);

  return (
    <AuthPage
      activeTab="register"
      subtitle="Sign up to start tracking your subscriptions."
      title="Create your account"
    >
      <ErrorBanner
        title={banner?.title ?? ""}
        message={banner?.message ?? ""}
        visible={banner !== null}
      />
      <View style={styles.fields}>
        <FormField
          autoCapitalize="words"
          autoComplete="name"
          error={fields.display_name}
          label="Name"
          maxLength={80}
          onChangeText={setDisplayName}
          placeholder="Enter your name"
          returnKeyType="next"
          textContentType="name"
          value={displayName}
        />
        <FormField
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          error={fields.email}
          keyboardType="email-address"
          label="Email"
          onChangeText={setEmail}
          placeholder="Enter your email"
          returnKeyType="next"
          textContentType="emailAddress"
          value={email}
        />
        <FormField
          autoCapitalize="none"
          autoComplete="new-password"
          error={fields.password}
          helper="At least 8 characters"
          label="Password"
          onChangeText={setPassword}
          placeholder="Enter your password"
          returnKeyType="done"
          secureTextEntry
          textContentType="newPassword"
          value={password}
        />
        <SelectField
          error={fields.currency_code}
          helper="Currency is permanent and can't be changed after sign-up."
          label="Currency"
          onChange={setCurrencyCode}
          options={currencyOptions}
          value={currencyCode}
        />
        <Text style={styles.deviceNote}>
          Time zone: {timezone} (from your device)
        </Text>
      </View>
      <SubmitButton
        label="Create account"
        pendingLabel="Creating account..."
        onPress={() => void submit()}
        pending={register.isPending}
      />
      <PrivacyNote />
      <AuthLink
        label="Already have an account? Log in"
        onPress={() => router.push("/(auth)/sign-in")}
      />
    </AuthPage>
  );
}

const styles = StyleSheet.create({
  fields: {
    marginTop: 1,
  },
  deviceNote: {
    color: colors.mutedText,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 4,
  },
});
