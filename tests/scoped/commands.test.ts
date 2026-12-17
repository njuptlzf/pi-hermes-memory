import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { openScopedHermesMemory, type ScopedHermesHandle } from "../../src/scoped/entry.js";
import { createFakePi } from "./tools.js";

/**
 * Upstream §9 (`src/index.ts:399-407`) registers user-facing commands
 * unconditionally. The scoped entry originally registered none, on the claim
 * that commands were a "TUI-only surface"/`registerCommand` no-op whose output
 * went through `pi.sendMessage()`. All three halves of that were false
 * (2026-12-14 verification): registration is mode-independent, handlers speak
 * `ctx.ui`, and a web host bridges it. Omitting a path upstream runs is a
 * divergence — so the seven that only need tenant-available inputs are ported.
 *
 * Two stay out, each for a named constraint:
 *   memory-sync-markdown  — AGENT_ROOT legacy layout scan
 *   memory-consolidate    — runDirectMemoryCompletion(ctx.model/…Registry), a
 *                           second LLM path beside the injected `complete`
 *
 * memory-switch-project left the exclusion list with backlog #14: upstream's
 * handler is a read-only listing, so the scoped port (`src/scoped/
 * switch-project-command.ts`) injects the project root and replaces
 * `process.cwd()` with the view's binding.
 */

const roots: string[] = [];
const handles: ScopedHermesHandle[] = [];

function tempRoot(label: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `hermes-commands-${label}-`));
  roots.push(dir);
  return dir;
}

function openTenant(root: string, options: Partial<Parameters<typeof openScopedHermesMemory>[0]> = {}): ScopedHermesHandle {
  const handle = openScopedHermesMemory({ storageRoot: root, ...options });
  handles.push(handle);
  return handle;
}

afterEach(async () => {
  for (const h of handles.splice(0)) await h.dispose();
  for (const dir of roots.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

/** The seven upstream commands a tenant can serve. */
const PORTED = [
  "memory-pin",
  "memory-insights",
  "memory-skills",
  "memory-interview",
  "learn-memory-tool",
  "memory-switch-project",
  "memory-preview-context",
] as const;

/** Each has a constraint that excludes it — see the file header. */
const EXCLUDED = ["memory-sync-markdown", "memory-consolidate"] as const;

describe("#9/#10/#11/#13/#15/#17 — upstream commands ported into the tenant", () => {
  it("1 — mount registers exactly the seven tenant-safe commands", () => {
    const handle = openTenant(tempRoot("ported"));
    const fake = createFakePi();
    handle.mount(fake.pi);

    assert.deepEqual([...fake.commands.keys()].sort(), [...PORTED].sort());
    // Order matters only in that all seven arrive from one registration block.
    assert.equal(fake.commandOrder.length, PORTED.length);
  });

  it("2 — the two excluded ones are absent (constraint, not oversight)", () => {
    const handle = openTenant(tempRoot("excluded"));
    const fake = createFakePi();
    handle.mount(fake.pi);

    for (const name of EXCLUDED) {
      assert.equal(fake.commands.has(name), false, `${name} must stay unregistered`);
    }
  });

  it("2b — the mounted learn-memory-tool guide teaches none of the excluded commands", async () => {
    // Test 2 checks the registry; this checks the *content* a user reads. The
    // guide is upstream text, so the mount has to hand it the tenant wording
    // (`SCOPED_LEARN_OVERRIDES`) — an unmounted table would pass test 2 and still
    // send the reader to "unknown command".
    const handle = openTenant(tempRoot("learn-guide"));
    const fake = createFakePi();
    handle.mount(fake.pi);

    const command = fake.commands.get("learn-memory-tool");
    assert.ok(command?.handler, "learn-memory-tool must carry a handler");

    const messages: string[] = [];
    for (const section of ["📦", "🔧", "📋", "✅", "🔄", "🏗️", "❓"]) {
      const ctx = {
        ui: {
          notify: (message: string) => messages.push(message),
          select: async () => section,
          confirm: async () => false,
          input: async () => undefined,
        },
        signal: undefined,
      };
      await command.handler("", ctx);
    }

    const text = messages.join("\n");
    assert.ok(text.includes("📋 Commands"), "the Commands section must still render");
    for (const name of ["memory-consolidate", "memory-sync-markdown", "memory-index-sessions"]) {
      assert.equal(text.includes(`/${name}`), false, `the mounted guide must not name /${name}`);
    }
  });

  it("3 — a ported handler runs and its output reaches ctx.ui.notify", async () => {
    // This is the assertion that would have caught the original claim: the
    // command executes AND its output lands on the channel a host bridges.
    const handle = openTenant(tempRoot("output"));
    const fake = createFakePi();
    handle.mount(fake.pi);

    const command = fake.commands.get("memory-insights");
    assert.ok(command?.handler, "memory-insights must carry a handler");

    const notices: Array<{ message: string; level?: string }> = [];
    const ctx = {
      ui: {
        notify: (message: string, level?: string) => {
          notices.push({ message, level });
        },
        select: async () => null,
        confirm: async () => false,
        input: async () => undefined,
      },
      signal: undefined,
    };

    await command.handler("", ctx);

    assert.equal(notices.length, 1, "one notify, not zero — the output path is live");
    assert.match(notices[0]!.message, /Memory Insights/);
  });

  it("5 — a host that withholds registerCommand declines commands, it does not crash", () => {
    // The host half of the split: stripping the method is the denial signal.
    const handle = openTenant(tempRoot("denied"));
    const tools: string[] = [];
    const pi = {
      on: () => true,
      registerTool: (def: { name: string }) => {
        tools.push(def.name);
        return true;
      },
    } as unknown as Parameters<ScopedHermesHandle["mount"]>[0];

    assert.doesNotThrow(() => handle.mount(pi));
    // The tool surface still mounts — only the command face is withheld.
    assert.ok(tools.includes("memory_search"), "tools must still register");
  });

  it("4 — one mount per handle still holds (commands do not bypass the guard)", () => {
    const handle = openTenant(tempRoot("single-mount"));
    const fake = createFakePi();
    handle.mount(fake.pi);
    assert.throws(() => handle.mount(fake.pi), /SCOPED_HANDLE_ALREADY_MOUNTED/);
  });
});
