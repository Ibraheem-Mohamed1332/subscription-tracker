const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "PYG", "RWF",
  "UGX", "UYI", "VND", "VUV", "XAF", "XOF", "XPF",
]);

const THREE_DECIMAL_CURRENCIES = new Set([
  "BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND",
]);

export type MoneyParseResult =
  | { ok: true; minor: number }
  | { ok: false; message: string };

export function minorUnitDigits(currencyCode: string): number {
  const code = currencyCode.trim().toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(code)) return 0;
  if (THREE_DECIMAL_CURRENCIES.has(code)) return 3;
  return 2;
}

/**
 * Converts decimal input text to integer minor units without floating point
 * multiplication. Only plain digits and an optional decimal point are accepted.
 */
export function parseMoneyToMinor(text: string, currencyCode: string): MoneyParseResult {
  const digits = minorUnitDigits(currencyCode);
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return { ok: false, message: "Enter an amount." };
  }
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return { ok: false, message: "Use digits only, with a dot for decimals (no commas)." };
  }

  const [wholePart, fractionPart = ""] = trimmed.split(".");
  if (digits === 0 && fractionPart.length > 0) {
    return { ok: false, message: `${currencyCode} does not use decimal places.` };
  }
  if (fractionPart.length > digits) {
    return {
      ok: false,
      message: `${currencyCode} supports at most ${digits} decimal places.`,
    };
  }

  const paddedFraction = fractionPart.padEnd(digits, "0");
  const scale = 10 ** digits;
  const minor = Number(wholePart) * scale + (digits === 0 ? 0 : Number(paddedFraction || "0"));
  if (!Number.isSafeInteger(minor)) {
    return { ok: false, message: "Amount is too large." };
  }
  return { ok: true, minor };
}

export function formatMoneyMinor(minor: number, currencyCode: string): string {
  const digits = minorUnitDigits(currencyCode);
  const code = currencyCode.trim().toUpperCase();
  const sign = minor < 0 ? "-" : "";
  const absolute = Math.abs(Math.trunc(minor));
  if (digits === 0) {
    return `${code} ${sign}${absolute}`;
  }
  const scale = 10 ** digits;
  const whole = Math.floor(absolute / scale);
  const fraction = String(absolute % scale).padStart(digits, "0");
  return `${code} ${sign}${whole}.${fraction}`;
}

export function formatMinorAsInput(minor: number | null, currencyCode: string): string {
  if (minor === null) return "";
  const digits = minorUnitDigits(currencyCode);
  if (digits === 0) return String(minor);
  const scale = 10 ** digits;
  const whole = Math.floor(minor / scale);
  const fraction = String(minor % scale).padStart(digits, "0");
  return `${whole}.${fraction}`;
}
