import type { z } from "zod";
import {
  ReminderActionRequestSchema,
  ReminderListQuerySchema,
  ReminderResponseSchema,
  ReminderActionResponseSchema,
} from "../../schemas/reminder.schema.js";
import type { ErrorDetail } from "../../schemas/common.schema.js";
import {
  InvalidSubscriptionTransitionError,
} from "../subscriptions/subscriptions.domain.js";
import { toSubscriptionResponse } from "../subscriptions/subscriptions.service.js";
import {
  InvalidReminderCursorError,
  ReminderStateConflictError,
  reminderRepository,
  type ReminderActionResult,
  type ReminderPage,
  type ReminderRecord,
} from "./reminders.repository.js";

type ReminderListFilters = z.infer<typeof ReminderListQuerySchema>;
type ReminderActionInput = z.infer<typeof ReminderActionRequestSchema>;
type ReminderResponse = z.infer<typeof ReminderResponseSchema>;
type ReminderActionResponse = z.infer<typeof ReminderActionResponseSchema>;

export interface ReminderRepositoryPort {
  listForUser(userId: string, filters: ReminderListFilters): Promise<ReminderPage>;
  markRead(userId: string, reminderId: string): Promise<ReminderRecord | null>;
  performAction(
    userId: string,
    reminderId: string,
    action: ReminderActionInput["action"],
  ): Promise<ReminderActionResult | null>;
}

export class ReminderServiceError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details: ErrorDetail[] = [],
  ) {
    super(message);
    this.name = "ReminderServiceError";
  }
}

export class ReminderService {
  constructor(private readonly repository: ReminderRepositoryPort = reminderRepository) {}

  async list(userId: string, filters: ReminderListFilters): Promise<{
    data: ReminderResponse[];
    pagination: ReminderPage["pagination"];
  }> {
    try {
      const page = await this.repository.listForUser(userId, filters);
      return {
        data: page.data.map(toReminderResponse),
        pagination: page.pagination,
      };
    } catch (error) {
      rethrowMappedError(error);
    }
  }

  async markRead(
    userId: string,
    reminderId: string,
  ): Promise<{ id: string; read_at: string }> {
    try {
      const reminder = await this.repository.markRead(userId, reminderId);
      if (!reminder) {
        throw notFoundError();
      }
      if (!reminder.read_at) {
        throw new Error("Read reminder was returned without read_at");
      }
      return { id: reminder.id, read_at: reminder.read_at.toISOString() };
    } catch (error) {
      rethrowMappedError(error);
    }
  }

  async action(
    userId: string,
    reminderId: string,
    input: ReminderActionInput,
  ): Promise<ReminderActionResponse> {
    try {
      const result = await this.repository.performAction(userId, reminderId, input.action);
      if (!result) {
        throw notFoundError();
      }
      return {
        reminder: toReminderResponse(result.reminder),
        subscription: toSubscriptionResponse(result.subscription),
      };
    } catch (error) {
      rethrowMappedError(error);
    }
  }
}

function toReminderResponse(record: ReminderRecord): ReminderResponse {
  return {
    id: record.id,
    subscription_id: record.subscription_id,
    reminder_type: record.reminder_type,
    target_cycle_date: record.target_cycle_date,
    scheduled_at: record.scheduled_at.toISOString(),
    status: record.status,
    delivered_at: record.delivered_at?.toISOString() ?? null,
    read_at: record.read_at?.toISOString() ?? null,
    canceled_at: record.canceled_at?.toISOString() ?? null,
  };
}

function notFoundError(): ReminderServiceError {
  return new ReminderServiceError(404, "RESOURCE_NOT_FOUND", "Resource not found.");
}

function rethrowMappedError(error: unknown): never {
  if (error instanceof ReminderServiceError) {
    throw error;
  }
  if (error instanceof ReminderStateConflictError || error instanceof InvalidSubscriptionTransitionError) {
    throw new ReminderServiceError(
      409,
      "STATE_CONFLICT",
      "The reminder action conflicts with the current state.",
      [{ field: "action", message: error.message }],
    );
  }
  if (error instanceof InvalidReminderCursorError) {
    throw new ReminderServiceError(
      422,
      "VALIDATION_ERROR",
      "Reminder cursor is invalid.",
      [{ field: "cursor", message: error.message }],
    );
  }
  throw error;
}

export const reminderService = new ReminderService();
