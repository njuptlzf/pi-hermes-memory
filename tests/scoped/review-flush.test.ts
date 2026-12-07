import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { setupScopedReviewFlush } from "../../src/scoped/review-flush.js";
import type { MemoryCompletion } from "../../src/scoped/completion-types.js";
import { defaultMemoryConfig } from "../../src/config.js";
import { MemoryStore } from "../../src/store/memory-store.js";

/**
 * Scoped background review + flush, driven by the same injected completion.
 * Tests mount the handler on a fake pi, fire the real pi events, and assert
 * the completion was called (or deliberately not called) with a bounded plan.
 *
 * Counting semantics (P4): review counts `turn_end` (assistant turns), not
 * user messages, and requires `minUserTurnsBeforeReview` user messages first
 * (default 3). Tests therefore emit both message_end events and turn_end
 * events; `turnResults` carries the tool-call count.
 */

interface Handler { (event: any, ctx: any): Promise<void> | void }

function mount(): { pi: ExtensionAPI; handlers: Map<string, Handler> } {
  const handlers = new Map<string, Handler>();
  const pi = {
    on(event: string, handler: Handler) { handlers.set(event, handler); },
  } as unknown as ExtensionAPI;
  return { pi, handlers };
}

function branch(turns: number): any[] {
  const out: any[] = [];
  for (let i = 0; i < turns; i++) {
    out.push({ type: "message", message: { role: "user", content: `user message ${i}` } });
    out.push({ type: "message", message: { role: "assistant", content: `assistant reply ${i}` } });
  }
  return out;
}

const ctx = { sessionManager: { getBranch: () => branch(5) } } as any;

/** Emit `count` user messages, then `turns` turn_end events. */
async function feed(
  handlers: Map<string, Handler>,
  count: number,
  turns: number,
  toolResultsPerTurn = 0,
): Promise<void> {
  for (let i = 0; i < count; i++) {
    await handlers.get("message_end")!({ message: { role: "user", content: `u${i}` } }, ctx);
  }
  for (let i = 0; i < turns; i++) {
    const toolResults = Array.from({ length: toolResultsPerTurn }, (_, j) => ({ role: "toolResult", toolCallId: `${i}-${j}` }));
    await handlers.get("turn_end")!({ toolResults }, ctx);
  }
}

/** Disable the 3-user-message guard for tests that isolate the turn counter. */
const NO_GUARD = { minUserTurnsBeforeReview: 0 } as const;

const roots: string[] = [];
function tempStore(): MemoryStore {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hermes-rf-"));
  roots.push(dir);
  return new MemoryStore({ memoryDir: dir });
}

