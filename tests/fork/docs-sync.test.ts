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

// --- rule ⑤: summary prose must not contradict the verdict table ---
// The assessment summary paragraph ("remaining 延后 rows are …") restates what
// the per-row verdict table already says. When a row flips to 已发布/已实现,
// hand-updated prose is exactly where the contradiction appears (observed
// 2026-11-30: #12/#18 shipped in 0.11.0-scoped.10 but the summary still listed
// them as 延后). This IS checkable in one commit — both sides live in the same
// file — so it gets gated, unlike external host-repo state (see checklist note).
test("规则⑤：TASKS.md 总结段的 延后 行号集合与逐行判定表一致（防叙述矛盾）", () => {
  const text = read("docs/fork/TASKS.md");
  const lines = text.split(/\r?\n/);

  // Verdict table rows: `| N | **VERDICT** | …` — a released/landed row is one
  // whose verdict cell contains 已发布/已实现/DONE. A row counted as deferred
  // must literally contain 延后 and none of those markers.
  const released = new Set<number>();
  const deferred = new Set<number>();
  for (const line of lines) {
    const m = line.match(/^\|\s*(\d+)\s*\|\s*([^|]+)\|/);
    if (!m) continue;
    const n = Number(m[1]);
    const verdict = m[2]!;
    if (/已发布|已实现|DONE/.test(verdict)) released.add(n);
    else if (/延后/.test(verdict)) deferred.add(n);
  }
  assert.ok(released.size > 0 && deferred.size > 0, "判定表锚点解析失败——规则⑤空转即失效");

  // Summary paragraph: the sentence(s) starting at "remaining 延后 rows are".
  const start = lines.findIndex((l) => /remaining 延后 rows are/.test(l));
  assert.ok(start >= 0, 'TASKS.md 缺 "remaining 延后 rows are" 总结锚点——总结段被删/改写时须同步本守卫');
  // Collect from the anchor to the first sentence boundary (". " or "." at
  // end-of-line). Using a line-ending period was too greedy: it swallowed the
  // following sentences, whose #N references (#12/#18 leaving the set, #8's
  // two PRs) then looked like they were still in the 延后 enumeration.
  const fromAnchor = text.slice(text.indexOf("remaining 延后 rows are"));
  const summary = fromAnchor.split(/\.\s|\.(?:\r?\n)/)[0] ?? "";
  const listed = new Set<number>();
  // Only row numbers in the "rows are …" enumeration (before the first
  // explanatory parenthesis / em-dash clause about #4's tails).
  // The enumeration always ends at the em-dash before the explanatory clause
  // (both the drifted text "#11, #12, #18 — six numbered…" and the fixed text
  // "and #4 — four rows…" share this shape). Splitting on any earlier keyword
  // would truncate the list and silently stop the rule from seeing rows.
  const enumPart = summary.split("—")[0] ?? "";
  for (const m of enumPart.matchAll(/#(\d+)/g)) listed.add(Number(m[1]));

  const contradiction = [...listed].filter((n) => released.has(n));
  assert.deepEqual(
    contradiction,
    [],
    `总结段把已落地的行仍列为 延后：${contradiction.map((n) => "#" + n).join(", ")}——逐行判定表为准，修总结段（或表本身改错了）`,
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
