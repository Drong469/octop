import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { StreamEvent } from "./chatStore";
import { useLocallyEndedSessions } from "./useLocallyEndedSessions";

let listener: ((event: StreamEvent) => void) | null = null;

vi.mock("./chatStore", () => ({
  onStreamEvent: (fn: (event: StreamEvent) => void) => {
    listener = fn;
    return () => {
      listener = null;
    };
  },
}));

describe("useLocallyEndedSessions", () => {
  afterEach(() => {
    listener = null;
  });

  it("marks a cancelled thread as ended and clears it when a new turn starts", () => {
    const { result } = renderHook(() => useLocallyEndedSessions());
    expect(result.current.has("thr_1")).toBe(false);

    act(() => {
      listener?.({ kind: "streamCancelled", sessionId: "thr_1" });
    });
    expect(result.current.has("thr_1")).toBe(true);

    act(() => {
      listener?.({ kind: "streamStart", sessionId: "thr_1" });
    });
    expect(result.current.has("thr_1")).toBe(false);
  });
});
