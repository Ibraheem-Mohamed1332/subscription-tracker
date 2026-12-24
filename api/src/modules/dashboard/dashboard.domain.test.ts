import assert from "node:assert/strict";
import { test } from "node:test";
import { DashboardResponseSchema } from "../../schemas/dashboard.schema.js";
import type { SubscriptionRecord } from "../subscriptions/subscriptions.repository.js";
import { aggregateDashboard } from "./dashboard.domain.js";
import {
  DashboardService,
  DashboardServiceError,
  type DashboardRepositoryPort,
} from "./dashboard.service.js";

const userId = "10000000-0000-4000-8000-000000000001";
const now = new Date("2026-12-14T12:00:00.000Z");

function createSubscription(
  overrides: Partial<SubscriptionRecord> = {},
): SubscriptionRecord {
  return {
    id: "20000000-0000-4000-8000-000000000001",
    user_id: userId,
    preset_id: null,
    name: "Monthly plan",
    category: "Entertainment",
    notes: null,
    cancel_url_override: null,
    status: "active",
    billing_cycle: "monthly",
    price_minor: "499",
    current_period_end: "2026-12-18",
    billing_anchor_date: "2026-12-01",
    is_trial: false,
    trial_ends_at: null,
    post_trial_price_minor: null,
    post_trial_cycle: null,
    value_rating: "occasional",
    canceled_at: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

function createSnapshot(subscriptions: SubscriptionRecord[], timezone = "UTC") {
  return { currency_code: "USD", timezone, subscriptions };
}

test("dashboard normalizes integer minor amounts and separates active spend from trial potential", () => {
  const yearly = createSubscription({
    id: "20000000-0000-4000-8000-000000000002",
    name: "Yearly plan",
    category: "Productivity",
    billing_cycle: "yearly",
    price_minor: "12006",
    current_period_end: "2026-12-30",
    value_rating: "essential",
  });
  const trial = createSubscription({
    id: "20000000-0000-4000-8000-000000000003",
    name: "Trial plan",
    category: "Education",
    is_trial: true,
    billing_cycle: null,
    price_minor: null,
    trial_ends_at: new Date("2026-12-20T12:00:00.000Z"),
    post_trial_price_minor: "12000",
    post_trial_cycle: "yearly",
    value_rating: "essential",
  });
  const paused = createSubscription({
    id: "20000000-0000-4000-8000-000000000004",
    status: "paused",
    price_minor: "9000",
    value_rating: "unused",
  });
  const canceled = createSubscription({
    id: "20000000-0000-4000-8000-000000000005",
    status: "canceled",
    price_minor: "8000",
    canceled_at: now,
    value_rating: "unused",
  });

  const result = aggregateDashboard(
    createSnapshot([createSubscription(), yearly, trial, paused, canceled]),
    now,
  );

  assert.equal(result.currency_code, "USD");
  assert.deepEqual(result.summary, {
    monthly_spend_minor: 1500,
    annualized_spend_minor: 18000,
    potential_monthly_spend_minor: 2500,
    potential_annualized_spend_minor: 30000,
    active_count: 2,
    trial_count: 1,
  });
  assert.deepEqual(result.categories, [
    { category: "Productivity", monthly_spend_minor: 1001 },
    { category: "Entertainment", monthly_spend_minor: 499 },
  ]);
  assert.deepEqual(result.exceptions.expiring_trials.map((record) => record.id), [trial.id]);
  assert.deepEqual(result.exceptions.upcoming_renewals.map((record) => record.id), [
    "20000000-0000-4000-8000-000000000001",
  ]);
  assert.deepEqual(result.exceptions.low_value_subscriptions.map((record) => record.id), [
    "20000000-0000-4000-8000-000000000001",
    "20000000-0000-4000-8000-000000000004",
  ]);
});

test("expiring trial window includes now and excludes exactly seven days", () => {
  const atStart = createSubscription({
    id: "20000000-0000-4000-8000-000000000006",
    is_trial: true,
    billing_cycle: null,
    price_minor: null,
    trial_ends_at: now,
    post_trial_price_minor: "0",
    post_trial_cycle: "monthly",
    current_period_end: "2026-12-14",
  });
  const atEnd = createSubscription({
    id: "20000000-0000-4000-8000-000000000007",
    is_trial: true,
    billing_cycle: null,
    price_minor: null,
    trial_ends_at: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
    post_trial_price_minor: "0",
    post_trial_cycle: "monthly",
    current_period_end: "2026-12-21",
  });

  const result = aggregateDashboard(createSnapshot([atStart, atEnd]), now);

  assert.deepEqual(result.exceptions.expiring_trials.map((record) => record.id), [atStart.id]);
  assert.deepEqual(result.exceptions.upcoming_renewals, []);
});

test("renewals include today through today plus seven days and exclude inactive plans", () => {
  const yesterday = createSubscription({
    id: "20000000-0000-4000-8000-000000000006",
    current_period_end: "2026-12-13",
  });
  const today = createSubscription({
    id: "20000000-0000-4000-8000-000000000007",
    current_period_end: "2026-12-14",
  });
  const sevenDays = createSubscription({
    id: "20000000-0000-4000-8000-000000000008",
    current_period_end: "2026-12-21",
  });
  const eightDays = createSubscription({
    id: "20000000-0000-4000-8000-000000000009",
    current_period_end: "2026-12-22",
  });
  const pausedPaid = createSubscription({
    id: "20000000-0000-4000-8000-00000000000a",
    status: "paused",
    current_period_end: "2026-12-16",
  });
  const canceledPaid = createSubscription({
    id: "20000000-0000-4000-8000-00000000000b",
    status: "canceled",
    canceled_at: now,
    current_period_end: "2026-12-16",
  });
  const oneSecondBeforeTrialEnd = createSubscription({
    id: "20000000-0000-4000-8000-00000000000c",
    is_trial: true,
    billing_cycle: null,
    price_minor: null,
    trial_ends_at: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000 - 1000),
    post_trial_price_minor: "0",
    post_trial_cycle: "monthly",
  });
  const trialAtSevenDays = createSubscription({
    id: "20000000-0000-4000-8000-00000000000d",
    is_trial: true,
    billing_cycle: null,
    price_minor: null,
    trial_ends_at: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
    post_trial_price_minor: "0",
    post_trial_cycle: "monthly",
  });
  const pausedTrial = createSubscription({
    id: "20000000-0000-4000-8000-00000000000e",
    status: "paused",
    is_trial: true,
    billing_cycle: null,
    price_minor: null,
    trial_ends_at: new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000),
    post_trial_price_minor: "0",
    post_trial_cycle: "monthly",
  });
  const canceledTrial = createSubscription({
    id: "20000000-0000-4000-8000-00000000000f",
    status: "canceled",
    canceled_at: now,
    is_trial: true,
    billing_cycle: null,
    price_minor: null,
    trial_ends_at: new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000),
    post_trial_price_minor: "0",
    post_trial_cycle: "monthly",
  });

  const result = aggregateDashboard(
    createSnapshot([
      yesterday,
      today,
      sevenDays,
      eightDays,
      pausedPaid,
      canceledPaid,
      oneSecondBeforeTrialEnd,
      trialAtSevenDays,
      pausedTrial,
      canceledTrial,
    ]),
    now,
  );

  assert.deepEqual(
    result.exceptions.upcoming_renewals.map((record) => record.id),
    [today.id, sevenDays.id],
  );
  assert.deepEqual(
    result.exceptions.expiring_trials.map((record) => record.id),
    [oneSecondBeforeTrialEnd.id],
  );
});

