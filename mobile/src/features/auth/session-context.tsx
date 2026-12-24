import { z } from "zod";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from "react";
import { queryClient } from "../../shared/query/query-client";
import {
  ApiHttpError,
  ApiNetworkError,
  apiRequest,
} from "../../shared/api/client";
import {
  AuthResponseSchema,
  UserSchema,
  type AuthResponse,
  type User,
} from "./auth.schemas";
import {
  clearSessionTokens,
  getRefreshToken,
  loadRefreshToken,
  saveSessionTokens,
  setSessionExpiredHandler,
} from "./session-store";

type SessionStatus = "loading" | "authenticated" | "unauthenticated" | "restore-error";

interface SessionContextValue {
  status: SessionStatus;
  user: User | null;
  restoreError: string | null;
  establishSession: (response: AuthResponse) => Promise<void>;
  signOut: () => Promise<boolean>;
  retryRestore: () => void;
  updateUser: (user: User) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<SessionStatus>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreKey, setRestoreKey] = useState(0);

  const expireSession = useCallback(() => {
    queryClient.clear();
    setUser(null);
    setRestoreError(null);
    setStatus("unauthenticated");
  }, []);

  const retryRestore = useCallback(() => {
    setRestoreKey((current) => current + 1);
  }, []);

  useEffect(() => {
    let active = true;
    setSessionExpiredHandler(expireSession);

    void (async () => {
      setStatus("loading");
      setRestoreError(null);
      try {
        const storedRefreshToken = await loadRefreshToken();
        if (!storedRefreshToken) {
          if (active) {
            setUser(null);
            setStatus("unauthenticated");
          }
          return;
        }

        const restoredUser = await apiRequest(
          "/auth/me",
          UserSchema,
          {},
          { authenticated: true },
        );
        if (!active) return;
        if (!restoredUser) {
          setUser(null);
          setStatus("unauthenticated");
          return;
        }
        setUser(restoredUser);
        setStatus("authenticated");
      } catch (error) {
        if (!active) return;
        if (error instanceof ApiHttpError && error.status === 401) {
          setUser(null);
          setStatus("unauthenticated");
          return;
        }
        setRestoreError(
          error instanceof ApiNetworkError
            ? error.message
            : "Could not restore your session. Check your connection and try again.",
        );
        setStatus("restore-error");
      }
    })();

    return () => {
      active = false;
      setSessionExpiredHandler(null);
    };
  }, [expireSession, restoreKey]);

  const establishSession = useCallback(async (response: AuthResponse) => {
    const parsed = AuthResponseSchema.parse(response);
    await saveSessionTokens({
      accessToken: parsed.access_token,
      refreshToken: parsed.refresh_token,
    });
    queryClient.clear();
    setRestoreError(null);
    setUser(parsed.user);
    setStatus("authenticated");
  }, []);

  const signOut = useCallback(async () => {
    let logoutSucceeded = true;
    try {
      const refreshToken = getRefreshToken() ?? await loadRefreshToken();
      if (refreshToken) {
        await apiRequest(
          "/auth/logout",
          z.undefined(),
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ refresh_token: refreshToken }),
          },
        );
      }
    } catch {
      logoutSucceeded = false;
    } finally {
      try {
        await clearSessionTokens();
      } finally {
        queryClient.clear();
        setUser(null);
        setRestoreError(null);
        setStatus("unauthenticated");
      }
    }
    return logoutSucceeded;
  }, []);

  const updateUser = useCallback((nextUser: User) => {
    setUser(nextUser);
    void queryClient.invalidateQueries();
  }, []);

  const value = useMemo(
    () => ({
      status,
      user,
      restoreError,
      establishSession,
      signOut,
      retryRestore,
      updateUser,
    }),
    [
      status,
      user,
      restoreError,
      establishSession,
      signOut,
      retryRestore,
      updateUser,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error("useSession must be used within SessionProvider");
  }
  return context;
}
