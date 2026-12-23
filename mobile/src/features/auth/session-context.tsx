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
import { apiRequest } from "../../shared/api/client";
import {
  AuthResponseSchema,
  UserSchema,
  type AuthResponse,
  type User,
} from "./auth.schemas";
import {
  clearSessionTokens,
  readSessionTokens,
  saveSessionTokens,
  setSessionExpiredHandler,
} from "./session-store";

type SessionStatus = "loading" | "authenticated" | "unauthenticated";

interface SessionContextValue {
  status: SessionStatus;
  user: User | null;
  establishSession: (response: AuthResponse) => Promise<void>;
  signOut: () => Promise<boolean>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<SessionStatus>("loading");
  const [user, setUser] = useState<User | null>(null);

  const expireSession = useCallback(() => {
    queryClient.clear();
    setUser(null);
    setStatus("unauthenticated");
  }, []);

  useEffect(() => {
    let active = true;
    setSessionExpiredHandler(expireSession);

    void (async () => {
      try {
        const tokens = await readSessionTokens();
        if (!tokens) {
          if (active) setStatus("unauthenticated");
          return;
        }

        const restoredUser = await apiRequest(
          "/auth/me",
          UserSchema,
          {},
          { authenticated: true },
        );
        if (active) {
          setUser(restoredUser ?? null);
          setStatus(restoredUser ? "authenticated" : "unauthenticated");
        }
      } catch {
        if (active) {
          setUser(null);
          setStatus("unauthenticated");
        }
      }
    })();

    return () => {
      active = false;
      setSessionExpiredHandler(null);
    };
  }, [expireSession]);

  const establishSession = useCallback(async (response: AuthResponse) => {
    const parsed = AuthResponseSchema.parse(response);
    await saveSessionTokens({
      accessToken: parsed.access_token,
      refreshToken: parsed.refresh_token,
    });
    queryClient.clear();
    setUser(parsed.user);
    setStatus("authenticated");
  }, []);

  const signOut = useCallback(async () => {
    let logoutSucceeded = true;
    try {
      const tokens = await readSessionTokens();
      if (tokens) {
        await apiRequest(
          "/auth/logout",
          z.undefined(),
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ refresh_token: tokens.refreshToken }),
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
        setStatus("unauthenticated");
      }
    }
    return logoutSucceeded;
  }, []);

  const value = useMemo(
    () => ({ status, user, establishSession, signOut }),
    [status, user, establishSession, signOut],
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
