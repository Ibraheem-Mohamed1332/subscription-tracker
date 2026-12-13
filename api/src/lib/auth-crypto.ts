import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import argon2 from "argon2";
import { env } from "../config/env.js";

export interface AccessTokenClaims {
  sub: string;
  iat: number;
  exp: number;
}

export class InvalidAccessTokenError extends Error {
  constructor() {
    super("Invalid access token");
    this.name = "InvalidAccessTokenError";
  }
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return argon2.verify(passwordHash, password);
}

export function generateRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashRefreshToken(refreshToken: string): Buffer {
  return createHash("sha256").update(refreshToken, "utf8").digest();
}

export function signAccessToken(
  subject: string,
  issuedAt = Math.floor(Date.now() / 1000),
): string {
  if (!subject) {
    throw new TypeError("Access token subject is required");
  }

  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    sub: subject,
    iat: issuedAt,
    exp: issuedAt + env.JWT_ACCESS_TTL_SECONDS,
  })).toString("base64url");
  const signingInput = `${header}.${payload}`;
  const signature = createHmac("sha256", env.JWT_ACCESS_SECRET)
    .update(signingInput)
    .digest("base64url");

  return `${signingInput}.${signature}`;
}

export function verifyAccessToken(
  token: string,
  now = Math.floor(Date.now() / 1000),
): AccessTokenClaims {
  const parts = token.split(".");
  if (
    parts.length !== 3 ||
    parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))
  ) {
    throw new InvalidAccessTokenError();
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = decodeJsonSegment(encodedHeader);
  if (!isRecord(header) || header.alg !== "HS256" || header.typ !== "JWT") {
    throw new InvalidAccessTokenError();
  }

  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const expectedSignature = createHmac("sha256", env.JWT_ACCESS_SECRET)
    .update(signingInput)
    .digest();
  const providedSignature = Buffer.from(encodedSignature, "base64url");
  if (
    providedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(providedSignature, expectedSignature)
  ) {
    throw new InvalidAccessTokenError();
  }

  const payload = decodeJsonSegment(encodedPayload);
  if (
    !isRecord(payload) ||
    typeof payload.sub !== "string" ||
    payload.sub.length === 0 ||
    typeof payload.iat !== "number" ||
    !Number.isSafeInteger(payload.iat) ||
    typeof payload.exp !== "number" ||
    !Number.isSafeInteger(payload.exp) ||
    payload.iat > now ||
    payload.exp <= now ||
    payload.exp <= payload.iat
  ) {
    throw new InvalidAccessTokenError();
  }

  return { sub: payload.sub, iat: payload.iat, exp: payload.exp };
}

function decodeJsonSegment(segment: string): unknown {
  try {
    return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as unknown;
  } catch {
    throw new InvalidAccessTokenError();
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
