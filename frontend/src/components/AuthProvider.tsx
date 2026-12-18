"use client";

import type { Session, User } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { UNAUTHORIZED_EVENT, getDocuments } from "@/lib/api";
import { ApiError, toApiError } from "@/lib/errors";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase";
import type { UserRole } from "@/lib/types";

export type AuthStatus = "loading" | "unauthenticated" | "authenticated";

interface AuthContextValue {
  status: AuthStatus;
  session: Session | null;
  user: User | null;
  token: string | null;
  role: UserRole | null;
  roleLoading: boolean;
  backendAuthError: ApiError | null;
  clearBackendAuthError: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return context;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [role, setRole] = useState<UserRole | null>(null);
  const [roleLoading, setRoleLoading] = useState(false);
  const [backendAuthError, setBackendAuthError] = useState<ApiError | null>(null);
  const checkingUnauthorizedRef = useRef(false);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setInitializing(false);
      return;
    }

    const supabase = getSupabaseBrowserClient();
    let active = true;
    const hasOAuthCallback =
      typeof window !== "undefined" &&
      (new URLSearchParams(window.location.search).has("code") ||
        window.location.hash.includes("access_token="));

    let callbackFallbackTimer: ReturnType<typeof setTimeout> | null = null;
    if (hasOAuthCallback) {
      callbackFallbackTimer = setTimeout(() => {
        if (active) {
          setInitializing(false);
        }
      }, 5000);
    }

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) {
          return;
        }
        if (data.session) {
          if (callbackFallbackTimer) {
            clearTimeout(callbackFallbackTimer);
          }
          setSession(data.session);
          setInitializing(false);
          return;
        }
        if (!hasOAuthCallback) {
          setSession(null);
          setInitializing(false);
        }
      })
      .catch(() => {
        if (active) {
          if (callbackFallbackTimer) {
            clearTimeout(callbackFallbackTimer);
          }
          setSession(null);
          setInitializing(false);
        }
      });

    const { data: subscriptionData } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) {
        return;
      }
      if (callbackFallbackTimer) {
        clearTimeout(callbackFallbackTimer);
      }
      setSession(nextSession);
      setInitializing(false);
    });

    return () => {
      active = false;
      if (callbackFallbackTimer) {
        clearTimeout(callbackFallbackTimer);
      }
      subscriptionData.subscription.unsubscribe();
    };
  }, []);

  const accessToken = session?.access_token ?? null;
  const userId = session?.user.id ?? null;

  useEffect(() => {
    let cancelled = false;
    if (!accessToken || !userId) {
      setRole(null);
      setRoleLoading(false);
      return;
    }

    setRoleLoading(true);
    getDocuments(accessToken)
      .then((documents) => {
        if (cancelled) {
          return;
        }
        const isAdmin = documents.some((document) => document.access_level === "it_admin");
        setRole(isAdmin ? "it_admin" : "employee");
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        const apiError = toApiError(error);
        if (apiError.status !== 401) {
          setRole(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setRoleLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [accessToken, userId]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      return;
    }
    const handleUnauthorized = (event: Event) => {
      if (checkingUnauthorizedRef.current) {
        return;
      }
      checkingUnauthorizedRef.current = true;
      const detail = event instanceof CustomEvent ? (event.detail as ApiError | undefined) : undefined;
      const supabase = getSupabaseBrowserClient();
      void supabase.auth
        .getSession()
        .then(({ data }) => {
          if (data.session === null) {
            setSession(null);
            setRole(null);
            setBackendAuthError(null);
            router.replace("/login");
            return;
          }
          setBackendAuthError(
            new ApiError(
              401,
              detail?.code ?? "UNAUTHORIZED",
              "Backend rejected session (401)",
              detail?.requestId ?? null,
              null,
            ),
          );
        })
        .catch(() => {
          setBackendAuthError(
            new ApiError(
              401,
              detail?.code ?? "UNAUTHORIZED",
              "Backend rejected session (401)",
              detail?.requestId ?? null,
              null,
            ),
          );
        })
        .finally(() => {
          checkingUnauthorizedRef.current = false;
        });
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [router]);

  const clearBackendAuthError = useCallback(() => {
    setBackendAuthError(null);
  }, []);

  const signOut = useCallback(async () => {
    if (isSupabaseConfigured) {
      try {
        await getSupabaseBrowserClient().auth.signOut();
      } catch {
        // Local sign-out still clears the session state and returns to login.
      }
    }
    setSession(null);
    setRole(null);
    router.replace("/login");
  }, [router]);

  const status: AuthStatus = initializing
    ? "loading"
    : session
      ? "authenticated"
      : "unauthenticated";

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      user: session?.user ?? null,
      token: accessToken,
      role,
      roleLoading,
      backendAuthError,
      clearBackendAuthError,
      signOut,
    }),
    [status, session, accessToken, role, roleLoading, backendAuthError, clearBackendAuthError, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
