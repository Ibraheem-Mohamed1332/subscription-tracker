import { z } from "zod";
import { IsoDateSchema, UuidSchema } from "./common.schema.js";

export const PresetResponseSchema = z.strictObject({
  id: UuidSchema,
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  name: z.string(),
  icon: z.string(),
  category: z.string(),
  cancel_url: z.url().startsWith("https://").nullable(),
  last_verified_date: IsoDateSchema.nullable(),
});

export const PresetListQuerySchema = z.strictObject({
  category: z.string().trim().min(1).max(80).optional(),
  search: z.string().trim().min(1).max(80).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const PresetListResponseSchema = z.strictObject({
  data: z.array(PresetResponseSchema),
});
