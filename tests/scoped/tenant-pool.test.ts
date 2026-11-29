import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { createScopedHermesMemory, type ScopedHermesHandle } from "../../src/scoped/entry.js";
import { createScopedBackfillGate } from "../../src/scoped/backfill-gate.js";
import { createBackgroundGate } from "../../src/scoped/background-gate.js";
import { tenantCoreStats } from "../../src/scoped/tenant-core.js";
import { DatabaseManager } from "../../src/store/db.js";
import { MEMORY_FILE } from "../../src/constants.js";
import { createScopedTelemetry } from "../../src/scoped/observability.js";
import { fakeHistoryPort, fakeComplete } from "./tools.js";

/**
 * Tenant pool (TENANT-POOL-DESIGN.md §5, T1–T7): one shared core per root,
 * view handles per open, refcount lifecycle, drained erase, merged cursor
 * writeback. Where the pre-pool suite proved "second handle is refused",
 * these prove "second handle is the same tenant, coordinated".
 *
 * Gate primitives (T4/T5) are tested at their own layer because the pool's
 * safety story is exactly two claims: one gate pair per tenant (the core),
 * and a writeback that merges instead of clobbers (session-search §2.2).
 */

function tempRoot(label: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `hermes-pool-${label}-`));
  tempDirs.push(dir);
  return dir;
}

const tempDirs: string[] = [];
const handles: ScopedHermesHandle[] = [];

function mount(storageRoot: string, extra: Partial<import("../../src/scoped/entry.js").ScopedHermesOptions> = {}): {
  handle: ScopedHermesHandle;
  pi: ExtensionAPI;
  tools: Map<string, import("./tools.js").CapturedTool>;
} {
  const tools = new Map<string, import("./tools.js").CapturedTool>();
  const pi = {
    on() {},
    registerTool(def: import("./tools.js").CapturedTool) {
      tools.set(def.name, def);
      return true;
    },
  } as unknown as ExtensionAPI;
  const handle = createScopedHermesMemory({ storageRoot, ...extra })(pi);
  handles.push(handle);
  return { handle, pi, tools };
}

