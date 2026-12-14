import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { rateLimit } from "express-rate-limit";

const windowMs = 15 * 60 * 1000;
const mutationMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function createRateLimiter(limit: number, mutationOnly: boolean) {
  const options = {
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_request: Request, response: Response) => {
      const requestId = typeof response.locals.requestId === "string"
        ? response.locals.requestId
        : randomUUID();

      response.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: "Too many requests.",
          details: [],
          request_id: requestId,
        },
      });
    },
  };

  if (!mutationOnly) {
    return rateLimit(options);
  }

  return rateLimit({
    ...options,
    skip: (request) => !mutationMethods.has(request.method),
  });
}

export const authRateLimit = createRateLimiter(10, true);
export const mutationRateLimit = createRateLimiter(100, true);

export function createTestRateLimiter(limit: number) {
  return createRateLimiter(limit, false);
}
