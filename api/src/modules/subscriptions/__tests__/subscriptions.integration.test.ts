import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { pool } from "../../../db/pool.js";
import { signAccessToken } from "../../../lib/auth-crypto.js";
import { app } from "../../../server.js";

interface AuthResponseBody {
  access_token: string;
  user: { id: string };
}

interface SubscriptionResponseBody {
  id: string;
  name: string;
  status: string;
  is_trial: boolean;
  price_minor: number | null;
  current_period_end: string;
  billing_anchor_date: string;
  trial_ends_at: string | null;
  canceled_at: string | null;
}

interface SubscriptionListBody {
  data: SubscriptionResponseBody[];
  pagination: {
    next_cursor: string | null;
    has_more: boolean;
  };
}

interface SavingsBody {
  estimated_cumulative_savings_minor: number;
  currency_code: string;
  estimate_as_of: string;
}

interface ArchiveItemBody {
  subscription: SubscriptionResponseBody;
  savings: SavingsBody;
}

interface ArchiveResponseBody {
  data: ArchiveItemBody[];
}

interface SimulatorResponseBody {
  selected_count: number;
  currency_code: string;
  monthly_savings_minor: number;
  annual_savings_minor: number;
  remaining_monthly_spend_minor: number;
}

interface ErrorBody {
  error: {
    code: string;
    message: string;
    details: Array<{ field: string; message: string }>;
    request_id: string;
  };
}

const emailA = `subscriptions-test-a-${randomUUID()}@example.test`;
const emailB = `subscriptions-test-b-${randomUUID()}@example.test`;
const testEmails = [emailA, emailB];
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
    await pool.query(
      `DELETE FROM subscriptions
       WHERE user_id IN (SELECT id FROM users WHERE email = ANY($1::text[]))`,
      [testEmails],
    );
    await pool.query("DELETE FROM users WHERE email = ANY($1::text[])", [testEmails]);
  } finally {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server?.close((error) => error ? reject(error) : resolve());
      });
    }
    await pool.end();
  }
});

