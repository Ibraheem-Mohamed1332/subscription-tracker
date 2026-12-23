import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  ApiHttpError,
  ApiNetworkError,
  apiRequest,
} from "../../shared/api/client";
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

const commonTimezones = [
  "UTC",
  "Africa/Cairo",
  "Europe/London",
  "Europe/Paris",
  "Asia/Riyadh",
  "Asia/Dubai",
  "America/New_York",
];

function detectedTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

function timezoneOptions(detected: string): SelectOption[] {
  return [...new Set([detected, ...commonTimezones])].map((timezone) => ({
    value: timezone,
    label: timezone,
  }));
}

function errorDetails(error: unknown): FormErrors {
  if (!(error instanceof ApiHttpError)) return {};
  const details: FormErrors = {};
  for (const detail of error.details) {
    if (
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
  const timezoneInitial = detectedTimezone();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [currencyCode, setCurrencyCode] = useState("EGP");
  const [timezone, setTimezone] = useState(timezoneInitial);
  const [error, setError] = useState<unknown>(null);
  const [fields, setFields] = useState<FormErrors>({});

  const register = useMutation({
    mutationFn: (payload: {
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
      onLoginPress={() => router.push("/(auth)/sign-in")}
      onRegisterPress={() => undefined}
      subtitle="Less headache, More control"
      title="Sign Up"
    >
      {banner ? <ErrorBanner title={banner.title} message={banner.message} /> : null}
      <View style={styles.fields}>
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
          label="Account currency"
          onChange={setCurrencyCode}
          options={currencyOptions}
          value={currencyCode}
        />
        <SelectField
          error={fields.timezone}
          label="Time zone"
          onChange={setTimezone}
          options={timezoneOptions(timezoneInitial)}
          value={timezone}
        />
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
});
