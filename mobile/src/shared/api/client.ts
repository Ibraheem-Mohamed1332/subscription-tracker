import { z } from "zod";
import {
  RefreshResponseSchema,
} from "../../features/auth/auth.schemas";
import {
  clearSessionTokens,
  getAccessToken,
  getRefreshToken,
  notifySessionExpired,
  saveSessionTokens,
} from "../../features/auth/session-store";

const REQUEST_TIMEOUT_MS = 10_000;
let refreshPromise: Promise<string> | null = null;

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

export interface ApiRequestOptions {
  authenticated?: boolean;
}

export async function apiRequest<T>(
  path: string,
  responseSchema: z.ZodType<T>,
  init: RequestInit = {},
  options: ApiRequestOptions = {},
): Promise<T | undefined> {
  const url = buildApiUrl(path);
  const authenticated = options.authenticated ?? false;
  let tokenUsed: string | null = null;
  if (authenticated) {
    tokenUsed = getAccessToken();
    if (!tokenUsed) {
      tokenUsed = await refreshAccessToken(null);
    }
  }

  let response = await sendRequest(url, init, tokenUsed);
  if (authenticated && response.status === 401) {
    const refreshedAccessToken = await refreshAccessToken(tokenUsed);
    response = await sendRequest(url, init, refreshedAccessToken);
  }

  return parseResponse(response, responseSchema);
}

function buildApiUrl(path: string): URL {
  const baseUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!baseUrl) {
    throw new ApiResponseError("API URL is not configured.");
  }
  return new URL(path.replace(/^\/+/, ""), `${baseUrl.replace(/\/+$/, "")}/`);
}

async function sendRequest(
  url: URL,
  init: RequestInit,
  accessToken: string | null,
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    return await fetch(url.toString(), {
      ...init,
      headers,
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
}

async function parseResponse<T>(
  response: Response,
  responseSchema: z.ZodType<T>,
): Promise<T | undefined> {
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

async function refreshAccessToken(rejectedAccessToken: string | null): Promise<string> {
  const currentAccessToken = getAccessToken();
  if (
    rejectedAccessToken !== null &&
    currentAccessToken !== null &&
    currentAccessToken !== rejectedAccessToken
  ) {
    return currentAccessToken;
  }
  if (refreshPromise) {
    return refreshPromise;
  }

  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    await expireSession();
    throw new ApiHttpError(
      401,
      "UNAUTHENTICATED",
      "Authentication is required.",
      [],
      null,
    );
  }

  const pendingRefresh = performRefresh(refreshToken);
  refreshPromise = pendingRefresh;
  try {
    return await pendingRefresh;
  } catch (error) {
    if (error instanceof ApiHttpError && error.status === 401) {
      await expireSession();
    }
    throw error;
  } finally {
    if (refreshPromise === pendingRefresh) {
      refreshPromise = null;
    }
  }
}

async function performRefresh(refreshToken: string): Promise<string> {
  const response = await sendRequest(buildApiUrl("/auth/refresh"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: refreshToken }),
  }, null);
  const refreshed = await parseResponse(response, RefreshResponseSchema);
  if (!refreshed) {
    throw new ApiResponseError("The refresh response was empty.");
  }

  await saveSessionTokens({
    accessToken: refreshed.access_token,
    refreshToken: refreshed.refresh_token,
  });
  return refreshed.access_token;
}

async function expireSession(): Promise<void> {
  await clearSessionTokens();
  await notifySessionExpired();
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json() as unknown;
  } catch {
    throw new ApiResponseError("The server returned an invalid response.");
  }
}
