import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { openScopedHermesMemory, type ScopedHermesHandle } from "../../src/scoped/entry.js";
import { createFakePi, type CapturedCommand } from "./tools.js";

/**
 * Backlog #7 (project axis) and #14 (`/memory-switch-project`), wired.
 *
 * The axis is opt-in through `ScopedHermesOptions.project`: one path segment
 * under `layout.projectsRoot`, which `roots.ts` keeps *inside* the tenant root —
 * so binding a project can never create a cross-tenant dimension. These tests
 * pin the three things a wiring claim must show: the tool writes where the
 * policy says, the prompt only advertises what is mounted, and the command reads
 * the tenant's own root (never `process.cwd()`).
 */

const roots: string[] = [];
const handles: ScopedHermesHandle[] = [];

function tempRoot(label: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `hermes-project-${label}-`));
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

function projectFile(handle: ScopedHermesHandle, project: string): string {
  return path.join(handle.layout.projectsRoot, project, "MEMORY.md");
}

/** One mount per handle — `mount()` is single-shot by contract. */
const fakes = new WeakMap<ScopedHermesHandle, ReturnType<typeof createFakePi>>();

async function addProjectMemory(handle: ScopedHermesHandle, content: string): Promise<Record<string, unknown>> {
  let fake = fakes.get(handle);
  if (!fake) {
    fake = createFakePi();
    handle.mount(fake.pi);
    fakes.set(handle, fake);
  }
  const tool = fake.tools.get("memory_add");
  assert.ok(tool, "memory_add must be mounted");
  const result = await tool.execute("call-1", { action: "add", target: "project", content });
  const text = result.content.map((part) => part.text).join("\n");
  return JSON.parse(text) as Record<string, unknown>;
}

describe("#7 — optional project axis (host-injected slug)", () => {
  it("stays inert without the option: no store, no project target, honest tool error", async () => {
    const handle = openTenant(tempRoot("inert"));

    assert.equal(handle.project, null);
    assert.equal(handle.projectStore, null);

    const policy = await handle.promptSection();
    assert.equal(policy.includes("- project:"), false, "no project target may be advertised without a binding");

    const result = await addProjectMemory(handle, "should not be written");
    assert.equal(result.success, false);
    assert.match(String(result.error), /no project detected/);
  });

  it("writes into <projectsRoot>/<slug>/MEMORY.md and advertises the target", async () => {
    const handle = openTenant(tempRoot("bound"), { project: "demo-repo" });

    assert.equal(handle.project, "demo-repo");
    assert.ok(handle.projectStore, "a bound view must expose its project store");

    const policy = await handle.promptSection();
    assert.ok(
      policy.includes("- project: conventions tied to the current project"),
      "the policy must advertise the target the tool now accepts",
    );

    const result = await addProjectMemory(handle, "project-scoped convention");
    assert.equal(result.success, true, `project write failed: ${JSON.stringify(result)}`);

    const file = projectFile(handle, "demo-repo");
    assert.ok(fs.existsSync(file), `expected the project file at ${file}`);
    assert.match(fs.readFileSync(file, "utf-8"), /project-scoped convention/);

    // The scope store must not have received the project entry.
    assert.equal(handle.store.getMemoryEntries().some((entry) => entry.includes("project-scoped convention")), false);
  });

  it("keeps two bound views apart (same tenant root, different projects)", async () => {
    const root = tempRoot("isolation");
    const alpha = openTenant(root, { project: "alpha" });
    const beta = openTenant(root, { project: "beta" });

    await addProjectMemory(alpha, "alpha only");
    await addProjectMemory(beta, "beta only");

    assert.match(fs.readFileSync(projectFile(alpha, "alpha"), "utf-8"), /alpha only/);
    assert.equal(fs.readFileSync(projectFile(beta, "alpha"), "utf-8").includes("beta only"), false);
    assert.match(fs.readFileSync(projectFile(beta, "beta"), "utf-8"), /beta only/);
  });

  it("rejects a slug that is not one path segment under the tenant root", () => {
    const root = tempRoot("slug");
    for (const project of ["../escape", "a/b", "..", "C:\\absolute"]) {
      assert.throws(
        () => openScopedHermesMemory({ storageRoot: root, project }),
        /SCOPED_PROJECT_SLUG_INVALID/,
        `${JSON.stringify(project)} must be rejected`,
      );
    }
  });
});

describe("#14 — /memory-switch-project lists this tenant's projects", () => {
  it("lists project memories from the tenant root and names the binding", async () => {
    const handle = openTenant(tempRoot("switch"), { project: "bound-one" });
    fs.mkdirSync(path.join(handle.layout.projectsRoot, "alpha"), { recursive: true });
    fs.writeFileSync(path.join(handle.layout.projectsRoot, "alpha", "MEMORY.md"), "one\n§\ntwo\n", "utf-8");

    const fake = createFakePi();
    handle.mount(fake.pi);
    const command = fake.commands.get("memory-switch-project") as CapturedCommand | undefined;
    assert.ok(command?.handler, "memory-switch-project must carry a handler");

    const messages: string[] = [];
    await command.handler("", { ui: { notify: (message: string) => messages.push(message) }, signal: undefined });
    const text = messages.join("\n");

    assert.match(text, /Project Memory — Switch/);
    assert.match(text, /📁 alpha \(2 entries\)/, "entry counting must keep upstream's § delimiter");
    assert.match(text, /This tenant view is bound to:\s*bound-one/);
    assert.equal(text.includes("your current directory"), false, "the machine-wide cwd line must be gone");
  });

  it("says there are no project memories when the tenant root has none", async () => {
    const handle = openTenant(tempRoot("empty"));
    const fake = createFakePi();
    handle.mount(fake.pi);
    const command = fake.commands.get("memory-switch-project") as CapturedCommand | undefined;
    assert.ok(command?.handler);

    const messages: string[] = [];
    await command.handler("", { ui: { notify: (message: string) => messages.push(message) }, signal: undefined });

    assert.match(messages.join("\n"), /No project memories found/);
  });
});
