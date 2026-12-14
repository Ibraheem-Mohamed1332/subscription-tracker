import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { pool } from "../../../db/pool.js";
import { app } from "../../../server.js";

interface AuthResponseBody {
  access_token: string;
}

interface SubscriptionResponseBody {
  id: string;
  status: string;
  canceled_at: string | null;
}

interface DeviceResponseBody {
  id: string;
  device_id: string;
  is_active: boolean;
}

interface ReminderResponseBody {
  id: string;
  subscription_id: string;
  status: string;
  read_at: string | null;
}

interface ReminderListResponseBody {
  data: ReminderResponseBody[];
  pagination: {
    next_cursor: string | null;
    has_more: boolean;
  };
}

const emailA = `reminder-device-a-${randomUUID()}@example.test`;
const emailB = `reminder-device-b-${randomUUID()}@example.test`;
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
      `DELETE FROM reminders
       WHERE subscription_id IN (
         SELECT id FROM subscriptions
         WHERE user_id IN (SELECT id FROM users WHERE email = ANY($1::text[]))
       )`,
      [testEmails],
    );
    await pool.query(
      `DELETE FROM subscriptions
       WHERE user_id IN (SELECT id FROM users WHERE email = ANY($1::text[]))`,
      [testEmails],
    );
    await pool.query(
      `DELETE FROM device_tokens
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

test("devices and reminders enforce persistence, lifecycle, and ownership rules", async () => {
  assert.equal((await fetch(`${baseUrl}/api/v1/devices`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/api/v1/reminders`)).status, 401);

  const userA = await register(emailA);
  const userB = await register(emailB);

  const deviceId = randomUUID();
  const firstDeviceToken = `test-push-token-${randomUUID()}`;
  const firstDevice = await sendJson("POST", "/api/v1/devices", userA.access_token, {
    device_id: deviceId,
    platform: "android",
    push_token: firstDeviceToken,
  });
  assert.equal(firstDevice.status, 200);
  const firstDeviceBody = await firstDevice.json() as DeviceResponseBody;

  const updatedDevice = await sendJson("POST", "/api/v1/devices", userA.access_token, {
    device_id: deviceId,
    platform: "android",
    push_token: `test-push-token-${randomUUID()}`,
  });
  assert.equal(updatedDevice.status, 200);
  assert.equal((await updatedDevice.json() as DeviceResponseBody).id, firstDeviceBody.id);

  const invalidDevice = await sendJson("POST", "/api/v1/devices", userA.access_token, {
    device_id: randomUUID(),
    platform: "ios",
    push_token: `test-push-token-${randomUUID()}`,
  });
  assert.equal(invalidDevice.status, 422);

  const userBDevices = await fetch(`${baseUrl}/api/v1/devices`, {
    headers: bearer(userB.access_token),
  });
  assert.deepEqual((await userBDevices.json() as { data: unknown[] }).data, []);

  const foreignDeviceDelete = await sendJson(
    "DELETE",
    `/api/v1/devices/${deviceId}`,
    userB.access_token,
  );
  assert.equal(foreignDeviceDelete.status, 404);

  const removedDevice = await sendJson(
    "DELETE",
    `/api/v1/devices/${deviceId}`,
    userA.access_token,
  );
  assert.equal(removedDevice.status, 204);
  const devicesAfterRemoval = await fetch(`${baseUrl}/api/v1/devices`, {
    headers: bearer(userA.access_token),
  });
  const removedDeviceList = await devicesAfterRemoval.json() as { data: DeviceResponseBody[] };
  assert.equal(removedDeviceList.data[0]?.is_active, false);

  const keepSubscription = await createSubscription(userA.access_token, "Keep subscription");
  const cancelSubscription = await createSubscription(userA.access_token, "Cancel subscription");
  const cancelTrialSubscription = await createTrialSubscription(
    userA.access_token,
    "Cancel trial subscription",
  );
  const foreignSubscription = await createSubscription(userB.access_token, "Foreign subscription");
  const keepActionReminder = await insertReminder(keepSubscription.id, "2031-02-01", "delivered");
  const readReminder = await insertReminder(keepSubscription.id, "2031-02-02", "delivered");
  await insertReminder(keepSubscription.id, "2031-02-03", "delivered");
  const cancelActionReminder = await insertReminder(cancelSubscription.id, "2031-03-01", "delivered");
  const pendingReminder = await insertReminder(cancelSubscription.id, "2031-03-02", "pending");
  const cancelTrialActionReminder = await insertReminder(
    cancelTrialSubscription.id,
    "2031-03-03",
    "delivered",
    "trial_24h",
  );
  const pendingTrialReminder = await insertReminder(
    cancelTrialSubscription.id,
    "2031-03-04",
    "pending",
    "trial_48h",
  );
  const canceledReminder = await insertReminder(keepSubscription.id, "2031-02-04", "canceled");
  const foreignReminder = await insertReminder(foreignSubscription.id, "2031-04-01", "delivered");

  const firstReminderPageResponse = await fetch(
    `${baseUrl}/api/v1/reminders?unread_only=true&limit=1`,
    { headers: bearer(userA.access_token) },
  );
  assert.equal(firstReminderPageResponse.status, 200);
  const firstReminderPage = await firstReminderPageResponse.json() as ReminderListResponseBody;
  assert.equal(firstReminderPage.data.length, 1);
  assert.equal(firstReminderPage.pagination.has_more, true);
  assert.ok(firstReminderPage.pagination.next_cursor);

  const nextReminderPageResponse = await fetch(
    `${baseUrl}/api/v1/reminders?unread_only=true&limit=1&cursor=${encodeURIComponent(firstReminderPage.pagination.next_cursor)}`,
    { headers: bearer(userA.access_token) },
  );
  assert.equal(nextReminderPageResponse.status, 200);
  const nextReminderPage = await nextReminderPageResponse.json() as ReminderListResponseBody;
  assert.equal(nextReminderPage.data.length, 1);
  assert.notEqual(nextReminderPage.data[0]?.id, firstReminderPage.data[0]?.id);

  const userBReminderList = await fetch(`${baseUrl}/api/v1/reminders`, {
    headers: bearer(userB.access_token),
  });
  const userBReminderData = (await userBReminderList.json() as ReminderListResponseBody).data;
  assert.deepEqual(userBReminderData.map((reminder) => reminder.id), [foreignReminder]);

  const foreignRead = await sendJson(
    "POST",
    `/api/v1/reminders/${keepActionReminder}/read`,
    userB.access_token,
  );
  assert.equal(foreignRead.status, 404);
  const foreignAction = await sendJson(
    "POST",
    `/api/v1/reminders/${keepActionReminder}/action`,
    userB.access_token,
    { action: "keep" },
  );
  assert.equal(foreignAction.status, 404);

  const invalidAction = await sendJson(
    "POST",
    `/api/v1/reminders/${keepActionReminder}/action`,
    userA.access_token,
    { action: "dismiss" },
  );
  assert.equal(invalidAction.status, 422);

  const firstRead = await sendJson(
    "POST",
    `/api/v1/reminders/${readReminder}/read`,
    userA.access_token,
  );
  assert.equal(firstRead.status, 200);
  const firstReadBody = await firstRead.json() as { id: string; read_at: string };
  const secondRead = await sendJson(
    "POST",
    `/api/v1/reminders/${readReminder}/read`,
    userA.access_token,
  );
  assert.equal(secondRead.status, 200);
  assert.equal((await secondRead.json() as { read_at: string }).read_at, firstReadBody.read_at);

  const keepAction = await sendJson(
    "POST",
    `/api/v1/reminders/${keepActionReminder}/action`,
    userA.access_token,
    { action: "keep" },
  );
  assert.equal(keepAction.status, 200);
  const keepActionBody = await keepAction.json() as {
    reminder: ReminderResponseBody;
    subscription: SubscriptionResponseBody;
  };
  assert.ok(keepActionBody.reminder.read_at);
  assert.equal(keepActionBody.subscription.status, "active");

  const cancelAction = await sendJson(
    "POST",
    `/api/v1/reminders/${cancelActionReminder}/action`,
    userA.access_token,
    { action: "cancel" },
  );
  assert.equal(cancelAction.status, 200);
  const cancelActionBody = await cancelAction.json() as {
    reminder: ReminderResponseBody;
    subscription: SubscriptionResponseBody;
  };
  assert.ok(cancelActionBody.reminder.read_at);
  assert.equal(cancelActionBody.subscription.status, "canceled");
  assert.ok(cancelActionBody.subscription.canceled_at);

  const pendingResult = await pool.query<{ status: string; canceled_at: Date | null }>(
    "SELECT status, canceled_at FROM reminders WHERE id = $1",
    [pendingReminder],
  );
  assert.equal(pendingResult.rows[0]?.status, "canceled");
  assert.ok(pendingResult.rows[0]?.canceled_at);

  const cancelTrialAction = await sendJson(
    "POST",
    `/api/v1/reminders/${cancelTrialActionReminder}/action`,
    userA.access_token,
    { action: "cancel" },
  );
  assert.equal(cancelTrialAction.status, 200);
  const cancelTrialActionBody = await cancelTrialAction.json() as {
    reminder: ReminderResponseBody;
    subscription: SubscriptionResponseBody;
  };
  assert.equal(cancelTrialActionBody.subscription.status, "canceled");
  assert.ok(cancelTrialActionBody.subscription.canceled_at);
  const pendingTrialResult = await pool.query<{ status: string; canceled_at: Date | null }>(
    "SELECT status, canceled_at FROM reminders WHERE id = $1",
    [pendingTrialReminder],
  );
  assert.equal(pendingTrialResult.rows[0]?.status, "canceled");
  assert.ok(pendingTrialResult.rows[0]?.canceled_at);

  const canceledRead = await sendJson(
    "POST",
    `/api/v1/reminders/${canceledReminder}/read`,
    userA.access_token,
  );
  assert.equal(canceledRead.status, 409);

  const unreadList = await fetch(`${baseUrl}/api/v1/reminders?unread_only=true`, {
    headers: bearer(userA.access_token),
  });
  const unreadIds = (await unreadList.json() as ReminderListResponseBody).data.map(
    (reminder) => reminder.id,
  );
  assert.equal(unreadIds.includes(readReminder), false);
  assert.equal(unreadIds.includes(keepActionReminder), false);
});

