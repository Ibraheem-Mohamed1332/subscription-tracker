import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { pool } from "../../../db/pool.js";
import { localDateAtInstant } from "../../../lib/date-time.js";
import { app } from "../../../server.js";

interface AuthResponseBody {
  access_token: string;
}

interface SubscriptionResponseBody {
  id: string;
  status: string;
}

interface DashboardSubscription {
  id: string;
  status: string;
  is_trial: boolean;
}

interface DashboardResponseBody {
  currency_code: string;
  summary: {
    monthly_spend_minor: number;
    annualized_spend_minor: number;
    potential_monthly_spend_minor: number;
    potential_annualized_spend_minor: number;
    active_count: number;
    trial_count: number;
  };
  categories: Array<{ category: string; monthly_spend_minor: number }>;
  exceptions: {
    expiring_trials: DashboardSubscription[];
    upcoming_renewals: DashboardSubscription[];
    low_value_subscriptions: DashboardSubscription[];
  };
}

const emailA = `dashboard-test-a-${randomUUID()}@example.test`;
const emailB = `dashboard-test-b-${randomUUID()}@example.test`;
const emailC = `dashboard-test-c-${randomUUID()}@example.test`;
const emailD = `dashboard-test-d-${randomUUID()}@example.test`;
const testEmails = [emailA, emailB, emailC, emailD];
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

test("dashboard aggregates owned subscriptions and excludes paused and canceled spend", async () => {
  const unauthenticated = await fetch(`${baseUrl}/api/v1/dashboard`);
  assert.equal(unauthenticated.status, 401);
  const unauthenticatedBody = await unauthenticated.json() as {
    error: { code: string; request_id: string };
  };
  assert.equal(unauthenticatedBody.error.code, "UNAUTHENTICATED");
  assert.ok(unauthenticatedBody.error.request_id);

  const userA = await register(emailA, "USD");
  const emptyResponse = await fetch(`${baseUrl}/api/v1/dashboard`, {
    headers: bearer(userA.access_token),
  });
  assert.equal(emptyResponse.status, 200);
  const emptyDashboard = await emptyResponse.json() as DashboardResponseBody;
  assert.equal(emptyDashboard.currency_code, "USD");
  assert.deepEqual(emptyDashboard.summary, {
    monthly_spend_minor: 0,
    annualized_spend_minor: 0,
    potential_monthly_spend_minor: 0,
    potential_annualized_spend_minor: 0,
    active_count: 0,
    trial_count: 0,
  });
  assert.deepEqual(emptyDashboard.categories, []);
  assert.deepEqual(emptyDashboard.exceptions, {
    expiring_trials: [],
    upcoming_renewals: [],
    low_value_subscriptions: [],
  });

  const activeMonthly = await createSubscription(userA.access_token, {
    is_trial: false,
    name: "Active monthly",
    category: "Entertainment",
    billing_cycle: "monthly",
    price_minor: 499,
    current_period_end: addDaysToDate(4),
    value_rating: "occasional",
  });
  const activeYearly = await createSubscription(userA.access_token, {
    is_trial: false,
    name: "Active yearly",
    category: "Productivity",
    billing_cycle: "yearly",
    price_minor: 12006,
    current_period_end: addDaysToDate(10),
    value_rating: "essential",
  });
  const expiringTrial = await createSubscription(userA.access_token, {
    is_trial: true,
    name: "Expiring trial",
    category: "Education",
    trial_ends_at: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
    post_trial_price_minor: 12000,
    post_trial_cycle: "yearly",
    value_rating: "essential",
  });
  const paused = await createSubscription(userA.access_token, {
    is_trial: false,
    name: "Paused plan",
    category: "Shopping",
    billing_cycle: "monthly",
    price_minor: 9000,
    current_period_end: addDaysToDate(3),
    value_rating: "unused",
  });
  assert.equal((await sendJson(
    "PATCH",
    `/api/v1/subscriptions/${paused.id}/status`,
    userA.access_token,
    { status: "paused" },
  )).status, 200);

  const canceled = await createSubscription(userA.access_token, {
    is_trial: false,
    name: "Canceled plan",
    category: "Gaming",
    billing_cycle: "monthly",
    price_minor: 8000,
    current_period_end: addDaysToDate(1),
    value_rating: "unused",
  });
  assert.equal((await sendJson(
    "POST",
    `/api/v1/subscriptions/${canceled.id}/cancel`,
    userA.access_token,
  )).status, 200);

  const userB = await register(emailB, "EGP");
  await createSubscription(userB.access_token, {
    is_trial: false,
    name: "Other user's plan",
    category: "Entertainment",
    billing_cycle: "monthly",
    price_minor: 999999,
    current_period_end: addDaysToDate(2),
  });

  const dashboardResponse = await fetch(`${baseUrl}/api/v1/dashboard`, {
    headers: bearer(userA.access_token),
  });
  assert.equal(
    dashboardResponse.status,
    200,
    JSON.stringify(await dashboardResponse.clone().json()),
  );
  const dashboard = await dashboardResponse.json() as DashboardResponseBody;
  assert.equal(dashboard.currency_code, "USD");
  assert.deepEqual(dashboard.summary, {
    monthly_spend_minor: 1500,
    annualized_spend_minor: 18000,
    potential_monthly_spend_minor: 2500,
    potential_annualized_spend_minor: 30000,
    active_count: 2,
    trial_count: 1,
  });
  assert.deepEqual(dashboard.categories, [
    { category: "Productivity", monthly_spend_minor: 1001 },
    { category: "Entertainment", monthly_spend_minor: 499 },
  ]);
  assert.deepEqual(
    dashboard.exceptions.expiring_trials.map((subscription) => subscription.id),
    [expiringTrial.id],
  );
  assert.deepEqual(
    dashboard.exceptions.upcoming_renewals.map((subscription) => subscription.id),
    [activeMonthly.id],
  );
  assert.deepEqual(
    dashboard.exceptions.low_value_subscriptions.map((subscription) => subscription.id),
    [activeMonthly.id, paused.id],
  );

  const userBDashboardResponse = await fetch(`${baseUrl}/api/v1/dashboard`, {
    headers: bearer(userB.access_token),
  });
  const userBDashboard = await userBDashboardResponse.json() as DashboardResponseBody;
  assert.equal(userBDashboard.currency_code, "EGP");
  assert.equal(userBDashboard.summary.monthly_spend_minor, 999999);
});

