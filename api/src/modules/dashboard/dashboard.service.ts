import type { z } from "zod";
import { DashboardResponseSchema } from "../../schemas/dashboard.schema.js";
import type { ErrorDetail } from "../../schemas/common.schema.js";
import { toSubscriptionResponse } from "../subscriptions/subscriptions.service.js";
import { aggregateDashboard, type DashboardSnapshot } from "./dashboard.domain.js";
import { dashboardRepository } from "./dashboard.repository.js";

type DashboardResponse = z.infer<typeof DashboardResponseSchema>;

export interface DashboardRepositoryPort {
  findForUser(userId: string): Promise<DashboardSnapshot | null>;
}

export class DashboardServiceError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details: ErrorDetail[] = [],
  ) {
    super(message);
    this.name = "DashboardServiceError";
  }
}

export class DashboardService {
  constructor(private readonly repository: DashboardRepositoryPort = dashboardRepository) {}

  async get(userId: string, now = new Date()): Promise<DashboardResponse> {
    const snapshot = await this.repository.findForUser(userId);
    if (!snapshot) {
      throw new DashboardServiceError(
        401,
        "UNAUTHENTICATED",
        "User account is unavailable.",
      );
    }
    const aggregation = aggregateDashboard(snapshot, now);
    return DashboardResponseSchema.parse({
      currency_code: aggregation.currency_code,
      summary: aggregation.summary,
      categories: aggregation.categories,
      exceptions: {
        expiring_trials: aggregation.exceptions.expiring_trials.map(toSubscriptionResponse),
        upcoming_renewals: aggregation.exceptions.upcoming_renewals.map(toSubscriptionResponse),
        low_value_subscriptions:
          aggregation.exceptions.low_value_subscriptions.map(toSubscriptionResponse),
      },
    });
  }
}

export const dashboardService = new DashboardService();
