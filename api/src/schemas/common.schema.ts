import { z } from "zod";

export const UuidSchema = z.uuid();
export const IsoDateSchema = z.iso.date();
export const UtcInstantSchema = z.iso.datetime();
export const CurrencyCodeSchema = z.string().regex(/^[A-Z]{3}$/);
export const IanaTimezoneSchema = z.string().trim().min(1).max(64).refine(
  isValidIanaTimezone,
  { message: "Timezone must be a valid IANA timezone." },
);
export const MoneyMinorSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const PaginationSchema = z.strictObject({
  next_cursor: z.string().nullable(),
  has_more: z.boolean(),
});
export const ErrorDetailSchema = z.strictObject({
  field: z.string(),
  message: z.string(),
});
export const ErrorEnvelopeSchema = z.strictObject({
  error: z.strictObject({
    code: z.string(),
    message: z.string(),
    details: z.array(ErrorDetailSchema),
    request_id: UuidSchema,
  }),
});

export type ErrorDetail = z.infer<typeof ErrorDetailSchema>;

function isValidIanaTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch (error) {
    if (error instanceof RangeError) {
      return false;
    }
    throw error;
  }
}
