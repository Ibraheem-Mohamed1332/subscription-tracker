import { Router, type Request, type RequestHandler, type Response } from "express";
import { UuidSchema } from "../../schemas/common.schema.js";
import {
  SubscriptionCreateRequestSchema,
  SubscriptionListQuerySchema,
  SubscriptionSimulatorRequestSchema,
  SubscriptionStatusUpdateRequestSchema,
  SubscriptionUpdateRequestSchema,
} from "../../schemas/subscriptions.schema.js";
import { SubscriptionServiceError, subscriptionService } from "./subscriptions.service.js";

type AsyncRoute = (request: Request, response: Response) => Promise<void>;

function asyncRoute(handler: AsyncRoute): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

function authenticatedUserId(request: Request): string {
  if (!request.auth) {
    throw new SubscriptionServiceError(401, "UNAUTHENTICATED", "Authentication is required.");
  }
  return request.auth.userId;
}

function subscriptionId(request: Request): string {
  return UuidSchema.parse(request.params.id);
}

export const subscriptionRoutes = Router();

subscriptionRoutes.get("/", asyncRoute(async (request, response) => {
  const filters = SubscriptionListQuerySchema.parse(request.query);
  response.status(200).json(await subscriptionService.list(authenticatedUserId(request), filters));
}));

subscriptionRoutes.get("/archive", asyncRoute(async (request, response) => {
  response.status(200).json(await subscriptionService.archive(authenticatedUserId(request)));
}));

subscriptionRoutes.post("/simulator", asyncRoute(async (request, response) => {
  const input = SubscriptionSimulatorRequestSchema.parse(request.body);
  response.status(200).json(
    await subscriptionService.simulator(authenticatedUserId(request), input),
  );
}));

subscriptionRoutes.post("/", asyncRoute(async (request, response) => {
  const input = SubscriptionCreateRequestSchema.parse(request.body);
  response.status(201).json(
    await subscriptionService.create(authenticatedUserId(request), input),
  );
}));

subscriptionRoutes.get("/:id", asyncRoute(async (request, response) => {
  response.status(200).json(
    await subscriptionService.get(authenticatedUserId(request), subscriptionId(request)),
  );
}));

subscriptionRoutes.patch("/:id", asyncRoute(async (request, response) => {
  const input = SubscriptionUpdateRequestSchema.parse(request.body);
  response.status(200).json(
    await subscriptionService.update(
      authenticatedUserId(request),
      subscriptionId(request),
      input,
    ),
  );
}));

subscriptionRoutes.patch("/:id/status", asyncRoute(async (request, response) => {
  const input = SubscriptionStatusUpdateRequestSchema.parse(request.body);
  response.status(200).json(
    await subscriptionService.updateStatus(
      authenticatedUserId(request),
      subscriptionId(request),
      input,
    ),
  );
}));

subscriptionRoutes.post("/:id/cancel", asyncRoute(async (request, response) => {
  response.status(200).json(
    await subscriptionService.cancel(authenticatedUserId(request), subscriptionId(request)),
  );
}));

subscriptionRoutes.delete("/:id", asyncRoute(async (request, response) => {
  await subscriptionService.delete(authenticatedUserId(request), subscriptionId(request));
  response.status(204).end();
}));
