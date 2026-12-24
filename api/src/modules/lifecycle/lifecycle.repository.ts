import type { PoolClient, QueryResultRow } from "pg";
import { pool, withTransaction } from "../../db/pool.js";

export interface UserTimezone {
  id: string;
  timezone: string;
}

export interface TrialRecord extends QueryResultRow {
  id: string;
  user_id: string;
  trial_ends_at: Date;
  post_trial_price_minor: string;
  post_trial_cycle: "monthly" | "yearly";
  current_period_end: string;
  value_rating: string | null;
}

export interface PaidRecord extends QueryResultRow {
  id: string;
  user_id: string;
  billing_cycle: "monthly" | "yearly";
  price_minor: string;
  current_period_end: string;
  billing_anchor_date: string;
}

export interface ReminderInsert {
  subscription_id: string;
  reminder_type: "trial_48h" | "trial_24h" | "renewal_7d" | "renewal_2d" | "renewal_1d";
  target_cycle_date: string;
  scheduled_at: Date;
}

export class LifecycleRepository {
  async findUsers(): Promise<UserTimezone[]> {
    const result = await pool.query<{ id: string; timezone: string } & QueryResultRow>(
      "SELECT id, timezone FROM users ORDER BY id",
    );
    return result.rows;
  }

  async findTrialsForConversion(
    client: PoolClient,
    now: Date,
  ): Promise<TrialRecord[]> {
    const result = await client.query<TrialRecord>(
      `SELECT id, user_id, trial_ends_at, post_trial_price_minor,
              post_trial_cycle, current_period_end, value_rating
       FROM subscriptions
       WHERE is_trial = TRUE
         AND status = 'active'
         AND trial_ends_at <= $1
       FOR UPDATE SKIP LOCKED`,
      [now],
    );
    return result.rows;
  }

  async findPaidSubscriptionsForRenewal(
    client: PoolClient,
    userId: string,
    todayLocal: string,
  ): Promise<PaidRecord[]> {
    const result = await client.query<PaidRecord>(
      `SELECT id, user_id, billing_cycle, price_minor,
              current_period_end::text AS current_period_end,
              billing_anchor_date::text AS billing_anchor_date
       FROM subscriptions
       WHERE is_trial = FALSE
         AND status = 'active'
         AND user_id = $2
         AND current_period_end < $1::date
       FOR UPDATE SKIP LOCKED`,
      [todayLocal, userId],
    );
    return result.rows;
  }

  async convertTrial(
    client: PoolClient,
    trial: TrialRecord,
    anchorDate: string,
  ): Promise<unknown> {
    const result = await client.query(
      `UPDATE subscriptions
       SET is_trial = FALSE,
           price_minor = $2,
           billing_cycle = $3,
           current_period_end = $4,
           billing_anchor_date = $4,
           trial_ends_at = NULL,
           post_trial_price_minor = NULL,
           post_trial_cycle = NULL
       WHERE id = $1
         AND is_trial = TRUE
         AND status = 'active'
       RETURNING id`,
      [
        trial.id,
        trial.post_trial_price_minor,
        trial.post_trial_cycle,
        anchorDate,
      ],
    );
    return result.rows[0];
  }

  async advanceRenewal(
    client: PoolClient,
    subscription: PaidRecord,
    nextPeriodEnd: string,
  ): Promise<unknown> {
    const result = await client.query(
      `UPDATE subscriptions
       SET current_period_end = $2
       WHERE id = $1
         AND is_trial = FALSE
         AND status = 'active'
         AND current_period_end < $2::date
       RETURNING id`,
      [subscription.id, nextPeriodEnd],
    );
    return result.rows[0];
  }

  async insertReminder(
    client: PoolClient,
    reminder: ReminderInsert,
  ): Promise<void> {
    await client.query(
      `INSERT INTO reminders (
        subscription_id, reminder_type, target_cycle_date,
        scheduled_at, status, delivered_at
       )
       VALUES ($1, $2, $3, $4, 'delivered', $4)
       ON CONFLICT (subscription_id, reminder_type, target_cycle_date)
       DO NOTHING`,
      [
        reminder.subscription_id,
        reminder.reminder_type,
        reminder.target_cycle_date,
        reminder.scheduled_at,
      ],
    );
  }

  async cancelPendingReminders(
    client: PoolClient,
    userId: string,
    subscriptionId: string,
  ): Promise<void> {
    await client.query(
      `UPDATE reminders
       SET status = 'canceled', canceled_at = NOW()
       WHERE subscription_id = $1 AND status = 'pending'
         AND EXISTS (
           SELECT 1
           FROM subscriptions
           WHERE subscriptions.id = reminders.subscription_id
             AND subscriptions.user_id = $2
         )`,
      [subscriptionId, userId],
    );
  }
}

export const lifecycleRepository = new LifecycleRepository();
