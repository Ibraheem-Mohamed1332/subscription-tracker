const commonTimezones = [
  "UTC",
  "Africa/Cairo",
  "Europe/London",
  "Europe/Paris",
  "Asia/Riyadh",
  "Asia/Dubai",
  "America/New_York",
];

export function detectedTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function timezoneOptions(extra: Array<string | null | undefined> = []): Array<{ value: string; label: string }> {
  const values = new Set<string>();
  for (const value of [detectedTimezone(), ...commonTimezones, ...extra]) {
    const trimmed = value?.trim();
    if (trimmed) {
      values.add(trimmed);
    }
  }
  return [...values].map((timezone) => ({ value: timezone, label: timezone }));
}
