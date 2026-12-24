export type BillingCycle = "monthly" | "yearly";

const MAX_SAFE_CYCLE_INDEX = 9999;

interface LocalDateParts {
  year: number;
  month: number;
  day: number;
}

export function parseLocalDate(value: string): LocalDateParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    throw new RangeError("Billing dates must use YYYY-MM-DD");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month)
  ) {
    throw new RangeError("Billing date is invalid");
  }
  return { year, month, day };
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leapYear ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/**
 * Advance `k` whole billing cycles directly from the original anchor date,
 * clamping to month end while preserving the anchor day (e.g. Jan 31 -> Feb 28/29).
 * Never advances from a previously computed date.
 */
export function addCycles(
  anchor: string,
  cycle: BillingCycle,
  k: number,
): string {
  const { year, month, day } = parseLocalDate(anchor);
  if (!Number.isSafeInteger(k) || k < 0) {
    throw new RangeError("Cycle count must be a non-negative safe integer");
  }
  if (cycle !== "monthly" && cycle !== "yearly") {
    throw new RangeError("Billing cycle is invalid");
  }

  const monthsToAdvance = cycle === "monthly" ? k : k * 12;
  if (!Number.isSafeInteger(monthsToAdvance)) {
    throw new RangeError("Cycle count exceeds the supported date range");
  }
  const targetMonthIndex = year * 12 + month - 1 + monthsToAdvance;
  const targetYear = Math.floor(targetMonthIndex / 12);
  const targetMonth = (targetMonthIndex % 12) + 1;
  if (targetYear < 1 || targetYear > MAX_SAFE_CYCLE_INDEX) {
    throw new RangeError("Cycle date is outside the supported calendar range");
  }

  const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
  return [
    String(targetYear).padStart(4, "0"),
    String(targetMonth).padStart(2, "0"),
    String(targetDay).padStart(2, "0"),
  ].join("-");
}

/**
 * Return the largest cycle index `k >= 0` such that `addCycles(anchor, cycle, k) <= date`,
 * or -1 if `date` is before the anchor. Always computes from the original anchor.
 */
export function cycleIndexAtOrBefore(
  anchor: string,
  date: string,
  cycle: BillingCycle,
): number {
  const anchorParts = parseLocalDate(anchor);
  const dateParts = parseLocalDate(date);
  if (date < anchor) {
    return -1;
  }

  let k = cycle === "monthly"
    ? (dateParts.year - anchorParts.year) * 12 + dateParts.month - anchorParts.month
    : dateParts.year - anchorParts.year;
  while (k > 0 && addCycles(anchor, cycle, k) > date) {
    k -= 1;
  }
  const maximumCycleIndex = cycle === "monthly"
    ? (MAX_SAFE_CYCLE_INDEX - anchorParts.year) * 12 + 12 - anchorParts.month
    : MAX_SAFE_CYCLE_INDEX - anchorParts.year;
  while (k < maximumCycleIndex && addCycles(anchor, cycle, k + 1) <= date) {
    k += 1;
  }
  return k;
}

/**
 * Given an anchor date and a cycle, return the first charge date on or after `date`.
 */
export function nextChargeDateOnOrAfter(
  anchor: string,
  date: string,
  cycle: BillingCycle,
): string {
  const k = cycleIndexAtOrBefore(anchor, date, cycle);
  const nextK = k < 0 ? 0 : k + 1;
  return addCycles(anchor, cycle, nextK);
}