test("renewal date window follows local dates in zones ahead of and behind UTC", () => {
  const cases = [
    {
      timezone: "Asia/Tokyo",
      now: new Date("2027-01-15T23:30:00.000Z"),
      localToday: "2027-01-16",
      ids: [
        "20000000-0000-4000-8000-000000000010",
        "20000000-0000-4000-8000-000000000011",
        "20000000-0000-4000-8000-000000000012",
        "20000000-0000-4000-8000-000000000013",
      ],
    },
    {
      timezone: "America/Los_Angeles",
      now: new Date("2027-01-16T00:30:00.000Z"),
      localToday: "2027-01-15",
      ids: [
        "20000000-0000-4000-8000-000000000014",
        "20000000-0000-4000-8000-000000000015",
        "20000000-0000-4000-8000-000000000016",
        "20000000-0000-4000-8000-000000000017",
      ],
    },
  ];

  for (const testCase of cases) {
    assert.notEqual(testCase.now.toISOString().slice(0, 10), testCase.localToday);
    const subscriptions = [-1, 0, 7, 8].map((offset, index) =>
      createSubscription({
        id: testCase.ids[index],
        current_period_end: addDaysToDate(testCase.localToday, offset),
      })
    );
    const result = aggregateDashboard(
      createSnapshot(subscriptions, testCase.timezone),
      testCase.now,
    );
    assert.deepEqual(
      result.exceptions.upcoming_renewals.map((record) => record.id),
      [testCase.ids[1], testCase.ids[2]],
      testCase.timezone,
    );
  }
});

test("dashboard service validates the snake_case response and handles missing users", async () => {
  const snapshot = createSnapshot([createSubscription()]);
  const repository: DashboardRepositoryPort = {
    async findForUser() {
      return snapshot;
    },
  };
  const response = await new DashboardService(repository).get(userId, now);
  assert.equal(DashboardResponseSchema.safeParse(response).success, true);

  const missingUserRepository: DashboardRepositoryPort = {
    async findForUser() {
      return null;
    },
  };
  await assert.rejects(
    new DashboardService(missingUserRepository).get(userId, now),
    (error: unknown) =>
      error instanceof DashboardServiceError &&
      error.statusCode === 401 &&
      error.code === "UNAUTHENTICATED",
  );
});

function addDaysToDate(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00.000Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}
