import assert from "node:assert/strict";
import { test } from "node:test";
import { addCycles } from "../../lib/billing-dates.js";
import {
  estimateCumulativeSavingsMinor,
  type SavingsSubscription,
} from "./subscriptions.savings.js";

function createPaidSubscription(
  overrides: Partial<SavingsSubscription> = {},
): SavingsSubscription {
  return {
    is_trial: false,
    price_minor: "1599",
    billing_cycle: "monthly",
    billing_anchor_date: "2025-01-31",
    trial_ends_at: null,
    post_trial_price_minor: null,
    post_trial_cycle: null,
    canceled_at: new Date("2025-02-01T12:00:00.000Z"),
    ...overrides,
  };
}

test("monthly cycles clamp to month end from the original anchor day", () => {
  assert.equal(addCycles("2025-01-31", "monthly", 1), "2025-02-28");
  assert.equal(addCycles("2025-01-31", "monthly", 2), "2025-03-31");
  assert.equal(addCycles("2024-01-31", "monthly", 1), "2024-02-29");
  assert.equal(addCycles("2024-01-31", "monthly", 2), "2024-03-31");
});

test("yearly cycles preserve a leap-day anchor and clamp in non-leap years", () => {
  assert.equal(addCycles("2024-02-29", "yearly", 1), "2025-02-28");
  assert.equal(addCycles("2024-02-29", "yearly", 4), "2028-02-29");
});

test("yearly savings start only after the next renewal date passes", () => {
  const subscription = createPaidSubscription({
    billing_cycle: "yearly",
    billing_anchor_date: "2024-01-31",
    canceled_at: new Date("2024-02-01T12:00:00.000Z"),
  });
  assert.equal(
    estimateCumulativeSavingsMinor(
      subscription,
      "UTC",
      new Date("2025-01-30T23:59:59.000Z"),
    ),
    0,
  );
  assert.equal(
    estimateCumulativeSavingsMinor(
      subscription,
      "UTC",
      new Date("2025-01-31T00:00:00.000Z"),
    ),
    1599,
  );
});

test("cancellation-day charges are excluded and future anchors save nothing", () => {
  const canceledOnChargeDay = createPaidSubscription({
    billing_anchor_date: "2030-01-10",
    canceled_at: new Date("2030-01-10T12:00:00.000Z"),
  });
  assert.equal(
    estimateCumulativeSavingsMinor(
      canceledOnChargeDay,
      "UTC",
      new Date("2030-01-20T12:00:00.000Z"),
    ),
    0,
  );

  const futureAnchor = createPaidSubscription({
    billing_anchor_date: "2030-03-01",
    canceled_at: new Date("2030-01-01T12:00:00.000Z"),
  });
  assert.equal(
    estimateCumulativeSavingsMinor(
      futureAnchor,
      "UTC",
      new Date("2030-02-01T12:00:00.000Z"),
    ),
    0,
  );
});

test("trials use post-trial terms and the trial-end date in the user's timezone", () => {
  const trial = createPaidSubscription({
    is_trial: true,
    price_minor: "9999",
    billing_cycle: null,
    billing_anchor_date: "2030-02-01",
    trial_ends_at: new Date("2030-02-01T23:30:00.000Z"),
    post_trial_price_minor: "2500",
    post_trial_cycle: "monthly",
    canceled_at: new Date("2030-02-01T12:00:00.000Z"),
  });
  assert.equal(
    estimateCumulativeSavingsMinor(
      trial,
      "Asia/Tokyo",
      new Date("2030-02-03T01:00:00.000Z"),
    ),
    2500,
  );
});

test("cancellation instants use local dates in both ahead-of-UTC and behind-UTC zones", () => {
  const subscription = createPaidSubscription({
    billing_anchor_date: "2030-01-02",
    canceled_at: new Date("2030-01-01T23:30:00.000Z"),
  });
  const estimateAsOf = new Date("2030-01-02T23:30:00.000Z");
  assert.equal(
    estimateCumulativeSavingsMinor(subscription, "Asia/Tokyo", estimateAsOf),
    0,
  );
  assert.equal(
    estimateCumulativeSavingsMinor(subscription, "America/Los_Angeles", estimateAsOf),
    1599,
  );
});

test("canceling today yields zero and estimates outside the safe range are rejected", () => {
  const canceledToday = createPaidSubscription({
    billing_anchor_date: "2030-01-10",
    canceled_at: new Date("2030-01-10T01:00:00.000Z"),
  });
  assert.equal(
    estimateCumulativeSavingsMinor(
      canceledToday,
      "UTC",
      new Date("2030-01-10T23:00:00.000Z"),
    ),
    0,
  );

  const unsafeEstimate = createPaidSubscription({
    price_minor: String(Number.MAX_SAFE_INTEGER),
    billing_cycle: "yearly",
    billing_anchor_date: "2020-01-01",
    canceled_at: new Date("2019-12-31T12:00:00.000Z"),
  });
  assert.throws(
    () => estimateCumulativeSavingsMinor(
      unsafeEstimate,
      "UTC",
      new Date("2021-01-01T00:00:00.000Z"),
    ),
    RangeError,
  );
});
