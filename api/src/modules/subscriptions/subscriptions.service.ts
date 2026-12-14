import type { z } from "zod";
import {
  InvalidSubscriptionTransitionError,
  SubscriptionInvariantError,
  assertSubscriptionInvariant,
  assertUpdatedSubscriptionInvariant,
  transitionSubscriptionStatus,
  type SubscriptionCreateInput,
  type SubscriptionUpdateInput,
} from "./subscriptions.domain.js";
import {
  InvalidSubscriptionCursorError,
  subscriptionRepository,
  type SubscriptionCreatePersistenceInput,
  type SubscriptionUpdatePersistenceInput,
  type SubscriptionPage,
  type SubscriptionRecord,
  type SubscriptionSimulatorRecord,
  type SubscriptionSimulatorSnapshot,
} from "./subscriptions.repository.js";
import {
  ArchiveResponseSchema,
  SubscriptionCancelResponseSchema,
  SubscriptionListQuerySchema,
  SubscriptionResponseSchema,
  SubscriptionSimulatorRequestSchema,
  SubscriptionSimulatorResponseSchema,
  SubscriptionStatusUpdateRequestSchema,
} from "../../schemas/subscriptions.schema.js";
import type { ErrorDetail } from "../../schemas/common.schema.js";
import { localDateAtInstant } from "../../lib/date-time.js";
import { monthlyEquivalent } from "../../lib/money.js";
import { estimateCumulativeSavingsMinor } from "./subscriptions.savings.js";

type SubscriptionListFilters = z.infer<typeof SubscriptionListQuerySchema>;
type SubscriptionSimulatorRequest = z.infer<typeof SubscriptionSimulatorRequestSchema>;
type SubscriptionStatusUpdate = z.infer<typeof SubscriptionStatusUpdateRequestSchema>;
type SubscriptionResponse = z.infer<typeof SubscriptionResponseSchema>;
type ArchiveResponse = z.infer<typeof ArchiveResponseSchema>;
type SubscriptionCancelResponse = z.infer<typeof SubscriptionCancelResponseSchema>;
type SubscriptionSimulatorResponse = z.infer<typeof SubscriptionSimulatorResponseSchema>;

export interface SubscriptionRepositoryPort {
  findUserTimezone(userId: string): Promise<string | null>;
  findUserCurrencyCode(userId: string): Promise<string | null>;
  findById(userId: string, subscriptionId: string): Promise<SubscriptionRecord | null>;
  listForUser(userId: string, filters: SubscriptionListFilters): Promise<SubscriptionPage>;
  listCanceledForUser(userId: string): Promise<SubscriptionRecord[]>;
  getSimulatorSnapshot(
    userId: string,
    subscriptionIds: string[],
  ): Promise<SubscriptionSimulatorSnapshot | null>;
  create(
    userId: string,
    input: SubscriptionCreatePersistenceInput,
  ): Promise<SubscriptionRecord>;
  update(
    userId: string,
    subscriptionId: string,
    input: SubscriptionUpdatePersistenceInput,
  ): Promise<SubscriptionRecord | null>;
  updateStatus(
    userId: string,
    subscriptionId: string,
    input: SubscriptionStatusUpdate,
  ): Promise<SubscriptionRecord | null>;
  cancel(userId: string, subscriptionId: string): Promise<SubscriptionRecord | null>;
  delete(userId: string, subscriptionId: string): Promise<boolean>;
}

export class SubscriptionServiceError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details: ErrorDetail[] = [],
  ) {
    super(message);
    this.name = "SubscriptionServiceError";
  }
}

export class SubscriptionService {
  constructor(
    private readonly repository: SubscriptionRepositoryPort = subscriptionRepository,
  ) {}

  async list(userId: string, filters: SubscriptionListFilters): Promise<{
    data: SubscriptionResponse[];
    pagination: SubscriptionPage["pagination"];
  }> {
    try {
      const page = await this.repository.listForUser(userId, filters);
      return {
        data: page.data.map(toSubscriptionResponse),
        pagination: page.pagination,
      };
    } catch (error) {
      rethrowMappedError(error);
    }
  }

  async create(userId: string, input: SubscriptionCreateInput): Promise<SubscriptionResponse> {
    try {
      let persistenceInput: SubscriptionCreatePersistenceInput;
      if (input.is_trial) {
        const timezone = await this.repository.findUserTimezone(userId);
        if (!timezone) {
          throw notFoundError();
        }
        const trialEndDate = localDateAtInstant(new Date(input.trial_ends_at), timezone);
        persistenceInput = {
          ...input,
          current_period_end: trialEndDate,
          billing_anchor_date: trialEndDate,
        };
      } else {
        persistenceInput = {
          ...input,
          billing_anchor_date: input.current_period_end,
        };
      }
      return toSubscriptionResponse(await this.repository.create(userId, persistenceInput));
    } catch (error) {
      rethrowMappedError(error);
    }
  }

