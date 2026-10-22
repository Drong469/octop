/**
 * Detect two actions claiming the same accelerator.
 *
 * Only bindings within the app are compared; accelerators owned by the OS or by
 * other software are out of reach and are handled by the reserved list instead.
 */

export type BindingTable<T extends string> = Partial<Record<T, string | null>>;

/**
 * Return the action that already holds `accel`, or null when it is free.
 * Re-recording the action's own accelerator is not a conflict.
 */
export function findConflict<T extends string>(
  bindings: BindingTable<T>,
  actionId: T,
  accel: string,
): T | null {
  for (const [id, binding] of Object.entries(bindings)) {
    if (id === actionId) continue;
    if (binding === accel) return id as T;
  }
  return null;
}
