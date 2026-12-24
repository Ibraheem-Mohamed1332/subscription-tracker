import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { pool } from "../../../db/pool.js";
import { app } from "../../../server.js";
import { lifecycleService } from "../lifecycle.service.js";

interface AuthResponseBody {
  access_token: string;
  user: { id: string };
}

interface SubscriptionResponseBody {
  id: string;
  status: string;
  is_trial: boolean;
  current_period_end: string;
  billing_anchor_date: string;
  trial_ends_at: string | null;
}

const testEmails: string[] = [];
const password = "lifecycle-test-password";
let server: ReturnType<typeof app.listen> | undefined;
let baseUrl = "";

async function register(email: string, timezone = "UTC"): Promise<AuthResponseBody> {
  const response = await sendJson("POST", "/api/v1/auth/register", undefined, {
    email,
    password,
    currency_code: "USD",
    timezone,
  });
  assert.equal(response.status, 201);
  return await response.json() as AuthResponseBody;
}

async function createPaidSubscription(
  accessToken: string,
  overrides: {
    name?: string;
    category?: string;
    billing_cycle?: "monthly" | "yearly";
    price_minor?: number;
    current_period_end?: string;
  } = {},
): Promise<SubscriptionResponseBody> {
  const response = await sendJson(
    "POST",
    "/api/v1/subscriptions",
    accessToken,
    {
      name: overrides.name ?? "Test Subscription",
      category: overrides.category ?? "Entertainment",
      is_trial: false,
      billing_cycle: overrides.billing_cycle ?? "monthly",
      price_minor: overrides.price_minor ?? 1000,
      current_period_end: overrides.current_period_end ?? "2026-02-01",
    },
  );
  assert.equal(response.status, 201);
  return await response.json() as SubscriptionResponseBody;
}

async function createTrialSubscription(
  accessToken: string,
  overrides: {
    name?: string;
    category?: string;
    trial_ends_at?: string;
    post_trial_price_minor?: number;
    post_trial_cycle?: "monthly" | "yearly";
  } = {},
): Promise<SubscriptionResponseBody> {
  const response = await sendJson(
    "POST",
    "/api/v1/subscriptions",
    accessToken,
    {
      name: overrides.name ?? "Trial Subscription",
      category: overrides.category ?? "Productivity",
      is_trial: true,
      trial_ends_at: overrides.trial_ends_at ?? "2026-01-15T10:00:00.000Z",
      post_trial_price_minor: overrides.post_trial_price_minor ?? 2000,
      post_trial_cycle: overrides.post_trial_cycle ?? "monthly",
    },
  );
  assert.equal(response.status, 201);
  return await response.json() as SubscriptionResponseBody;
}

async function patchSubscription(
  accessToken: string,
  subscriptionId: string,
  body: unknown,
): Promise<SubscriptionResponseBody> {
  const response = await sendJson(
    "PATCH",
    `/api/v1/subscriptions/${subscriptionId}`,
    accessToken,
    body,
  );
  assert.equal(response.status, 200);
  return await response.json() as SubscriptionResponseBody;
}

