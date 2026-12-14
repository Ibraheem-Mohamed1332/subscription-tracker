import type { PoolClient, QueryResultRow } from "pg";
import type { z } from "zod";
import { pool, withTransaction } from "../../db/pool.js";
import {
  ReminderActionRequestSchema,
  ReminderListQuerySchema,
} from "../../schemas/reminder.schema.js";
import {
  InvalidSubscriptionTransitionError,
  transitionSubscriptionStatus,
} from "../subscriptions/subscriptions.domain.js";
import type { SubscriptionRecord } from "../subscriptions/subscriptions.repository.js";

export type ReminderListFilters = z.infer<typeof ReminderListQuerySchema>;
export type ReminderAction = z.infer<typeof ReminderActionRequestSchema>["action"];

export interface ReminderRecord extends QueryResultRow {
  id: string;
  subscription_id: string;
  cursor_scheduled_at?: string;
  reminder_type: "trial_48h" | "trial_24h" | "renewal_7d" | "renewal_2d" | "renewal_1d";
  target_cycle_date: string;
  scheduled_at: Date;
  status: "pending" | "delivered" | "canceled";
  delivered_at: Date | null;
  read_at: Date | null;
  canceled_at: Date | null;
}

export interface ReminderPage {
  data: ReminderRecord[];
  pagination: {
    next_cursor: string | null;
    has_more: boolean;
  };
}

export interface ReminderActionResult {
  reminder: ReminderRecord;
  subscription: SubscriptionRecord;
}

export class ReminderStateConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReminderStateConflictError";
  }
}

export class InvalidReminderCursorError extends Error {
  constructor() {
    super("Reminder cursor is invalid");
    this.name = "InvalidReminderCursorError";
  }
}

const reminderColumns = `r.id, r.subscription_id, r.reminder_type,
  r.target_cycle_date, r.scheduled_at, r.status, r.delivered_at,
  r.read_at, r.canceled_at`;

const subscriptionColumns = `id, user_id, preset_id, name, category, notes,
  cancel_url_override, status, billing_cycle, price_minor, current_period_end,
  billing_anchor_date, is_trial, trial_ends_at, post_trial_price_minor,
  post_trial_cycle, value_rating, canceled_at, created_at, updated_at`;

