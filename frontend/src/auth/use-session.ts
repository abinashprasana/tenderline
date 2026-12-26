import { useEffect, useRef, useSyncExternalStore } from "react";

import { api, unwrap } from "@/api/client";
import { ApiError } from "@/api/errors";

import { getSession, setSession, startSession, subscribe, type Session } from "./session";

export function useSession(): Session | null {
  return useSyncExternalStore(subscribe, getSession, () => null);
}

const REFRESH_BEFORE_MS = 5 * 60_000;
const RETRY_BASE_MS = 2_000;
const RETRY_MAX_MS = 60_000;

/** Doubles from two seconds up to a minute. The random half keeps browsers from all returning at once after an outage. */
function retryDelay(attempt: number): number {
  const ceiling = Math.min(RETRY_BASE_MS * 2 ** attempt, RETRY_MAX_MS);
  return ceiling / 2 + (Math.random() * ceiling) / 2;
}

/**
 * Renews the token five minutes before it expires, so a working session does not hit the 60-minute wall.
 * The server caps renewal at 12 hours after sign-in; after that the person signs in again.
 *
 * Only a 401 means the server rejected the token. Anything else (no network, a restart, a 502) says nothing
 * about it, so renewal is tried again until the token itself runs out.
 */
export function useSessionKeeper(onEnded: () => void): void {
  const session = useSession();

  // A session can also run out unnoticed, for example while a laptop sleeps. Signing out on purpose is not that.
  const previous = useRef(session);
  useEffect(() => {
    if (!session && previous.current && previous.current.expiresAt <= Date.now()) onEnded();
    previous.current = session;
  }, [session, onEnded]);

  useEffect(() => {
    if (!session) return;
    const wait = Math.max(session.expiresAt - Date.now() - REFRESH_BEFORE_MS, 5_000);
    let cancelled = false;
    let attempt = 0;
    const renew = async () => {
      try {
        const fresh = await unwrap(api.POST("/v1/auth/refresh"));
        if (!cancelled) startSession(fresh.access_token, fresh.user_id, fresh.login);
      } catch (error) {
        if (cancelled) return;
        const left = session.expiresAt - Date.now();
        if (left <= 0) {
          setSession(null);
        } else if (error instanceof ApiError && error.status === 401) {
          setSession(null);
          onEnded();
        } else {
          timer = window.setTimeout(renew, Math.min(retryDelay(attempt++), left));
        }
      }
    };
    let timer = window.setTimeout(renew, wait);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [session, onEnded]);
}
