import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getSession, setSession } from "./session";
import { useSessionKeeper } from "./use-session";

const MINUTE = 60_000;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const token = (expiresAt: number) => `h.${btoa(JSON.stringify({ exp: Math.floor(expiresAt / 1000) }))}.s`;

beforeEach(() => {
  vi.useFakeTimers();
  setSession({ token: "old", userId: "u1", login: "ada", expiresAt: Date.now() + 6 * MINUTE });
});
afterEach(() => {
  cleanup();
  setSession(null);
});

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("renewing the session", () => {
  it("survives an outage and renews when the server is back", async () => {
    let up = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      up ? json(200, { access_token: token(Date.now() + 60 * MINUTE), user_id: "u1", login: "ada" }) : json(502, { error: { code: "bad_gateway" } }),
    );
    const onEnded = vi.fn();
    renderHook(() => useSessionKeeper(onEnded));
    await advance(2 * MINUTE);
    expect(getSession()?.token).toBe("old");
    up = true;
    await advance(MINUTE);
    expect(getSession()?.token).not.toBe("old");
    expect(onEnded).not.toHaveBeenCalled();
  });

  it("does not hammer a server that is down", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"));
    renderHook(() => useSessionKeeper(vi.fn()));
    await advance(5 * MINUTE);
    expect(fetchMock.mock.calls.length).toBeGreaterThan(2);
    expect(fetchMock.mock.calls.length).toBeLessThan(20);
  });

  it("ends at once when the server rejects the token", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(401, { error: { code: "session_expired" } }));
    const onEnded = vi.fn();
    renderHook(() => useSessionKeeper(onEnded));
    await advance(MINUTE + 1000);
    expect(getSession()).toBeNull();
    expect(onEnded).toHaveBeenCalledTimes(1);
  });

  it("ends when the token runs out during the outage", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"));
    const onEnded = vi.fn();
    renderHook(() => useSessionKeeper(onEnded));
    await advance(7 * MINUTE);
    expect(getSession()).toBeNull();
    expect(onEnded).toHaveBeenCalledTimes(1);
  });

  it("ends when the token ran out while nobody was looking", async () => {
    const onEnded = vi.fn();
    renderHook(() => useSessionKeeper(onEnded));
    vi.setSystemTime(Date.now() + 60 * MINUTE); // the laptop slept; the first request on waking finds out
    act(() => void getSession());
    expect(onEnded).toHaveBeenCalledTimes(1);
  });

  it("does not sign back in someone who signed out while a renewal was on its way", async () => {
    let answer: (response: Response) => void = () => {};
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    renderHook(() => useSessionKeeper(vi.fn()));
    await advance(MINUTE + 1000);
    act(() => setSession(null));
    answer(json(200, { access_token: token(Date.now() + 60 * MINUTE), user_id: "u1", login: "ada" }));
    await advance(1000);
    expect(getSession()).toBeNull();
  });
});
