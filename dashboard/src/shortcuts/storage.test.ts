import { describe, expect, it } from "vitest";

import {
  SHORTCUT_STORAGE_KEY,
  createDefaultConfig,
  loadShortcutConfig,
  mergeConfig,
  saveShortcutConfig,
} from "./storage";

describe("mergeConfig", () => {
  it("falls back to the full default table when nothing is stored", () => {
    const config = mergeConfig(null);

    expect(config.version).toBe(1);
    expect(Object.keys(config.bindings)).toHaveLength(9);
    expect(config.bindings["open-settings"]).toBe("Ctrl+,");
    expect(config.bindings["newline"]).toBe("Shift+Enter");
  });

  it("keeps customised keys, fills missing ones, and drops unknown actions", () => {
    const config = mergeConfig({
      version: 1,
      bindings: {
        "new-chat": "Ctrl+Shift+N",
        "font-reset": null,
        "ghost-action": "Ctrl+G",
      },
    });

    expect(config.bindings["new-chat"]).toBe("Ctrl+Shift+N");
    expect(config.bindings["font-reset"]).toBeNull();
    expect(config.bindings["toggle-sidebar"]).toBe("Ctrl+B");
    expect("ghost-action" in config.bindings).toBe(false);
  });

  it("falls back to the default for values that cannot be an accelerator", () => {
    const config = mergeConfig({
      version: 1,
      bindings: { "new-chat": "", "toggle-sidebar": 123 },
    });

    expect(config.bindings["new-chat"]).toBe("Ctrl+N");
    expect(config.bindings["toggle-sidebar"]).toBe("Ctrl+B");
  });

  it("keeps read-only rows intact: no clearing, no borrowing their keys", () => {
    const config = mergeConfig({
      version: 1,
      bindings: {
        "new-chat": "Enter",
        newline: null,
        "send-message": "Ctrl+E",
      },
    });

    expect(config.bindings["new-chat"]).toBe("Ctrl+N");
    expect(config.bindings["newline"]).toBe("Shift+Enter");
    expect(config.bindings["send-message"]).toBe("Enter");
  });
});

describe("stored namespace", () => {
  it("uses the same key prefix as the other preferences", () => {
    expect(SHORTCUT_STORAGE_KEY).toBe("octop:shortcuts");
  });
});

describe("load and save", () => {
  it("survives unreadable storage and round-trips a custom map", () => {
    const store = new Map<string, string>();
    const read = (key: string) => store.get(key) ?? null;
    const write = (key: string, value: string) => {
      store.set(key, value);
    };

    store.set(SHORTCUT_STORAGE_KEY, "{not json");
    expect(loadShortcutConfig(read).bindings["new-chat"]).toBe("Ctrl+N");

    const custom = createDefaultConfig();
    custom.bindings["new-chat"] = "Ctrl+Shift+N";
    saveShortcutConfig(write, custom);

    expect(loadShortcutConfig(read).bindings["new-chat"]).toBe("Ctrl+Shift+N");
  });
});
