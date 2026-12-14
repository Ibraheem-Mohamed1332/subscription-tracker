import type { QueryResultRow } from "pg";
import { pool } from "../../db/pool.js";
import type { SubscriptionRecord } from "../subscriptions/subscriptions.repository.js";
import type { DashboardSnapshot } from "./dashboard.domain.js";

interface UserSettingsRecord extends QueryResultRow {
  currency_code: string;
  timezone: string;
}

export class DashboardRepository {
  async findForUser(userId: string): Promise<DashboardSnapshot | null> {
    const userResult = await pool.query<UserSettingsRecord>(
      "SELECT currency_code, timezone FROM users WHERE id = $1",
      [userId],
    );
    const user = userResult.rows[0];
    if (!user) {
      return null;
    }

    const subscriptions = await pool.query<SubscriptionRecord>(
      `SELECT id, user_id, preset_id, name, category, notes,
        cancel_url_override, status, billing_cycle, price_minor,
        current_period_end::text AS current_period_end,
        billing_anchor_date::text AS billing_anchor_date,
        is_trial, trial_ends_at, post_trial_price_minor,
         post_trial_cycle, value_rating, canceled_at, created_at, updated_at
       FROM subscriptions
       WHERE user_id = $1
       ORDER BY created_at ASC, id ASC`,
      [userId],
    );
    return {
      currency_code: user.currency_code,
      timezone: user.timezone,
      subscriptions: subscriptions.rows,
    };
  }
}

export const dashboardRepository = new DashboardRepository();
