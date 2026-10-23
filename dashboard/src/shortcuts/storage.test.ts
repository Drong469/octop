import { describe, expect, it } from "vitest";

import { defaultBindings } from "./actions";
import {
  SHORTCUT_STORAGE_KEY,
  countChangedBindings,
  createDefaultConfig,
  createLocalStorageStore,
  hasCustomizations,
  loadShortcutConfig,
  mergeConfig,
  saveShortcutConfig,
} from "./storage";

describe("mergeConfig", () => {
  it("falls back to the full default table when nothing is stored", () => {
    const config = mergeConfig(null);

    expect(config.version).toBe(2);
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

describe("legacy migration", () => {
  it("moves both retired defaults for stop-generation to Ctrl+`", () => {
    expect(
      mergeConfig({ version: 1, bindings: { "stop-generation": "Esc" } })
        .bindings["stop-generation"],
    ).toBe("Ctrl+`");

    expect(
      mergeConfig({ version: 1, bindings: { "stop-generation": "Ctrl+." } })
        .bindings["stop-generation"],
    ).toBe("Ctrl+`");
  });

  it("leaves other actions untouched while upgrading", () => {
    const config = mergeConfig({
      version: 1,
      bindings: { "new-chat": "Ctrl+Shift+N" },
    });

    expect(config.bindings["new-chat"]).toBe("Ctrl+Shift+N");
    expect(config.bindings["stop-generation"]).toBe("Ctrl+`");
  });
});

describe("countChangedBindings", () => {
  it("counts how many rows differ from the shipped defaults", () => {
    const bindings = defaultBindings();
    expect(countChangedBindings(bindings)).toBe(0);

    expect(
      countChangedBindings({
        ...bindings,
        "new-chat": "Ctrl+Shift+N",
        "font-reset": null,
      }),
    ).toBe(2);
  });
});

describe("hasCustomizations", () => {
  it("is false for a pristine map and true as soon as one key differs", () => {
    expect(hasCustomizations(createDefaultConfig())).toBe(false);

    const changed = createDefaultConfig();
    changed.bindings["new-chat"] = "Ctrl+Shift+N";
    expect(hasCustomizations(changed)).toBe(true);

    const cleared = createDefaultConfig();
    cleared.bindings["font-reset"] = null;
    expect(hasCustomizations(cleared)).toBe(true);
  });
});

describe("browser store", () => {
  it("round-trips through localStorage and survives a corrupted value", () => {
    const store = createLocalStorageStore();

    store.write(
      SHORTCUT_STORAGE_KEY,
      JSON.stringify({ version: 1, bindings: { "new-chat": "Ctrl+Shift+N" } }),
    );
    expect(loadShortcutConfig(store.read).bindings["new-chat"]).toBe(
      "Ctrl+Shift+N",
    );

    store.write(SHORTCUT_STORAGE_KEY, "{broken");
    expect(loadShortcutConfig(store.read).bindings["new-chat"]).toBe("Ctrl+N");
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