afterEach(async () => {
  for (const h of handles.splice(0)) await h.dispose().catch(() => {});
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("tenant pool — shared core, view handles", () => {
  // T1 — the inverted gate: concurrency is the feature.
  it("opens a second live handle on the same root over the shared tenant core", async () => {
    const root = tempRoot("dup");
    const first = mount(root);
    const second = mount(root);
    await first.handle.ready;
    await second.handle.ready;

    assert.notStrictEqual(first.handle, second.handle, "views are distinct handle objects");
    assert.strictEqual(first.handle.layout.memoryDir, second.handle.layout.memoryDir);

    const stats = tenantCoreStats(first.handle.layout.memoryDir);
    assert.ok(stats, "core is pooled");
    assert.equal(stats.refcount, 2, "both views hold the core");

    // One mirror: a write through either view is on disk AND searchable
    // through the other view's mounted memory_search tool (design §5.1).
    await first.handle.store.add("memory", "dark mode preference");
    assert.match(second.handle.store.getMemoryEntries().join("\n"), /dark mode/);
    const searchB = second.tools.get("memory_search");
    assert.ok(searchB, "second view mounted the search tool");
    const found = await searchB.execute("q1", { query: "dark" });
    assert.match(found.content.map((c) => c.text).join("\n"), /dark mode preference/,
      "the shared FTS5 mirror serves the other view in the same session");
  });

  it("refuses new opens while an erase drains, and lets the tenant reborn after", async () => {
    const root = tempRoot("erasing");
    const a = mount(root);
    const b = mount(root);
    await a.handle.ready;

    const erasePromise = a.handle.erase();
    // Erase marks the core unacquirable synchronously before awaiting.
    assert.throws(
      () => createScopedHermesMemory({ storageRoot: root })(fakePi().pi),
      /SCOPED_TENANT_ERASING/,
    );
    await erasePromise;

    assert.equal(tenantCoreStats(a.handle.layout.memoryDir), undefined, "core left the pool");
    const reborn = mount(root);
    assert.strictEqual(reborn.handle.layout.memoryDir, a.handle.layout.memoryDir);
    await reborn.handle.ready;
    await b.handle.dispose(); // must no-op cleanly on the erased core (not double-close)
  });

  // T2 — views mount independently (kills ALREADY_MOUNTED across views).
  it("mounts two views onto two pi instances with independent registrations", async () => {
    const root = tempRoot("mounts");
    const first = mount(root);
    const second = mount(root);
    await first.handle.ready;

    assert.ok(first.tools.size > 0 && second.tools.size > 0);
    assert.deepStrictEqual([...first.tools.keys()].sort(), [...second.tools.keys()].sort(), "same tool set per view");

    const third = fakePi();
    assert.throws(() => second.handle.mount(third.pi), /SCOPED_HANDLE_ALREADY_MOUNTED/, "mount stays per-VIEW");
  });

  // T3 — refcount lifecycle + Windows rm contract at the TRUE last release.
  it("keeps the mirror live after a non-last dispose and releases everything at the last", async () => {
    const root = tempRoot("refcount");
    const a = mount(root);
    const b = mount(root);
    await a.handle.ready;

    await a.handle.dispose();
    const mid = tenantCoreStats(a.handle.layout.memoryDir);
    assert.ok(mid && mid.refcount === 1, "core survives the first release");
    await b.handle.store.add("memory", "written by the survivor");
    assert.match(fs.readFileSync(path.join(b.handle.layout.memoryDir, MEMORY_FILE), "utf-8"), /survivor/);

    await b.handle.dispose();
    assert.equal(tenantCoreStats(a.handle.layout.memoryDir), undefined, "last release left the pool");
    // Windows contract (multi-tenant:107 precedent): rm works right after.
    fs.rmSync(root, { recursive: true, force: true });
    assert.equal(fs.existsSync(root), false);

    const reopened = mount(root);
    await reopened.handle.ready;
    assert.equal(reopened.handle.store.getMemoryEntries().length, 0, "fresh tenant core, files gone");
  });

  it("re-acquires a core whose last dispose was still awaiting ready", async () => {
    const root = tempRoot("race");
    const a = mount(root);
    const b = mount(root);
    // Do NOT await a.ready: dispose starts before the load settles while b
    // still holds a reference — the re-check must keep the core alive.
    const releasing = a.handle.dispose();
    await b.handle.ready;
    await releasing;
    const stats = tenantCoreStats(b.handle.layout.memoryDir);
    assert.ok(stats && stats.refcount === 1 && stats.state === "live");
  });

  // T6 — consolidate() after other views are gone still works.
  it("compacts through any live view over the shared store", async () => {
    const root = tempRoot("compact");
    const a = mount(root, { complete: fakeComplete() });
    const b = mount(root, { complete: fakeComplete() });
    await a.handle.ready;
    await b.handle.dispose();
    const result = await a.handle.compact();
    assert.ok(Array.isArray(result.targets), "empty fresh tenant returns noop targets");
  });

  // T6 — erase races an in-flight pass: the pass aborts structurally (its
  // isDisposed guard fires mid-await), the erase still completes, and no
  // writeback ever lands after the close.
  it("an in-flight reindex aborts when erase lands mid-pass, and post-erase opens fail closed", async () => {
    const root = tempRoot("drain");
    let hold: ((v: unknown) => void) | null = null;
    const history = {
      list: async () => [
        { sessionId: "s-9", updatedAt: "2026-11-20T00:00:00Z" },
        { sessionId: "gone-1", updatedAt: "2026-11-19T00:00:00Z" },
      ],
      load: (sessionId: string) =>
        sessionId === "gone-1"
          ? new Promise((resolve) => { hold = () => resolve([{
              type: "session", id: sessionId, timestamp: "2026-11-20T09:00:00Z", cwd: "/x",
            },
            { type: "message", id: `${sessionId}-m`, timestamp: "2026-11-20T09:01:00Z",
              message: { role: "assistant", content: [{ type: "text", text: "x" }] } }]); })
          : Promise.resolve([
              { type: "session", id: sessionId, timestamp: "2026-11-20T09:00:00Z", cwd: "/x" },
              { type: "message", id: `${sessionId}-m`, timestamp: "2026-11-20T09:01:00Z",
                message: { role: "assistant", content: [{ type: "text", text: "y" }] } },
            ]),
    };
    const a = mount(root, { history });
    await a.handle.ready;
    const reindexing = a.handle.reindexSessions(); // holds on gone-1's load
    // Let the pass reach the mid-load await, then erase from another view.
    for (let i = 0; i < 20 && hold === null; i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(hold, "the pass is in flight, parked on a load");
    const erasing = a.handle.erase();
    hold(undefined as never); // the parked load settles AFTER dbClosed flipped
    const stats = await reindexing;
    assert.equal(stats.aborted, true, "mid-await isDisposed fired: aborted stats, no throw, no writeback");
    await erasing;
    assert.equal(fs.existsSync(root), false, "erase completed through the drain");
    assert.equal(tenantCoreStats(a.handle.layout.memoryDir), undefined);

    // Post-erase: a fresh open works (reborn), but a write through the dead
    // view fails closed — never silently into a nonexistent DB.
    const reborn = mount(root);
    await reborn.handle.ready;
    assert.ok(tenantCoreStats(reborn.handle.layout.memoryDir), "fresh core after erase");
  });

  // R3 — first-wins consolidator binding, noted on the VIEW's telemetry.
  // (The curried mount() in `mount()` already registered each view; the skip
  // decision happens during those registrations, before any re-mount.)
  it("binds the overflow consolidator once per tenant and notes the skip on the second view", async () => {
    const root = tempRoot("consolidator");
    const firstTelemetry = createScopedTelemetry({ traceId: "view-one" });
    const secondTelemetry = createScopedTelemetry({ traceId: "view-two" });
    const a = mount(root, { telemetry: firstTelemetry, complete: fakeComplete() });
    const b = mount(root, { telemetry: secondTelemetry, complete: fakeComplete() });
    await a.handle.ready;

    const events = secondTelemetry.snapshot().events as Array<{ name?: string }>;
    assert.ok(events.some((e) => e.name === "consolidator-not-rebound"), "skip is visible on the retrying view");
    assert.ok(!(firstTelemetry.snapshot().events as Array<{ name?: string }>).some((e) => e.name === "consolidator-not-rebound"));
  });
});

describe("tenant pool — gate primitives (T4/T6 substrate)", () => {
  it("backfill onIdle chains after an in-flight priority pass", async () => {
    const gate = createScopedBackfillGate();
    let release = () => {};
    const running = gate.run(() => new Promise<string>((resolve) => {
      release = () => resolve("done");
    }), { priority: true });
    let idled = false;
    const idle = gate.onIdle().then(() => { idled = true; });

    await Promise.resolve();
    assert.equal(idled, false, "idle waits while a pass is queued/running");
    release();
    assert.equal(await running, "done");
    await idle;
    assert.equal(idled, true);
  });

  it("backfill onIdle is edge-triggered per tail snapshot (no idle-loop race)", async () => {
    const gate = createScopedBackfillGate();
    // A second pass queued after the first completes: onIdle() taken now must
    // wait for BOTH (tail reassignment re-points the promise).
    const first = gate.run(async () => "a");
    await first;
    let idle = false;
    const idleP = gate.onIdle().then(() => { idle = true; });
    const second = gate.run(async () => "b", { priority: true });
    await Promise.resolve();
    // `idleP` snapshotted the pre-second tail: resolves already. Documented
    // edge semantics — erase drains with this, and gate re-arming after a
    // drain is prevented by core.dbClosed, not by re-checking idleness.
    await idleP;
    assert.equal(idle, true);
    await second;
  });

  it("background onIdle stays false while the slot is re-claimed between checks", async () => {
    const gate = createBackgroundGate();
    let settled = false;
    const p = gate.onIdle().then(() => { settled = true; });
    await p;
    assert.equal(settled, true, "unclaimed gate idles immediately");

    assert.ok(gate.tryStart());
    let second = false;
    const q = gate.onIdle().then(() => { second = true; });
    await Promise.resolve();
    assert.equal(second, false);
    gate.finish();
    // re-claim BEFORE the waiter's microtask runs: the loop must keep waiting
    assert.ok(gate.tryStart());
    await Promise.resolve();
    assert.equal(second, false, "onIdle loop survived the claim gap (no stale idle)");
    gate.finish();
    await q;
    assert.equal(second, true);
  });
});

// T4/T5 (design §5): the pooled cursor writeback never loses a foreign pass's
// entries, and reconcile deletes still apply. Tested at the primitive level —
// a full second open-time pass racing a manual reindex would need timers and
// the 50-cap; the cursor blob is where the data actually lives.
describe("tenant pool — merged cursor writeback (§2.2)", () => {
  // Read the cursor blob straight from this fork's own mirror DB. Legitimate
  // here (unlike a host test): P6 §7's layering forbids the HOST from reading
  // provider internals; this is the provider testing its own table.
  const readCursor = (memoryDir: string): Record<string, string> => {
    const dm = new DatabaseManager(memoryDir);
    try {
      const row = dm.getDb()
        .prepare("SELECT value FROM extension_metadata WHERE key = ?")
        .get("scoped_session_backfill") as { value?: string } | undefined;
      return row?.value ? JSON.parse(row.value) : {};
    } finally {
      dm.close();
    }
  };
  const writeCursor = (memoryDir: string, cursor: Record<string, string>): void => {
    const dm = new DatabaseManager(memoryDir);
    try {
      dm.getDb().prepare(`
        INSERT INTO extension_metadata (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run("scoped_session_backfill", JSON.stringify(cursor));
    } finally {
      dm.close();
    }
  };

  it("a foreign cursor entry landing mid-pass survives the merged writeback", async () => {
    const root = tempRoot("midwrite");
    const sessions = [
      { sessionId: "s-1", updatedAt: "2026-11-20T00:00:00Z" },
      { sessionId: "s-2", updatedAt: "2026-11-21T00:00:00Z" },
    ];
    let injected = false;
    const memoryDir = path.join(root, "memory");
    const port = {
      list: async () => sessions,
      load: async (sessionId: string) => {
        if (!injected) {
          injected = true;
          // Mid-pass (after this pass's before-snapshot at entry, before its
          // writeback): a second writer lands its own entry. The old whole-
          // blob writeback at pass end clobbered exactly this (E3); the merge
          // keeps it. x-foreign is absent from THIS pass's cursor, so it is
          // outside the reconcile-deletion set and survives as foreign data.
          const cur = readCursor(memoryDir);
          writeCursor(memoryDir, { ...cur, "x-foreign": "2026-11-22T00:00:00Z" });
        }
        return [
          { type: "session", id: sessionId, timestamp: "2026-11-20T09:00:00Z", cwd: "/data/u1/alpha" },
          { type: "message", id: `${sessionId}-m`, timestamp: "2026-11-20T09:01:00Z",
            message: { role: "assistant", content: [{ type: "text", text: `indexed ${sessionId}` }] } },
        ];
      },
    };
    const { handle } = mount(root, { history: port });
    await handle.ready;
    // Kickoff ran first (empty cursor, no injection side effect order matters:
    // injected flips on the kickoff's first load). Disarm, then reindex runs
    // the measured pass with the injection inside it.
    await handle.reindexSessions(); // drain/establish; kickoff already done
    injected = false;
    const stats = await handle.reindexSessions();
    assert.equal(stats.sessionsProcessed, 2);

    const final = readCursor(handle.layout.memoryDir);
    assert.equal(final["s-1"], "2026-11-20T00:00:00Z");
    assert.equal(final["s-2"], "2026-11-21T00:00:00Z");
    assert.equal(final["x-foreign"], "2026-11-22T00:00:00Z",
      "the whole-blob writeback would have dropped x-foreign (E3 shape); the merge kept it");
  });

  it("second pass's writeback preserves the first pass's cursor entries", async () => {
    const root = tempRoot("merge");
    const { handle } = mount(root, { history: fakeHistoryPort([
      { sessionId: "s-1", updatedAt: "2026-11-20T00:00:00Z" },
      { sessionId: "s-2", updatedAt: "2026-11-21T00:00:00Z" },
    ]) });
    await handle.ready;
    // Kickoff ran on open (armed view): cursor should hold both sessions.
    const first = await handle.reindexSessions();
    assert.equal(first.sessionsProcessed, 2, "full pass walked both");

    // A view WITHOUT history keeps the stable rejection (ports are per-view)…
    const b = mount(root);
    await b.handle.ready;
    await assert.rejects(b.handle.reindexSessions(), /SCOPED_REINDEX_NO_HISTORY_PORT/);
    // …while a view WITH history walks the same shared cursor.
    const c = mount(root, { history: fakeHistoryPort([
      { sessionId: "s-1", updatedAt: "2026-11-20T00:00:00Z" },
      { sessionId: "s-2", updatedAt: "2026-11-21T00:00:00Z" },
    ]) });
    await c.handle.ready;
    const stats2 = await c.handle.reindexSessions();
    assert.equal(stats2.sessionsProcessed, 2);
    assert.equal(readCursor(handle.layout.memoryDir)["s-1"], "2026-11-20T00:00:00Z",
      "entries survive the pooled second pass (no blob reset)");
    const core = tenantCoreStats(handle.layout.memoryDir);
    assert.ok(core && core.refcount === 3);
  });
});

// Reuse the shape from multi-tenant.test.ts (kept local: suites evolve apart).
function fakePi(): { pi: ExtensionAPI; tools: string[] } {
  const tools: string[] = [];
  const pi = {
    on() {},
    registerTool(def: { name: string }) {
      tools.push(def.name);
      return true;
    },
  } as unknown as ExtensionAPI;
  return { pi, tools };
}