  async get(userId: string, subscriptionId: string): Promise<SubscriptionResponse> {
    const subscription = await this.repository.findById(userId, subscriptionId);
    if (!subscription) {
      throw notFoundError();
    }
    return toSubscriptionResponse(subscription);
  }

  async archive(userId: string): Promise<ArchiveResponse> {
    const [currencyCode, timezone, subscriptions] = await Promise.all([
      this.repository.findUserCurrencyCode(userId),
      this.repository.findUserTimezone(userId),
      this.repository.listCanceledForUser(userId),
    ]);
    if (!currencyCode || !timezone) {
      throw notFoundError();
    }

    const estimateAsOf = new Date();
    const data = subscriptions.map((subscription) => ({
      subscription: toSubscriptionResponse(subscription),
      savings: {
        estimated_cumulative_savings_minor: estimateCumulativeSavingsMinor(
          subscription,
          timezone,
          estimateAsOf,
        ),
        currency_code: currencyCode,
        estimate_as_of: estimateAsOf.toISOString(),
      },
    }));
    return ArchiveResponseSchema.parse({ data });
  }

  async simulator(
    userId: string,
    input: SubscriptionSimulatorRequest,
  ): Promise<SubscriptionSimulatorResponse> {
    const snapshot = await this.repository.getSimulatorSnapshot(
      userId,
      input.subscription_ids,
    );
    if (
      !snapshot ||
      snapshot.requested_subscriptions.length !== input.subscription_ids.length
    ) {
      throw notFoundError();
    }

    if (
      snapshot.requested_subscriptions.some(
        (subscription) => subscription.status !== "active" || subscription.is_trial,
      )
    ) {
      throw new SubscriptionServiceError(
        409,
        "STATE_CONFLICT",
        "Only active paid subscriptions can be simulated.",
      );
    }

    const requestedById = new Map(
      snapshot.requested_subscriptions.map((subscription) => [
        subscription.id.toLowerCase(),
        subscription,
      ]),
    );
    let monthlySavingsMinor = 0n;
    for (const id of input.subscription_ids) {
      const subscription = requestedById.get(id.toLowerCase());
      if (!subscription) {
        throw notFoundError();
      }
      monthlySavingsMinor += monthlyEquivalent(
        subscription.price_minor,
        subscription.billing_cycle,
      );
    }

    const totalMonthlySpendMinor = snapshot.active_paid_subscriptions.reduce(
      (total, subscription) =>
        total + monthlyEquivalent(subscription.price_minor, subscription.billing_cycle),
      0n,
    );
    const annualSavingsMinor = monthlySavingsMinor * 12n;
    const remainingMonthlySpendMinor = totalMonthlySpendMinor - monthlySavingsMinor;
    if (remainingMonthlySpendMinor < 0n) {
      throw new Error("Selected subscriptions exceed the active paid spend snapshot");
    }

    return SubscriptionSimulatorResponseSchema.parse({
      selected_count: input.subscription_ids.length,
      currency_code: snapshot.currency_code,
      monthly_savings_minor: toSafeMinorAmountFromBigInt(monthlySavingsMinor),
      annual_savings_minor: toSafeMinorAmountFromBigInt(annualSavingsMinor),
      remaining_monthly_spend_minor: toSafeMinorAmountFromBigInt(remainingMonthlySpendMinor),
    });
  }

  async update(
    userId: string,
    subscriptionId: string,
    input: SubscriptionUpdateInput,
  ): Promise<SubscriptionResponse> {
    const current = await this.repository.findById(userId, subscriptionId);
    if (!current) {
      throw notFoundError();
    }

    try {
      assertUpdatedSubscriptionInvariant(current, input);
      transitionSubscriptionStatus(current.status, current.status, current.is_trial);
    } catch (error) {
      rethrowMappedError(error);
    }

    try {
      let persistenceInput: SubscriptionUpdatePersistenceInput = input;
      if (current.is_trial && input.trial_ends_at) {
        const timezone = await this.repository.findUserTimezone(userId);
        if (!timezone) {
          throw notFoundError();
        }
        const trialEndDate = localDateAtInstant(new Date(input.trial_ends_at), timezone);
        persistenceInput = {
          ...input,
          current_period_end: trialEndDate,
          billing_anchor_date: trialEndDate,
        };
      }
      const updated = await this.repository.update(userId, subscriptionId, persistenceInput);
      if (!updated) {
        throw notFoundError();
      }
      return toSubscriptionResponse(updated);
    } catch (error) {
      rethrowMappedError(error);
    }
  }

