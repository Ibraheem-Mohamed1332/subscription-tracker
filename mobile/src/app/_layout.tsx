import { Redirect, Stack, useSegments } from "expo-router";
import { ActivityIndicator, StyleSheet } from "react-native";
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

  if (status === "loading") {
    return (
      <SafeAreaView style={styles.loading}>
        <ActivityIndicator color={colors.text} size="large" />
      </SafeAreaView>
    );
  }

  if (status === "authenticated" && group !== "(app)") {
    return <Redirect href="/(app)/index" />;
  }
  if (status === "unauthenticated" && group !== "(auth)") {
    return <Redirect href="/(auth)/sign-in" />;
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
