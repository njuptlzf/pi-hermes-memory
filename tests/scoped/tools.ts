import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { MemoryCompletion } from "../../src/scoped/completion-types.js";
import type { MemoryHistoryPort, MemorySessionSummary } from "../../src/scoped/history-types.js";

/**
 * Shared fakes for the scoped tests (tenant-pool today; extractable from the
 * older suites when they next touch this surface). Kept OUT of src/ — a
 * type-only dependency keeps the published package clean (PUBLISHING.md).
 */

export interface CapturedTool {
  name: string;
  execute: (id: string, args: Record<string, unknown>) => Promise<{
    content: Array<{ type: string; text: string }>;
    details?: Record<string, unknown>;
  }>;
}

export function createFakePi(): {
  pi: ExtensionAPI;
  tools: Map<string, CapturedTool>;
  /** Every registration in order; a Map alone hides duplicates (T2). */
  toolOrder: string[];
  /** All handlers per event, in registration order. */
  handlers: Map<string, unknown[]>;
} {
  const tools = new Map<string, CapturedTool>();
  const toolOrder: string[] = [];
  const handlers = new Map<string, unknown[]>();
  const pi = {
    on(event: string, handler: unknown) {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
      return true;
    },
    registerTool(def: CapturedTool) {
      tools.set(def.name, def);
      toolOrder.push(def.name);
      return true;
    },
  } as unknown as ExtensionAPI;
  return { pi, tools, toolOrder, handlers };
}

/**
 * History port over a fixed session set. `load` returns indexable entries
 * (header + one assistant message — the shape validHistoryHeader and
 * indexCurrentSession accept), so a pass actually advances the cursor.
 */
export function fakeHistoryPort(sessions: readonly MemorySessionSummary[]): MemoryHistoryPort {
  return {
    list: async () => sessions,
    load: async (sessionId: string) => [
      { type: "session", id: sessionId, timestamp: "2026-11-20T09:00:00Z", cwd: "/data/u1/alpha" },
      { type: "message", id: `${sessionId}-m`, timestamp: "2026-11-20T09:01:00Z",
        message: { role: "assistant", content: [{ type: "text", text: `indexed ${sessionId}` }] } },
    ],
  };
}

/** Minimal ok-completion (mirrors provider.test.ts's shape: {text, ok}). */
export function fakeComplete(onCall?: () => void): MemoryCompletion {
  return async () => {
    onCall?.();
    return { text: "{}", ok: true };
  };
}
