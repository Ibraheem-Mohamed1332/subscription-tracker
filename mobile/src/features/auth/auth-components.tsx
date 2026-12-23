import { useState, type PropsWithChildren } from "react";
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
import { SafeAreaView } from "react-native-safe-area-context";
import { APP_NAME } from "../../shared/constants/app";
import { colors, radii, spacing } from "../../shared/theme";

export interface SelectOption {
  label: string;
  value: string;
}

export function AuthPage({
  subtitle,
  title,
  activeTab,
  onLoginPress,
  onRegisterPress,
  children,
}: PropsWithChildren<{
  subtitle: string;
  title: string;
  activeTab: "login" | "register";
  onLoginPress: () => void;
  onRegisterPress: () => void;
}>) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.brand}>{APP_NAME}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        <Text style={styles.title}>{title}</Text>
        <View style={styles.divider} />
        <View style={styles.tabs}>
          <View style={[styles.activeTab, activeTab === "register" && styles.registerTab]} />
          <Pressable
            accessibilityRole="button"
            onPress={onLoginPress}
            style={styles.tabButton}
          >
            <Text style={[styles.tabLabel, styles.loginTabLabel]}>Log in</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={onRegisterPress}
            style={styles.tabButton}
          >
            <Text style={[styles.tabLabel, styles.registerTabLabel]}>Sign up</Text>
          </Pressable>
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function FormField({
  label,
  error,
  helper,
  ...inputProps
}: TextInputProps & { label: string; error?: string; helper?: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        {...inputProps}
        placeholderTextColor={colors.mutedText}
        style={[styles.input, error ? styles.inputError : null]}
      />
      {helper ? <Text style={styles.helper}>{helper}</Text> : null}
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  error,
}: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  error?: string;
}) {
  const [visible, setVisible] = useState(false);
  const selected = options.find((option) => option.value === value);

  return (
    <View style={styles.field}>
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
    </View>
  );
}

export function ErrorBanner({ title, message }: { title: string; message: string }) {
  return (
    <View accessibilityRole="alert" style={styles.banner}>
      <Text style={styles.bannerTitle}>{title}</Text>
      <Text style={styles.bannerMessage}>{message}</Text>
    </View>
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
  return (
    <Pressable
      accessibilityRole="button"
      disabled={pending}
      onPress={onPress}
      style={[styles.submitButton, pending ? styles.submitPending : null]}
    >
      <Text style={styles.submitText}>{pending ? pendingLabel : label}</Text>
    </Pressable>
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
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.page,
    paddingTop: spacing.section,
    paddingBottom: spacing.large,
  },
  brand: {
    color: colors.text,
    fontSize: 26,
    fontWeight: "700",
    marginBottom: 28,
  },
  subtitle: {
    color: colors.mutedText,
    fontSize: 12,
    letterSpacing: 1.4,
    marginBottom: 3,
  },
  title: {
    color: colors.text,
    fontSize: 36,
    fontWeight: "700",
    marginBottom: 10,
  },
  divider: {
    height: 1,
    backgroundColor: colors.divider,
    marginBottom: 18,
  },
  tabs: {
    alignItems: "center",
    backgroundColor: colors.tabTrack,
    borderRadius: radii.pill,
    flexDirection: "row",
    height: 56,
    justifyContent: "space-around",
    marginBottom: 18,
    position: "relative",
  },
  activeTab: {
    backgroundColor: colors.primary,
    borderRadius: radii.pill - 4,
    height: 48,
    left: 4,
    position: "absolute",
    top: 4,
    width: "49%",
  },
  registerTab: {
    left: "50%",
    width: "49%",
  },
  tabLabel: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
    textAlign: "center",
    zIndex: 1,
  },
  tabButton: {
    alignItems: "center",
    flex: 1,
    height: "100%",
    justifyContent: "center",
    zIndex: 2,
  },
  loginTabLabel: {
    marginLeft: 3,
  },
  registerTabLabel: {
    marginRight: 3,
  },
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
    borderColor: "transparent",
    borderRadius: radii.input,
    borderWidth: 1,
    color: colors.text,
    fontSize: 14,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  inputError: {
    borderColor: colors.errorText,
  },
  helper: {
    color: colors.mutedText,
    fontSize: 12,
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
    fontSize: 14,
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
    backgroundColor: colors.background,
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
    color: colors.text,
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
    minHeight: 48,
  },
  submitPending: {
    backgroundColor: colors.tabTrack,
  },
  submitText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
  },
  privacy: {
    color: colors.mutedText,
    fontSize: 12,
    marginTop: 16,
  },
  authLink: {
    alignSelf: "center",
    marginTop: 18,
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  authLinkText: {
    color: colors.mutedText,
    fontSize: 14,
  },
});
