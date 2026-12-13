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
  is_active: z.boolean(),
});

export const PresetListResponseSchema = z.strictObject({
  items: z.array(PresetResponseSchema),
});
