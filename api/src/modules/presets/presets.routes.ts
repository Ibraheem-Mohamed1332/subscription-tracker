import { Router, type Request, type RequestHandler, type Response } from "express";
import { PresetListQuerySchema } from "../../schemas/preset.schema.js";
import { presetService } from "./presets.service.js";

type AsyncRoute = (request: Request, response: Response) => Promise<void>;

function asyncRoute(handler: AsyncRoute): RequestHandler {
  return (request, response, next) => {
    void handler(request, response).catch(next);
  };
}

export const presetRoutes = Router();

presetRoutes.get("/", asyncRoute(async (request, response) => {
  const filters = PresetListQuerySchema.parse(request.query);
  response.status(200).json(await presetService.list(filters));
}));
