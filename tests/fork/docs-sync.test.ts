import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

/**
 * docs-sync guard — fork-side version drift cannot be caught by exhaustive
 * reading, so the invariants that are checkable *within a single commit* are
 * machine-enforced here. Shape ported from the host repo's
 * `docs-boundary.test.ts` rules ④/⑤ (`agentchat-plugin-wiring`): every
 * current-state version claim in the fork's own docs must reconcile against
 * the single source of truth, or CI fails — no human can audit every doc, and
 * a stale "current tag" line is worse than none (it mis-prioritizes the next
 * session's reading of the tracker).
 *
 * The病灶 this pins, observed 2026-11-30: after `v0.12.0-scoped.2` shipped
 * (PR #66), `docs/fork/TASKS.md` still said "verified 2026-11-23 / tag
 * `v0.12.0-scoped.1`" and #12/#18/#23 still read "待 release" — the header had
 * drifted a full release behind. Rules ② (tag) and ③ (待-release) below turn
 * that class of drift red on the commit that causes it.
 *
 * What is NOT machine-checked here, by design: the npm `latest`/`next`
 * dist-tags are *external registry* state, and the fork's release flow bumps
 * `package.json` before promoting `latest` by hand (PUBLISHING.md), so a same-
 * commit test cannot see them. Those belong to the release checklist as a
 * verification step (`npm view ... dist-tags`), not a code assertion — see
 * docs/PUBLISHING.md §Fork release checklist. The rule below deliberately
 * skips the "Official npm state" line.
 */

const REPO = path.resolve(import.meta.dirname, "../..");
const read = (rel: string): string => readFileSync(path.join(REPO, rel), "utf8");

// A fork-line version: `<base>-scoped.N` (e.g. 0.12.0-scoped.2). Upstream-only
// or plain release versions are not the fork line and are matched loosely.
const FORK_VERSION_RE = /\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?/;
const SCOPED_VERSION_RE = /\d+\.\d+\.\d+-scoped\.\d+/;

function packageVersion(): string {
  const pkg = JSON.parse(read("package.json"));
  assert.ok(typeof pkg.version === "string", "package.json 缺 version");
  return pkg.version;
}

function providerVersion(): string {
  const src = read("src/scoped/provider.ts");
  const m = src.match(/export const PROVIDER_VERSION\s*=\s*"([^"]+)"/);
  assert.ok(m, "src/scoped/provider.ts 缺 PROVIDER_VERSION 锚点");
  return m[1]!;
}

/** Topmost CHANGELOG section that is an actual release (skip `[Unreleased]`). */
function changelogTopVersion(): string | null {
  const lines = read("CHANGELOG.md").split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^## \[([^\]]+)\]/);
    if (!m) continue;
    if (m[1]!.toLowerCase() === "unreleased") continue;
    return m[1]!;
  }
  return null;
}

