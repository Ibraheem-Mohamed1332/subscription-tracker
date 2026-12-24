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

interface RefreshResponseBody {
  access_token: string;
  refresh_token: string;
}

const email = `auth-test-${randomUUID()}@example.test`;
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
    await pool.query("DELETE FROM users WHERE email = $1", [email]);
  } finally {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server?.close((error) => error ? reject(error) : resolve());
      });
    }
    await pool.end();
  }
});

test("health and authentication lifecycle", async () => {
  const health = await fetch(`${baseUrl}/api/v1/health`);
  assert.equal(health.status, 200);
  const healthBody = await health.json() as { status: string; timestamp: string };
  assert.equal(healthBody.status, "ok");
  assert.ok(healthBody.timestamp.endsWith("Z"));

  const unauthenticatedProfile = await fetch(`${baseUrl}/api/v1/auth/me`);
  assert.equal(unauthenticatedProfile.status, 401);

  const registration = await postJson("/api/v1/auth/register", {
    email,
    password,
    currency_code: "USD",
    timezone: "UTC",
    display_name: "  Maya Lin  ",
  });
  assert.equal(registration.status, 201);
  const registered = await registration.json() as AuthResponseBody;
  assert.equal(registered.user.email, email);
  assert.equal(registered.user.display_name, "Maya Lin");
  assert.ok(registered.access_token.length > 0);
  assert.ok(registered.refresh_token.length > 0);

  const duplicateRegistration = await postJson("/api/v1/auth/register", {
    email,
    password,
    currency_code: "USD",
    timezone: "UTC",
  });
  assert.equal(duplicateRegistration.status, 409);
  const duplicateBody = await duplicateRegistration.json() as { error: { code: string } };
  assert.equal(duplicateBody.error.code, "EMAIL_ALREADY_EXISTS");

  const badLogin = await postJson("/api/v1/auth/login", {
    email,
    password: "incorrect-password",
  });
  assert.equal(badLogin.status, 401);

  const profile = await fetch(`${baseUrl}/api/v1/auth/me`, {
    headers: { authorization: `Bearer ${registered.access_token}` },
  });
  assert.equal(profile.status, 200);

  const profileUpdate = await fetch(`${baseUrl}/api/v1/auth/me`, {
    method: "PATCH",
    headers: {
      authorization: `Bearer ${registered.access_token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ timezone: "Africa/Cairo", display_name: "  Maya Updated  " }),
  });
  assert.equal(profileUpdate.status, 200);
  const updatedProfile = await profileUpdate.json() as { timezone: string; display_name: string | null };
  assert.equal(updatedProfile.timezone, "Africa/Cairo");
  assert.equal(updatedProfile.display_name, "Maya Updated");

  const rotation = await postJson("/api/v1/auth/refresh", {
    refresh_token: registered.refresh_token,
  });
  assert.equal(rotation.status, 200);
  const rotated = await rotation.json() as RefreshResponseBody;
  assert.ok(rotated.refresh_token.length > 0);
  assert.ok(rotated.access_token.length > 0);

  const replay = await postJson("/api/v1/auth/refresh", {
    refresh_token: registered.refresh_token,
  });
  assert.equal(replay.status, 401);
  const replayBody = await replay.json() as { error: { code: string } };
  assert.equal(replayBody.error.code, "REFRESH_TOKEN_REUSE");

  const revokedFamilyToken = await postJson("/api/v1/auth/refresh", {
    refresh_token: rotated.refresh_token,
  });
  assert.equal(revokedFamilyToken.status, 401);

  const login = await postJson("/api/v1/auth/login", { email, password });
  assert.equal(login.status, 200);
  const loggedIn = await login.json() as AuthResponseBody;
  const logout = await postJson("/api/v1/auth/logout", {
    refresh_token: loggedIn.refresh_token,
  });
  assert.equal(logout.status, 204);

  const repeatedLogout = await postJson("/api/v1/auth/logout", {
    refresh_token: loggedIn.refresh_token,
  });
  assert.equal(repeatedLogout.status, 204);
});

async function postJson(path: string, body: unknown): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
