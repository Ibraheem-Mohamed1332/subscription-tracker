import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { pool } from "../../../db/pool.js";
import { app } from "../../../server.js";

interface PresetResponse {
  id: string;
  slug: string;
  name: string;
  icon: string;
  category: string;
  cancel_url: string | null;
  last_verified_date: string | null;
}

interface PresetListResponse {
  data: PresetResponse[];
}

const suffix = randomUUID();
const wildcardSlug = `test-preset-wildcard-${suffix}`;
const controlSlug = `test-preset-control-${suffix}`;
const inactiveSlug = `test-preset-inactive-${suffix}`;
const testSlugs = [wildcardSlug, controlSlug, inactiveSlug];
const testCategory = `Preset Test ${suffix}`;
let wildcardId = "";
let controlId = "";
let inactiveId = "";
let server: ReturnType<typeof app.listen> | undefined;
let baseUrl = "";

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    server?.once("error", reject);
    server?.once("listening", resolve);
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Test HTTP server did not bind to a TCP port");
  }
  baseUrl = `http://127.0.0.1:${address.port}`;

  const inserted = await pool.query<{ id: string; slug: string }>(
    `INSERT INTO service_presets
      (slug, name, icon, category, cancel_url, last_verified_date, is_active)
     VALUES
      ($1, $2, 'test', $3, NULL, NULL, TRUE),
      ($4, $5, 'test', $6, NULL, NULL, TRUE),
      ($7, $8, 'test', $9, NULL, NULL, FALSE)
     RETURNING id, slug`,
    [
      wildcardSlug,
      `Literal % ${suffix}`,
      testCategory,
      controlSlug,
      `Control ${suffix}`,
      testCategory,
      inactiveSlug,
      `Inactive ${suffix}`,
      testCategory,
    ],
  );
  wildcardId = requiredId(inserted.rows, wildcardSlug);
  controlId = requiredId(inserted.rows, controlSlug);
  inactiveId = requiredId(inserted.rows, inactiveSlug);
});

after(async () => {
  try {
    await pool.query("DELETE FROM service_presets WHERE slug = ANY($1::text[])", [testSlugs]);
  } finally {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server?.close((error) => error ? reject(error) : resolve());
      });
    }
    await pool.end();
  }
});

test("public presets apply filters, exclude inactive rows, and expose no pricing fields", async () => {
  const allResponse = await fetch(`${baseUrl}/api/v1/presets`);
  assert.equal(allResponse.status, 200);
  const all = await allResponse.json() as PresetListResponse;

  const expectedKeys = [
    "cancel_url",
    "category",
    "icon",
    "id",
    "last_verified_date",
    "name",
    "slug",
  ];
  for (const preset of all.data) {
    assert.deepEqual(Object.keys(preset).sort(), expectedKeys);
    assert.equal(Object.keys(preset).some((key) => /price/i.test(key)), false);
  }

  const percentResponse = await fetch(
    `${baseUrl}/api/v1/presets?search=${encodeURIComponent("%")}`,
  );
  assert.equal(percentResponse.status, 200);
  const percentMatches = (await percentResponse.json() as PresetListResponse).data;
  assert.ok(percentMatches.some((preset) => preset.id === wildcardId));
  assert.equal(percentMatches.some((preset) => preset.id === controlId), false);

  const categoryResponse = await fetch(
    `${baseUrl}/api/v1/presets?category=${encodeURIComponent(`  ${testCategory.toLowerCase()}  `)}`,
  );
  assert.equal(categoryResponse.status, 200);
  const categoryMatches = (await categoryResponse.json() as PresetListResponse).data;
  assert.ok(categoryMatches.some((preset) => preset.id === wildcardId));
  assert.ok(categoryMatches.some((preset) => preset.id === controlId));
  assert.equal(categoryMatches.some((preset) => preset.id === inactiveId), false);
  assert.ok(categoryMatches.every(
    (preset) => preset.category.toLowerCase() === testCategory.toLowerCase(),
  ));

  assert.equal((await fetch(`${baseUrl}/api/v1/presets?limit=0`)).status, 422);
  assert.equal((await fetch(`${baseUrl}/api/v1/presets?limit=51`)).status, 422);
});

function requiredId(rows: Array<{ id: string; slug: string }>, slug: string): string {
  const row = rows.find((candidate) => candidate.slug === slug);
  if (!row) {
    throw new Error(`Test preset insert did not return ${slug}`);
  }
  return row.id;
}
