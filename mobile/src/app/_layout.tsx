import { Stack, useSegments, useRouter } from "expo-router";
import { ActivityIndicator, StyleSheet } from "react-native";
import { useEffect } from "react";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { SessionProvider, useSession } from "../features/auth/session-context";
import { colors } from "../shared/theme";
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
  const { status } = useSession();
  const segments = useSegments();
  const group = segments[0];
  const router = useRouter();

  useEffect(() => {
    if (status === "loading") {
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
      <SafeAreaView style={styles.loading}>
        <ActivityIndicator color={colors.text} size="large" />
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
  loading: {
    alignItems: "center",
    backgroundColor: colors.background,
    flex: 1,
    justifyContent: "center",
  },
});
