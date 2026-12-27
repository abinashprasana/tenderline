import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";

import { Loading } from "./route-states";

/**
 * Where the real app lives. Set only in the always-on copy of the landing page (render/render.yaml, on the render-deploy branch), whose
 * server may be asleep; everywhere else the app and the landing page share one address and this is empty.
 */
export const APP_URL = import.meta.env.VITE_APP_URL as string | undefined;

const openPage = (url: string) => window.location.replace(url);

const PAUSE_MS = 2_000;
const GIVE_UP_MS = 90_000;

async function awake(signal: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch("/healthz", { cache: "no-store", signal });
    // A host may answer for a sleeping server with a page of its own, so the body has to be the server's.
    return response.ok && ((await response.json()) as { status?: string }).status === "ok";
  } catch {
    return false;
  }
}

/** Waits on Tenderline's own loading screen until the server is up, then opens the same page there. */
export function HandOver({ appUrl, go = openPage }: { appUrl: string; go?: (url: string) => void }) {
  const href = useRouterState({ select: (state) => state.location.href });
  useEffect(() => {
    const stop = new AbortController();
    let timer: number | undefined;
    const leave = () => {
      if (stop.signal.aborted) return;
      stop.abort();
      window.clearTimeout(timer);
      window.clearTimeout(giveUp);
      go(appUrl + href);
    };
    const giveUp = window.setTimeout(leave, GIVE_UP_MS);
    const check = async () => {
      if (await awake(stop.signal)) leave();
      else if (!stop.signal.aborted) timer = window.setTimeout(() => void check(), PAUSE_MS);
    };
    void check();
    return () => {
      stop.abort();
      window.clearTimeout(timer);
      window.clearTimeout(giveUp);
    };
  }, [appUrl, go, href]);
  return <Loading />;
}
