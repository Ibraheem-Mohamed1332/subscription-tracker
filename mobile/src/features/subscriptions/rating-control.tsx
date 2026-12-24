import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radii, spacing } from "../../shared/theme";
import type { ValueRating } from "./subscriptions.schemas";

const RATING_OPTIONS: Array<{ value: ValueRating | null; label: string }> = [
  { value: null, label: "Unrated" },
  { value: "essential", label: "Essential" },
  { value: "occasional", label: "Occasional" },
  { value: "unused", label: "Unused" },
];

export function RatingControl({
  value,
  onChange,
  disabled = false,
  label = "How useful is it?",
}: {
  value: ValueRating | null;
  onChange: (value: ValueRating | null) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.optionRow}>
        {RATING_OPTIONS.map((option) => {
          const selected = value === option.value;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              key={option.label}
              onPress={() => onChange(option.value)}
              style={[styles.option, selected ? styles.optionSelected : null, disabled ? styles.disabled : null]}
            >
              <Text style={[styles.optionText, selected ? styles.optionTextSelected : null]}>
                {selected ? `✓ ${option.label}` : option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.helper}>Your own rating. It is never changed automatically.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginBottom: 16 },
  label: { color: colors.text, fontSize: 13, fontWeight: "600", marginBottom: 7 },
  optionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  option: {
    alignItems: "center",
    backgroundColor: colors.input,
    borderColor: colors.inputBorder,
    borderRadius: radii.pill,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 14,
  },
  optionSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  optionText: { color: colors.text, fontSize: 13, fontWeight: "600" },
  optionTextSelected: { color: colors.onPrimary },
  disabled: { opacity: 0.6 },
  helper: { color: colors.mutedText, fontSize: 12, lineHeight: 17, marginTop: 6 },
});
