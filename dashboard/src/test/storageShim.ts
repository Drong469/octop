/**
 * Web Storage shim for the Vitest jsdom environment.
 *
 * jsdom itself exposes `localStorage`/`sessionStorage`, but the globals Vitest
 * populates end up with `localStorage === undefined` (sessionStorage survives),
 * so every test that touches persisted appearance / layout state throws
 * `Cannot read properties of undefined`. Nothing in this repo blanks it, and
 * plain `new JSDOM(...)` returns a working Storage — so this shim restores the
 * missing global instead of us rewriting the call sites.
 *
 * Keep this file additive: it is imported for its side effect from
 * `src/test/setup.ts`, which keeps the change surface to a single import line
 * and avoids conflicts when merging upstream.
 */

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();

  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      const normalized = String(key);
      return map.has(normalized) ? map.get(normalized) ?? null : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(String(key));
    },
    setItem(key: string, value: string) {
      map.set(String(key), String(value));
    },
  } as Storage;
}

function defineGlobal(
  name: "localStorage" | "sessionStorage",
  value: Storage,
): void {
  for (const target of new Set<object>([
    window as object,
    globalThis as object,
  ])) {
    Object.defineProperty(target, name, {
      configurable: true,
      writable: true,
      value,
    });
  }
}

/** Install the shim when the environment is missing a usable Storage. */
export function installStorageShim(): void {
  if (typeof window === "undefined") return;

  if (!window.localStorage) {
    defineGlobal("localStorage", createMemoryStorage());
  }
  if (!window.sessionStorage) {
    defineGlobal("sessionStorage", createMemoryStorage());
  }
}