/** `Current fork tag: \`v0.x.y-scoped.z\`` in the tracker. */
function tasksCurrentTag(): string | null {
  const text = read("docs/fork/TASKS.md");
  const m = text.match(/Current fork tag:\s*`v([^`]+)`/);
  return m ? m[1]! : null;
}

// --- rule ①: package.json version === PROVIDER_VERSION ---
test("规则①：package.json 与 PROVIDER_VERSION 同版本（发布须一起改）", () => {
  const pv = packageVersion();
  const prov = providerVersion();
  assert.equal(
    prov,
    pv,
    `PROVIDER_VERSION「${prov}」≠ package.json「${pv}」——AGENTS.md §Releasing 要求 bump 同步 src/scoped/provider.ts`,
  );
});

// --- rule ②: CHANGELOG topmost released version === package.json version ---
test("规则②：CHANGELOG 最新版本节与 package.json 对账（防 bump 未补日志 / 日志超前）", () => {
  const pv = packageVersion();
  const top = changelogTopVersion();
  assert.ok(top, "CHANGELOG 无任何版本节");
  // Only fork-line claims are enforced this strictly; a released upstream base
  // (0.12.0) may be the top when the current package is a bare upstream build.
  if (SCOPED_VERSION_RE.test(pv) && SCOPED_VERSION_RE.test(top)) {
    assert.equal(
      top,
      pv,
      `CHANGELOG 顶节「${top}」≠ package.json「${pv}」——发布前须在 CHANGELOG 落一节，或这是跨基线的错误续号`,
    );
  }
});

// --- rule ③: TASKS.md "Current fork tag" matches package.json (v-prefix) ---
test("规则③：TASKS.md 头部 Current fork tag 与 package.json 对账（防头部漂移）", () => {
  const pv = packageVersion();
  const tag = tasksCurrentTag();
  assert.ok(tag, 'TASKS.md 缺 "Current fork tag: `v…`" 锚点');
  assert.equal(
    tag,
    pv,
    `TASKS.md 头部 tag「v${tag}」≠ package.json「${pv}」——头部现状落后/超前于实际版本，正是本次修复的漂移。发布后把头部 tag 更新为 v${pv}`,
  );
});

// --- rule ④: no dangling "待 release" for the already-shipped line ---
// A "待 release" marker means work landed on `main` but its release section is
// not cut yet — legitimate. It becomes a defect when the same tracker ALSO
// claims the tag already contains that release. Guard the narrow, checkable
// contradiction: if package.json's fork-line version has a CHANGELOG section
// (i.e. that version is released), the tracker must not still say the current
// tag is a *lower* fork line while carrying "待 release" — but the precise
// per-row release version lives in prose we cannot machine-parse reliably, so
// this rule instead asserts the tracker's npm-state line is NOT older-dated
// than the release the header claims. Concretely: the "verified" date and the
// header must be internally consistent about which tag is current.
test("规则④：TASKS.md 头部自洽——verified 日期行引用的 tag 与 Current fork tag 一致", () => {
  const text = read("docs/fork/TASKS.md");
  const tag = tasksCurrentTag();
  assert.ok(tag, "缺 Current fork tag");
  // Any explicit `vX-scoped.Y` inside the first 20 lines (the status header)
  // must equal the current tag; a stale `v0.12.0-scoped.1` there while the tag
  // line says `.2` is exactly the 2026-11-30 drift.
  const header = text.split(/\r?\n/).slice(0, 22).join("\n");
  const stale: string[] = [];
  for (const m of header.matchAll(/`v(\d+\.\d+\.\d+-scoped\.\d+)`/g)) {
    if (m[1] !== tag) stale.push(m[1]!);
  }
  assert.deepEqual(
    [...new Set(stale)],
    [],
    `TASKS.md 头部引用了非当前 tag：${[...new Set(stale)].join(", ")}（当前 v${tag}）——更新头部状态时把 tag 与 "Status verified" 行一起改`,
  );
});

// --- self-check: the guard itself catches drift (agent-chat rule ④⑤ pattern) ---
test("守卫自检：版本锚点匹配器真的抓得到漂移，正常文本要放过", () => {
  // A stale provider line must parse.
  const staleSrc = 'export const PROVIDER_VERSION = "0.1.0-scoped.9";';
  assert.equal(staleSrc.match(/PROVIDER_VERSION\s*=\s*"([^"]+)"/)?.[1], "0.1.0-scoped.9");
  // Changelog topmost skips Unreleased and returns the first real section.
  const md = "# Changelog\n\n## [Unreleased]\n\n## [9.9.9-scoped.9] - 2026-01-01\n";
  const lines = md.split(/\r?\n/);
  let top: string | null = null;
  for (const line of lines) {
    const m = line.match(/^## \[([^\]]+)\]/);
    if (!m) continue;
    if (m[1]!.toLowerCase() === "unreleased") continue;
    top = m[1]!;
    break;
  }
  assert.equal(top, "9.9.9-scoped.9", "Unreleased 须跳过");
  // Header tag matcher grabs scoped tags and ignores a bare `v0.12.0`.
  const hdr = 'tag: `v0.12.0-scoped.1` and base `v0.12.0`';
  const scoped = [...hdr.matchAll(/`v(\d+\.\d+\.\d+-scoped\.\d+)`/g)].map((m) => m[1]);
  assert.deepEqual(scoped, ["0.12.0-scoped.1"], "只匹配 fork 线，纯 upstream 版本不掺和");
  // Files the guard reads must all exist (anchor survival).
  for (const f of ["package.json", "src/scoped/provider.ts", "CHANGELOG.md", "docs/fork/TASKS.md"]) {
    assert.ok(existsSync(path.join(REPO, f)), `对账锚点文件缺失：${f}`);
  }
});
