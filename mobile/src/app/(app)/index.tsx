import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSession } from "../../features/auth/session-context";
import { APP_NAME } from "../../shared/constants/app";
import { colors, radii, spacing } from "../../shared/theme";

export default function AppHomeScreen() {
  const { user, signOut } = useSession();
  const [pending, setPending] = useState(false);

  const handleSignOut = async () => {
    setPending(true);
    try {
      const logoutSucceeded = await signOut();
      if (!logoutSucceeded) {
        Alert.alert(
          "Signed out on this device",
          "The server could not confirm sign-out. Your local session was cleared.",
        );
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.content}>
        <Text style={styles.brand}>{APP_NAME}</Text>
        <Text style={styles.heading}>You&apos;re signed in</Text>
        <Text style={styles.email}>{user?.email}</Text>
        <Pressable
          accessibilityRole="button"
          disabled={pending}
          onPress={() => void handleSignOut()}
          style={[styles.button, pending ? styles.buttonDisabled : null]}
        >
          {pending ? (
            <ActivityIndicator color={colors.text} />
          ) : (
            <Text style={styles.buttonText}>Sign out</Text>
          )}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: colors.background,
    flex: 1,
  },
  content: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: spacing.page,
  },
  brand: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "700",
    marginBottom: 30,
  },
  heading: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "700",
    marginBottom: 8,
  },
  email: {
    color: colors.mutedText,
    fontSize: 15,
    marginBottom: 28,
  },
  button: {
    alignItems: "center",
    backgroundColor: colors.primary,
    borderRadius: radii.button,
    justifyContent: "center",
    minHeight: 48,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
  },
});