test("subscription CRUD, filtering, lifecycle, and ownership use PostgreSQL", async () => {
  const unauthenticated = await fetch(`${baseUrl}/api/v1/subscriptions`);
  assert.equal(unauthenticated.status, 401);

  const userA = await register(emailA);
  const userB = await register(emailB, "America/Los_Angeles");

  const duplicateSimulatorId = randomUUID();
  const invalidSimulatorRequests: unknown[] = [
    [],
    [duplicateSimulatorId, duplicateSimulatorId],
    ["not-a-uuid"],
    Array.from({ length: 101 }, () => randomUUID()),
  ];
  for (const subscriptionIds of invalidSimulatorRequests) {
    const invalidSimulator = await sendJson(
      "POST",
      "/api/v1/subscriptions/simulator",
      userA.access_token,
      { subscription_ids: subscriptionIds },
    );
    assert.equal(invalidSimulator.status, 422);
    const invalidSimulatorBody = await invalidSimulator.json() as ErrorBody;
    assert.equal(invalidSimulatorBody.error.code, "VALIDATION_ERROR");
    assert.ok(invalidSimulatorBody.error.details.length > 0);
  }

  const paid = await sendJson(
    "POST",
    "/api/v1/subscriptions",
    userA.access_token,
    {
      is_trial: false,
      name: "Paid plan",
      category: "Entertainment",
      billing_cycle: "monthly",
      price_minor: 1299,
      current_period_end: "2030-01-01",
    },
  );
  assert.equal(paid.status, 201);
  const paidSubscription = await paid.json() as SubscriptionResponseBody;
  assert.equal(paidSubscription.is_trial, false);
  assert.equal(paidSubscription.price_minor, 1299);
  assert.equal(paidSubscription.status, "active");

  const secondPaid = await sendJson(
    "POST",
    "/api/v1/subscriptions",
    userA.access_token,
    {
      is_trial: false,
      name: "Second paid plan",
      category: "Entertainment",
      billing_cycle: "yearly",
      price_minor: 15999,
      current_period_end: "2030-01-01",
    },
  );
  assert.equal(secondPaid.status, 201);
  const secondPaidSubscription = await secondPaid.json() as SubscriptionResponseBody;

  const dashboardBeforeSimulator = await fetch(`${baseUrl}/api/v1/dashboard`, {
    headers: bearer(userA.access_token),
  });
  assert.equal(dashboardBeforeSimulator.status, 200);
  const dashboardBeforeSimulatorBody = await dashboardBeforeSimulator.json() as {
    summary: { monthly_spend_minor: number };
  };
  const simulatorResponse = await sendJson(
    "POST",
    "/api/v1/subscriptions/simulator",
    userA.access_token,
    { subscription_ids: [paidSubscription.id, secondPaidSubscription.id] },
  );
  assert.equal(simulatorResponse.status, 200);
  const simulatorBody = await simulatorResponse.json() as SimulatorResponseBody;
  assert.deepEqual(Object.keys(simulatorBody).sort(), [
    "annual_savings_minor",
    "currency_code",
    "monthly_savings_minor",
    "remaining_monthly_spend_minor",
    "selected_count",
  ]);
  assert.equal(simulatorBody.selected_count, 2);
  assert.equal(simulatorBody.currency_code, "USD");
  assert.equal(simulatorBody.monthly_savings_minor, 1299 + 1333);
  assert.equal(simulatorBody.annual_savings_minor, (1299 + 1333) * 12);
  assert.equal(
    simulatorBody.remaining_monthly_spend_minor,
    dashboardBeforeSimulatorBody.summary.monthly_spend_minor -
      simulatorBody.monthly_savings_minor,
  );

  const trial = await sendJson(
    "POST",
    "/api/v1/subscriptions",
    userA.access_token,
    {
      is_trial: true,
      name: "Trial plan",
      category: "Entertainment",
      trial_ends_at: "2030-01-01T12:00:00Z",
      post_trial_price_minor: 1499,
      post_trial_cycle: "monthly",
    },
  );
  assert.equal(trial.status, 201);
  const trialSubscription = await trial.json() as SubscriptionResponseBody;
  assert.equal(trialSubscription.is_trial, true);
  assert.equal(trialSubscription.price_minor, null);
  assert.ok(trialSubscription.trial_ends_at);
  assert.equal(trialSubscription.current_period_end, "2030-01-01");
  assert.equal(trialSubscription.billing_anchor_date, "2030-01-01");
  const trialSimulator = await sendJson(
    "POST",
    "/api/v1/subscriptions/simulator",
    userA.access_token,
    { subscription_ids: [trialSubscription.id] },
  );
  assert.equal(trialSimulator.status, 409);
  assert.equal((await trialSimulator.json() as ErrorBody).error.code, "STATE_CONFLICT");

  const trialWithClientPeriodEnd = await sendJson(
    "POST",
    "/api/v1/subscriptions",
    userA.access_token,
    {
      is_trial: true,
      name: "Trial with client period end",
      category: "Entertainment",
      current_period_end: "2030-01-01",
      trial_ends_at: "2030-01-01T12:00:00Z",
      post_trial_price_minor: 1499,
      post_trial_cycle: "monthly",
    },
  );
  assert.equal(trialWithClientPeriodEnd.status, 422);

  const nonUtcTrialResponse = await sendJson(
    "POST",
    "/api/v1/subscriptions",
    userB.access_token,
    {
      is_trial: true,
      name: "Non-UTC trial",
      category: "Entertainment",
      trial_ends_at: "2030-06-15T01:00:00Z",
      post_trial_price_minor: 1499,
      post_trial_cycle: "monthly",
    },
  );
  assert.equal(nonUtcTrialResponse.status, 201);
  const nonUtcTrial = await nonUtcTrialResponse.json() as SubscriptionResponseBody;
  assert.equal(nonUtcTrial.current_period_end, "2030-06-14");
  assert.equal(nonUtcTrial.billing_anchor_date, "2030-06-14");

  const foreignSimulator = await sendJson(
    "POST",
    "/api/v1/subscriptions/simulator",
    userA.access_token,
    { subscription_ids: [nonUtcTrial.id] },
  );
  const unknownSimulator = await sendJson(
    "POST",
    "/api/v1/subscriptions/simulator",
    userA.access_token,
    { subscription_ids: [randomUUID()] },
  );
  assert.equal(foreignSimulator.status, 404);
  assert.equal(unknownSimulator.status, 404);
  const foreignSimulatorBody = await foreignSimulator.json() as ErrorBody;
  const unknownSimulatorBody = await unknownSimulator.json() as ErrorBody;
  assert.deepEqual(
    withoutRequestId(foreignSimulatorBody.error),
    withoutRequestId(unknownSimulatorBody.error),
  );

  const invalidTrial = await sendJson(
    "POST",
    "/api/v1/subscriptions",
    userA.access_token,
    {
      is_trial: true,
      name: "Invalid trial",
      category: "Entertainment",
      billing_cycle: "monthly",
      price_minor: 499,
      trial_ends_at: "2030-01-01T12:00:00Z",
      post_trial_price_minor: 1499,
      post_trial_cycle: "monthly",
    },
  );
  assert.equal(invalidTrial.status, 422);

  const firstPageResponse = await fetch(
    `${baseUrl}/api/v1/subscriptions?category=Entertainment&is_trial=false&limit=1`,
    { headers: bearer(userA.access_token) },
  );
  assert.equal(firstPageResponse.status, 200);
  const firstPage = await firstPageResponse.json() as SubscriptionListBody;
  assert.equal(firstPage.data.length, 1);
  assert.equal(firstPage.data[0]?.is_trial, false);
  assert.equal(firstPage.pagination.has_more, true);
  assert.ok(firstPage.pagination.next_cursor);

  const secondPageResponse = await fetch(
    `${baseUrl}/api/v1/subscriptions?category=Entertainment&is_trial=false&limit=1&cursor=${encodeURIComponent(firstPage.pagination.next_cursor)}`,
    { headers: bearer(userA.access_token) },
  );
  assert.equal(secondPageResponse.status, 200);
  const secondPage = await secondPageResponse.json() as SubscriptionListBody;
  assert.equal(secondPage.data.length, 1);
  assert.equal(secondPage.pagination.has_more, false);

  const getPaid = await fetch(
    `${baseUrl}/api/v1/subscriptions/${paidSubscription.id}`,
    { headers: bearer(userA.access_token) },
  );
  assert.equal(getPaid.status, 200);

  const update = await sendJson(
    "PATCH",
    `/api/v1/subscriptions/${paidSubscription.id}`,
    userA.access_token,
    { name: "Updated paid plan" },
  );
  assert.equal(update.status, 200);
  const updatedSubscription = await update.json() as SubscriptionResponseBody;
  assert.equal(updatedSubscription.name, "Updated paid plan");

  const invalidMergedUpdate = await sendJson(
    "PATCH",
    `/api/v1/subscriptions/${trialSubscription.id}`,
    userA.access_token,
    { price_minor: 500 },
  );
  assert.equal(invalidMergedUpdate.status, 422);

  const trialReminderResult = await pool.query<{ id: string }>(
    `INSERT INTO reminders
      (subscription_id, reminder_type, target_cycle_date, scheduled_at)
     VALUES ($1, 'trial_24h', CURRENT_DATE + 10, NOW() + INTERVAL '1 day')
     RETURNING id`,
    [trialSubscription.id],
  );
  const trialReminderId = trialReminderResult.rows[0]?.id;
  assert.ok(trialReminderId);

  const updateTrialEnd = await sendJson(
    "PATCH",
    `/api/v1/subscriptions/${trialSubscription.id}`,
    userA.access_token,
    { trial_ends_at: "2030-02-02T12:00:00Z" },
  );
  assert.equal(updateTrialEnd.status, 200);
  const updatedTrial = await updateTrialEnd.json() as SubscriptionResponseBody;
  assert.equal(updatedTrial.current_period_end, "2030-02-02");
  assert.equal(updatedTrial.billing_anchor_date, "2030-02-02");

  const pauseTrial = await sendJson(
    "PATCH",
    `/api/v1/subscriptions/${trialSubscription.id}/status`,
    userA.access_token,
    { status: "paused" },
  );
  assert.equal(pauseTrial.status, 409);
  assert.equal(
    (await pauseTrial.json() as { error: { code: string } }).error.code,
    "STATE_CONFLICT",
  );

  const cancelTrial = await sendJson(
    "POST",
    `/api/v1/subscriptions/${trialSubscription.id}/cancel`,
    userA.access_token,
  );
  assert.equal(cancelTrial.status, 200);
  const canceledTrialBody = await cancelTrial.json() as {
    subscription: SubscriptionResponseBody;
    archive: SavingsBody;
  };
  assert.deepEqual(Object.keys(canceledTrialBody).sort(), ["archive", "subscription"]);
  assert.deepEqual(Object.keys(canceledTrialBody.archive).sort(), [
    "currency_code",
    "estimate_as_of",
    "estimated_cumulative_savings_minor",
  ]);
  assert.ok(canceledTrialBody.archive.estimate_as_of.endsWith("Z"));
  assert.equal(canceledTrialBody.subscription.status, "canceled");
  assert.ok(canceledTrialBody.subscription.canceled_at);
  const cancelTrialAgain = await sendJson(
    "POST",
    `/api/v1/subscriptions/${trialSubscription.id}/cancel`,
    userA.access_token,
  );
  assert.equal(cancelTrialAgain.status, 200);
  const canceledTrialAgainBody = await cancelTrialAgain.json() as {
    subscription: SubscriptionResponseBody;
    archive: SavingsBody;
  };
  assert.equal(
    canceledTrialAgainBody.subscription.canceled_at,
    canceledTrialBody.subscription.canceled_at,
  );
  assert.ok(canceledTrialAgainBody.archive.estimate_as_of >= canceledTrialBody.archive.estimate_as_of);
  const canceledTrialReminder = await pool.query<{ status: string; canceled_at: Date | null }>(
    "SELECT status, canceled_at FROM reminders WHERE id = $1",
    [trialReminderId],
  );
  assert.equal(canceledTrialReminder.rows[0]?.status, "canceled");
  assert.ok(canceledTrialReminder.rows[0]?.canceled_at);

  const paused = await sendJson(
    "PATCH",
    `/api/v1/subscriptions/${paidSubscription.id}/status`,
    userA.access_token,
    { status: "paused" },
  );
  assert.equal(paused.status, 200);
  assert.equal((await paused.json() as SubscriptionResponseBody).status, "paused");
  const pausedSimulator = await sendJson(
    "POST",
    "/api/v1/subscriptions/simulator",
    userA.access_token,
    { subscription_ids: [paidSubscription.id] },
  );
  assert.equal(pausedSimulator.status, 409);
  assert.equal((await pausedSimulator.json() as ErrorBody).error.code, "STATE_CONFLICT");

  const resumed = await sendJson(
    "PATCH",
    `/api/v1/subscriptions/${paidSubscription.id}/status`,
    userA.access_token,
    { status: "active" },
  );
  assert.equal(resumed.status, 200);
  assert.equal((await resumed.json() as SubscriptionResponseBody).status, "active");

  const canceled = await sendJson(
    "POST",
    `/api/v1/subscriptions/${paidSubscription.id}/cancel`,
    userA.access_token,
  );
  assert.equal(canceled.status, 200);
  const canceledBody = await canceled.json() as {
    subscription: SubscriptionResponseBody;
    archive: SavingsBody;
  };
  assert.equal(canceledBody.subscription.status, "canceled");
  assert.ok(canceledBody.subscription.canceled_at);
  const canceledSimulator = await sendJson(
    "POST",
    "/api/v1/subscriptions/simulator",
    userA.access_token,
    { subscription_ids: [paidSubscription.id] },
  );
  assert.equal(canceledSimulator.status, 409);
  assert.equal((await canceledSimulator.json() as ErrorBody).error.code, "STATE_CONFLICT");

  const resumeCanceled = await sendJson(
    "PATCH",
    `/api/v1/subscriptions/${paidSubscription.id}/status`,
    userA.access_token,
    { status: "active" },
  );
  assert.equal(resumeCanceled.status, 409);

  const cancelForeignUserSubscription = await sendJson(
    "POST",
    `/api/v1/subscriptions/${nonUtcTrial.id}/cancel`,
    userB.access_token,
  );
  assert.equal(cancelForeignUserSubscription.status, 200);

  const archiveResponse = await fetch(`${baseUrl}/api/v1/subscriptions/archive`, {
    headers: bearer(userA.access_token),
  });
  assert.equal(archiveResponse.status, 200);
  const archive = await archiveResponse.json() as ArchiveResponseBody;
  assert.deepEqual(Object.keys(archive), ["data"]);
  for (const item of archive.data) {
    assert.deepEqual(Object.keys(item).sort(), ["savings", "subscription"]);
    assert.deepEqual(Object.keys(item.savings).sort(), [
      "currency_code",
      "estimate_as_of",
      "estimated_cumulative_savings_minor",
    ]);
  }
  const expectedArchiveOrder = [
    canceledTrialBody.subscription,
    canceledBody.subscription,
  ].sort((left, right) => {
    const leftCanceledAt = left.canceled_at ?? "";
    const rightCanceledAt = right.canceled_at ?? "";
    if (leftCanceledAt !== rightCanceledAt) {
      return leftCanceledAt < rightCanceledAt ? 1 : -1;
    }
    return left.id < right.id ? 1 : left.id > right.id ? -1 : 0;
  });
  assert.deepEqual(
    archive.data.map((item) => item.subscription.id),
    expectedArchiveOrder.map((subscription) => subscription.id),
  );
  assert.equal(
    archive.data.some((item) => item.subscription.id === secondPaidSubscription.id),
    false,
  );
  assert.equal(
    archive.data.some((item) => item.subscription.id === nonUtcTrial.id),
    false,
  );
  assert.ok(
    archive.data.some((item) => item.subscription.id === trialSubscription.id),
    "a canceled subscription appears in the archive after cancellation",
  );

  const foreignGet = await fetch(
    `${baseUrl}/api/v1/subscriptions/${secondPaidSubscription.id}`,
    { headers: bearer(userB.access_token) },
  );
  assert.equal(foreignGet.status, 404);

  const foreignUpdate = await sendJson(
    "PATCH",
    `/api/v1/subscriptions/${secondPaidSubscription.id}`,
    userB.access_token,
    { name: "Foreign update" },
  );
  assert.equal(foreignUpdate.status, 404);

  const foreignTransition = await sendJson(
    "PATCH",
    `/api/v1/subscriptions/${secondPaidSubscription.id}/status`,
    userB.access_token,
    { status: "paused" },
  );
  assert.equal(foreignTransition.status, 404);

  const foreignDelete = await sendJson(
    "DELETE",
    `/api/v1/subscriptions/${secondPaidSubscription.id}`,
    userB.access_token,
  );
  assert.equal(foreignDelete.status, 404);

  const ownerCanStillRead = await fetch(
    `${baseUrl}/api/v1/subscriptions/${secondPaidSubscription.id}`,
    { headers: bearer(userA.access_token) },
  );
  assert.equal(ownerCanStillRead.status, 200);

  const deleted = await sendJson(
    "DELETE",
    `/api/v1/subscriptions/${secondPaidSubscription.id}`,
    userA.access_token,
  );
  assert.equal(deleted.status, 204);

  const getDeleted = await fetch(
    `${baseUrl}/api/v1/subscriptions/${secondPaidSubscription.id}`,
    { headers: bearer(userA.access_token) },
  );
  assert.equal(getDeleted.status, 404);
});

test("demo archive includes the seeded canceled subscription and reports its estimate", async (context) => {
  const demoUserId = "10000000-0000-4000-8000-000000000001";
  const demoSubscriptionId = "20000000-0000-4000-8000-000000000101";
  const response = await fetch(`${baseUrl}/api/v1/subscriptions/archive`, {
    headers: bearer(signAccessToken(demoUserId)),
  });
  assert.equal(response.status, 200);
  const archive = await response.json() as ArchiveResponseBody;
  const demoItem = archive.data.find(
    (item) => item.subscription.id === demoSubscriptionId,
  );
  assert.ok(demoItem);
  context.diagnostic(
    `Seeded demo archive savings: ${demoItem.savings.estimated_cumulative_savings_minor}`,
  );
});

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

function bearer(accessToken: string): HeadersInit {
  return { authorization: `Bearer ${accessToken}` };
}

function withoutRequestId(error: ErrorBody["error"]): Omit<ErrorBody["error"], "request_id"> {
  const { request_id: _requestId, ...body } = error;
  return body;
}
