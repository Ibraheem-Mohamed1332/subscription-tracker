import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ReminderActionRequestSchema,
  ReminderListQuerySchema,
} from "../../schemas/reminder.schema.js";
import type { SubscriptionRecord } from "../subscriptions/subscriptions.repository.js";
import {
  ReminderStateConflictError,
  type ReminderActionResult,
  type ReminderPage,
  type ReminderRecord,
} from "./reminders.repository.js";
import {
  ReminderService,
  ReminderServiceError,
  type ReminderRepositoryPort,
} from "./reminders.service.js";

const userId = "10000000-0000-4000-8000-000000000001";
const reminderId = "30000000-0000-4000-8000-000000000001";
const subscriptionId = "20000000-0000-4000-8000-000000000001";
const now = new Date("2026-12-14T00:00:00.000Z");

function createReminder(): ReminderRecord {
  return {
    id: reminderId,
    subscription_id: subscriptionId,
    reminder_type: "renewal_1d",
    target_cycle_date: "2026-12-15",
    scheduled_at: now,
    status: "delivered",
    delivered_at: now,
    read_at: null,
    canceled_at: null,
  };
}

function createSubscription(): SubscriptionRecord {
  return {
    id: subscriptionId,
    user_id: userId,
    preset_id: null,
    name: "Music",
    category: "Entertainment",
    notes: null,
    cancel_url_override: null,
    status: "active",
    billing_cycle: "monthly",
    price_minor: "1299",
    current_period_end: "2026-12-31",
    billing_anchor_date: "2026-12-01",
    is_trial: false,
    trial_ends_at: null,
    post_trial_price_minor: null,
    post_trial_cycle: null,
    value_rating: null,
    canceled_at: null,
    created_at: now,
    updated_at: now,
  };
}

function createRepository(
  readResult: ReminderRecord | null,
  actionResult: ReminderActionResult | null = null,
): ReminderRepositoryPort {
  return {
    async listForUser(): Promise<ReminderPage> {
      return {
        data: [createReminder()],
        pagination: { next_cursor: null, has_more: false },
      };
    },
    async markRead() {
      return readResult;
    },
    async performAction() {
      return actionResult;
    },
  };
}

test("reminder query and action schemas validate contract payloads", () => {
  assert.deepEqual(ReminderListQuerySchema.parse({ unread_only: "true", limit: "10" }), {
    unread_only: true,
    limit: 10,
  });
  assert.equal(ReminderListQuerySchema.safeParse({ unread_only: "yes" }).success, false);
  assert.equal(ReminderActionRequestSchema.safeParse({ action: "cancel" }).success, true);
  assert.equal(ReminderActionRequestSchema.safeParse({ action: "delete" }).success, false);
});

test("reminder service returns a 404 for missing owned reminders", async () => {
  const service = new ReminderService(createRepository(null));
  await assert.rejects(
    service.markRead(userId, reminderId),
    (error: unknown) =>
      error instanceof ReminderServiceError &&
      error.statusCode === 404 &&
      error.code === "RESOURCE_NOT_FOUND",
  );
});

test("reminder service maps invalid state transitions to 409", async () => {
  const repository: ReminderRepositoryPort = {
    async listForUser() {
      return { data: [], pagination: { next_cursor: null, has_more: false } };
    },
    async markRead() {
      throw new ReminderStateConflictError("Canceled reminders cannot be marked as read");
    },
    async performAction() {
      throw new ReminderStateConflictError("Canceled reminders cannot be marked as read");
    },
  };
  await assert.rejects(
    new ReminderService(repository).markRead(userId, reminderId),
    (error: unknown) =>
      error instanceof ReminderServiceError &&
      error.statusCode === 409 &&
      error.code === "STATE_CONFLICT",
  );
});

test("keep action returns the linked subscription without changing its state", async () => {
  const actionResult: ReminderActionResult = {
    reminder: { ...createReminder(), read_at: now },
    subscription: createSubscription(),
  };
  const service = new ReminderService(createRepository(null, actionResult));
  const result = await service.action(userId, reminderId, { action: "keep" });

  assert.equal(result.reminder.read_at, now.toISOString());
  assert.equal(result.subscription.status, "active");
});
