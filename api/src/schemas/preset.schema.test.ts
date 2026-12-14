import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PresetListQuerySchema,
  PresetListResponseSchema,
} from "./preset.schema.js";

test("preset list query trims filters and defaults the limit", () => {
  assert.deepEqual(PresetListQuerySchema.parse({}), { limit: 20 });
  assert.deepEqual(PresetListQuerySchema.parse({
    category: "  Entertainment  ",
    search: "  Netflix  ",
    limit: "10",
  }), {
    category: "Entertainment",
    search: "Netflix",
    limit: 10,
  });
});

test("preset list query rejects invalid limits and unknown fields", () => {
  assert.equal(PresetListQuerySchema.safeParse({ limit: "0" }).success, false);
  assert.equal(PresetListQuerySchema.safeParse({ limit: "51" }).success, false);
  assert.equal(PresetListQuerySchema.safeParse({ limit: "1.5" }).success, false);
  assert.equal(PresetListQuerySchema.safeParse({ category: "   " }).success, false);
  assert.equal(PresetListQuerySchema.safeParse({ category: "x".repeat(81) }).success, false);
  assert.equal(PresetListQuerySchema.safeParse({ search: "   " }).success, false);
  assert.equal(PresetListQuerySchema.safeParse({ search: "x".repeat(81) }).success, false);
  assert.equal(PresetListQuerySchema.safeParse({ offset: "0" }).success, false);
});

test("preset response schema contains only the public preset fields", () => {
  const preset = {
    id: "20000000-0000-4000-8000-000000000001",
    slug: "example-preset",
    name: "Example",
    icon: "example",
    category: "Other",
    cancel_url: null,
    last_verified_date: null,
  };
  assert.deepEqual(PresetListResponseSchema.parse({ data: [preset] }), { data: [preset] });
  assert.equal(PresetListResponseSchema.safeParse({
    data: [{ ...preset, is_active: true }],
  }).success, false);
  assert.equal(PresetListResponseSchema.safeParse({
    data: [{ ...preset, price_minor: 100 }],
  }).success, false);
});
