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

test("registration accepts an optional display name and trims it", () => {
  const result = RegisterRequestSchema.safeParse({
    email: "person@example.test",
    password: "pass1234",
    currency_code: "USD",
    timezone: "UTC",
    display_name: "  Maya Lin  ",
  });

  assert.equal(result.success, true);
  assert.equal(result.success ? result.data.display_name : null, "Maya Lin");
});

test("registration and profile updates reject empty or whitespace-only display names", () => {
  for (const display_name of ["", "   ", "\t\n"]) {
    const registration = RegisterRequestSchema.safeParse({
      email: "person@example.test",
      password: "pass1234",
      currency_code: "USD",
      timezone: "UTC",
      display_name,
    });
    const profileUpdate = UpdateProfileRequestSchema.safeParse({ display_name });

    assert.equal(registration.success, false);
    assert.equal(profileUpdate.success, false);
  }
});

test("display names longer than 80 characters are rejected", () => {
  const result = UpdateProfileRequestSchema.safeParse({ display_name: "a".repeat(81) });

  assert.equal(result.success, false);
});
