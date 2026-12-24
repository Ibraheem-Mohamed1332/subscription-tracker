import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { pool } from "../../../db/pool.js";
import { app } from "../../../server.js";

interface AuthResponseBody {
  access_token: string;
  refresh_token: string;
  user: {
    id: string;
    email: string;
    display_name: string | null;
    currency_code: string;
    timezone: string;
    created_at: string;
  };
}

const emails = [
  `auth-profile-test-${randomUUID()}@example.test`,
  `auth-profile-test-${randomUUID()}@example.test`,
];
const password = "integration-test-password";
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
});

after(async () => {
  try {
    await pool.query("DELETE FROM users WHERE email = ANY($1::text[])", [emails]);
  } finally {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server?.close((error) => error ? reject(error) : resolve());
      });
    }
    await pool.end();
  }
});

test("registration without a display name returns null and profile can set it", async () => {
  const registration = await postJson("/api/v1/auth/register", {
    email: emails[0],
    password,
    currency_code: "EUR",
    timezone: "Europe/Paris",
  });
  assert.equal(registration.status, 201);
  const registered = await registration.json() as AuthResponseBody;
  assert.equal(registered.user.display_name, null);

  const profileUpdate = await patchProfile(registered.access_token, {
    display_name: "  Second User  ",
  });
  assert.equal(profileUpdate.status, 200);
  const updated = await profileUpdate.json() as {
    display_name: string | null;
    timezone: string;
    currency_code: string;
  };
  assert.equal(updated.display_name, "Second User");
  assert.equal(updated.timezone, "Europe/Paris");
  assert.equal(updated.currency_code, "EUR");

  const profile = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { authorization: `Bearer ${registered.access_token}` },
  });
  assert.equal(profile.status, 200);
  const profileBody = await profile.json() as {
    display_name: string | null;
    timezone: string;
    currency_code: string;
  };
  assert.equal(profileBody.display_name, "Second User");
  assert.equal(profileBody.timezone, "Europe/Paris");
  assert.equal(profileBody.currency_code, "EUR");
});

test("profile updates reject empty or overly long display names", async () => {
  const registration = await postJson("/api/v1/auth/register", {
    email: emails[1],
    password,
    currency_code: "USD",
    timezone: "UTC",
    display_name: "  Maya Lin  ",
  });
  assert.equal(registration.status, 201);
  const registered = await registration.json() as AuthResponseBody;
  assert.equal(registered.user.display_name, "Maya Lin");

  for (const display_name of ["", "   ", "a".repeat(81)]) {
    const response = await patchProfile(registered.access_token, { display_name });
    assert.equal(response.status, 422);
    const body = await response.json() as {
      error: { code: string; details: Array<{ field: string }> };
    };
    assert.equal(body.error.code, "VALIDATION_ERROR");
    assert.ok(body.error.details.some((detail) => detail.field === "display_name"));
  }

  const invalidTimezone = await patchProfile(registered.access_token, {
    timezone: "Not/A_Real_Zone",
  });
  assert.equal(invalidTimezone.status, 422);

  const profile = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { authorization: `Bearer ${registered.access_token}` },
  });
  assert.equal(profile.status, 200);
  const profileBody = await profile.json() as {
    display_name: string | null;
    timezone: string;
    currency_code: string;
  };
  assert.equal(profileBody.display_name, "Maya Lin");
  assert.equal(profileBody.timezone, "UTC");
  assert.equal(profileBody.currency_code, "USD");
});

async function postJson(path: string, body: unknown): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function patchProfile(accessToken: string, body: unknown): Promise<Response> {
  return fetch(`${baseUrl}/api/v1/auth/me`, {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}
