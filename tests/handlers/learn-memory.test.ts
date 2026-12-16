import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyLineOverrides,
  registerLearnMemoryCommand,
  type LearnMemoryLineOverride,
} from "../../src/handlers/learn-memory.js";

/**
 * `/learn-memory-tool` prints a hard-coded guide. The guide's text is upstream's
 * and stays upstream's by default: `src/index.ts` calls the registration with no
 * override list, so every string below is a compatibility assertion, not a
 * preference. Tenant wording lives in `SCOPED_LEARN_OVERRIDES`
 * (`src/scoped/entry.ts`) and is covered by
 * `tests/scoped/learn-memory-guide.test.ts`.
 */
const SECTIONS = ["📦", "🔧", "📋", "✅", "🔄", "🏗️", "❓"] as const;

type Handler = (args: string, ctx: unknown) => Promise<void>;

function register(overrides?: readonly LearnMemoryLineOverride[]): (section: string) => Promise<string> {
  const commands = new Map<string, Handler>();
  const pi = {
    registerCommand: (name: string, options: { handler: Handler }) => {
      commands.set(name, options.handler);
    },
  };
  registerLearnMemoryCommand(pi as unknown as Parameters<typeof registerLearnMemoryCommand>[0], overrides);
  const handler = commands.get("learn-memory-tool");
  assert.ok(handler, "learn-memory-tool must register a handler");

  return async (section: string): Promise<string> => {
    const notices: string[] = [];
    const ctx = {
      ui: {
        notify: (message: string) => notices.push(message),
        select: async () => section,
      },
      signal: undefined,
    };
    await handler("", ctx);
    assert.equal(notices.length, 1, `section ${section} must emit exactly one notice`);
    return notices[0]!;
  };
}

async function wholeGuide(overrides?: readonly LearnMemoryLineOverride[]): Promise<string> {
  const run = register(overrides);
  const parts: string[] = [];
  for (const section of SECTIONS) parts.push(await run(section));
  return parts.join("\n");
}

describe("/learn-memory-tool — default guide", () => {
  it("keeps every upstream line that a tenant cannot honour (no overrides = no change)", async () => {
    const text = await wholeGuide();

    // The four commands this entry does not register, plus the paths and the
    // second injection mode a tenant does not have. If an upstream sync reworded
    // one of them, the scoped override would go dead — this assertion is where
    // that shows up first.
    for (const line of [
      "/memory-consolidate   Manually trigger memory cleanup",
      "/memory-switch-project List all project memories",
      "/memory-index-sessions Import past sessions for search",
      "/memory-sync-markdown Backfill Markdown memories into SQLite",
      "/memory-preview-context Show memory policy or legacy prompt blocks",
      "    Targets: memory, user, failure, project",
      "    Search past conversations across all sessions",
      "Legacy mode: set memoryMode=\"legacy-inject\" to restore full",
      "MEMORY.md, USER.md, project memory, and failure prompt blocks.",
      "│ projects-memory/<project>/MEMORY.md │",
      "│ /memory-sync-markdown (backfill old md)│",
      "Legacy mode can still inject full memory blocks for users",
      "who explicitly opt into memoryMode=\"legacy-inject\".",
      "→ /memory-consolidate to merge entries",
      "→ /memory-sync-markdown to import older Markdown entries",
      "    → Files at ~/.pi/agent/memory/ (plain markdown)",
    ]) {
      assert.ok(text.includes(line), `upstream line missing from the default guide: ${JSON.stringify(line)}`);
    }
  });
});

describe("applyLineOverrides", () => {
  it("applies the first matching override per line and drops null replacements", () => {
    // "beta" matches twice: as the second override's `match` on the plain line,
    // and as the *result* of the first override — the result must not be
    // re-scanned, or a two-entry table could cascade.
    const overrides: LearnMemoryLineOverride[] = [
      { match: "alpha", replacement: "beta" },
      { match: "beta", replacement: "gamma" },
      { match: "drop", replacement: null },
    ];
    assert.deepEqual(
      applyLineOverrides(["alpha line", "beta line", "drop line", "keep me"], overrides),
      ["beta", "gamma", "keep me"],
    );
  });

  it("returns a copy, unchanged, when no overrides are given", () => {
    const input = ["a", "b"];
    const output = applyLineOverrides(input, []);
    assert.deepEqual(output, input);
    assert.notEqual(output, input, "callers must not be able to mutate the source array through the result");
  });
});
