import type { PoolClient, QueryResultRow } from "pg";
import { pool, withTransaction } from "../../db/pool.js";
import {
  assertSubscriptionInvariant,
  assertUpdatedSubscriptionInvariant,
  transitionSubscriptionStatus,
  type SubscriptionCreateInput,
  type SubscriptionStatus,
  type SubscriptionUpdateInput,
} from "./subscriptions.domain.js";
import type {
  SubscriptionListQuerySchema,
  SubscriptionStatusUpdateRequestSchema,
} from "../../schemas/subscriptions.schema.js";
import type { z } from "zod";

type SubscriptionListFilters = z.infer<typeof SubscriptionListQuerySchema>;
type SubscriptionStatusUpdate = z.infer<typeof SubscriptionStatusUpdateRequestSchema>;

export type SubscriptionCreatePersistenceInput = SubscriptionCreateInput & {
  current_period_end: string;
  billing_anchor_date: string;
};

export type SubscriptionUpdatePersistenceInput = SubscriptionUpdateInput & {
  billing_anchor_date?: string;
};

export interface SubscriptionRecord extends QueryResultRow {
  id: string;
  user_id: string;
  preset_id: string | null;
  name: string;
  category: string;
  notes: string | null;
  cancel_url_override: string | null;
  status: SubscriptionStatus;
  billing_cycle: "monthly" | "yearly" | null;
  price_minor: string | null;
  current_period_end: string;
  billing_anchor_date: string;
  is_trial: boolean;
  trial_ends_at: Date | null;
  post_trial_price_minor: string | null;
  post_trial_cycle: "monthly" | "yearly" | null;
  value_rating: "essential" | "occasional" | "unused" | null;
  canceled_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface SubscriptionPage {
  data: SubscriptionRecord[];
  pagination: {
    next_cursor: string | null;
    has_more: boolean;
  };
}

export interface SubscriptionSimulatorRecord {
  id: string;
  status: SubscriptionStatus;
  is_trial: boolean;
  billing_cycle: "monthly" | "yearly" | null;
  price_minor: string | null;
}

export interface SubscriptionSimulatorSnapshot {
  currency_code: string;
  requested_subscriptions: SubscriptionSimulatorRecord[];
  active_paid_subscriptions: Array<
    Pick<SubscriptionSimulatorRecord, "billing_cycle" | "price_minor">
  >;
}

interface SubscriptionSimulatorQueryRow extends QueryResultRow {
  currency_code: string;
  requested_subscriptions: SubscriptionSimulatorRecord[];
  active_paid_subscriptions: Array<
    Pick<SubscriptionSimulatorRecord, "billing_cycle" | "price_minor">
  >;
}

const subscriptionColumns = `id, user_id, preset_id, name, category, notes,
  cancel_url_override, status, billing_cycle, price_minor,
  current_period_end::text AS current_period_end,
  billing_anchor_date::text AS billing_anchor_date,
  is_trial, trial_ends_at, post_trial_price_minor,
  post_trial_cycle, value_rating, canceled_at, created_at, updated_at`;

const editableColumns = [
  "preset_id",
  "name",
  "category",
  "notes",
  "cancel_url_override",
  "current_period_end",
  "billing_anchor_date",
  "billing_cycle",
  "price_minor",
  "trial_ends_at",
  "post_trial_price_minor",
  "post_trial_cycle",
  "value_rating",
] as const;

export class InvalidSubscriptionCursorError extends Error {
  constructor() {
    super("Subscription cursor is invalid");
    this.name = "InvalidSubscriptionCursorError";
  }
}

export class SubscriptionRepository {
  async findUserTimezone(userId: string): Promise<string | null> {
    const result = await pool.query<{ timezone: string } & QueryResultRow>(
      "SELECT timezone FROM users WHERE id = $1",
      [userId],
    );
    return result.rows[0]?.timezone ?? null;
  }

  async findUserCurrencyCode(userId: string): Promise<string | null> {
    const result = await pool.query<{ currency_code: string } & QueryResultRow>(
      "SELECT currency_code FROM users WHERE id = $1",
      [userId],
    );
    return result.rows[0]?.currency_code ?? null;
  }

  async findById(userId: string, subscriptionId: string): Promise<SubscriptionRecord | null> {
    const result = await pool.query<SubscriptionRecord>(
      `SELECT ${subscriptionColumns}
       FROM subscriptions
       WHERE user_id = $1 AND id = $2`,
      [userId, subscriptionId],
    );
    return result.rows[0] ?? null;
  }

