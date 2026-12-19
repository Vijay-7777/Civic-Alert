import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { SessionUser } from "./types";

interface Session {
  user: SessionUser;
}

interface SessionContextValue {
  data: Session | null;
  status: "loading" | "authenticated" | "unauthenticated";
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  // undefined = still loading
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    fetch("/api/auth/session")
      .then((res) => res.json())
      .then((data) => setSession(data.user ? { user: data.user } : null))
      .catch(() => setSession(null));
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const res = await fetch("/api/auth/signin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Could not sign in. Please try again.");
    setSession({ user: data.user });
  }, []);

  const signOut = useCallback(async () => {
    const res = await fetch("/api/auth/signout", { method: "POST" });
    if (res.ok) setSession(null);
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      data: session ?? null,
      status: session === undefined ? "loading" : session ? "authenticated" : "unauthenticated",
      signIn,
      signOut,
    }),
    [session, signIn, signOut]
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}
