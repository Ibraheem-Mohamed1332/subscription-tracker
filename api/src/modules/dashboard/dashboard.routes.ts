import { Router, type Request, type RequestHandler, type Response } from "express";
import { DashboardServiceError, dashboardService } from "./dashboard.service.js";

type AsyncRoute = (request: Request, response: Response) => Promise<void>;

function asyncRoute(handler: AsyncRoute): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

function authenticatedUserId(request: Request): string {
  if (!request.auth) {
    throw new DashboardServiceError(401, "UNAUTHENTICATED", "Authentication is required.");
  }
  return request.auth.userId;
}

export const dashboardRoutes = Router();

dashboardRoutes.get("/", asyncRoute(async (request, response) => {
  response.status(200).json(await dashboardService.get(authenticatedUserId(request)));
}));
