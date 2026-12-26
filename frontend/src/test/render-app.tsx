import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, render } from "@testing-library/react";
import { vi } from "vitest";

import { makeQueryClient } from "@/api/query-client";
import { setSession } from "@/auth/session";
import { makeRouter } from "@/router";

export const ORG = "11111111-1111-4111-8111-111111111111";

type Reply = { status?: number; body?: unknown };
type Handler = (url: URL, request: Request) => Reply | Promise<Reply>;
export type Routes = Record<string, Handler>;

export const failure = (status: number, code: string): Reply => ({ status, body: { error: { code, message: code } } });
export const page = (items: unknown[], next_cursor: string | null = null): Reply => ({ body: { items, next_cursor } });
export const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

export const opportunity = (n: number, over: object = {}) => ({
  id: `opp-${n}`, notice_id: `notice-${n}`, notice_title: `Tender number ${n}`, status: "new", outcome: null,
  assigned_reviewer_id: null, flags: {}, workflow_id: null, closed_at: null, created_at: inDays(-1),
  allowed_transitions: ["bid", "no_bid"], next_deadline: null, pending_proposals: 0, deadlines: [], ...over,
});

export const SUMMARY = {
  notices_awaiting_decision: 0, proposals_pending: 0, decisions_today: 0, decisions_last_7_days: 0,
  matches_awaiting_assessment: 0, opportunities_open: 1, opportunities_by_status: { new: 1 }, deadlines_next_7_days: 0,
  deadlines_next_30_days: 0, notices_ingested_24h: 0, fit_score_histogram: [], last_ingestion: null, generated_at: inDays(0),
};

/** Answers every endpoint the app shell needs; `/o` stands for this organisation's path. Tests override what they need. */
const DEFAULTS: Routes = {
  "GET /v1/organisations": () => ({ body: [{ id: ORG, name: "Acme", slug: "acme", role: "owner" }] }),
  "GET /v1/ingestion-runs": () => ({ body: [] }),
  "GET /v1/metadata": () => ({ body: { ingest_cron: "0 6 * * *" } }),
  "GET /v1/cpv-codes": () => ({ body: [] }),
  "GET /v1/notices": () => page([]),
  "GET /o": () => ({ body: { id: ORG, name: "Acme", timezone: "Europe/Dublin", profile: {} } }),
  "GET /o/summary": () => ({ body: SUMMARY }),
  "GET /o/members": () => ({ body: [{ user_id: "u1", login: "ada", name: "Ada", role: "owner" }] }),
  "GET /o/opportunities": () => page([opportunity(1)]),
  "GET /o/deadlines": () => ({ body: [] }),
  "GET /o/agent-proposals": () => page([]),
  "GET /o/matches": () => page([]),
  "GET /o/saved-searches": () => page([]),
  "GET /o/audit-log": () => page([]),
};

/** What jsdom lacks and the app uses. */
function stubBrowser() {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("scrollTo", () => {});
  Element.prototype.scrollIntoView = () => {};
  Element.prototype.hasPointerCapture = () => false;
}

/** Starts the real router and screens at `path` (inside the test organisation) against a fake API. */
export function renderApp(path: string, routes: Routes = {}) {
  stubBrowser();
  localStorage.setItem("tenderline.tip.guide.hidden", "1");
  setSession({ token: "a.b.c", userId: "u1", login: "ada", expiresAt: Date.now() + 3_600_000 });
  const table = { ...DEFAULTS, ...routes };
  const requests: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const request = input as Request;
    const url = new URL(request.url);
    const key = `${request.method} ${url.pathname.replace(`/v1/organisations/${ORG}`, "/o")}`;
    requests.push(key + url.search);
    const { status = 200, body } = (await table[key]?.(url, request)) ?? failure(404, "not_found");
    return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  });
  window.history.replaceState(null, "", `/o/${ORG}${path}`);
  const queryClient = makeQueryClient();
  // Failures should surface at once in tests, not after the app's two polite retries.
  queryClient.setDefaultOptions({ queries: { ...queryClient.getDefaultOptions().queries, retry: false } });
  const router = makeRouter(queryClient);
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { table, requests, router, queryClient, unmount: cleanup };
}
