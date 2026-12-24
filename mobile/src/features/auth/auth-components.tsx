import { useEffect, useState, type PropsWithChildren } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { APP_NAME } from "../../shared/constants/app";
import { AUTH_ANIMATION_DURATIONS_MS } from "../../shared/animation-constants";
import { colors, radii, spacing } from "../../shared/theme";

export {
  ErrorBanner,
  FormField,
  SelectField,
  SubmitButton,
  type SelectOption,
} from "../../shared/components/form-controls";

export function AuthHeader({
  activeTab,
  onLoginPress,
  onRegisterPress,
}: {
  activeTab: "login" | "register";
  onLoginPress: () => void;
  onRegisterPress: () => void;
}) {
  return (
    <View style={styles.header}>
      <Text style={styles.brand}>{APP_NAME}</Text>
      <AuthTabs
        activeTab={activeTab}
        onLoginPress={onLoginPress}
        onRegisterPress={onRegisterPress}
      />
    </View>
  );
}

export function AuthPage({
  activeTab,
  title,
  subtitle,
  children,
}: PropsWithChildren<{ activeTab: "login" | "register"; title: string; subtitle: string }>) {
  const contentStyle = useAuthContentStyle(activeTab);
  const reduceMotion = useReducedMotion();

  return (
    <ScrollView
      style={styles.formScroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Animated.View
        layout={
          reduceMotion
            ? undefined
            : LinearTransition.duration(AUTH_ANIMATION_DURATIONS_MS.layout)
        }
        style={[styles.card, contentStyle]}
      >
        <Text style={styles.cardTitle}>{title}</Text>
        <Text style={styles.cardSubtitle}>{subtitle}</Text>
        {children}
      </Animated.View>
    </ScrollView>
  );
}

function useAuthContentStyle(activeTab: "login" | "register") {
  const progress = useSharedValue(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) {
      progress.value = 1;
      return;
    }

    progress.value = 0;
    progress.value = withTiming(1, {
      duration: AUTH_ANIMATION_DURATIONS_MS.titleAndForm,
      easing: Easing.out(Easing.cubic),
    });
  }, [activeTab, progress, reduceMotion]);

  return useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: 8 * (1 - progress.value) }],
  }));
}

function AuthTabs({
  activeTab,
  onLoginPress,
  onRegisterPress,
}: {
  activeTab: "login" | "register";
  onLoginPress: () => void;
  onRegisterPress: () => void;
}) {
  const [trackWidth, setTrackWidth] = useState(0);
  const translateX = useSharedValue(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const target = activeTab === "register" ? Math.max(0, trackWidth / 2 - 4) : 0;
    if (reduceMotion || trackWidth === 0) {
      translateX.value = target;
      return;
    }
    translateX.value = withTiming(target, {
      duration: AUTH_ANIMATION_DURATIONS_MS.tabPill,
      easing: Easing.out(Easing.cubic),
    });
  }, [activeTab, reduceMotion, trackWidth, translateX]);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  return (
    <View
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
      style={styles.tabs}
    >
      <Animated.View style={[styles.activeTab, pillStyle]} />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: activeTab === "login" }}
        onPress={onLoginPress}
        style={styles.tabButton}
      >
        <Text style={[styles.tabLabel, activeTab === "login" ? styles.activeTabLabel : null]}>
          Log in
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: activeTab === "register" }}
        onPress={onRegisterPress}
        style={styles.tabButton}
      >
        <Text style={[styles.tabLabel, activeTab === "register" ? styles.activeTabLabel : null]}>
          Sign up
        </Text>
      </Pressable>
    </View>
  );
}

export function PrivacyNote() {
  return <Text style={styles.privacy}>Your subscriptions are private to your account.</Text>;
}

export function AuthLink({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.authLink}>
      <Text style={styles.authLinkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.page,
    paddingTop: spacing.small,
    paddingBottom: spacing.medium,
  },
  brand: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "700",
    marginBottom: 16,
    textAlign: "center",
  },
  formScroll: {
    backgroundColor: colors.background,
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingBottom: spacing.large,
    paddingHorizontal: spacing.page,
    paddingTop: spacing.small,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.card,
    borderWidth: 1,
    padding: spacing.section,
  },
  cardTitle: {
    color: colors.text,
    fontSize: 26,
    fontWeight: "700",
    marginBottom: 6,
  },
  cardSubtitle: {
    color: colors.mutedText,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: spacing.section,
  },
  tabs: {
    alignItems: "center",
    backgroundColor: colors.surface,
    borderColor: colors.divider,
    borderRadius: radii.pill,
    borderWidth: 1,
    flexDirection: "row",
    height: 52,
    justifyContent: "space-around",
    position: "relative",
  },
  activeTab: {
    backgroundColor: colors.primary,
    borderRadius: radii.pill,
    height: 44,
    left: 4,
    position: "absolute",
    top: 3,
    width: "49%",
  },
  tabLabel: {
    color: colors.mutedText,
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
    zIndex: 1,
  },
  activeTabLabel: {
    color: colors.onPrimary,
  },
  tabButton: {
    alignItems: "center",
    flex: 1,
    height: "100%",
    justifyContent: "center",
    zIndex: 2,
  },
  privacy: {
    color: colors.mutedText,
    fontSize: 12,
    marginTop: 16,
  },
  authLink: {
    alignSelf: "center",
    justifyContent: "center",
    marginTop: 12,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  authLinkText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: "600",
  },
});
