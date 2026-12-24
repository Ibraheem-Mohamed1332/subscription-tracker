import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import Animated, {
  Easing,
  LinearTransition,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { AUTH_ANIMATION_DURATIONS_MS } from "../animation-constants";
import { colors, radii, spacing } from "../theme";

export interface SelectOption {
  label: string;
  value: string;
}

export function FormField({
  label,
  error,
  helper,
  ...inputProps
}: TextInputProps & { label: string; error?: string; helper?: string }) {
  const reduceMotion = useReducedMotion();

  return (
    <Animated.View
      layout={
        reduceMotion
          ? undefined
          : LinearTransition.duration(AUTH_ANIMATION_DURATIONS_MS.layout)
      }
      style={styles.field}
    >
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        {...inputProps}
        placeholderTextColor={colors.mutedText}
        style={[styles.input, error ? styles.inputError : null]}
      />
      {helper ? <Text style={styles.helper}>{helper}</Text> : null}
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </Animated.View>
  );
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  error,
  helper,
}: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  error?: string;
  helper?: string;
}) {
  const [visible, setVisible] = useState(false);
  const reduceMotion = useReducedMotion();
  const selected = options.find((option) => option.value === value);

  return (
    <Animated.View
      layout={
        reduceMotion
          ? undefined
          : LinearTransition.duration(AUTH_ANIMATION_DURATIONS_MS.layout)
      }
      style={styles.field}
    >
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected?.label ?? value}`}
        onPress={() => setVisible(true)}
        style={[styles.input, styles.select, error ? styles.inputError : null]}
      >
        <Text style={styles.selectText}>{selected?.label ?? value}</Text>
        <Text style={styles.chevron}>⌄</Text>
      </Pressable>
      {helper ? <Text style={styles.helper}>{helper}</Text> : null}
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
      <Modal
        animationType="fade"
        onRequestClose={() => setVisible(false)}
        transparent
        visible={visible}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setVisible(false)}>
          <View style={styles.optionSheet}>
            <Text style={styles.sheetTitle}>{label}</Text>
            <ScrollView>
              {options.map((option) => (
                <Pressable
                  accessibilityRole="button"
                  key={option.value}
                  onPress={() => {
                    onChange(option.value);
                    setVisible(false);
                  }}
                  style={styles.option}
                >
                  <Text style={styles.optionText}>{option.label}</Text>
                  {option.value === value ? <Text style={styles.selectedMark}>✓</Text> : null}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </Animated.View>
  );
}

export function ErrorBanner({
  title,
  message,
  visible,
}: {
  title: string;
  message: string;
  visible: boolean;
}) {
  const [mounted, setMounted] = useState(visible);
  const [displayed, setDisplayed] = useState({ title, message });
  const progress = useSharedValue(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (visible) {
      setMounted(true);
      setDisplayed({ title, message });
      if (reduceMotion) {
        progress.value = 1;
        return;
      }
      progress.value = 0;
      progress.value = withTiming(1, {
        duration: AUTH_ANIMATION_DURATIONS_MS.errorEnter,
      });
      return;
    }

    if (!mounted) return;
    if (reduceMotion) {
      progress.value = 0;
      setMounted(false);
      return;
    }
    progress.value = withTiming(
      0,
      { duration: AUTH_ANIMATION_DURATIONS_MS.errorExit },
      (finished) => {
        if (finished) runOnJS(setMounted)(false);
      },
    );
  }, [message, mounted, progress, reduceMotion, title, visible]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: -6 * (1 - progress.value) }],
  }));

  if (!mounted) return null;

  return (
    <Animated.View
      accessibilityRole="alert"
      layout={
        reduceMotion
          ? undefined
          : LinearTransition.duration(AUTH_ANIMATION_DURATIONS_MS.layout)
      }
      style={[styles.banner, animatedStyle]}
    >
      <Text style={styles.bannerTitle}>{displayed.title}</Text>
      <Text style={styles.bannerMessage}>{displayed.message}</Text>
    </Animated.View>
  );
}

export function SubmitButton({
  label,
  pendingLabel,
  pending,
  onPress,
}: {
  label: string;
  pendingLabel: string;
  pending: boolean;
  onPress: () => void;
}) {
  const scale = useSharedValue(1);
  const reduceMotion = useReducedMotion();
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const animateScale = (value: number) => {
    scale.value = reduceMotion
      ? value
      : withTiming(value, { duration: AUTH_ANIMATION_DURATIONS_MS.buttonPress });
  };

  return (
    <Pressable
      accessibilityRole="button"
      disabled={pending}
      onPress={onPress}
      onPressIn={() => animateScale(0.98)}
      onPressOut={() => animateScale(1)}
    >
      <Animated.View
        style={[
          styles.submitButton,
          pending ? styles.submitPending : null,
          animatedStyle,
        ]}
      >
        <Text style={styles.submitText}>{pending ? pendingLabel : label}</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: {
    marginBottom: 16,
  },
  fieldLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 7,
  },
  input: {
    backgroundColor: colors.input,
    borderColor: colors.inputBorder,
    borderRadius: radii.input,
    borderWidth: 1,
    color: colors.text,
    fontSize: 15,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  inputError: {
    borderColor: colors.errorText,
  },
  helper: {
    color: colors.mutedText,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 6,
  },
  fieldError: {
    color: colors.errorText,
    fontSize: 12,
    marginTop: 5,
  },
  select: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 0,
  },
  selectText: {
    color: colors.text,
    fontSize: 15,
  },
  chevron: {
    color: colors.mutedText,
    fontSize: 22,
    marginTop: -7,
  },
  modalBackdrop: {
    backgroundColor: "#00000055",
    flex: 1,
    justifyContent: "flex-end",
  },
  optionSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: "70%",
    paddingBottom: 28,
    paddingHorizontal: spacing.page,
    paddingTop: spacing.section,
  },
  sheetTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 12,
  },
  option: {
    alignItems: "center",
    borderBottomColor: colors.divider,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 52,
  },
  optionText: {
    color: colors.text,
    fontSize: 15,
  },
  selectedMark: {
    color: colors.primary,
    fontSize: 18,
    fontWeight: "700",
  },
  banner: {
    backgroundColor: colors.errorBackground,
    borderRadius: radii.banner,
    marginBottom: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  bannerTitle: {
    color: colors.errorText,
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 3,
  },
  bannerMessage: {
    color: colors.errorText,
    fontSize: 13,
    lineHeight: 18,
  },
  submitButton: {
    alignItems: "center",
    backgroundColor: colors.primary,
    borderRadius: radii.button,
    justifyContent: "center",
    marginTop: 2,
    minHeight: 52,
  },
  submitPending: {
    opacity: 0.65,
  },
  submitText: {
    color: colors.onPrimary,
    fontSize: 15,
    fontWeight: "700",
  },
});
