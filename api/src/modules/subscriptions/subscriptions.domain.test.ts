import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SubscriptionCreateRequestSchema,
  SubscriptionListQuerySchema,
  SubscriptionStatusUpdateRequestSchema,
  SubscriptionUpdateRequestSchema,
} from "../../schemas/subscriptions.schema.js";
import {
  assertSubscriptionInvariant,
  assertUpdatedSubscriptionInvariant,
  InvalidSubscriptionTransitionError,
  SubscriptionInvariantError,
  transitionSubscriptionStatus,
  type SubscriptionInvariantState,
} from "./subscriptions.domain.js";

const paidSubscription: SubscriptionInvariantState = {
  is_trial: false,
  status: "active",
  billing_cycle: "monthly",
  price_minor: 1299,
  current_period_end: "2026-12-31",
  billing_anchor_date: "2026-12-01",
  trial_ends_at: null,
  post_trial_price_minor: null,
  post_trial_cycle: null,
  canceled_at: null,
};

const trialSubscription: SubscriptionInvariantState = {
  is_trial: true,
  status: "active",
  billing_cycle: null,
  price_minor: null,
  current_period_end: "2026-12-31",
  billing_anchor_date: "2026-12-01",
  trial_ends_at: "2026-12-31T12:00:00Z",
  post_trial_price_minor: "1299",
  post_trial_cycle: "monthly",
  canceled_at: null,
};

test("create schema accepts paid and trial payloads without client-owned lifecycle fields", () => {
  const paid = SubscriptionCreateRequestSchema.parse({
    is_trial: false,
    name: "  Music  ",
    category: "Entertainment",
    current_period_end: "2026-12-31",
    billing_cycle: "monthly",
    price_minor: 1299,
  });
  assert.equal(paid.name, "Music");

  assert.equal(SubscriptionCreateRequestSchema.safeParse({
    is_trial: true,
    name: "Music trial",
    category: "Entertainment",
    trial_ends_at: "2026-12-31T12:00:00Z",
    post_trial_price_minor: 1299,
    post_trial_cycle: "monthly",
  }).success, true);
  assert.equal(SubscriptionCreateRequestSchema.safeParse({
    is_trial: true,
    name: "Music trial",
    category: "Entertainment",
    current_period_end: "2026-12-31",
    trial_ends_at: "2026-12-31T12:00:00Z",
    post_trial_price_minor: 1299,
    post_trial_cycle: "monthly",
  }).success, false);

  assert.equal(SubscriptionCreateRequestSchema.safeParse({
    is_trial: false,
    name: "Music",
    category: "Entertainment",
    current_period_end: "2026-12-31",
    billing_cycle: "monthly",
    price_minor: 1.5,
  }).success, false);
  assert.equal(SubscriptionCreateRequestSchema.safeParse({
    is_trial: false,
    name: "Music",
    category: "Entertainment",
    current_period_end: "2026-12-31",
    billing_anchor_date: "2026-12-01",
    billing_cycle: "monthly",
    price_minor: 1299,
  }).success, false);
  assert.equal(SubscriptionCreateRequestSchema.safeParse({
    is_trial: true,
    name: "Music trial",
    category: "Entertainment",
    billing_cycle: "monthly",
    price_minor: 1299,
    trial_ends_at: "2026-12-31T12:00:00Z",
    post_trial_price_minor: 1299,
    post_trial_cycle: "monthly",
  }).success, false);
});

test("list, update, and lifecycle schemas validate filters and payload boundaries", () => {
  assert.deepEqual(SubscriptionListQuerySchema.parse({ is_trial: "false" }), {
    is_trial: false,
    limit: 20,
  });
  assert.deepEqual(SubscriptionListQuerySchema.parse({
    status: "canceled",
    is_trial: "true",
    limit: "50",
    cursor: "opaque-cursor",
  }), {
    status: "canceled",
    is_trial: true,
    limit: 50,
    cursor: "opaque-cursor",
  });
  assert.equal(SubscriptionListQuerySchema.safeParse({ limit: "51" }).success, false);
  assert.equal(SubscriptionListQuerySchema.safeParse({ is_trial: "sometimes" }).success, false);

  assert.equal(SubscriptionUpdateRequestSchema.safeParse({}).success, false);
  assert.equal(SubscriptionUpdateRequestSchema.safeParse({ status: "paused" }).success, false);
  assert.deepEqual(SubscriptionStatusUpdateRequestSchema.parse({ status: "paused" }), {
    status: "paused",
  });
  assert.equal(SubscriptionStatusUpdateRequestSchema.safeParse({ status: "canceled" }).success, false);
});

test("paid and trial invariants match the database pricing and state shapes", () => {
  assert.doesNotThrow(() => assertSubscriptionInvariant(paidSubscription));
  assert.doesNotThrow(() => assertSubscriptionInvariant(trialSubscription));

  assert.throws(
    () => assertSubscriptionInvariant({ ...paidSubscription, trial_ends_at: "2026-12-31T12:00:00Z" }),
    SubscriptionInvariantError,
  );
  assert.throws(
    () => assertSubscriptionInvariant({ ...trialSubscription, status: "paused" }),
    SubscriptionInvariantError,
  );
  assert.doesNotThrow(() => assertSubscriptionInvariant({
    ...trialSubscription,
    status: "canceled",
    canceled_at: "2026-12-31T12:00:00Z",
  }));
  assert.throws(
    () => assertSubscriptionInvariant({ ...trialSubscription, status: "canceled" }),
    SubscriptionInvariantError,
  );
  assert.throws(
    () => assertSubscriptionInvariant({ ...paidSubscription, price_minor: "9007199254740992" }),
    SubscriptionInvariantError,
  );
  assert.throws(
    () => assertSubscriptionInvariant({
      ...paidSubscription,
      current_period_end: "2026-11-30",
    }),
    SubscriptionInvariantError,
  );

  assert.throws(
    () => assertUpdatedSubscriptionInvariant(paidSubscription, {
      price_minor: null,
    }),
    SubscriptionInvariantError,
  );
});

test("status transitions allow trial cancellation but never pause or resume trials", () => {
  assert.equal(transitionSubscriptionStatus("active", "paused"), "paused");
  assert.equal(transitionSubscriptionStatus("paused", "active"), "active");
  assert.equal(transitionSubscriptionStatus("paused", "canceled"), "canceled");
  assert.equal(transitionSubscriptionStatus("canceled", "canceled"), "canceled");
  assert.equal(transitionSubscriptionStatus("active", "active", true), "active");
  assert.equal(transitionSubscriptionStatus("active", "canceled", true), "canceled");
  assert.equal(transitionSubscriptionStatus("canceled", "canceled", true), "canceled");
  assert.throws(
    () => transitionSubscriptionStatus("canceled", "active"),
    InvalidSubscriptionTransitionError,
  );
  assert.throws(
    () => transitionSubscriptionStatus("active", "paused", true),
    InvalidSubscriptionTransitionError,
  );
  assert.throws(
    () => transitionSubscriptionStatus("paused", "active", true),
    InvalidSubscriptionTransitionError,
  );
});
