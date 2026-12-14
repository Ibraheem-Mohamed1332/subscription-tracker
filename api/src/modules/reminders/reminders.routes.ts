import { Router, type Request, type RequestHandler, type Response } from "express";
import { UuidSchema } from "../../schemas/common.schema.js";
import {
  ReminderActionRequestSchema,
  ReminderListQuerySchema,
} from "../../schemas/reminder.schema.js";
import { ReminderServiceError, reminderService } from "./reminders.service.js";

type AsyncRoute = (request: Request, response: Response) => Promise<void>;

function asyncRoute(handler: AsyncRoute): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

function authenticatedUserId(request: Request): string {
  if (!request.auth) {
    throw new ReminderServiceError(401, "UNAUTHENTICATED", "Authentication is required.");
  }
  return request.auth.userId;
}

function reminderId(request: Request): string {
  return UuidSchema.parse(request.params.id);
}

export const reminderRoutes = Router();

reminderRoutes.get("/", asyncRoute(async (request, response) => {
  const filters = ReminderListQuerySchema.parse(request.query);
  response.status(200).json(await reminderService.list(authenticatedUserId(request), filters));
}));

reminderRoutes.post("/:id/read", asyncRoute(async (request, response) => {
  response.status(200).json(
    await reminderService.markRead(authenticatedUserId(request), reminderId(request)),
  );
}));

reminderRoutes.post("/:id/action", asyncRoute(async (request, response) => {
  const input = ReminderActionRequestSchema.parse(request.body);
  response.status(200).json(
    await reminderService.action(authenticatedUserId(request), reminderId(request), input),
  );
}));
