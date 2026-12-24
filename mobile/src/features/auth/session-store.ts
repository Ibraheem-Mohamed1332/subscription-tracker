import * as SecureStore from "expo-secure-store";
import { APP_NAME } from "../../shared/constants/app";

const REFRESH_TOKEN_KEY = `${APP_NAME}.refresh_token`;

let accessToken: string | null = null;
let refreshToken: string | null = null;
let sessionExpiredHandler: (() => void | Promise<void>) | null = null;

export async function loadRefreshToken(): Promise<string | null> {
  const stored = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  refreshToken = stored && stored.length > 0 ? stored : null;
  return refreshToken;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function getRefreshToken(): string | null {
  return refreshToken;
}

export async function saveSessionTokens(nextTokens: {
  accessToken: string;
  refreshToken: string;
}): Promise<void> {
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, nextTokens.refreshToken);
  refreshToken = nextTokens.refreshToken;
  accessToken = nextTokens.accessToken;
}

export async function clearSessionTokens(): Promise<void> {
  accessToken = null;
  refreshToken = null;
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
}

export function setSessionExpiredHandler(
  handler: (() => void | Promise<void>) | null,
): void {
  sessionExpiredHandler = handler;
}

export async function notifySessionExpired(): Promise<void> {
  await sessionExpiredHandler?.();
}
