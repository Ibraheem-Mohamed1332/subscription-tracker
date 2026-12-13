import { Router, type Request, type RequestHandler, type Response } from "express";
import { requireAuth } from "../../middleware/require-auth.js";
import {
  LoginRequestSchema,
  RefreshRequestSchema,
  RegisterRequestSchema,
  UpdateProfileRequestSchema,
} from "../../schemas/auth.schema.js";
import { AuthServiceError, authService } from "./auth.service.js";

type AsyncRoute = (request: Request, response: Response) => Promise<void>;

function asyncRoute(handler: AsyncRoute): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

function authenticatedUserId(request: Request): string {
  if (!request.auth) {
    throw new AuthServiceError(401, "UNAUTHENTICATED", "Authentication is required.");
  }
  return request.auth.userId;
}

export const authRoutes = Router();

authRoutes.post("/register", asyncRoute(async (request, response) => {
  const input = RegisterRequestSchema.parse(request.body);
  response.status(201).json(await authService.register(input));
}));

authRoutes.post("/login", asyncRoute(async (request, response) => {
  const input = LoginRequestSchema.parse(request.body);
  response.status(200).json(await authService.login(input));
}));

authRoutes.post("/refresh", asyncRoute(async (request, response) => {
  const input = RefreshRequestSchema.parse(request.body);
  response.status(200).json(await authService.refresh(input.refresh_token));
}));

authRoutes.post("/logout", asyncRoute(async (request, response) => {
  const input = RefreshRequestSchema.parse(request.body);
  await authService.logout(input.refresh_token);
  response.status(204).end();
}));

authRoutes.get("/me", requireAuth, asyncRoute(async (request, response) => {
  response.status(200).json(await authService.getProfile(authenticatedUserId(request)));
}));

authRoutes.patch("/me", requireAuth, asyncRoute(async (request, response) => {
  const input = UpdateProfileRequestSchema.parse(request.body);
  response.status(200).json(
    await authService.updateProfile(authenticatedUserId(request), input),
  );
}));
