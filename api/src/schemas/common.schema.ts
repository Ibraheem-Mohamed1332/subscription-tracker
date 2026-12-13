import { z } from "zod";

export const UuidSchema = z.uuid();
export const IsoDateSchema = z.iso.date();
export const UtcInstantSchema = z.iso.datetime();
export const CurrencyCodeSchema = z.string().regex(/^[A-Z]{3}$/);
export const MoneyMinorSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const PaginationSchema = z.strictObject({
  next_cursor: z.string().nullable(),
  has_more: z.boolean(),
});
export const ErrorEnvelopeSchema = z.strictObject({
  error: z.strictObject({
    code: z.string(),
    message: z.string(),
    details: z.array(z.strictObject({ field: z.string(), message: z.string() })),
    request_id: UuidSchema,
  }),
});