export class ReminderRepository {
  async listForUser(userId: string, filters: ReminderListFilters): Promise<ReminderPage> {
    const values: unknown[] = [userId];
    const conditions = [
      "s.user_id = $1",
      "r.status <> 'canceled'",
      "(r.status = 'delivered' OR r.scheduled_at <= NOW())",
    ];
    if (filters.unread_only) {
      conditions.push("r.read_at IS NULL");
    }

    if (filters.cursor !== undefined) {
      const cursor = decodeCursor(filters.cursor);
      values.push(cursor.scheduled_at, cursor.id);
      conditions.push(
        `(r.scheduled_at, r.id) > ($${values.length - 1}::timestamptz, $${values.length}::uuid)`,
      );
    }

    values.push(filters.limit + 1);
    const result = await pool.query<ReminderRecord>(
      `SELECT ${reminderColumns},
         to_char(r.scheduled_at AT TIME ZONE 'UTC',
           'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_scheduled_at
       FROM reminders r
       JOIN subscriptions s ON s.id = r.subscription_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY r.scheduled_at ASC, r.id ASC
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

  async markRead(userId: string, reminderId: string): Promise<ReminderRecord | null> {
    return withTransaction(async (client) => {
      const reminder = await this.findOwnedReminderForUpdate(client, userId, reminderId);
      if (!reminder) {
        return null;
      }
      return this.markReadLocked(client, userId, reminder);
    });
  }

  async performAction(
    userId: string,
    reminderId: string,
    action: ReminderAction,
  ): Promise<ReminderActionResult | null> {
    return withTransaction(async (client) => {
      const reminder = await this.findOwnedReminderForUpdate(client, userId, reminderId);
      if (!reminder) {
        return null;
      }
      const subscription = await this.findSubscriptionForUpdate(
        client,
        userId,
        reminder.subscription_id,
      );
      if (!subscription) {
        return null;
      }

      const readReminder = await this.markReadLocked(client, userId, reminder);
      let updatedSubscription = subscription;
      if (action === "cancel") {
        if (subscription.status !== "canceled") {
          const nextStatus = transitionSubscriptionStatus(
            subscription.status,
            "canceled",
            subscription.is_trial,
          );
          const result = await client.query<SubscriptionRecord>(
            `UPDATE subscriptions
             SET status = $3, canceled_at = NOW()
             WHERE user_id = $1 AND id = $2
             RETURNING ${subscriptionColumns}`,
            [userId, subscription.id, nextStatus],
          );
          const canceledSubscription = result.rows[0];
          if (!canceledSubscription) {
            return null;
          }
          updatedSubscription = canceledSubscription;
        }
        await this.cancelPendingReminders(client, userId, subscription.id, reminder.id);
      }

      return { reminder: readReminder, subscription: updatedSubscription };
    });
  }

  private async findOwnedReminderForUpdate(
    client: PoolClient,
    userId: string,
    reminderId: string,
  ): Promise<ReminderRecord | null> {
    const result = await client.query<ReminderRecord>(
      `SELECT ${reminderColumns}
       FROM reminders r
       JOIN subscriptions s ON s.id = r.subscription_id
       WHERE s.user_id = $1 AND r.id = $2
       FOR UPDATE OF r, s`,
      [userId, reminderId],
    );
    return result.rows[0] ?? null;
  }

  private async findSubscriptionForUpdate(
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

  private async markReadLocked(
    client: PoolClient,
    userId: string,
    reminder: ReminderRecord,
  ): Promise<ReminderRecord> {
    if (reminder.status === "canceled") {
      throw new ReminderStateConflictError("Canceled reminders cannot be marked as read");
    }
    if (reminder.read_at !== null) {
      return reminder;
    }
    if (
      reminder.scheduled_at.getTime() > Date.now() ||
      (reminder.delivered_at !== null && reminder.delivered_at.getTime() > Date.now())
    ) {
      throw new ReminderStateConflictError("Reminder is not available to be marked as read yet");
    }

    const result = await client.query<ReminderRecord>(
      `UPDATE reminders
       SET status = 'delivered',
           delivered_at = COALESCE(delivered_at, NOW()),
           read_at = NOW()
       WHERE id = $1
         AND status <> 'canceled'
         AND EXISTS (
           SELECT 1
           FROM subscriptions
           WHERE subscriptions.id = reminders.subscription_id
             AND subscriptions.user_id = $2
         )
       RETURNING id, subscription_id, reminder_type, target_cycle_date,
         scheduled_at, status, delivered_at, read_at, canceled_at`,
      [reminder.id, userId],
    );
    const updated = result.rows[0];
    if (!updated) {
      throw new Error("Owned reminder disappeared during read update");
    }
    return updated;
  }

  private async cancelPendingReminders(
    client: PoolClient,
    userId: string,
    subscriptionId: string,
    exceptReminderId: string,
  ): Promise<void> {
    await client.query(
      `UPDATE reminders
       SET status = 'canceled', canceled_at = NOW()
       WHERE subscription_id = $1
         AND id <> $2
         AND status = 'pending'
         AND EXISTS (
           SELECT 1
           FROM subscriptions
           WHERE subscriptions.id = reminders.subscription_id
             AND subscriptions.user_id = $3
         )`,
      [subscriptionId, exceptReminderId, userId],
    );
  }
}

function encodeCursor(record: ReminderRecord): string {
  return Buffer.from(JSON.stringify({
    scheduled_at: record.cursor_scheduled_at ?? record.scheduled_at.toISOString(),
    id: record.id,
  })).toString("base64url");
}

function decodeCursor(cursor: string): { scheduled_at: string; id: string } {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (
      typeof value === "object" &&
      value !== null &&
      "scheduled_at" in value &&
      "id" in value &&
      typeof value.scheduled_at === "string" &&
      !Number.isNaN(Date.parse(value.scheduled_at)) &&
      typeof value.id === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.id)
    ) {
      return { scheduled_at: value.scheduled_at, id: value.id };
    }
  } catch {
    throw new InvalidReminderCursorError();
  }
  throw new InvalidReminderCursorError();
}

export const reminderRepository = new ReminderRepository();
