/**
 * Threads the user stopped by hand.
 *
 * The session list carries a server-side `turn_active` flag that only clears
 * once the harness has actually unwound — a long tool call or provider stream
 * can keep it true for a while, leaving the sidebar badge spinning after the
 * user pressed stop. Remembering the cancellation locally lets the list show
 * "idle" immediately; a new turn on the same thread clears the mark.
 */
import { useEffect, useState } from "react";

import { onStreamEvent } from "./chatStore";

export function useLocallyEndedSessions(): ReadonlySet<string> {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    return onStreamEvent((event) => {
      if (event.kind === "streamCancelled") {
        setIds((prev) => {
          if (prev.has(event.sessionId)) return prev;
          const next = new Set(prev);
          next.add(event.sessionId);
          return next;
        });
        return;
      }

      if (event.kind === "streamStart") {
        setIds((prev) => {
          if (!prev.has(event.sessionId)) return prev;
          const next = new Set(prev);
          next.delete(event.sessionId);
          return next;
        });
      }
    });
  }, []);

  return ids;
}
