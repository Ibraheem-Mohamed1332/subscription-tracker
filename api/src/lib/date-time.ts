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

/**
 * Convert a local date/time (year, month, day, hour) in the given IANA timezone
 * to a UTC instant. Handles DST by measuring the UTC-vs-local offset at the
 * target instant.
 */
export function localDateTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  timezone: string,
): Date {
  const localAsUtc = new Date(Date.UTC(year, month - 1, day, hour, 0, 0, 0));
  const offsetMinutes = getTimezoneOffsetMinutes(localAsUtc, timezone);
  // offset = UTC - local wall clock (in minutes). UTC instant = local + offset.
  return new Date(localAsUtc.getTime() + offsetMinutes * 60 * 1000);
}

function getTimezoneOffsetMinutes(instant: Date, timezone: string): number {
  const timeFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour12: false,
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  });
  const dateFormatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const timeValues = new Map(
    timeFormatter.formatToParts(instant).map((p) => [p.type, p.value]),
  );
  const dateValues = new Map(
    dateFormatter.formatToParts(instant).map((p) => [p.type, p.value]),
  );

  const localYear = Number(dateValues.get("year"));
  const localMonth = Number(dateValues.get("month"));
  const localDay = Number(dateValues.get("day"));
  const localHour = Number(timeValues.get("hour"));
  const localMinute = Number(timeValues.get("minute"));
  const localSecond = Number(timeValues.get("second"));

  const localAsUtc = new Date(
    Date.UTC(localYear, localMonth - 1, localDay, localHour, localMinute, localSecond, 0),
  );

  // offset = UTC instant - local wall clock as UTC (in minutes)
  return (instant.getTime() - localAsUtc.getTime()) / (1000 * 60);
}
