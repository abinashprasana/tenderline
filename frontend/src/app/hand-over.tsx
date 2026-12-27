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
const MAX_BLOCKED = 3;

/** Asks for /v1/metadata and not /healthz: ad blockers take a request with that name for tracking and stop it. */
async function ask(signal: AbortSignal): Promise<"up" | "asleep" | "blocked"> {
  let response: Response;
  try {
    response = await fetch("/v1/metadata", { cache: "no-store", signal });
  } catch {
    return "blocked"; // this same address served the page, so something in the browser is in the way
  }
  // A host may answer for a sleeping server with a page of its own, so the body has to be the server's.
  const body = (await response.json().catch(() => null)) as { name?: string } | null;
  return response.ok && body?.name === "tenderline" ? "up" : "asleep";
}

/** Waits on Tenderline's own loading screen until the server is up, then opens the same page there. */
export function HandOver({ appUrl, go = openPage }: { appUrl: string; go?: (url: string) => void }) {
  const href = useRouterState({ select: (state) => state.location.href });
  useEffect(() => {
    const stop = new AbortController();
    let timer: number | undefined;
    let blocked = 0;
    const leave = () => {
      if (stop.signal.aborted) return;
      stop.abort();
      window.clearTimeout(timer);
      window.clearTimeout(giveUp);
      go(appUrl + href);
    };
    const giveUp = window.setTimeout(leave, GIVE_UP_MS);
    const check = async () => {
      const answer = await ask(stop.signal);
      if (answer === "blocked") blocked += 1;
      if (answer === "up" || blocked >= MAX_BLOCKED) leave();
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
