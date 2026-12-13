import { randomUUID } from "node:crypto";
import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import type { ErrorDetail } from "../schemas/common.schema.js";

interface HttpErrorShape {
  statusCode: number;
  code: string;
  message: string;
  details: ErrorDetail[];
}

export const errorHandler: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  const requestId = typeof response.locals.requestId === "string"
    ? response.locals.requestId
    : randomUUID();

  if (isMalformedJsonError(error)) {
    response.status(400).json({
      error: {
        code: "BAD_REQUEST",
        message: "Malformed JSON request body.",
        details: [{ field: "body", message: "Request body must be valid JSON." }],
        request_id: requestId,
      },
    });
    return;
  }

  if (error instanceof ZodError) {
    response.status(422).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed.",
        details: error.issues.map((issue) => ({
          field: issue.path.map(String).join("."),
          message: issue.message,
        })),
        request_id: requestId,
      },
    });
    return;
  }

  if (isApplicationError(error)) {
    response.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
        request_id: requestId,
      },
    });
    return;
  }

  const statusCode = getHttpStatus(error);
  const publicError = statusCode === null
    ? { statusCode: 500, code: "INTERNAL_ERROR", message: "An unexpected error occurred." }
    : mapHttpError(statusCode);
  response.status(publicError.statusCode).json({
    error: {
      code: publicError.code,
      message: publicError.message,
      details: [],
      request_id: requestId,
    },
  });
};

function isApplicationError(error: unknown): error is Error & HttpErrorShape {
  if (!(error instanceof Error)) {
    return false;
  }

  const candidate = error as Error & {
    statusCode?: unknown;
    code?: unknown;
    details?: unknown;
  };
  return typeof candidate.statusCode === "number" &&
    Number.isInteger(candidate.statusCode) &&
    candidate.statusCode >= 400 &&
    candidate.statusCode <= 599 &&
    typeof candidate.code === "string" &&
    typeof candidate.message === "string" &&
    Array.isArray(candidate.details) &&
    candidate.details.every(isErrorDetail);
}

function isErrorDetail(value: unknown): value is ErrorDetail {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const detail = value as { field?: unknown; message?: unknown };
  return typeof detail.field === "string" && typeof detail.message === "string";
}

function isMalformedJsonError(error: unknown): boolean {
  if (!(error instanceof SyntaxError)) {
    return false;
  }

  const candidate = error as SyntaxError & { status?: unknown; type?: unknown };
  return candidate.status === 400 && candidate.type === "entity.parse.failed";
}

function getHttpStatus(error: unknown): number | null {
  if (!(error instanceof Error)) {
    return null;
  }

  const candidate = error as Error & { status?: unknown; statusCode?: unknown };
  const status = typeof candidate.statusCode === "number"
    ? candidate.statusCode
    : candidate.status;
  return typeof status === "number" &&
    Number.isInteger(status) &&
    status >= 400 &&
    status <= 599
    ? status
    : null;
}

function mapHttpError(statusCode: number): {
  statusCode: number;
  code: string;
  message: string;
} {
  if (statusCode >= 500) {
    return { statusCode, code: "INTERNAL_ERROR", message: "An unexpected error occurred." };
  }

  switch (statusCode) {
    case 401:
      return { statusCode, code: "UNAUTHENTICATED", message: "Authentication is required." };
    case 403:
      return { statusCode, code: "FORBIDDEN", message: "This operation is not permitted." };
    case 404:
      return { statusCode, code: "RESOURCE_NOT_FOUND", message: "Resource not found." };
    case 409:
      return { statusCode, code: "STATE_CONFLICT", message: "The request conflicts with current state." };
    case 422:
      return { statusCode, code: "VALIDATION_ERROR", message: "Request validation failed." };
    case 429:
      return { statusCode, code: "RATE_LIMITED", message: "Too many requests." };
    default:
      return { statusCode, code: "BAD_REQUEST", message: "The request could not be processed." };
  }
}