async function register(email: string): Promise<AuthResponseBody> {
  const response = await sendJson("POST", "/api/v1/auth/register", undefined, {
    email,
    password,
    currency_code: "USD",
    timezone: "UTC",
  });
  assert.equal(response.status, 201);
  return await response.json() as AuthResponseBody;
}

async function createSubscription(
  accessToken: string,
  name: string,
): Promise<SubscriptionResponseBody> {
  const response = await sendJson("POST", "/api/v1/subscriptions", accessToken, {
    is_trial: false,
    name,
    category: "Entertainment",
    billing_cycle: "monthly",
    price_minor: 1200,
    current_period_end: "2030-01-01",
  });
  assert.equal(response.status, 201);
  return await response.json() as SubscriptionResponseBody;
}

async function createTrialSubscription(
  accessToken: string,
  name: string,
): Promise<SubscriptionResponseBody> {
  const response = await sendJson("POST", "/api/v1/subscriptions", accessToken, {
    is_trial: true,
    name,
    category: "Entertainment",
    trial_ends_at: "2031-04-01T00:00:00Z",
    post_trial_price_minor: 1200,
    post_trial_cycle: "monthly",
  });
  assert.equal(response.status, 201);
  return await response.json() as SubscriptionResponseBody;
}

async function insertReminder(
  subscriptionId: string,
  targetCycleDate: string,
  status: "pending" | "delivered" | "canceled",
  reminderType: "trial_48h" | "trial_24h" | "renewal_7d" | "renewal_2d" | "renewal_1d" = "renewal_1d",
): Promise<string> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO reminders
      (subscription_id, reminder_type, target_cycle_date, scheduled_at,
       status, delivered_at, canceled_at)
     VALUES (
       $1, $4, $2, NOW() - INTERVAL '1 minute', $3::varchar,
       CASE WHEN $3::varchar = 'delivered' THEN NOW() - INTERVAL '2 minutes' ELSE NULL END,
       CASE WHEN $3::varchar = 'canceled' THEN NOW() ELSE NULL END
     )
     RETURNING id`,
    [subscriptionId, targetCycleDate, status, reminderType],
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error("Test reminder insert returned no row");
  }
  return row.id;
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
