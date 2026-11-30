import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { openScopedHermesMemory, type ScopedHermesHandle } from "../../src/scoped/entry.js";

/**
 * Backlog #1/#2/#11 — procedural skills wired into the scoped fork.
 * Tenant-scoped store, upstream tool reused after the lazy AGENT_ROOT fix,
 * `listSkills()` as the rpc equivalent of the inert `/memory-skills` command.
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
});
