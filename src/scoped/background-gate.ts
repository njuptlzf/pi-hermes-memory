/**
 * Single-slot gate shared by the scoped background memory handlers.
 *
 * Correction detection and periodic review both fire on `turn_end`, and both
 * call `runMemoryOps`: read the current memory, await a host completion, then
 * apply operations to the same store. Without a shared slot a correction and a
 * review could overlap, so one operation set would be planned from a stale
 * snapshot and a `replace` from one could clobber the other's write.
 *
 * The holder is deliberately opaque — a handler only needs to know whether it
 * got the slot, not who owns it. `finish()` is valid only after a successful
 * `tryStart()`; callers guarantee that with try/finally.
 */

export interface BackgroundGate {
  /** Claim the slot. false means another background op already holds it. */
  tryStart(): boolean;
  /** Release the slot. Call exactly once after a successful tryStart(). */
  finish(): void;
  /**
   * Resolves once the slot is free and stays unclaimed at that moment
   * (TENANT-POOL-DESIGN.md §2.3: the exclusive erase drains an in-flight
   * review/flush/correction before closing the tenant). Never rejects.
   */
  onIdle(): Promise<void>;
}

export function createBackgroundGate(): BackgroundGate {
  let taken = false;
  let idle: Promise<void> = Promise.resolve();
  let wake: (() => void) | null = null;
  return {
    tryStart() {
      if (taken) return false;
      taken = true;
      idle = new Promise<void>((resolve) => { wake = resolve; });
      return true;
    },
    finish() {
      taken = false;
      wake?.();
      wake = null;
    },
    async onIdle() {
      // Loop: an await can land in the gap where the holder finished and the
      // next turn_end already re-claimed; drain must wait for a stable idle.
      while (taken) {
        await idle;
      }
    },
  };
}
