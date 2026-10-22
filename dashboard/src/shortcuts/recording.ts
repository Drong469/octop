/**
 * Whether the settings page is currently capturing a combination.
 *
 * This is a deliberately tiny module-level flag: the recorder lives in the
 * settings page, while the dispatcher lives at the app root, and the dispatcher
 * only needs to ask "is a capture running right now?" once per keypress.
 */

let recording = false;

export function setShortcutRecording(next: boolean): void {
  recording = next;
}

export function isShortcutRecording(): boolean {
  return recording;
}