async function sendJson(
  method: string,
  path: string,
  accessToken?: string,
  body?: unknown,
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (accessToken) {
    headers.authorization = `Bearer ${accessToken}`;
  }
  if (body !== undefined) {
    headers["content-type"] = "application/json";
  }
  return fetch(`${baseUrl}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function getSubscription(
  accessToken: string,
  subscriptionId: string,
): Promise<SubscriptionResponseBody> {
  const response = await sendJson(
    "GET",
    `/api/v1/subscriptions/${subscriptionId}`,
    accessToken,
  );
  assert.equal(response.status, 200);
  return await response.json() as SubscriptionResponseBody;
}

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
    if (testEmails.length > 0) {
      await pool.query(
        "DELETE FROM users WHERE email = ANY($1::text[])",
        [testEmails],
      );
    }
  } finally {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server?.close((error) => (error ? reject(error) : resolve()));
      });
    }
    await pool.end();
  }
});

test("Jan 31 monthly advances to Feb 28, then Mar 31", async () => {
  const email = `jan31-${randomUUID()}@example.test`;
  testEmails.push(email);
  const user = await register(email, "UTC");
  const sub = await createPaidSubscription(user.access_token, {
    billing_cycle: "monthly",
    current_period_end: "2026-01-31",
  });

  // Advance to Feb 1: Jan 31 + 1 month -> Feb 28 (clamped)
  const result1 = await lifecycleService.runLifecycleTick(new Date("2026-02-01T12:00:00.000Z"));
  assert.equal(result1.renewalsAdvanced, 1);
  const afterFeb = await getSubscription(user.access_token, sub.id);
  assert.equal(afterFeb.current_period_end, "2026-02-28");
  assert.equal(afterFeb.billing_anchor_date, "2026-01-31");

  // Advance to Mar 1: from original anchor Jan 31 + 2 months -> Mar 31 (anchor day preserved)
  const result2 = await lifecycleService.runLifecycleTick(new Date("2026-03-01T12:00:00.000Z"));
  assert.equal(result2.renewalsAdvanced, 1);
  const afterMar = await getSubscription(user.access_token, sub.id);
  assert.equal(afterMar.current_period_end, "2026-03-31");
  assert.equal(afterMar.billing_anchor_date, "2026-01-31");
});

test("Feb 29 yearly clamps to Feb 28 in non-leap year", async () => {
  const email = `feb29-${randomUUID()}@example.test`;
  testEmails.push(email);
  const user = await register(email, "UTC");
  const sub = await createPaidSubscription(user.access_token, {
    billing_cycle: "yearly",
    current_period_end: "2024-02-29",
  });

  // 2025 is not a leap year: Feb 29 -> Feb 28.
  // Today is 2025-03-01; 2025-02-28 has already passed, so first anchor-based
  // date >= today is 2026-02-28. Anchor day (29) is preserved.
  const result = await lifecycleService.runLifecycleTick(new Date("2025-03-01T12:00:00.000Z"));
  assert.equal(result.renewalsAdvanced, 1);
  const after = await getSubscription(user.access_token, sub.id);
  assert.equal(after.current_period_end, "2026-02-28");
  assert.equal(after.billing_anchor_date, "2024-02-29");
});

test("Trial converts exactly once across two concurrent ticks", async () => {
  const email = `trial-${randomUUID()}@example.test`;
  testEmails.push(email);
  const user = await register(email, "UTC");
  const sub = await createTrialSubscription(user.access_token, {
    trial_ends_at: "2026-01-01T00:00:00.000Z",
    post_trial_price_minor: 2000,
    post_trial_cycle: "monthly",
  });

  // Run the tick twice concurrently
  const now = new Date("2026-02-01T12:00:00.000Z");
  const [r1, r2] = await Promise.all([
    lifecycleService.runLifecycleTick(now),
    lifecycleService.runLifecycleTick(now),
  ]);
  const totalConverted = r1.trialsConverted + r2.trialsConverted;
  assert.equal(totalConverted, 1, "Trial should be converted exactly once");

  const final = await getSubscription(user.access_token, sub.id);
  assert.equal(final.is_trial, false);
  assert.equal(final.status, "active");
  assert.equal(final.trial_ends_at, null);
});

test("expired trial becomes active paid spend on the dashboard exactly once", async () => {
  const email = `trial-dashboard-${randomUUID()}@example.test`;
  testEmails.push(email);
  const user = await register(email, "UTC");
  const sub = await createTrialSubscription(user.access_token, {
    name: "Converting trial",
    trial_ends_at: "2026-01-01T00:00:00.000Z",
    post_trial_price_minor: 2500,
    post_trial_cycle: "monthly",
  });

  const beforeResponse = await sendJson("GET", "/api/v1/dashboard", user.access_token);
  assert.equal(beforeResponse.status, 200);
  const before = await beforeResponse.json() as {
    summary: {
      monthly_spend_minor: number;
      annualized_spend_minor: number;
      potential_monthly_spend_minor: number;
      active_count: number;
      trial_count: number;
    };
  };
  assert.equal(before.summary.monthly_spend_minor, 0);
  assert.equal(before.summary.annualized_spend_minor, 0);
  assert.equal(before.summary.potential_monthly_spend_minor, 2500);
  assert.equal(before.summary.active_count, 0);
  assert.equal(before.summary.trial_count, 1);

  const afterEnd = new Date("2026-02-01T12:00:00.000Z");
  await lifecycleService.runLifecycleTick(afterEnd);
  await lifecycleService.runLifecycleTick(afterEnd);

  const converted = await getSubscription(user.access_token, sub.id);
  assert.equal(converted.is_trial, false);
  assert.equal(converted.status, "active");

  const afterResponse = await sendJson("GET", "/api/v1/dashboard", user.access_token);
  assert.equal(afterResponse.status, 200);
  const after = await afterResponse.json() as {
    summary: {
      monthly_spend_minor: number;
      annualized_spend_minor: number;
      potential_monthly_spend_minor: number;
      potential_annualized_spend_minor: number;
      active_count: number;
      trial_count: number;
    };
  };
  assert.equal(after.summary.monthly_spend_minor, 2500);
  assert.equal(after.summary.annualized_spend_minor, 30000);
  assert.equal(after.summary.potential_monthly_spend_minor, 2500);
  assert.equal(after.summary.potential_annualized_spend_minor, 30000);
  assert.equal(after.summary.active_count, 1);
  assert.equal(after.summary.trial_count, 0);
});

test("Canceled and paused rows are untouched", async () => {
  const email = `status-${randomUUID()}@example.test`;
  testEmails.push(email);
  const user = await register(email, "UTC");

  // Canceled subscription with old period end
  const canceled = await createPaidSubscription(user.access_token, {
    current_period_end: "2026-01-01",
  });
  const cancelResponse = await sendJson(
    "POST",
    `/api/v1/subscriptions/${canceled.id}/cancel`,
    user.access_token,
  );
  assert.equal(cancelResponse.status, 200);

  // Paused subscription with old period end
  const paused = await createPaidSubscription(user.access_token, {
    current_period_end: "2026-01-01",
  });
  const pauseResponse = await sendJson(
    "PATCH",
    `/api/v1/subscriptions/${paused.id}/status`,
    user.access_token,
    { status: "paused" },
  );
  assert.equal(pauseResponse.status, 200);

  const result = await lifecycleService.runLifecycleTick(new Date("2026-06-01T12:00:00.000Z"));
  assert.equal(result.trialsConverted, 0);

  const canceledAfter = await getSubscription(user.access_token, canceled.id);
  assert.equal(canceledAfter.status, "canceled");
  assert.equal(canceledAfter.current_period_end, "2026-01-01");

  const pausedAfter = await getSubscription(user.access_token, paused.id);
  assert.equal(pausedAfter.status, "paused");
  assert.equal(pausedAfter.current_period_end, "2026-01-01");
});

test("Running the tick twice creates no duplicate reminder", async () => {
  const email = `reminder-${randomUUID()}@example.test`;
  testEmails.push(email);
  const user = await register(email, "UTC");
  const sub = await createPaidSubscription(user.access_token, {
    billing_cycle: "monthly",
    current_period_end: "2026-03-15",
  });

  // Run tick well before the renewal date - no reminders should be created yet
  // (charge is ahead, but reminder scheduled_at is in the future)
  const now = new Date("2026-03-01T12:00:00.000Z");
  await lifecycleService.runLifecycleTick(now);

  // Run again immediately - should still be no duplicate reminders
  await lifecycleService.runLifecycleTick(now);

  // Verify by checking reminders table directly
  const result = await pool.query(
    "SELECT COUNT(*) FROM reminders WHERE subscription_id = $1",
    [sub.id],
  );
  assert.equal(Number(result.rows[0].count), 0);
});

test("Timezone case where UTC date and local date differ", async () => {
  const email = `tz-${randomUUID()}@example.test`;
  testEmails.push(email);
  const user = await register(email, "America/New_York");

  // Create subscription with current_period_end = 2026-01-15
  const sub = await createPaidSubscription(user.access_token, {
    current_period_end: "2026-01-15",
  });

  // At 2026-01-15T04:00:00Z, it's still Jan 14 in New York (23:00 previous day)
  // So current_period_end (Jan 15) is NOT < local today (Jan 14) -> no renewal
  const result1 = await lifecycleService.runLifecycleTick(new Date("2026-01-15T04:00:00.000Z"));
  assert.equal(result1.renewalsAdvanced, 0);
  const before = await getSubscription(user.access_token, sub.id);
  assert.equal(before.current_period_end, "2026-01-15");

  // At 2026-01-15T05:00:00Z, it's Jan 15 in New York (00:00)
  // current_period_end (Jan 15) is NOT < local today (Jan 15) -> still no renewal
  const result2 = await lifecycleService.runLifecycleTick(new Date("2026-01-15T05:00:00.000Z"));
  assert.equal(result2.renewalsAdvanced, 0);
  const after = await getSubscription(user.access_token, sub.id);
  assert.equal(after.current_period_end, "2026-01-15");

  // At 2026-01-16T05:00:00Z, it's Jan 16 in New York -> renewal advances
  const result3 = await lifecycleService.runLifecycleTick(new Date("2026-01-16T05:00:00.000Z"));
  assert.equal(result3.renewalsAdvanced, 1);
  const advanced = await getSubscription(user.access_token, sub.id);
  assert.equal(advanced.current_period_end, "2026-02-15");
});

test("PATCH date then tick gives the right next date", async () => {
  const email = `patch-${randomUUID()}@example.test`;
  testEmails.push(email);
  const user = await register(email, "UTC");

  const sub = await createPaidSubscription(user.access_token, {
    billing_cycle: "monthly",
    current_period_end: "2026-01-15",
  });

  // PATCH current_period_end to a new date; billing_anchor_date should reset too
  const updated = await patchSubscription(user.access_token, sub.id, {
    current_period_end: "2026-02-10",
  });
  assert.equal(updated.current_period_end, "2026-02-10");
  assert.equal(updated.billing_anchor_date, "2026-02-10");

  // Tick before the new period end -> no renewal
  const result1 = await lifecycleService.runLifecycleTick(new Date("2026-02-05T12:00:00.000Z"));
  assert.equal(result1.renewalsAdvanced, 0);

  // Tick after the new period end -> advances from new anchor
  const result2 = await lifecycleService.runLifecycleTick(new Date("2026-02-11T12:00:00.000Z"));
  assert.equal(result2.renewalsAdvanced, 1);
  const after = await getSubscription(user.access_token, sub.id);
  assert.equal(after.current_period_end, "2026-03-10");
  // billing_anchor_date is preserved during lifecycle advancement (anchor day kept)
  assert.equal(after.billing_anchor_date, "2026-02-10");
});
