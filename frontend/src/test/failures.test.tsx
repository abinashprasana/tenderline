import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { failure, inDays, opportunity, page, renderApp, type Routes } from "./render-app";

vi.setConfig({ testTimeout: 15_000 });
const SOON = { timeout: 8_000 };

afterEach(() => {
  toast.dismiss();
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const broken = () => failure(500, "server_error");
const notice = (id: string) => ({
  id, title: `Notice ${id}`, buyer_name: "HSE", estimated_value: null, currency: "EUR", country: "IRL", cpv_codes: [], source_url: null,
  source: "ted", source_id: "x", status: "open", deadline_at: inDays(20), publication_date: "2026-12-01", current_version: 1, notice_type: "cn", summary: "",
});

describe("when the API fails, the screen says so", () => {
  it("Today does not claim there are no deadlines, activity or next step", async () => {
    renderApp("", { "GET /o/deadlines": broken, "GET /o/audit-log": broken });
    await waitFor(() => expect(screen.getAllByRole("alert").length).toBeGreaterThanOrEqual(3), SOON);
    expect(screen.queryByText("No deadlines in the next 30 days")).toBeNull();
    expect(screen.queryByText("No activity yet")).toBeNull();
  });

  it("Today recovers in place when the failed part is retried", async () => {
    const { table } = renderApp("", { "GET /o/deadlines": broken });
    const retry = await screen.findAllByRole("button", { name: "Try again" }, SOON);
    table["GET /o/deadlines"] = () => ({ body: [] });
    await userEvent.click(retry[0]!);
    expect(await screen.findByText("No deadlines in the next 30 days", {}, SOON)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("members, tender history and notice versions show the failure too", async () => {
    renderApp("/settings", { "GET /o/members": broken });
    expect(await screen.findByRole("alert", {}, SOON)).toBeTruthy();
    cleanup();
    renderApp("/opportunities/opp-1", { "GET /o/opportunities/opp-1": () => ({ body: opportunity(1) }), "GET /v1/notices/notice-1": () => ({ body: notice("notice-1") }), "GET /o/audit-log": broken });
    expect(await screen.findByRole("alert", {}, SOON)).toBeTruthy();
    cleanup();
    renderApp("/notices?notice=notice-1", { "GET /v1/notices/notice-1": () => ({ body: notice("notice-1") }), "GET /v1/notices/notice-1/versions": broken });
    expect(await screen.findByRole("alert", {}, SOON)).toBeTruthy();
  });

  it("'Try again' loads the page once the API is back", async () => {
    const { table } = renderApp("", { "GET /v1/organisations": () => failure(502, "bad_gateway") });
    const retry = await screen.findByRole("button", { name: "Try again" }, SOON);
    table["GET /v1/organisations"] = () => ({ body: [{ id: "11111111-1111-4111-8111-111111111111", name: "Acme", slug: "acme", role: "owner" }] });
    await userEvent.click(retry);
    expect(await screen.findByRole("heading", { name: /Ada/ }, SOON)).toBeTruthy();
  });
});

describe("a failed background refresh", () => {
  it("leaves the pipeline on screen", async () => {
    const { table, queryClient } = renderApp("/opportunities");
    await screen.findByText("Tender number 1", {}, SOON);
    table["GET /o/opportunities"] = broken;
    await queryClient.refetchQueries({ queryKey: ["org"] });
    expect(screen.getByText("Tender number 1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});

describe("one failure, one message", () => {
  const toasts = () => [...document.querySelectorAll("[data-sonner-toast]")].map((node) => node.textContent);

  it("a refused pipeline move explains itself once", async () => {
    renderApp("/opportunities", { "PATCH /o/opportunities/opp-1/status": () => failure(409, "invalid_transition") });
    await userEvent.click(await screen.findByRole("button", { name: /^Move / }, SOON));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Bidding" }));
    await waitFor(() => expect(toasts().join()).toContain("Someone changed this opportunity meanwhile"));
    expect(toasts()).toHaveLength(1);
  });

  it("an unknown member is explained beside the field only", async () => {
    renderApp("/settings", { "POST /o/members": () => failure(404, "not_found") });
    await userEvent.type(await screen.findByLabelText("GitHub login", {}, SOON), "ghost{Enter}");
    expect(await screen.findByText(/No one with that GitHub login/)).toBeTruthy();
    expect(toasts()).toHaveLength(0);
  });
});

describe("more than 200 tracked tenders", () => {
  const first = Array.from({ length: 200 }, (_, i) => opportunity(i + 1));
  const routes: Routes = {
    "GET /o/opportunities": (url) => {
      const id = url.searchParams.get("notice_id");
      if (id) return page([...first, opportunity(201)].filter((o) => o.notice_id === id));
      return url.searchParams.get("cursor") ? page([opportunity(201)]) : page(first, "next");
    },
  };

  it("the pipeline shows the 201st", async () => {
    renderApp("/opportunities", routes);
    expect(await screen.findByText("Tender number 201", {}, SOON)).toBeTruthy();
  });

  it("its notice says it is already tracked", async () => {
    renderApp("/notices?notice=notice-201", { ...routes, "GET /v1/notices/notice-201": () => ({ body: notice("notice-201") }), "GET /v1/notices/notice-201/versions": () => ({ body: [] }) });
    expect(await screen.findByRole("link", { name: /In your pipeline/ }, SOON)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Track this notice" })).toBeNull();
  });
});

describe("approve all", () => {
  const proposal = (id: string, action: string) => ({
    id, notice_id: "notice-1", match_id: "m1", notice_title: "Cloud hosting", notice_deadline_at: inDays(20), notice_version: 1, action_type: action, payload: {},
    rationale: null, status: "pending", fit_score: 80, created_at: inDays(-1), decided_at: null, executed_at: null, assessment: null, approval: null, result: null,
  });
  const all = [proposal("p1", "create_opportunity"), proposal("p2", "mark_no_bid"), proposal("p3", "assign_reviewer")];

  /** `refused` stay undecided with a server error; `gone` were decided by someone else, so they leave the list too. */
  function decide({ refused = [], gone = [] }: { refused?: string[]; gone?: string[] }) {
    let left = all;
    const routes: Routes = { "GET /o/agent-proposals": (url) => (url.searchParams.get("status") === "pending" ? page(left) : page(all)), "GET /v1/notices/notice-1": () => ({ body: notice("notice-1") }) };
    for (const p of all) {
      routes[`GET /o/agent-proposals/${p.id}`] = () => ({ body: { ...p, status: "executed" } });
      routes[`POST /o/agent-proposals/${p.id}/approve`] = () => {
        if (refused.includes(p.id)) return failure(503, "workflows_unavailable");
        left = left.filter((other) => other.id !== p.id);
        return gone.includes(p.id) ? failure(409, "already_decided") : { body: { ...p, status: "approved" } };
      };
    }
    return routes;
  }

  async function approveAll(routes: Routes) {
    const app = renderApp("/approvals", routes);
    await userEvent.click(await screen.findByRole("button", { name: "Approve all (3)" }, SOON));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Approve all" }));
    return app;
  }
  const settled = () => new Promise((resolve) => setTimeout(resolve, 400));

  it("keeps the result on screen when one action fails", async () => {
    await approveAll(decide({ refused: ["p3"] }));
    expect(await screen.findByText(/Background processing is restarting/, {}, SOON)).toBeTruthy();
    await settled(); // the list has refreshed by now and only one action is left
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/Background processing is restarting/)).toBeTruthy();
    expect(within(dialog).getAllByText("Approved.")).toHaveLength(2);
    await userEvent.click(within(dialog).getAllByRole("button", { name: "Close" })[0]!);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(1)); // the refused one
  });

  it("keeps the result even when the whole notice leaves the list", async () => {
    await approveAll(decide({ gone: ["p3"] }));
    expect(await screen.findByText(/Someone has already decided/, {}, SOON)).toBeTruthy();
    await settled();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/Someone has already decided/)).toBeTruthy();
    await userEvent.click(within(dialog).getAllByRole("button", { name: "Close" })[0]!);
    expect(await screen.findByText(/Nothing left on your desk/, {}, SOON)).toBeTruthy();
  });
});

describe("before the first collection, empty lists say when notices will arrive", () => {
  const soon = /not collected any notices yet.*every day at 06:00 UTC/;
  const collected = () => ({ body: [{ id: "r1", source: "ted", status: "ok", started_at: inDays(-1), finished_at: inDays(-1), notices_new: 3, notices_seen: 3, notices_updated: 0, notices_skipped: 0 }] });

  it.each(["/notices", "/matches"])("%s", async (path) => {
    renderApp(path);
    expect(await screen.findByText(soon, {}, SOON)).toBeTruthy();
    cleanup();
    renderApp(path, { "GET /v1/ingestion-runs": collected });
    expect(await screen.findByText(/No notices collected yet|No matched notices yet/, {}, SOON)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(soon)).toBeNull(), SOON);
  });
});
