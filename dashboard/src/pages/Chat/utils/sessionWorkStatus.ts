/** Sidebar thread work status. Idle (done) is the default and has no badge. */
export type SessionWorkStatus = "working" | "waiting" | "idle";

export function resolveSessionWorkStatus(
  session: { id: string; turnActive?: boolean; awaitingUser?: boolean },
  liveWorkingIds: ReadonlySet<string>,
  locallyEndedIds?: ReadonlySet<string>,
): SessionWorkStatus {
  // The server keeps `turnActive` true until the harness unwinds; the user
  // already stopped, so trust the local mark over that stale flag.
  if (locallyEndedIds?.has(session.id)) {
    return session.awaitingUser ? "waiting" : "idle";
  }
  if (liveWorkingIds.has(session.id) || session.turnActive) return "working";
  if (session.awaitingUser) return "waiting";
  return "idle";
}
