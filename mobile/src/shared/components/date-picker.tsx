import { useMemo, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radii, spacing } from "../theme";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function isoDateParts(value: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match) {
    return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  }
  const today = new Date();
  return { year: today.getFullYear(), month: today.getMonth() + 1, day: today.getDate() };
}

export function localTodayIsoDate(): string {
  const today = new Date();
  return `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
}

export function addDaysToIsoDate(value: string, days: number): string {
  const parts = isoDateParts(value);
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function DatePickerField({
  label,
  value,
  onChange,
  helper,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  helper?: string;
  error?: string;
}) {
  const [visible, setVisible] = useState(false);
  const [viewYear, setViewYear] = useState(() => isoDateParts(value).year);
  const [viewMonth, setViewMonth] = useState(() => isoDateParts(value).month);

  const days = useMemo(() => daysInMonth(viewYear, viewMonth), [viewYear, viewMonth]);
  const firstWeekday = useMemo(
    () => new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay(),
    [viewYear, viewMonth],
  );

  const open = () => {
    const parts = isoDateParts(value);
    setViewYear(parts.year);
    setViewMonth(parts.month);
    setVisible(true);
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(Date.UTC(viewYear, viewMonth - 1 + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth() + 1);
  };

  const cells: Array<number | null> = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: days }, (_, index) => index + 1),
  ];

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityLabel={`${label}: ${value}`}
        accessibilityRole="button"
        onPress={open}
        style={[styles.input, error ? styles.inputError : null]}
      >
        <Text style={styles.valueText}>{value}</Text>
        <Text style={styles.calendarMark}>▦</Text>
      </Pressable>
      {helper ? <Text style={styles.helper}>{helper}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Modal
        animationType="fade"
        onRequestClose={() => setVisible(false)}
        transparent
        visible={visible}
      >
        <Pressable style={styles.backdrop} onPress={() => setVisible(false)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <Text style={styles.sheetTitle}>{label}</Text>
            <View style={styles.monthHeader}>
              <Pressable
                accessibilityLabel="Previous month"
                accessibilityRole="button"
                onPress={() => shiftMonth(-1)}
                style={styles.monthButton}
              >
                <Text style={styles.monthButtonText}>‹</Text>
              </Pressable>
              <Text style={styles.monthTitle}>{MONTHS[viewMonth - 1]} {viewYear}</Text>
              <Pressable
                accessibilityLabel="Next month"
                accessibilityRole="button"
                onPress={() => shiftMonth(1)}
                style={styles.monthButton}
              >
                <Text style={styles.monthButtonText}>›</Text>
              </Pressable>
            </View>
            <View style={styles.weekRow}>
              {WEEKDAYS.map((day, index) => (
                <Text key={`${day}-${index}`} style={styles.weekday}>{day}</Text>
              ))}
            </View>
            <View style={styles.grid}>
              {cells.map((day, index) => {
                const dateValue = day === null
                  ? ""
                  : `${viewYear}-${pad(viewMonth)}-${pad(day)}`;
                const selected = dateValue === value;
                return (
                  <View key={index} style={styles.cell}>
                    {day === null ? null : (
                      <Pressable
                        accessibilityLabel={dateValue}
                        accessibilityRole="button"
                        onPress={() => {
                          onChange(dateValue);
                          setVisible(false);
                        }}
                        style={[styles.dayButton, selected ? styles.daySelected : null]}
                      >
                        <Text style={[styles.dayText, selected ? styles.dayTextSelected : null]}>
                          {day}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const today = localTodayIsoDate();
                onChange(today);
                setVisible(false);
              }}
              style={styles.todayButton}
            >
              <Text style={styles.todayText}>Use today</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    marginBottom: 16,
  },
  label: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 7,
  },
  input: {
    alignItems: "center",
    backgroundColor: colors.input,
    borderColor: colors.inputBorder,
    borderRadius: radii.input,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 48,
    paddingHorizontal: 14,
  },
  inputError: {
    borderColor: colors.errorText,
  },
  valueText: {
    color: colors.text,
    fontSize: 15,
  },
  calendarMark: {
    color: colors.mutedText,
    fontSize: 18,
  },
  helper: {
    color: colors.mutedText,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 6,
  },
  error: {
    color: colors.errorText,
    fontSize: 12,
    marginTop: 5,
  },
  backdrop: {
    backgroundColor: "#00000055",
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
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
  monthHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  monthButton: {
    alignItems: "center",
    backgroundColor: colors.input,
    borderRadius: 18,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  monthButtonText: {
    color: colors.text,
    fontSize: 26,
    lineHeight: 30,
  },
  monthTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
  },
  weekRow: {
    flexDirection: "row",
    marginBottom: 4,
  },
  weekday: {
    color: colors.mutedText,
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
    width: `${100 / 7}%`,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  cell: {
    alignItems: "center",
    height: 48,
    justifyContent: "center",
    width: `${100 / 7}%`,
  },
  dayButton: {
    alignItems: "center",
    borderRadius: 22,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  daySelected: {
    backgroundColor: colors.primary,
  },
  dayText: {
    color: colors.text,
    fontSize: 15,
  },
  dayTextSelected: {
    color: colors.onPrimary,
    fontWeight: "700",
  },
  todayButton: {
    alignItems: "center",
    marginTop: 10,
    minHeight: 48,
    justifyContent: "center",
  },
  todayText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: "700",
  },
});