  async listForUser(userId: string, filters: SubscriptionListFilters): Promise<SubscriptionPage> {
    const values: unknown[] = [userId];
    const conditions = ["user_id = $1"];

    if (filters.status === undefined) {
      conditions.push("status <> 'canceled'");
    } else {
      values.push(filters.status);
      conditions.push(`status = $${values.length}`);
    }
    if (filters.category !== undefined) {
      values.push(filters.category);
      conditions.push(`category = $${values.length}`);
    }
    if (filters.is_trial !== undefined) {
      values.push(filters.is_trial);
      conditions.push(`is_trial = $${values.length}`);
    }
    if (filters.value_rating !== undefined) {
      values.push(filters.value_rating);
      conditions.push(`value_rating = $${values.length}`);
    }

    if (filters.cursor !== undefined) {
      const cursor = decodeCursor(filters.cursor);
      values.push(cursor.created_at, cursor.id);
      conditions.push(`(created_at, id) < ($${values.length - 1}::timestamptz, $${values.length}::uuid)`);
    }

    values.push(filters.limit + 1);
    const result = await pool.query<SubscriptionRecord>(
      `SELECT ${subscriptionColumns}
       FROM subscriptions
       WHERE ${conditions.join(" AND ")}
       ORDER BY created_at DESC, id DESC
       LIMIT $${values.length}`,
      values,
    );
    const hasMore = result.rows.length > filters.limit;
    const data = hasMore ? result.rows.slice(0, filters.limit) : result.rows;
    const lastRow = data.at(-1);
    return {
      data,
      pagination: {
        next_cursor: hasMore && lastRow ? encodeCursor(lastRow) : null,
        has_more: hasMore,
      },
    };
  }

  async listCanceledForUser(userId: string): Promise<SubscriptionRecord[]> {
    const result = await pool.query<SubscriptionRecord>(
      `SELECT ${subscriptionColumns}
       FROM subscriptions
       WHERE user_id = $1 AND status = 'canceled'
       ORDER BY canceled_at DESC, id DESC`,
      [userId],
    );
    return result.rows;
  }

  async getSimulatorSnapshot(
    userId: string,
    subscriptionIds: string[],
  ): Promise<SubscriptionSimulatorSnapshot | null> {
    const result = await pool.query<SubscriptionSimulatorQueryRow>(
      `WITH user_info AS (
         SELECT currency_code
         FROM users
         WHERE id = $1
       ),
       requested_subscriptions AS (
         SELECT id, status, is_trial, billing_cycle, price_minor::text AS price_minor
         FROM subscriptions
         WHERE user_id = $1 AND id = ANY($2::uuid[])
       ),
       active_paid_subscriptions AS (
         SELECT billing_cycle, price_minor::text AS price_minor
         FROM subscriptions
         WHERE user_id = $1 AND status = 'active' AND is_trial = FALSE
       )
       SELECT
         user_info.currency_code,
         COALESCE(
           (SELECT json_agg(requested_subscriptions) FROM requested_subscriptions),
           '[]'::json
         ) AS requested_subscriptions,
         COALESCE(
           (SELECT json_agg(active_paid_subscriptions) FROM active_paid_subscriptions),
           '[]'::json
         ) AS active_paid_subscriptions
       FROM user_info`,
      [userId, subscriptionIds],
    );
    return result.rows[0] ?? null;
  }

  async create(
    userId: string,
    input: SubscriptionCreatePersistenceInput,
  ): Promise<SubscriptionRecord> {
    const isTrial = input.is_trial;
    const billingCycle = isTrial ? null : input.billing_cycle;
    const priceMinor = isTrial ? null : input.price_minor;
    const trialEndsAt = isTrial ? input.trial_ends_at : null;
    const postTrialPriceMinor = isTrial ? input.post_trial_price_minor : null;
    const postTrialCycle = isTrial ? input.post_trial_cycle : null;
    const valueRating = input.value_rating ?? null;
    const recordState = {
      is_trial: isTrial,
      status: "active" as const,
      billing_cycle: billingCycle,
      price_minor: priceMinor,
      current_period_end: input.current_period_end,
      billing_anchor_date: input.billing_anchor_date,
      trial_ends_at: trialEndsAt,
      post_trial_price_minor: postTrialPriceMinor,
      post_trial_cycle: postTrialCycle,
      canceled_at: null,
    };
    assertSubscriptionInvariant(recordState);

    const result = await pool.query<SubscriptionRecord>(
      `INSERT INTO subscriptions (
         user_id, preset_id, name, category, notes, cancel_url_override, status,
         billing_cycle, price_minor, current_period_end, billing_anchor_date,
         is_trial, trial_ends_at, post_trial_price_minor, post_trial_cycle,
         value_rating
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'active', $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING ${subscriptionColumns}`,
      [
        userId,
        input.preset_id ?? null,
        input.name,
        input.category,
        input.notes ?? null,
        input.cancel_url_override ?? null,
        billingCycle,
        priceMinor,
        input.current_period_end,
        input.billing_anchor_date,
        isTrial,
        trialEndsAt,
        postTrialPriceMinor,
        postTrialCycle,
        valueRating,
      ],
    );
    const created = result.rows[0];
    if (!created) {
      throw new Error("Subscription insert returned no row");
    }
    return created;
  }

