import { describe, expect, it } from "vitest";

import { findConflict } from "./conflicts";

const bindings = {
  "new-chat": "Ctrl+N",
  "toggle-sidebar": "Ctrl+B",
  "font-reset": null,
};

describe("findConflict", () => {
  it("names the action that already owns the accelerator", () => {
    expect(findConflict(bindings, "toggle-sidebar", "Ctrl+N")).toBe("new-chat");
  });

  it("stays quiet for a free key or when an action re-records its own key", () => {
    expect(findConflict(bindings, "font-reset", "Ctrl+0")).toBeNull();
    expect(findConflict(bindings, "new-chat", "Ctrl+N")).toBeNull();
  });
});
