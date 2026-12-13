import assert from "node:assert/strict";
import { test } from "node:test";
import {
  generateRefreshToken,
  hashPassword,
  hashRefreshToken,
  InvalidAccessTokenError,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
} from "./auth-crypto.js";

test("password hashes use Argon2id and verify correctly", async () => {
  const password = "integration-test-password";
  const passwordHash = await hashPassword(password);

  assert.ok(passwordHash.startsWith("$argon2id$"));
  assert.equal(await verifyPassword(password, passwordHash), true);
  assert.equal(await verifyPassword(`${password}-wrong`, passwordHash), false);
});

test("refresh tokens are random and stored as 32-byte SHA-256 hashes", () => {
  const refreshToken = generateRefreshToken();
  const secondRefreshToken = generateRefreshToken();
  const tokenHash = hashRefreshToken(refreshToken);

  assert.ok(/^[A-Za-z0-9_-]{43}$/.test(refreshToken));
  assert.ok(refreshToken !== secondRefreshToken);
  assert.ok(Buffer.isBuffer(tokenHash));
  assert.equal(tokenHash.length, 32);
  assert.ok(tokenHash.equals(hashRefreshToken(refreshToken)));
});

test("HS256 access tokens verify and reject tampering or expiration", () => {
  const token = signAccessToken("unit-test-user");
  const claims = verifyAccessToken(token);

  assert.equal(claims.sub, "unit-test-user");

  const [header, payload, signature] = token.split(".");
  const changedPayload = `${payload.slice(0, -1)}${payload.endsWith("A") ? "B" : "A"}`;
  assert.throws(
    () => verifyAccessToken(`${header}.${changedPayload}.${signature}`),
    InvalidAccessTokenError,
  );
  assert.throws(
    () => verifyAccessToken(signAccessToken("unit-test-user", 1)),
    InvalidAccessTokenError,
  );
});
