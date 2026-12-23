import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { z } from "zod";
import { apiRequest, ApiHttpError, ApiNetworkError } from "../shared/api/client";
import { APP_NAME } from "../shared/constants/app";

const HealthResponseSchema = z.strictObject({
  status: z.literal("ok"),
  timestamp: z.iso.datetime(),
});

function getErrorMessage(error: Error): string {
  if (error instanceof ApiHttpError || error instanceof ApiNetworkError) {
    return error.message;
  }
  return "Could not check API health. Please try again.";
}

export default function HealthScreen() {
  const [attempt, setAttempt] = useState(0);
  const healthQuery = useQuery({
    queryKey: ["health", attempt],
    queryFn: () => apiRequest("/health", HealthResponseSchema),
  });

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.content}>
        <Text style={styles.brand}>{APP_NAME}</Text>
        <Text style={styles.heading}>API health</Text>
        {healthQuery.isPending ? (
          <View style={styles.state}>
            <ActivityIndicator color={colors.text} />
            <Text style={styles.body}>Checking API connection...</Text>
          </View>
        ) : healthQuery.isError ? (
          <View style={styles.state}>
            <Text accessibilityRole="alert" style={styles.error}>
              {getErrorMessage(healthQuery.error)}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setAttempt((current) => current + 1)}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.state}>
            <Text style={styles.body}>API is healthy.</Text>
            {healthQuery.data && (
              <Text style={styles.timestamp}>
                Checked at {healthQuery.data.timestamp}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              disabled={healthQuery.isFetching}
              onPress={() => setAttempt((current) => current + 1)}
              style={[styles.button, healthQuery.isFetching && styles.buttonDisabled]}
            >
              <Text style={styles.buttonText}>
                {healthQuery.isFetching ? "Checking..." : "Check again"}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const colors = {
  background: "#F2F7F7",
  primary: "#AAD1FE",
  text: "#172116",
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  brand: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "700",
    marginBottom: 32,
  },
  heading: {
    color: colors.text,
    fontSize: 30,
    fontWeight: "700",
    marginBottom: 24,
  },
  state: {
    alignItems: "flex-start",
    gap: 16,
  },
  body: {
    color: colors.text,
    fontSize: 16,
  },
  timestamp: {
    color: colors.text,
    fontSize: 13,
  },
  error: {
    color: "#A33032",
    fontSize: 15,
  },
  button: {
    alignItems: "center",
    alignSelf: "stretch",
    backgroundColor: colors.primary,
    borderRadius: 14,
    justifyContent: "center",
    minHeight: 48,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  buttonText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "600",
  },
});