  async update(
    userId: string,
    subscriptionId: string,
    input: SubscriptionUpdatePersistenceInput,
  ): Promise<SubscriptionRecord | null> {
    return withTransaction(async (client) => {
      const currentResult = await client.query<SubscriptionRecord>(
        `SELECT ${subscriptionColumns}
         FROM subscriptions
         WHERE user_id = $1 AND id = $2
         FOR UPDATE`,
        [userId, subscriptionId],
      );
      const current = currentResult.rows[0];
      if (!current) {
        return null;
      }

      assertUpdatedSubscriptionInvariant(current, input);

      // Bug fix: when current_period_end changes on a paid subscription,
      // reset billing_anchor_date to the same date.
      let persistenceInput: SubscriptionUpdatePersistenceInput = { ...input };
      if (
        !current.is_trial &&
        Object.hasOwn(input, "current_period_end") &&
        input.current_period_end !== current.current_period_end
      ) {
        persistenceInput.billing_anchor_date = input.current_period_end;
      }

      // Detect changes to price, cycle, or date that require canceling
      // pending reminders for this subscription.
      const reminderRelevantFields = [
        "price_minor",
        "billing_cycle",
        "current_period_end",
      ] as const;
      const shouldCancelReminders = reminderRelevantFields.some((field) =>
        Object.hasOwn(input, field) && input[field] !== current[field],
      );

      const values: unknown[] = [userId, subscriptionId];
      const assignments: string[] = [];
      for (const column of editableColumns) {
        if (Object.hasOwn(persistenceInput, column)) {
          values.push(persistenceInput[column]);
          assignments.push(`${column} = $${values.length}`);
        }
      }
      if (assignments.length === 0) {
        return current;
      }

      const result = await client.query<SubscriptionRecord>(
        `UPDATE subscriptions
         SET ${assignments.join(", ")}
         WHERE user_id = $1 AND id = $2
         RETURNING ${subscriptionColumns}`,
        values,
      );

      if (shouldCancelReminders) {
        await this.cancelPendingReminders(client, userId, subscriptionId);
      }

      return result.rows[0] ?? null;
    });
  }

  async updateStatus(
    userId: string,
    subscriptionId: string,
    input: SubscriptionStatusUpdate,
  ): Promise<SubscriptionRecord | null> {
    return withTransaction(async (client) => {
      const current = await this.findForUpdate(client, userId, subscriptionId);
      if (!current) {
        return null;
      }

      const nextStatus = transitionSubscriptionStatus(current.status, input.status, current.is_trial);
      if (nextStatus === current.status) {
        return current;
      }

      const result = await client.query<SubscriptionRecord>(
        `UPDATE subscriptions
         SET status = $3, canceled_at = NULL
         WHERE user_id = $1 AND id = $2
         RETURNING ${subscriptionColumns}`,
        [userId, subscriptionId, nextStatus],
      );
      if (nextStatus === "paused") {
        await this.cancelPendingReminders(client, userId, subscriptionId);
      }
      return result.rows[0] ?? null;
    });
  }

  async cancel(userId: string, subscriptionId: string): Promise<SubscriptionRecord | null> {
    return withTransaction(async (client) => {
      const current = await this.findForUpdate(client, userId, subscriptionId);
      if (!current || current.status === "canceled") {
        return current ?? null;
      }

      const nextStatus = transitionSubscriptionStatus(current.status, "canceled", current.is_trial);
      const result = await client.query<SubscriptionRecord>(
        `UPDATE subscriptions
         SET status = $3, canceled_at = NOW()
         WHERE user_id = $1 AND id = $2
         RETURNING ${subscriptionColumns}`,
        [userId, subscriptionId, nextStatus],
      );
      await this.cancelPendingReminders(client, userId, subscriptionId);
      return result.rows[0] ?? null;
    });
  }

  async delete(userId: string, subscriptionId: string): Promise<boolean> {
    const result = await pool.query(
      "DELETE FROM subscriptions WHERE user_id = $1 AND id = $2",
      [userId, subscriptionId],
    );
    return result.rowCount === 1;
  }

  private async findForUpdate(
    client: PoolClient,
    userId: string,
    subscriptionId: string,
  ): Promise<SubscriptionRecord | null> {
    const result = await client.query<SubscriptionRecord>(
      `SELECT ${subscriptionColumns}
       FROM subscriptions
       WHERE user_id = $1 AND id = $2
       FOR UPDATE`,
      [userId, subscriptionId],
    );
    return result.rows[0] ?? null;
  }

  private async cancelPendingReminders(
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

function encodeCursor(record: SubscriptionRecord): string {
  return Buffer.from(JSON.stringify({
    created_at: record.created_at.toISOString(),
    id: record.id,
  })).toString("base64url");
}

function decodeCursor(cursor: string): { created_at: string; id: string } {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (
      typeof value === "object" &&
      value !== null &&
      "created_at" in value &&
      "id" in value &&
      typeof value.created_at === "string" &&
      !Number.isNaN(Date.parse(value.created_at)) &&
      typeof value.id === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.id)
    ) {
      return { created_at: value.created_at, id: value.id };
    }
  } catch {
    throw new InvalidSubscriptionCursorError();
  }
  throw new InvalidSubscriptionCursorError();
}

export const subscriptionRepository = new SubscriptionRepository();
