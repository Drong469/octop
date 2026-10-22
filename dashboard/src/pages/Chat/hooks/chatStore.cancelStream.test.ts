import { afterEach, describe, expect, it } from "vitest";

import {
  cancelStream,
  getSnapshot,
  onStreamEvent,
  removeSession,
  sendTurn,
} from "./chatStore";

const SESSION = "test-cancel-announces-cancel";

describe("cancelStream", () => {
  afterEach(() => {
    removeSession(SESSION);
  });

  it("announces a cancellation so list badges stop spinning", async () => {
    const kinds: string[] = [];
    const off = onStreamEvent((event) => {
      if (event.sessionId === SESSION) kinds.push(event.kind);
    });

    const turn = sendTurn(SESSION, "hi", "agent-1", "", undefined);
    expect(getSnapshot(SESSION).isStreaming).toBe(true);
    expect(kinds).toEqual(["streamStart"]);

    cancelStream(SESSION);
    // Asserted synchronously: a failed turn also ends the stream later, which
    // would hide a missing announcement from cancel itself.
    expect(kinds).toContain("streamCancelled");

    off();
    await turn.catch(() => {});
  });
});
