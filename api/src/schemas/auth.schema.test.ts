import assert from "node:assert/strict";
import { test } from "node:test";
import {
  RegisterRequestSchema,
  UpdateProfileRequestSchema,
} from "./auth.schema.js";

test("registration accepts the documented minimum password length", () => {
  const result = RegisterRequestSchema.safeParse({
    email: "person@example.test",
    password: "pass1234",
    currency_code: "USD",
    timezone: "UTC",
  });

  assert.equal(result.success, true);
});

test("registration rejects passwords shorter than eight characters", () => {
  const result = RegisterRequestSchema.safeParse({
    email: "person@example.test",
    password: "pass123",
    currency_code: "USD",
    timezone: "UTC",
  });

  assert.equal(result.success, false);
});

test("registration and profile updates reject invalid IANA timezones", () => {
  const registration = RegisterRequestSchema.safeParse({
    email: "person@example.test",
    password: "pass1234",
    currency_code: "USD",
    timezone: "Not/A_Real_Zone",
  });
  const profileUpdate = UpdateProfileRequestSchema.safeParse({
    timezone: "Not/A_Real_Zone",
  });

  assert.equal(registration.success, false);
  assert.equal(profileUpdate.success, false);
});

test("profile updates accept valid IANA timezones", () => {
  assert.equal(
    UpdateProfileRequestSchema.safeParse({ timezone: "Africa/Cairo" }).success,
    true,
  );
});