test("dashboard renewal dates use local inclusive windows for non-UTC users", async () => {
  const timezoneCases = [
    { email: emailC, timezone: "Asia/Tokyo" },
    { email: emailD, timezone: "America/Los_Angeles" },
  ];

  for (const timezoneCase of timezoneCases) {
    const user = await register(timezoneCase.email, "USD", timezoneCase.timezone);
    const localToday = localDateAtInstant(new Date(), timezoneCase.timezone);
    const renewalOffsets = [-1, 0, 7, 8];
    const renewalSubscriptions = [];

    for (const offset of renewalOffsets) {
      renewalSubscriptions.push(await createSubscription(user.access_token, {
        is_trial: false,
        name: `Renewal ${offset}`,
        category: "Testing",
        billing_cycle: "monthly",
        price_minor: 499,
        current_period_end: addDaysToLocalDate(localToday, offset),
      }));
    }

    const paused = await createSubscription(user.access_token, {
      is_trial: false,
      name: "Paused renewal",
      category: "Testing",
      billing_cycle: "monthly",
      price_minor: 499,
      current_period_end: localToday,
    });
    assert.equal((await sendJson(
      "PATCH",
      `/api/v1/subscriptions/${paused.id}/status`,
      user.access_token,
      { status: "paused" },
    )).status, 200);

    const canceled = await createSubscription(user.access_token, {
      is_trial: false,
      name: "Canceled renewal",
      category: "Testing",
      billing_cycle: "monthly",
      price_minor: 499,
      current_period_end: localToday,
    });
    assert.equal((await sendJson(
      "POST",
      `/api/v1/subscriptions/${canceled.id}/cancel`,
      user.access_token,
    )).status, 200);

    const activeTrial = await createSubscription(user.access_token, {
      is_trial: true,
      name: "Active expiring trial",
      category: "Testing",
      trial_ends_at: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
      post_trial_price_minor: 499,
      post_trial_cycle: "monthly",
    });
    const canceledTrial = await createSubscription(user.access_token, {
      is_trial: true,
      name: "Canceled expiring trial",
      category: "Testing",
      trial_ends_at: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
      post_trial_price_minor: 499,
      post_trial_cycle: "monthly",
    });
    assert.equal((await sendJson(
      "POST",
      `/api/v1/subscriptions/${canceledTrial.id}/cancel`,
      user.access_token,
    )).status, 200);

    const dashboardResponse = await fetch(`${baseUrl}/api/v1/dashboard`, {
      headers: bearer(user.access_token),
    });
    assert.equal(dashboardResponse.status, 200);
    const dashboard = await dashboardResponse.json() as DashboardResponseBody;
    assert.deepEqual(
      dashboard.exceptions.upcoming_renewals.map((subscription) => subscription.id),
      [renewalSubscriptions[1]?.id, renewalSubscriptions[2]?.id],
      timezoneCase.timezone,
    );
    assert.deepEqual(
      dashboard.exceptions.expiring_trials.map((subscription) => subscription.id),
      [activeTrial.id],
      timezoneCase.timezone,
    );
  }
});

async function register(
  email: string,
  currencyCode: string,
  timezone = "UTC",
): Promise<AuthResponseBody> {
  const response = await sendJson("POST", "/api/v1/auth/register", undefined, {
    email,
    password,
    currency_code: currencyCode,
    timezone,
  });
  assert.equal(response.status, 201);
  return await response.json() as AuthResponseBody;
}

async function createSubscription(
  accessToken: string,
  body: Record<string, unknown>,
): Promise<SubscriptionResponseBody> {
  const response = await sendJson("POST", "/api/v1/subscriptions", accessToken, body);
  assert.equal(response.status, 201);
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

function bearer(accessToken: string): HeadersInit {
  return { authorization: `Bearer ${accessToken}` };
}

function addDaysToDate(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function addDaysToLocalDate(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00.000Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}
