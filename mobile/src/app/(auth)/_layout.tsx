import { Stack, useRouter, useSegments } from "expo-router";
import { StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AuthHeader } from "../../features/auth/auth-components";
import { colors } from "../../shared/theme";

export default function AuthLayout() {
  const router = useRouter();
  const segments = useSegments();
  const activeTab =
    segments[segments.length - 1] === "register" ? "register" : "login";

  return (
    <SafeAreaView style={styles.container}>
      <AuthHeader
        activeTab={activeTab}
        onLoginPress={() => {
          if (activeTab !== "login") router.push("/(auth)/sign-in");
        }}
        onRegisterPress={() => {
          if (activeTab !== "register") router.push("/(auth)/register");
        }}
      />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: "none",
          contentStyle: styles.scene,
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.background,
    flex: 1,
  },
  scene: {
    backgroundColor: colors.background,
    flex: 1,
  },
});
