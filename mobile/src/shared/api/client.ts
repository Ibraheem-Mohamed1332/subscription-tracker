import { z } from "zod";

const REQUEST_TIMEOUT_MS = 10_000;

const ErrorEnvelopeSchema = z.strictObject({
  error: z.strictObject({
    code: z.string(),
    message: z.string(),
    details: z.array(z.strictObject({
      field: z.string(),
      message: z.string(),
    })),
    request_id: z.uuid(),
  }),
});

export type ApiErrorDetail = z.infer<typeof ErrorEnvelopeSchema>["error"]["details"][number];

export class ApiHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: ApiErrorDetail[],
    readonly requestId: string | null,
  ) {
    super(message);
    this.name = "ApiHttpError";
  }
}

export class ApiNetworkError extends Error {
  constructor(message: string, readonly code: "NETWORK_ERROR" | "NETWORK_TIMEOUT") {
    super(message);
    this.name = "ApiNetworkError";
  }
}

export class ApiResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiResponseError";
  }
}

export async function apiRequest<T>(
  path: string,
  responseSchema: z.ZodType<T>,
  init: RequestInit = {},
): Promise<T | undefined> {
  const baseUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!baseUrl) {
    throw new ApiResponseError("API URL is not configured.");
  }

  const url = new URL(
    path.replace(/^\/+/, ""),
    `${baseUrl.replace(/\/+$/, "")}/`,
  );
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;

  try {
    response = await fetch(url.toString(), {
      ...init,
      signal: controller.signal,
    });
  } catch {
    if (controller.signal.aborted) {
      throw new ApiNetworkError(
        "The request timed out. Check your connection and try again.",
        "NETWORK_TIMEOUT",
      );
    }
    throw new ApiNetworkError(
      "Could not connect to the server. Check your connection and try again.",
      "NETWORK_ERROR",
    );
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 204) {
    return undefined;
  }

  const payload = await readJson(response);
  if (!response.ok) {
    const errorEnvelope = ErrorEnvelopeSchema.safeParse(payload);
    if (errorEnvelope.success) {
      throw new ApiHttpError(
        response.status,
        errorEnvelope.data.error.code,
        errorEnvelope.data.error.message,
        errorEnvelope.data.error.details,
        errorEnvelope.data.error.request_id,
      );
    }
    throw new ApiHttpError(
      response.status,
      "UNKNOWN_API_ERROR",
      `The server returned an unexpected error (${response.status}).`,
      [],
      null,
    );
  }

  const parsed = responseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiResponseError("The server returned data in an unexpected format.");
  }
  return parsed.data;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json() as unknown;
  } catch {
    throw new ApiResponseError("The server returned an invalid response.");
  }
}