afterEach(() => {
  for (const dir of roots.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("scoped review/flush via injected completion", () => {
  it("registers message_end, turn_end and session_shutdown", () => {
    const { pi, handlers } = mount();
    setupScopedReviewFlush(pi, { store: tempStore(), complete: async () => ({ text: "{}", ok: true }) });
    assert.ok(handlers.has("message_end"));
    assert.ok(handlers.has("turn_end"));
    assert.ok(handlers.has("session_shutdown"));
  });

  it("review fires after the turn threshold and applies an add", async () => {
    const { pi, handlers } = mount();
    const store = tempStore();
    let called = 0;
    const plan = JSON.stringify({ operations: [{ action: "add", target: "user", content: "prefers concise replies" }] });
    const complete: MemoryCompletion = async (req) => {
      called++;
      assert.match(req.systemPrompt, /review/i);
      return { text: plan, ok: true };
    };
    setupScopedReviewFlush(pi, { store, complete, reviewEveryTurns: 2, nudgeMode: "turn", ...NO_GUARD });

    await feed(handlers, 0, 2);

    assert.equal(called, 1);
    assert.match(store.getUserEntries().join("\n"), /concise replies/);
  });

  it("review does not fire before the threshold", async () => {
    const { pi, handlers } = mount();
    let called = 0;
    const complete: MemoryCompletion = async () => { called++; return { text: "{}", ok: true }; };
    setupScopedReviewFlush(pi, { store: tempStore(), complete, reviewEveryTurns: 3, nudgeMode: "turn", ...NO_GUARD });

    await feed(handlers, 0, 1);

    assert.equal(called, 0);
  });

  it("in-flight guard prevents overlapping reviews", async () => {
    const { pi, handlers } = mount();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    let called = 0;
    const complete: MemoryCompletion = async () => { called++; await gate; return { text: "{}", ok: true }; };
    setupScopedReviewFlush(pi, { store: tempStore(), complete, reviewEveryTurns: 1, nudgeMode: "turn", ...NO_GUARD });

    const first = handlers.get("turn_end")!({ toolResults: [] }, ctx);
    // While the first review is suspended, another turn must not start a second.
    await handlers.get("turn_end")!({ toolResults: [] }, ctx);
    release();
    await first;

    assert.equal(called, 1);
  });

  it("flush fires once at shutdown and applies a memory add", async () => {
    const { pi, handlers } = mount();
    const store = tempStore();
    let called = 0;
    const plan = JSON.stringify({ operations: [{ action: "add", target: "user", content: "flush saved preference" }] });
    const complete: MemoryCompletion = async (req) => {
      called++;
      assert.match(req.systemPrompt, /compress|session/i);
      return { text: plan, ok: true };
    };
    // `flushMinTurns` is honored from the config now (upstream default 6), and
    // this case deliberately exercises the one-turn path.
    setupScopedReviewFlush(pi, {
      store,
      complete,
      config: { ...defaultMemoryConfig(), flushMinTurns: 1 },
      reviewEveryTurns: 99,
      nudgeMode: "turn",
      ...NO_GUARD,
    });

    // One turn, below the review threshold, so shutdown is what flushes.
    await feed(handlers, 1, 1);
    await handlers.get("session_shutdown")!({}, ctx);
    await handlers.get("session_shutdown")!({}, ctx); // idempotent

    assert.equal(called, 1);
    assert.match(store.getUserEntries().join("\n"), /flush saved preference/);
  });

  it("completion failure is swallowed — session handlers never throw", async () => {
    const { pi, handlers } = mount();
    const store = tempStore();
    const complete: MemoryCompletion = async () => ({ text: "", ok: false, error: "model down" });
    setupScopedReviewFlush(pi, {
      store,
      complete,
      config: { ...defaultMemoryConfig(), flushMinTurns: 1 },
      reviewEveryTurns: 1,
      nudgeMode: "turn",
      ...NO_GUARD,
    });

    await feed(handlers, 1, 1); // must not reject
    await handlers.get("session_shutdown")!({}, ctx); // must not reject

    assert.match(store.getUserEntries().join("\n"), /^$/);
  });

  it("no completion call when the session branch is empty", async () => {
    const { pi, handlers } = mount();
    const emptyCtx = { sessionManager: { getBranch: () => [] } } as any;
    let called = 0;
    const complete: MemoryCompletion = async () => { called++; return { text: "{}", ok: true }; };
    setupScopedReviewFlush(pi, { store: tempStore(), complete, reviewEveryTurns: 1, nudgeMode: "turn", ...NO_GUARD });

    await handlers.get("message_end")!({ message: { role: "user" } }, emptyCtx);
    await handlers.get("turn_end")!({ toolResults: [] }, emptyCtx);

    assert.equal(called, 0);
  });
});

/**
 * Flush-family knobs (backlog #25, `docs/fork/P7-FLUSH-KNOBS-DESIGN.md`).
 * Each field must be read at the shutdown site; the old code gated flush on
 * `reviewEnabled` and a review-recency counter, which are not upstream's rules.
 */
describe("scoped flush knobs (#25)", () => {
  /** A branch long enough that a budget of 2 and a budget of 0 differ. */
  const longCtx = { sessionManager: { getBranch: () => branch(4) } } as any;

  function mountWithFlushProbe(configOverrides: Record<string, unknown> = {}) {
    const { pi, handlers } = mount();
    const store = tempStore();
    const prompts: string[] = [];
    const complete: MemoryCompletion = async (req) => {
      prompts.push(req.userPrompt);
      return { text: "{}", ok: true };
    };
    setupScopedReviewFlush(pi, {
      store,
      complete,
      config: { ...defaultMemoryConfig(), ...configOverrides } as any,
      reviewEveryTurns: 99,
      nudgeMode: "turn",
      ...NO_GUARD,
    });
    return { handlers, prompts };
  }

  it("flushOnShutdown:false suppresses the shutdown flush but not review", async () => {
    const { pi, handlers } = mount();
    let total = 0;
    let reviewCalls = 0;
    const complete: MemoryCompletion = async (req) => {
      total++;
      if (/review/i.test(req.systemPrompt)) reviewCalls++;
      return { text: "{}", ok: true };
    };
    setupScopedReviewFlush(pi, {
      store: tempStore(),
      complete,
      config: { ...defaultMemoryConfig(), flushOnShutdown: false, flushMinTurns: 1 },
      reviewEveryTurns: 1,
      nudgeMode: "turn",
      ...NO_GUARD,
    });

    await feed(handlers, 1, 1); // one turn: review due at interval 1
    await handlers.get("session_shutdown")!({}, ctx);

    assert.equal(reviewCalls, 1, "review still runs with flush disabled");
    assert.equal(total, 1, "and the shutdown flush did not run");
  });

  it("reviewEnabled:false no longer suppresses the shutdown flush", async () => {
    const { pi, handlers } = mount();
    const store = tempStore();
    const plan = JSON.stringify({ operations: [{ action: "add", target: "user", content: "survived review-off" }] });
    let called = 0;
    const complete: MemoryCompletion = async () => { called++; return { text: plan, ok: true }; };
    setupScopedReviewFlush(pi, {
      store,
      complete,
      config: { ...defaultMemoryConfig(), reviewEnabled: false, flushMinTurns: 1 },
      reviewEveryTurns: 1,
      nudgeMode: "turn",
      ...NO_GUARD,
    });

    await feed(handlers, 1, 1);
    await handlers.get("session_shutdown")!({}, ctx);

    assert.equal(called, 1, "only the flush fired");
    assert.match(store.getUserEntries().join("\n"), /survived review-off/);
  });

  it("flushMinTurns is a real threshold: below it no flush, at it flush", async () => {
    {
      const { handlers, prompts } = mountWithFlushProbe({ flushMinTurns: 5 });
      await feed(handlers, 4, 4); // four user messages, under the bar
      await handlers.get("session_shutdown")!({}, longCtx);
      assert.equal(prompts.length, 0, "under flushMinTurns");
    }
    {
      const { handlers, prompts } = mountWithFlushProbe({ flushMinTurns: 4 });
      await feed(handlers, 4, 4); // exactly the bar
      await handlers.get("session_shutdown")!({}, longCtx);
      assert.equal(prompts.length, 1, "at flushMinTurns");
    }
  });

  it("flush budget is independent of the review budget", async () => {
    // reviewRecentMessages=2 must not truncate the flush; flushRecentMessages=0
    // means "whole branch" upstream, so all four turns must reach the prompt.
    const { handlers, prompts } = mountWithFlushProbe({
      flushMinTurns: 1,
      reviewRecentMessages: 2,
      flushRecentMessages: 0,
    });
    await feed(handlers, 1, 1);
    await handlers.get("session_shutdown")!({}, longCtx);

    assert.equal(prompts.length, 1);
    assert.match(prompts[0], /user message 0/, "earliest turn kept by the flush budget");
    assert.match(prompts[0], /user message 3/, "latest turn kept too");
  });
});
