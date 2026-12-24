import { Stack, useSegments, useRouter } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useEffect } from "react";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { SessionProvider, useSession } from "../features/auth/session-context";
import { colors, radii, spacing } from "../shared/theme";
import { QueryProvider } from "../shared/query/query-provider";

export default function RootLayout() {
  return (
    <QueryProvider>
      <SafeAreaProvider>
        <SessionProvider>
          <SessionRouter />
        </SessionProvider>
      </SafeAreaProvider>
    </QueryProvider>
  );
}

function SessionRouter() {
  const { status, restoreError, retryRestore } = useSession();
  const segments = useSegments();
  const group = segments[0];
  const router = useRouter();

  useEffect(() => {
    if (status === "loading" || status === "restore-error") {
      return;
    }
    if (status === "authenticated" && group !== "(app)") {
      router.replace({ pathname: "/(app)" });
    }
    if (status === "unauthenticated" && group !== "(auth)") {
      router.replace({ pathname: "/(auth)/sign-in" });
    }
  }, [status, group, router]);

  if (status === "loading") {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator color={colors.primary} size="large" />
      </SafeAreaView>
    );
  }

  if (status === "restore-error") {
    return (
      <SafeAreaView style={styles.centered}>
        <View style={styles.errorCard}>
          <Text style={styles.errorTitle}>Couldn&apos;t connect</Text>
          <Text style={styles.errorMessage}>
            {restoreError ?? "Check your connection and try again."}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={retryRestore}
            style={styles.retryButton}
          >
            <Text style={styles.retryButtonText}>Try again</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(app)" />
    </Stack>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: "center",
    backgroundColor: colors.background,
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: spacing.page,
  },
  errorCard: {
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    padding: spacing.section,
    width: "100%",
  },
  errorTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 8,
  },
  errorMessage: {
    color: colors.mutedText,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: spacing.section,
  },
  retryButton: {
    alignItems: "center",
    backgroundColor: colors.primary,
    borderRadius: radii.button,
    justifyContent: "center",
    minHeight: 48,
  },
  retryButtonText: {
    color: colors.onPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
});
