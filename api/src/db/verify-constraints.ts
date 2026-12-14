import "dotenv/config";
import { Pool, type PoolClient } from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL must be set");
}

const pool = new Pool({ connectionString: databaseUrl });
const userId = "90000000-0000-4000-8000-000000000001";
const subscriptionId = "90000000-0000-4000-8000-000000000002";
const reminderId = "90000000-0000-4000-8000-000000000003";

async function assertRejected(
  client: PoolClient,
  name: string,
  statement: string,
  values: unknown[],
): Promise<void> {
  await client.query("SAVEPOINT constraint_test");
  try {
    await client.query(statement, values);
    throw new Error(`Constraint verification failed: ${name} was accepted`);
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT constraint_test");
    if (error instanceof Error && error.message.startsWith("Constraint verification failed:")) {
      throw error;
    }
    const code = (error as { code?: string }).code;
    if (!code?.startsWith("23")) {
      throw new Error(`Constraint verification ${name} failed for a non-constraint reason`, { cause: error });
    }
    console.log(`Rejected as expected: ${name}`);
  } finally {
    await client.query("RELEASE SAVEPOINT constraint_test");
  }
}

const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query(
    `INSERT INTO users (id, email, password_hash, currency_code, timezone)
     VALUES ($1, 'constraint-check@subscription-tracker.local', 'not-a-login-hash', 'USD', 'UTC')`,
    [userId],
  );
  await client.query(
    `INSERT INTO subscriptions
      (id, user_id, name, category, status, billing_cycle, price_minor,
       current_period_end, billing_anchor_date, is_trial)
     VALUES ($1, $2, 'Constraint Check', 'Other', 'active', 'monthly', 100,
       CURRENT_DATE + 10, CURRENT_DATE, FALSE)`,
    [subscriptionId, userId],
  );
  await client.query(
    `INSERT INTO reminders
      (id, subscription_id, reminder_type, target_cycle_date, scheduled_at)
     VALUES ($1, $2, 'renewal_1d', CURRENT_DATE + 10, NOW())`,
    [reminderId, subscriptionId],
  );

  await client.query(
    `INSERT INTO subscriptions
      (user_id, name, category, status, current_period_end, billing_anchor_date,
       is_trial, trial_ends_at, post_trial_price_minor, post_trial_cycle, canceled_at)
     VALUES ($1, 'Canceled Trial', 'Other', 'canceled', CURRENT_DATE + 10,
       CURRENT_DATE + 10, TRUE, NOW() + INTERVAL '10 days', 200, 'monthly', NOW())`,
    [userId],
  );
  console.log("Accepted as expected: canceled trial with canceled_at");

  await assertRejected(
    client,
    "negative price_minor",
    `INSERT INTO subscriptions
      (user_id, name, category, status, billing_cycle, price_minor,
       current_period_end, billing_anchor_date, is_trial)
     VALUES ($1, 'Invalid Price', 'Other', 'active', 'monthly', -1,
       CURRENT_DATE + 10, CURRENT_DATE, FALSE)`,
    [userId],
  );
  await assertRejected(
    client,
    "invalid status",
    `INSERT INTO subscriptions
      (user_id, name, category, status, billing_cycle, price_minor,
       current_period_end, billing_anchor_date, is_trial)
     VALUES ($1, 'Invalid Status', 'Other', 'invalid', 'monthly', 100,
       CURRENT_DATE + 10, CURRENT_DATE, FALSE)`,
    [userId],
  );
  await assertRejected(
    client,
    "trial row with paid price_minor",
    `INSERT INTO subscriptions
      (user_id, name, category, status, billing_cycle, price_minor,
       current_period_end, billing_anchor_date, is_trial, trial_ends_at,
       post_trial_price_minor, post_trial_cycle)
     VALUES ($1, 'Invalid Trial', 'Other', 'active', 'monthly', 100,
       CURRENT_DATE + 10, CURRENT_DATE, TRUE, NOW() + INTERVAL '10 days', 200, 'monthly')`,
    [userId],
  );
  await assertRejected(
    client,
    "paused trial",
    `INSERT INTO subscriptions
      (user_id, name, category, status, current_period_end, billing_anchor_date,
       is_trial, trial_ends_at, post_trial_price_minor, post_trial_cycle)
     VALUES ($1, 'Paused Trial', 'Other', 'paused', CURRENT_DATE + 10,
       CURRENT_DATE + 10, TRUE, NOW() + INTERVAL '10 days', 200, 'monthly')`,
    [userId],
  );
  await assertRejected(
    client,
    "canceled trial without canceled_at",
    `INSERT INTO subscriptions
      (user_id, name, category, status, current_period_end, billing_anchor_date,
       is_trial, trial_ends_at, post_trial_price_minor, post_trial_cycle)
     VALUES ($1, 'Invalid Canceled Trial', 'Other', 'canceled', CURRENT_DATE + 10,
       CURRENT_DATE + 10, TRUE, NOW() + INTERVAL '10 days', 200, 'monthly')`,
    [userId],
  );
  await assertRejected(
    client,
    "canceled without canceled_at",
    `INSERT INTO subscriptions
      (user_id, name, category, status, billing_cycle, price_minor,
       current_period_end, billing_anchor_date, is_trial)
     VALUES ($1, 'Invalid Cancellation', 'Other', 'canceled', 'monthly', 100,
       CURRENT_DATE + 10, CURRENT_DATE, FALSE)`,
    [userId],
  );
  await assertRejected(
    client,
    "duplicate reminder target cycle",
    `INSERT INTO reminders (subscription_id, reminder_type, target_cycle_date, scheduled_at)
     VALUES ($1, 'renewal_1d', CURRENT_DATE + 10, NOW())`,
    [subscriptionId],
  );
  await client.query("ROLLBACK");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
