import { Router, type Request, type RequestHandler, type Response } from "express";
import { UuidSchema } from "../../schemas/common.schema.js";
import { DeviceRegisterRequestSchema } from "../../schemas/device.schema.js";
import { DeviceServiceError, deviceService } from "./devices.service.js";

type AsyncRoute = (request: Request, response: Response) => Promise<void>;

function asyncRoute(handler: AsyncRoute): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

function authenticatedUserId(request: Request): string {
  if (!request.auth) {
    throw new DeviceServiceError(401, "UNAUTHENTICATED", "Authentication is required.");
  }
  return request.auth.userId;
}

export const deviceRoutes = Router();

deviceRoutes.get("/", asyncRoute(async (request, response) => {
  response.status(200).json(await deviceService.list(authenticatedUserId(request)));
}));

deviceRoutes.post("/", asyncRoute(async (request, response) => {
  const input = DeviceRegisterRequestSchema.parse(request.body);
  response.status(200).json(await deviceService.register(authenticatedUserId(request), input));
}));

deviceRoutes.delete("/:deviceId", asyncRoute(async (request, response) => {
  const deviceId = UuidSchema.parse(request.params.deviceId);
  await deviceService.remove(authenticatedUserId(request), deviceId);
  response.status(204).end();
}));
