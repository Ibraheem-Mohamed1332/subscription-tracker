import assert from "node:assert/strict";
import { test } from "node:test";
import { SubscriptionUpdateRequestSchema } from "../../schemas/subscriptions.schema.js";
import type { SubscriptionRecord } from "./subscriptions.repository.js";
import {
  SubscriptionService,
  SubscriptionServiceError,
  type SubscriptionRepositoryPort,
} from "./subscriptions.service.js";

const userId = "10000000-0000-4000-8000-000000000001";
const otherUserId = "10000000-0000-4000-8000-000000000002";
const subscriptionId = "20000000-0000-4000-8000-000000000001";

function createRecord(): SubscriptionRecord {
  const now = new Date("2026-12-14T00:00:00.000Z");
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

function createRepository(record: SubscriptionRecord | null): {
  repository: SubscriptionRepositoryPort;
  getUpdateCalls: () => number;
} {
  let updateCalls = 0;
  const repository: SubscriptionRepositoryPort = {
    async findUserTimezone() {
      return "UTC";
    },
    async findUserCurrencyCode() {
      return "USD";
    },
    async findById(requestedUserId, requestedSubscriptionId) {
      if (
        !record ||
        record.user_id !== requestedUserId ||
        record.id !== requestedSubscriptionId
      ) {
        return null;
      }
      return record;
    },
    async listForUser() {
      return { data: [], pagination: { next_cursor: null, has_more: false } };
    },
    async listCanceledForUser() {
      return [];
    },
    async getSimulatorSnapshot(requestedUserId, requestedSubscriptionIds) {
      if (!record || record.user_id !== requestedUserId) {
        return null;
      }
      const pricingRecord = {
        billing_cycle: record.billing_cycle,
        price_minor: record.price_minor,
      };
      return {
        currency_code: "USD",
        requested_subscriptions: requestedSubscriptionIds.includes(record.id)
          ? [{
              id: record.id,
              status: record.status,
              is_trial: record.is_trial,
              ...pricingRecord,
            }]
          : [],
        active_paid_subscriptions: record.status === "active" && !record.is_trial
          ? [pricingRecord]
          : [],
      };
    },
    async create() {
      if (!record) {
        throw new Error("No mock subscription record is configured");
      }
      return record;
    },
    async update() {
      updateCalls += 1;
      return record;
    },
    async updateStatus() {
      return record;
    },
    async cancel() {
      return record;
    },
    async delete() {
      return false;
    },
  };
  return { repository, getUpdateCalls: () => updateCalls };
}

test("PATCH validates the merged paid subscription before repository persistence", async () => {
  const { repository, getUpdateCalls } = createRepository(createRecord());
  const service = new SubscriptionService(repository);
  const patch = SubscriptionUpdateRequestSchema.parse({ price_minor: null });

  await assert.rejects(
    service.update(userId, subscriptionId, patch),
    (error: unknown) =>
      error instanceof SubscriptionServiceError &&
      error.statusCode === 422 &&
      error.code === "VALIDATION_ERROR",
  );
  assert.equal(getUpdateCalls(), 0);
});

test("foreign subscription IDs return the same not-found error and are not updated", async () => {
  const { repository, getUpdateCalls } = createRepository(createRecord());
  const service = new SubscriptionService(repository);

  await assert.rejects(
    service.update(otherUserId, subscriptionId, SubscriptionUpdateRequestSchema.parse({
      name: "Changed name",
    })),
    (error: unknown) =>
      error instanceof SubscriptionServiceError &&
      error.statusCode === 404 &&
      error.code === "RESOURCE_NOT_FOUND",
  );
  assert.equal(getUpdateCalls(), 0);
});
