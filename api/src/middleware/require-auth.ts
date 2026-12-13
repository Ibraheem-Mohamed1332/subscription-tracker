import type { RequestHandler } from "express";
import { InvalidAccessTokenError, verifyAccessToken } from "../lib/auth-crypto.js";
import { AuthServiceError } from "../modules/auth/auth.service.js";

export interface AuthContext {
  userId: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export const requireAuth: RequestHandler = (request, _response, next) => {
  const authorization = request.get("authorization");
  if (!authorization) {
    next(new AuthServiceError(401, "UNAUTHENTICATED", "Authentication is required."));
    return;
  }

  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  if (!match) {
    next(new AuthServiceError(401, "UNAUTHENTICATED", "A bearer access token is required."));
    return;
  }

  try {
    const claims = verifyAccessToken(match[1]);
    request.auth = { userId: claims.sub };
    next();
  } catch (error) {
    if (error instanceof InvalidAccessTokenError) {
      next(new AuthServiceError(401, "INVALID_TOKEN", "Access token is invalid or expired."));
      return;
    }
    next(error);
  }
};