  async updateStatus(
    userId: string,
    subscriptionId: string,
    input: SubscriptionStatusUpdate,
  ): Promise<SubscriptionResponse> {
    const current = await this.repository.findById(userId, subscriptionId);
    if (!current) {
      throw notFoundError();
    }

    try {
      transitionSubscriptionStatus(current.status, input.status, current.is_trial);
      assertSubscriptionInvariant(current);
    } catch (error) {
      rethrowMappedError(error);
    }

    try {
      const updated = await this.repository.updateStatus(userId, subscriptionId, input);
      if (!updated) {
        throw notFoundError();
      }
      return toSubscriptionResponse(updated);
    } catch (error) {
      rethrowMappedError(error);
    }
  }

  async cancel(
    userId: string,
    subscriptionId: string,
  ): Promise<SubscriptionCancelResponse> {
    const current = await this.repository.findById(userId, subscriptionId);
    if (!current) {
      throw notFoundError();
    }

    let subscription = current;
    if (current.status !== "canceled") {
      try {
        transitionSubscriptionStatus(current.status, "canceled", current.is_trial);
        const canceled = await this.repository.cancel(userId, subscriptionId);
        if (!canceled) {
          throw notFoundError();
        }
        subscription = canceled;
      } catch (error) {
        rethrowMappedError(error);
      }
    }

    const [currencyCode, timezone] = await Promise.all([
      this.repository.findUserCurrencyCode(userId),
      this.repository.findUserTimezone(userId),
    ]);
    if (!currencyCode || !timezone) {
      throw notFoundError();
    }
    if (!subscription.canceled_at) {
      throw new SubscriptionServiceError(
        500,
        "INTERNAL_ERROR",
        "Canceled subscription is missing its cancellation timestamp.",
      );
    }

    const estimateAsOf = new Date();
    return SubscriptionCancelResponseSchema.parse({
      subscription: toSubscriptionResponse(subscription),
      archive: {
        estimated_cumulative_savings_minor: estimateCumulativeSavingsMinor(
          subscription,
          timezone,
          estimateAsOf,
        ),
        currency_code: currencyCode,
        estimate_as_of: estimateAsOf.toISOString(),
      },
    });
  }

  async delete(userId: string, subscriptionId: string): Promise<void> {
    if (!(await this.repository.delete(userId, subscriptionId))) {
      throw notFoundError();
    }
  }
}

export function toSubscriptionResponse(record: SubscriptionRecord): SubscriptionResponse {
  return {
    id: record.id,
    user_id: record.user_id,
    preset_id: record.preset_id,
    name: record.name,
    category: record.category,
    notes: record.notes,
    cancel_url_override: record.cancel_url_override,
    status: record.status,
    billing_cycle: record.billing_cycle,
    price_minor: toSafeMinorAmount(record.price_minor),
    current_period_end: record.current_period_end,
    billing_anchor_date: record.billing_anchor_date,
    is_trial: record.is_trial,
    trial_ends_at: record.trial_ends_at?.toISOString() ?? null,
    post_trial_price_minor: toSafeMinorAmount(record.post_trial_price_minor),
    post_trial_cycle: record.post_trial_cycle,
    value_rating: record.value_rating,
    canceled_at: record.canceled_at?.toISOString() ?? null,
    created_at: record.created_at.toISOString(),
    updated_at: record.updated_at.toISOString(),
  };
}

function toSafeMinorAmount(value: string | null): number | null {
  if (value === null) {
    return null;
  }
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new Error("Stored subscription amount is outside the safe integer range");
  }
  return amount;
}

function toSafeMinorAmountFromBigInt(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Calculated subscription amount is outside the safe integer range");
  }
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) {
    throw new Error("Calculated subscription amount is outside the safe integer range");
  }
  return amount;
}

function notFoundError(): SubscriptionServiceError {
  return new SubscriptionServiceError(404, "RESOURCE_NOT_FOUND", "Resource not found.");
}

function rethrowMappedError(error: unknown): never {
  if (error instanceof SubscriptionServiceError) {
    throw error;
  }
  if (error instanceof InvalidSubscriptionTransitionError) {
    throw new SubscriptionServiceError(
      409,
      "STATE_CONFLICT",
      "The requested subscription state transition is not allowed.",
      [{ field: "status", message: error.message }],
    );
  }
  if (error instanceof SubscriptionInvariantError) {
    throw new SubscriptionServiceError(
      422,
      "VALIDATION_ERROR",
      "Subscription fields violate trial or paid subscription rules.",
      [{ field: "subscription", message: error.message }],
    );
  }
  if (error instanceof InvalidSubscriptionCursorError) {
    throw new SubscriptionServiceError(
      422,
      "VALIDATION_ERROR",
      "Subscription cursor is invalid.",
      [{ field: "cursor", message: error.message }],
    );
  }
  throw error;
}

export const subscriptionService = new SubscriptionService();
