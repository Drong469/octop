import { afterEach, describe, expect, it, vi } from "vitest";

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

  it("drops a stale done frame from the socket it replaced", async () => {
    const sockets: InstanceType<typeof FakeSocket>[] = [];
    class FakeSocket {
      static readonly CONNECTING = 0;
      static readonly OPEN = 1;
      static readonly CLOSING = 2;
      static readonly CLOSED = 3;
      readyState = FakeSocket.CONNECTING;
      onopen: (() => void) | null = null;
      onmessage: ((event: { data: string }) => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;
      constructor(_url: string) {
        sockets.push(this);
        queueMicrotask(() => {
          this.readyState = FakeSocket.OPEN;
          this.onopen?.();
        });
      }
      send(_data: string) {}
      close() {
        this.readyState = FakeSocket.CLOSED;
        this.onclose?.();
      }
    }
    vi.stubGlobal("WebSocket", FakeSocket);
    const deliver = (socket: InstanceType<typeof FakeSocket>, frame: object) =>
      socket.onmessage?.({ data: JSON.stringify(frame) });

    const first = sendTurn(SESSION, "first", "agent-1", "");
    await Promise.resolve();
    const socketA = sockets[0]!;
    deliver(socketA, { type: "token", content: "半截回答" });
    expect(getSnapshot(SESSION).isStreaming).toBe(true);

    cancelStream(SESSION);
    expect(getSnapshot(SESSION).isStreaming).toBe(false);

    const second = sendTurn(SESSION, "second", "agent-1", "");
    await Promise.resolve();
    const socketB = sockets[1]!;
    expect(socketA.readyState).toBe(FakeSocket.CLOSED);

    deliver(socketB, { type: "token", content: "新的回答" });
    // The cancelled turn's terminal frame arrives late on the dead socket.
    deliver(socketA, { type: "done" });

    const snap = getSnapshot(SESSION);
    expect(snap.isStreaming).toBe(true);
    expect(
      snap.messages.find((m) => m.content.includes("新的回答"))?.status,
    ).toBe("streaming");

    cancelStream(SESSION);
    await Promise.allSettled([first, second]);
  });
});
