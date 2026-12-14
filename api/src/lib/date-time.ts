export function localDateAtInstant(instant: Date, timezone: string): string {
  if (Number.isNaN(instant.getTime())) {
    throw new RangeError("Cannot derive a local date from an invalid instant");
  }

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  const year = values.get("year");
  const month = values.get("month");
  const day = values.get("day");
  if (!year || !month || !day) {
    throw new RangeError("Could not derive a local date for the configured timezone");
  }
  return `${year}-${month}-${day}`;
}
