import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  ApiHttpError,
  ApiNetworkError,
  apiRequest,
} from "../../shared/api/client";
import { AuthResponseSchema, LoginRequestSchema } from "./auth.schemas";
import {
  AuthLink,
  AuthPage,
  ErrorBanner,
  FormField,
  PrivacyNote,
  SubmitButton,
} from "./auth-components";
import { useSession } from "./session-context";

interface FormErrors {
  email?: string;
  password?: string;
}

function errorDetails(error: unknown): FormErrors {
  if (!(error instanceof ApiHttpError)) return {};
  const details: FormErrors = {};
  for (const detail of error.details) {
    if (detail.field === "email" || detail.field === "password") {
      details[detail.field] = detail.message;
    }
  }
  return details;
}

function bannerMessage(error: unknown): { title: string; message: string } {
  if (error instanceof ApiHttpError && error.code === "INVALID_CREDENTIALS") {
    return {
      title: "Couldn't log in",
      message: "Check your email and password, then try again.",
    };
  }
  if (error instanceof ApiNetworkError) {
    return { title: "Couldn't connect", message: error.message };
  }
  if (error instanceof ApiHttpError) {
    return { title: "Couldn't log in", message: error.message };
  }
  return { title: "Couldn't log in", message: "Please try again." };
}

export function SignInScreen() {
  const router = useRouter();
  const { establishSession } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [fields, setFields] = useState<FormErrors>({});

  const login = useMutation({
    mutationFn: (payload: { email: string; password: string }) =>
      apiRequest("/auth/login", AuthResponseSchema, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
  });

  const submit = async () => {
    setError(null);
    setFields({});
    try {
      const request = LoginRequestSchema.safeParse({ email, password });
      if (!request.success) {
        const nextFields: FormErrors = {};
        for (const issue of request.error.issues) {
          const field = issue.path[0];
          if (field === "email" || field === "password") {
            nextFields[field] = issue.message;
          }
        }
        setFields(nextFields);
        return;
      }
      const response = await login.mutateAsync(request.data);
      if (!response) throw new Error("The login response was empty.");
      await establishSession(response);
    } catch (requestError) {
      setError(requestError);
      setFields(errorDetails(requestError));
    }
  };
  const banner = error === null ? null : bannerMessage(error);

  return (
    <AuthPage
      activeTab="login"
      onLoginPress={() => undefined}
      onRegisterPress={() => router.push("/(auth)/register")}
      subtitle="welcome back"
      title="Login"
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
          autoComplete="current-password"
          error={fields.password}
          label="Password"
          onChangeText={setPassword}
          placeholder="Enter your password"
          returnKeyType="done"
          secureTextEntry
          textContentType="password"
          value={password}
        />
      </View>
      <SubmitButton
        label="Log in"
        pendingLabel="Logging in..."
        onPress={() => void submit()}
        pending={login.isPending}
      />
      <PrivacyNote />
      <AuthLink
        label="Create an account"
        onPress={() => router.push("/(auth)/register")}
      />
    </AuthPage>
  );
}

const styles = StyleSheet.create({
  fields: {
    marginTop: 1,
  },
});
