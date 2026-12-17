import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import provider, { PROVIDER_ID, PROVIDER_VERSION } from "../../src/scoped/provider.js";
import type { ScopedMetricEvent } from "../../src/scoped/observability.js";

/**
 * 外部注册用到的入口只有三个字段：id、version、open。这里锁住它们，
 * 因为宿主是按形状（structural）而不是按类型来认它的——形状漂了，编译不会报错，
 * 只会在加载期抛一句看不懂的话。
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const roots: string[] = [];

function tempRoot(label: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `hermes-provider-${label}-`));
  roots.push(dir);
  return dir;
}

after(() => {
  for (const dir of roots.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("scoped hermes provider descriptor", () => {
  it("keeps id and version stable, and the version in sync with package.json", () => {
    assert.equal(provider.id, PROVIDER_ID);
    assert.equal(provider.version, PROVIDER_VERSION);

    const pkg = JSON.parse(
      fs.readFileSync(path.join(here, "../../package.json"), "utf-8"),
    ) as { version?: string };
    // A release that bumps package.json but forgets the descriptor is exactly the
    // drift a host would report as "the version lies".
    assert.equal(pkg.version, PROVIDER_VERSION);
  });

  it("declares cross-scope profile support matching its real sharedRoot behaviour (C6)", async () => {
    // The declaration is a fact the host reads to warn a dependent product.
    // It must agree with what open() actually does with sharedRoot — otherwise
    // a provider would advertise a capability it silently drops.
    assert.equal(provider.capabilities?.sharedProfile, true);
    // dataRetention: ctx.policy.dataRetentionDays reaches the session mirror
    // prune (tests/scoped/session-maintenance.test.ts 7/8 are the behaviour
    // side of this claim). A host product that opts into retention but picks
    // a provider without this flag gets the mismatch warning, not silence.
    assert.equal(provider.capabilities?.dataRetention, true);

    const shared = tempRoot("shared");
    const scope = tempRoot("scope");
    const session = await provider.open({ storageRoot: scope, sharedRoot: shared });
    try {
      const tools: string[] = [];
      session.factory({
        registerTool: (tool: { name?: string }) => {
          tools.push(String(tool.name ?? ""));
          return true;
        },
        on: () => {},
      });
      const memoryAdd = tools.find((name) => name === "memory_add");
      assert.ok(memoryAdd, "a provider claiming sharedProfile must expose the write tool");

      await session.erase();
      assert.equal(fs.existsSync(scope), false);
      assert.equal(fs.existsSync(shared), true, "scope erasure must not touch the user profile");
      await session.erase({ includeShared: true });
      assert.equal(fs.existsSync(shared), false, "explicit account deletion removes the profile");
    } finally {
      await session.dispose();
    }
  });

  it("hands prompt assembly to the host and still produces the section", async () => {
    const root = tempRoot("open");
    const session = await provider.open({ storageRoot: root });

    try {
      assert.equal(session.providerId, PROVIDER_ID);
      assert.equal(session.selfInjects, false);

      const section = await session.promptSection();
      assert.ok(section.length > 0);
      // Same text on a second call: the host may ask once per turn.
      assert.equal(await session.promptSection(), section);
    } finally {
      await session.dispose();
    }
  });

  it("forwards the host-named project through the provider port (TASKS #7)", async () => {
    // Capability claim and behaviour must agree: a host that owns a project
    // concept reads this flag before handing the provider its project slug.
    assert.equal(
      provider.capabilities?.projectAxis,
      true,
      "a provider that honours ctx.project must claim it",
    );
    const root = tempRoot("project-port");
    const bare = await provider.open({ storageRoot: root });
    const bound = await provider.open({ storageRoot: root, project: "release-notes" });

    try {
      const inert = await bare.promptSection();
      const axis = await bound.promptSection();
      assert.ok(
        !inert.includes("conventions tied to the current project"),
        "no project named → the project target stays inert",
      );
      assert.ok(
        axis.includes("conventions tied to the current project"),
        "ctx.project must reach the tenant prompt section",
      );
    } finally {
      await bound.dispose();
      await bare.dispose();
    }
  });

  it("mounts the memory tool and erases only its own tenant", async () => {
    const root = tempRoot("mount");
    const neighbour = tempRoot("neighbour");
    fs.writeFileSync(path.join(neighbour, "keep.txt"), "keep");

    const session = await provider.open({ storageRoot: root });
    const tools: string[] = [];
    session.factory({
      registerTool: (tool: { name?: string }) => {
        tools.push(String(tool.name ?? ""));
        return true;
      },
      on: () => {},
    });

    assert.ok(tools.length > 0, "the provider must register at least one tool");
    await session.erase();
    assert.equal(fs.existsSync(root), false);
    assert.equal(fs.existsSync(path.join(neighbour, "keep.txt")), true);
    await session.dispose();
  });

  it("refuses a missing root instead of defaulting to a machine directory", async () => {
    await assert.rejects(() => provider.open({ storageRoot: "" }), /requires an absolute storageRoot/);
    await assert.rejects(() => provider.open({ storageRoot: "relative/path" }), /must be an absolute path/);
  });

  it("emits traceable metrics for open, tool calls and erase (P2)", async () => {
    const events: ScopedMetricEvent[] = [];
    const root = tempRoot("metrics");
    const session = await provider.open({
      storageRoot: root,
      traceId: "trace-metrics",
      onMetric: (event) => events.push(event),
    });

    try {
      assert.equal(session.traceId, "trace-metrics");

      const tools: Array<{ name?: string; execute?: (...args: any[]) => Promise<any> }> = [];
      session.factory({
        registerTool: (definition: any) => {
          tools.push(definition);
          return true;
        },
        on: () => {},
      });

      const add = tools.find((tool) => tool.name === "memory_add");
      assert.ok(add?.execute, "the provider must still register its write tool");
      const written = await add!.execute("tc", {
        target: "memory",
        content: "metric tracked fact",
      });
      assert.equal(written.details.success, true);

      await session.erase();
      const snapshot = session.metrics();
      assert.equal(snapshot.traceId, "trace-metrics");
      assert.ok(snapshot.byOperation.open.total >= 1);
      assert.ok(snapshot.byOperation.tool.total >= 1);
      assert.ok(snapshot.byOperation.erase.total >= 1);
      assert.equal(snapshot.overall.failed, 0);
      assert.ok(events.length >= 3);
      assert.ok(events.every((event) => event.traceId === "trace-metrics"));
    } finally {
      await session.dispose();
    }
  });
});
