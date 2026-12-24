import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { env } from "../../config/env.js";
import {
  generateRefreshToken,
  hashPassword,
  hashRefreshToken,
  signAccessToken,
  verifyPassword,
} from "../../lib/auth-crypto.js";
import type { ErrorDetail } from "../../schemas/common.schema.js";
import {
  AuthResponseSchema,
  LoginRequestSchema,
  RefreshResponseSchema,
  RegisterRequestSchema,
  UpdateProfileRequestSchema,
  UserResponseSchema,
} from "../../schemas/auth.schema.js";
import { authRepository, type UserRecord } from "./auth.repository.js";

export class AuthServiceError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details: ErrorDetail[] = [],
  ) {
    super(message);
    this.name = "AuthServiceError";
  }
}

type RegisterInput = z.infer<typeof RegisterRequestSchema>;
type LoginInput = z.infer<typeof LoginRequestSchema>;
type ProfileUpdateInput = z.infer<typeof UpdateProfileRequestSchema>;
type AuthResponse = z.infer<typeof AuthResponseSchema>;
type RefreshResponse = z.infer<typeof RefreshResponseSchema>;
type UserResponse = z.infer<typeof UserResponseSchema>;

export class AuthService {
  constructor(private readonly repository = authRepository) {}

  async register(input: RegisterInput): Promise<AuthResponse> {
    const passwordHash = await hashPassword(input.password);
    const refreshToken = generateRefreshToken();
    let user: UserRecord;

    try {
      user = await this.repository.createUserWithRefreshSession(
        {
          email: input.email,
          passwordHash,
          currencyCode: input.currency_code,
          timezone: input.timezone,
          displayName: input.display_name ?? null,
        },
        randomUUID(),
        hashRefreshToken(refreshToken),
        env.REFRESH_TOKEN_TTL_DAYS,
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AuthServiceError(
          409,
          "EMAIL_ALREADY_EXISTS",
          "An account with this email already exists.",
        );
      }
      throw error;
    }

    return this.createAuthResponse(user, refreshToken);
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    const user = await this.repository.findUserByEmail(input.email);
    if (!user || !(await verifyPassword(input.password, user.password_hash))) {
      throw new AuthServiceError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    }

    const refreshToken = generateRefreshToken();
    await this.repository.createRefreshSession(
      user.id,
      randomUUID(),
      hashRefreshToken(refreshToken),
      env.REFRESH_TOKEN_TTL_DAYS,
    );
    return this.createAuthResponse(user, refreshToken);
  }

  async refresh(refreshToken: string): Promise<RefreshResponse> {
    const nextRefreshToken = generateRefreshToken();
    const result = await this.repository.rotateRefreshSession(
      hashRefreshToken(refreshToken),
      hashRefreshToken(nextRefreshToken),
      env.REFRESH_TOKEN_TTL_DAYS,
    );

    if (result.kind === "reuse_detected") {
      throw new AuthServiceError(
        401,
        "REFRESH_TOKEN_REUSE",
        "Refresh token reuse detected. Please sign in again.",
      );
    }
    if (result.kind === "invalid") {
      throw new AuthServiceError(401, "INVALID_REFRESH_TOKEN", "Refresh token is invalid or expired.");
    }

    return {
      access_token: signAccessToken(result.userId),
      refresh_token: nextRefreshToken,
      token_type: "Bearer",
      expires_in: env.JWT_ACCESS_TTL_SECONDS,
    };
  }

  async logout(refreshToken: string): Promise<void> {
    await this.repository.revokeRefreshFamilyByToken(hashRefreshToken(refreshToken));
  }

  async getProfile(userId: string): Promise<UserResponse> {
    const user = await this.repository.findUserById(userId);
    if (!user) {
      throw new AuthServiceError(401, "UNAUTHENTICATED", "User account is unavailable.");
    }
    return this.toUserResponse(user);
  }

  async updateProfile(userId: string, input: ProfileUpdateInput): Promise<UserResponse> {
    const hasChanges = input.timezone !== undefined || input.display_name !== undefined;
    const user = hasChanges
      ? await this.repository.updateProfile(userId, {
          timezone: input.timezone,
          displayName: input.display_name,
        })
      : await this.repository.findUserById(userId);
    if (!user) {
      throw new AuthServiceError(401, "UNAUTHENTICATED", "User account is unavailable.");
    }
    return this.toUserResponse(user);
  }

  private createAuthResponse(user: UserRecord, refreshToken: string): AuthResponse {
    return {
      user: this.toUserResponse(user),
      access_token: signAccessToken(user.id),
      refresh_token: refreshToken,
      token_type: "Bearer",
      expires_in: env.JWT_ACCESS_TTL_SECONDS,
    };
  }

  private toUserResponse(user: UserRecord): UserResponse {
    return {
      id: user.id,
      email: user.email,
      display_name: user.display_name,
      currency_code: user.currency_code,
      timezone: user.timezone,
      created_at: user.created_at.toISOString(),
    };
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505";
}

export const authService = new AuthService();
