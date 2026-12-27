import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { HandOver } from "./hand-over";

const APP = "https://app.example";
const go = vi.fn();

const up = () => Response.json({ name: "tenderline" });
const asleep = () => new Response("<h1>Application loading</h1>", { status: 503 });

async function open(path: string, answer: () => Response | Promise<Response>) {
  const calls = vi.spyOn(globalThis, "fetch").mockImplementation(async () => answer());
  const routeTree = createRootRoute({ component: () => <HandOver appUrl={APP} go={go} />, notFoundComponent: () => null });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  const view = render(<RouterProvider router={router} />);
  await vi.advanceTimersByTimeAsync(100);
  return { calls, ...view };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  go.mockReset();
});

it("opens the same page on the server as soon as it is up", async () => {
  await open("/sign-in?next=%2Fapp", up);
  expect(go).toHaveBeenCalledExactlyOnceWith(`${APP}/sign-in?next=%2Fapp`);
});

it("shows our own waiting screen while the server sleeps, and leaves when it wakes", async () => {
  let answer = asleep;
  await open("/sign-in", () => answer());
  await vi.advanceTimersByTimeAsync(20_000);
  expect(go).not.toHaveBeenCalled();
  expect(screen.getByText("Getting your desk ready")).toBeTruthy();
  expect(screen.getByText(/The server is waking up/)).toBeTruthy();
  answer = up;
  await vi.advanceTimersByTimeAsync(2_000);
  expect(go).toHaveBeenCalledExactlyOnceWith(`${APP}/sign-in`);
});

it("is not fooled by a host that answers 200 with its own page", async () => {
  await open("/sign-in", () => new Response("<h1>Application loading</h1>"));
  await vi.advanceTimersByTimeAsync(10_000);
  expect(go).not.toHaveBeenCalled();
});

it("does not keep people waiting when an ad blocker stops the request", async () => {
  await open("/sign-in", () => Promise.reject(new TypeError("Failed to fetch")));
  expect(go).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(go).toHaveBeenCalledExactlyOnceWith(`${APP}/sign-in`);
});

it("goes anyway after a minute and a half without an answer", async () => {
  await open("/sign-in", () => new Promise<Response>(() => {}));
  await vi.advanceTimersByTimeAsync(89_000);
  expect(go).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2_000);
  expect(go).toHaveBeenCalledOnce();
});

it("stops when the visitor goes back to the landing page", async () => {
  const { calls, unmount } = await open("/sign-in", asleep);
  unmount();
  const before = calls.mock.calls.length;
  await vi.advanceTimersByTimeAsync(120_000);
  expect(calls.mock.calls.length).toBe(before);
  expect(go).not.toHaveBeenCalled();
});
