import * as SecureStore from "expo-secure-store";
import { APP_NAME } from "../../shared/constants/app";

const ACCESS_TOKEN_KEY = `${APP_NAME}.access_token`;
const REFRESH_TOKEN_KEY = `${APP_NAME}.refresh_token`;

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

let tokens: SessionTokens | null = null;
let sessionExpiredHandler: (() => void | Promise<void>) | null = null;

export async function readSessionTokens(): Promise<SessionTokens | null> {
  const [accessToken, refreshToken] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
  ]);
  if (!accessToken || !refreshToken) {
    tokens = null;
    if (accessToken || refreshToken) {
      await clearSessionTokens();
    }
    return null;
  }
  tokens = { accessToken, refreshToken };
  return tokens;
}

export function getAccessToken(): string | null {
  return tokens?.accessToken ?? null;
}

export function getRefreshToken(): string | null {
  return tokens?.refreshToken ?? null;
}

export async function saveSessionTokens(nextTokens: SessionTokens): Promise<void> {
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, nextTokens.refreshToken);
  await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, nextTokens.accessToken);
  tokens = nextTokens;
}

export async function clearSessionTokens(): Promise<void> {
  tokens = null;
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
  ]);
}

export function setSessionExpiredHandler(
  handler: (() => void | Promise<void>) | null,
): void {
  sessionExpiredHandler = handler;
}

export async function notifySessionExpired(): Promise<void> {
  await sessionExpiredHandler?.();
}
