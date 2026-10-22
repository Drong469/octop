import { isDesktopShell } from "./desktopChrome";

/**
 * Native folder picker over the desktop shell's event bridge.
 *
 * Page → Go: `_wails.invoke("wails:event:emit:desktop:pick-dir:<token>")`.
 * Go → page: `window.__octopPickDir(<token>, <path>)` via ExecJS — the remote
 * dashboard never loads `/wails/runtime.js`, so no event API exists here.
 * Cancelling resolves with `null`.
 */
export const PICK_DIR_TIMEOUT_MS = 15_000;

type PickDirCallback = (token: string, path: string) => void;

export type PickDirWindow = Window & {
  __octopPickDir?: PickDirCallback;
  _wails?: { invoke?: (message: string) => void };
};

const pending = new Map<string, (path: string) => void>();
let seq = 0;

/** Install the single global callback the shell calls back into. */
export function installPickDirBridge(
  win: PickDirWindow = window as PickDirWindow,
): void {
  if (typeof win.__octopPickDir === "function") return;
  win.__octopPickDir = (token, path) => {
    const resolve = pending.get(token);
    if (!resolve) return;
    pending.delete(token);
    resolve(path);
  };
}

/** Open the OS folder picker; resolves with the chosen path or `null`. */
export function pickDirectory(
  win: PickDirWindow = window as PickDirWindow,
): Promise<string | null> {
  if (!isDesktopShell(win)) return Promise.resolve(null);
  const invoke = win._wails?.invoke;
  if (typeof invoke !== "function") return Promise.resolve(null);

  installPickDirBridge(win);
  seq += 1;
  const token = `pick-${Date.now()}-${seq}`;

  return new Promise<string | null>((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(token);
      resolve(null);
    }, PICK_DIR_TIMEOUT_MS);

    pending.set(token, (path) => {
      clearTimeout(timer);
      resolve(path || null);
    });

    invoke(`wails:event:emit:desktop:pick-dir:${token}`);
  });
}

/** Test hook: drop any in-flight request bookkeeping. */
export function resetPickDirState(): void {
  pending.clear();
  seq = 0;
}
