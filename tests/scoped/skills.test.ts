import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { DatabaseManager } from "../../src/store/db.js";
import { openScopedHermesMemory, type ScopedHermesHandle } from "../../src/scoped/entry.js";

/**
 * Backlog #1/#2/#11 — procedural skills wired into the scoped fork.
 * Tenant-scoped store, upstream tool reused after the lazy AGENT_ROOT fix,
 * `listSkills()` is the host-facing shape; the `/memory-skills` COMMAND is
 * registered too (`entry.ts` §9) — a command UI consumes that, tests use this.
 */

const roots: string[] = [];
const handles: ScopedHermesHandle[] = [];

function tempRoot(label: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `hermes-skills-${label}-`));
  roots.push(dir);
  return dir;
}

function openTenant(root: string): ScopedHermesHandle {
  const handle = openScopedHermesMemory({ storageRoot: root });
  handles.push(handle);
  return handle;
}

afterEach(async () => {
  for (const h of handles.splice(0)) await h.dispose();
  for (const dir of roots.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("#1/#2/#11 — tenant-scoped procedural skills", () => {
  it("1 — layout.skillsDir is the tenant root (no host-global path)", () => {
    const root = tempRoot("layout");
    const handle = openTenant(root);
    assert.equal(
      handle.layout.skillsDir,
      path.join(handle.layout.memoryDir, "skills"),
      "skills live under the tenant's memory root, not ~/.pi/agent",
    );
  });

  it("2 — create + list roundtrip on the tenant store", async () => {
    const handle = openTenant(tempRoot("roundtrip"));
    await handle.ready;
    const index = await handle.listSkills();
    assert.deepEqual(index, [], "fresh tenant has no skills");

    const created = await handle.skillStore.create(
      "review-checklist", "Tenant review steps", "1. Read MEMORY.md\n2. Verify scope isolation", "global",
    );
    assert.equal(created.success, true, `create failed: ${created.error ?? "unknown"}`);
    const listed = await handle.listSkills();
    assert.equal(listed.length, 1, "skill appears in the listing");
    assert.equal(listed[0]!.name, "review-checklist");
  });

  it("3 — two tenants with different roots cannot see each other's skills", async () => {
    const a = openTenant(tempRoot("tenant-a"));
    const b = openTenant(tempRoot("tenant-b"));
    await Promise.all([a.ready, b.ready]);

    await a.skillStore.create("only-a", "A-only procedure", "steps", "global");
    assert.equal((await a.listSkills()).length, 1);
    assert.deepEqual(await b.listSkills(), [], "tenant B sees none of tenant A's skills");
  });

  it("4 — importing the scoped entry never reads PI_CODING_AGENT_DIR at import time", async () => {
    // The SkillStore's AGENT_ROOT is now lazy. A fresh dynamic import with a
    // poisoned env var must not throw or resolve a path from it: the upstream
    // tool file is import-safe and all scoped dirs are injected.
    const before = process.env.PI_CODING_AGENT_DIR;
    process.env.PI_CODING_AGENT_DIR = "/this/must/not/be/used";
    try {
      const mod = await import("../../src/tools/skill-tool.js?fresh-skills");
      assert.equal(typeof mod.registerSkillTool, "function", "upstream tool stayed import-safe");
      const handle = openTenant(tempRoot("env-safe"));
      await handle.ready;
      assert.ok(handle.layout.skillsDir.startsWith(os.tmpdir()), "skills dir came from the host root, not env");
    } finally {
      if (before === undefined) delete process.env.PI_CODING_AGENT_DIR;
      else process.env.PI_CODING_AGENT_DIR = before;
    }
  });

  it("5 — config.skillsEnabled is honored: no tool mount, no prompt claim", async () => {
    // Upstream gates three surfaces on this switch (index.ts:309/345,
    // prompt-context.ts:19). The scoped mount read it never — a dead config
    // key, the exact defect class SKILLS-WIRING-DESIGN.md §Scenario names.
    // foldConfig (tenant-core.ts) spreads options.config, so the value DOES
    // reach the tenant; only the mount/declare sites ignored it.
    const { createFakePi } = await import("./tools.js");

    const on = openTenant(tempRoot("switch-on"));
    const fakeOn = createFakePi();
    on.mount(fakeOn.pi);
    assert.ok(fakeOn.tools.has("skill_manage"), "default tenant mounts the skill tool");
    assert.match(await on.promptSection(), /Procedural skills are managed through the skill tools/);

    const off = openScopedHermesMemory({
      storageRoot: tempRoot("switch-off"),
      // The switch arrives through options.config, which foldConfig spreads
      // into the tenant config (Chain A) — the mount sites must now read it.
      config: { skillsEnabled: false },
    });
    handles.push(off);
    const fakeOff = createFakePi();
    off.mount(fakeOff.pi);
    assert.ok(!fakeOff.tools.has("skill_manage"), "skillsEnabled:false must not mount skill_manage");
    const section = await off.promptSection();
    assert.ok(
      !section.includes("Procedural skills are managed through the skill tools"),
      "policy must not promise skill tools the mount skipped (prompt and mount read one value)",
    );
    // The store itself stays functional (upstream parity: SkillStore is built
    // unconditionally; only registration is gated) — a host may still read
    // skills it authored while the switch was on.
    assert.equal(typeof off.listSkills, "function");
  });

  it("6 — config.quickCheckOnOpen reaches the tenant's DatabaseManager", async () => {
    // Upstream wires the knob at index.ts:134 (setQuickCheckOnOpen before the
    // first getDb). The scoped core constructed DatabaseManager and never
    // forwarded the folded config, so a host asking to skip the post-open
    // integrity scan silently kept it on (AGENTS.md: a switch nobody reads).
    const calls: Array<boolean> = [];
    const original = DatabaseManager.prototype.setQuickCheckOnOpen;
    DatabaseManager.prototype.setQuickCheckOnOpen = function (this: DatabaseManager, enabled: boolean) {
      calls.push(enabled);
      return original.call(this, enabled);
    };
    try {
      const handle = openScopedHermesMemory({
        storageRoot: tempRoot("quickcheck"),
        config: { quickCheckOnOpen: false },
      });
      handles.push(handle);
      await handle.ready; // the mirror seeds on ready: the DB is open by now
      assert.ok(
        calls.includes(false),
        "open must forward config.quickCheckOnOpen=false before the first getDb",
      );
    } finally {
      DatabaseManager.prototype.setQuickCheckOnOpen = original;
    }
  });

  it("7 — mount registers resources_discover announcing only the tenant skills root", async () => {
    // Backlog #2 discovery half (upstream index.ts:82-90): Pi fires this hook
    // on every session start/reload (agent-session.js:1667) regardless of host
    // code. Upstream's resolver reads host-removed axes (projectsMemoryDir +
    // global skills dir); scoped contributes exactly one root, layout.skillsDir.
    const { createFakePi } = await import("./tools.js");
    const handle = openTenant(tempRoot("discovery"));
    const fake = createFakePi();
    handle.mount(fake.pi);

    const handlers = fake.handlers.get("resources_discover") as Array<
      (event: unknown, ctx: unknown) => Promise<{ skillPaths: string[] }>
    > | undefined;
    assert.ok(handlers?.length, "default tenant registers one resources_discover handler");
    const result = await handlers![0]!({ type: "resources_discover", cwd: "/host/cwd" }, {});
    assert.deepEqual(result, { skillPaths: [handle.layout.skillsDir] }, "discovery announces the tenant root and nothing global");
  });

  it("8 — skillsEnabled:false skips discovery registration entirely", async () => {
    // Not registering keeps the runtime's hasHandlers short-circuit
    // (agent-session.js:1670); returning an empty list would be equivalent but
    // would wake Pi's resource loader for no reason (CAP-43 §5).
    const { createFakePi } = await import("./tools.js");
    const handle = openScopedHermesMemory({
      storageRoot: tempRoot("discovery-off"),
      config: { skillsEnabled: false },
    });
    handles.push(handle);
    const fake = createFakePi();
    handle.mount(fake.pi);
    assert.ok(!fake.handlers.has("resources_discover"), "no discovery handler when the switch is off");
  });
});
