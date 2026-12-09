# Fork Surface Map — scoped hermes fork

Direction: **fork the boundary, not the engine.**

This file is the source of truth for what this fork is allowed to change, and
the evidence for each divergence. Discipline ported from `njuptlzf/mcp-adapter`
(`MAPPING.md` + `scripts/upstream-divergence.ts`), with one documented
difference — see §5, it matters.

Baseline: `chandra447/pi-hermes-memory` **v0.11.0** (`ccdae89`).
Fork tag tracks upstream: `hermes-0.11.0-scoped.<n>`.

Numbers below were measured, not estimated: `AGENT_ROOT` has **27 references
across 11 files** (1 definition + 10 consumers), and `src/` is **18,253 lines
across 56 files** — so the fork touches ~11 of 56 source files and **zero lines
of the store/retrieval engine**.

---

## 1. Fork-owned files (can never conflict on merge)

| File | Purpose | Conflicts? |
| --- | --- | --- |
| `docs/fork/UPSTREAM-MAPPING.md` | this map | no — fork-only path |
| `docs/fork/divergences.json` | registry read by the gate | no — fork-only path |
| `scripts/upstream-divergence.mjs` | `npm run upstream:check` | no — fork-only path |
| `src/scoped/**` | tenant adapter: entry, provider, roots, policy, retrieval, hardening, observability | no — upstream has no `src/scoped/` directory |
| `tests/scoped/**` | contract tests for the adapter above | no — upstream has no `tests/scoped/` directory |

Anything added under `docs/fork/`, `src/scoped/`, `tests/scoped/`, or as a new
`scripts/*.mjs` is fork-owned by definition: upstream does not know the path, so
a merge never touches it.

## 2. Diverged upstream files — the entire merge surface

`refs` = `AGENT_ROOT` reference count in that file. `risk` is the merge-conflict
class the change creates, using the taxonomy from mcp-adapter's
`docs/upstream-merge-retrospective.md` (import conflicts resolve mechanically;
same-function-body conflicts do not).

| File | refs | Change | risk | Upstream anchors (evidence) |
| --- | --- | --- | --- | --- |
| `src/paths.ts` | 4 | `AGENT_ROOT` splits into `storageRoot` (injected, per scope) and `runtimeRoot` (global) | edit | `AGENT_ROOT` defined at `paths.ts:5`; consumers `resolveProjectsRoot`, `normalizeProjectsMemoryDir` |
| `src/config.ts` | 2 | carry injected root; no env/cwd discovery for memory | edit | `AGENT_ROOT` |
| `src/index.ts` | 2 | wrap the default export in `createScopedHermesMemory({ storageRoot })` | **wrap** (body untouched) | `export default function (pi: ExtensionAPI)` — 481-line file |
| `src/handlers/index-sessions.ts` | 3 | `SESSIONS_DIR` (import-time const) becomes lazy | edit | `SESSIONS_DIR` at line 14; used at lines 43, 56 |
| `src/tools/session-search-tool.ts` | 2 | `DEFAULT_SESSIONS_DIR` (import-time const) becomes lazy | edit | `DEFAULT_SESSIONS_DIR` at line 30; `options.sessionsDir` override exists at line 59 |
| `src/handlers/sync-markdown-memories.ts` | 4 | root parameter | edit | densest consumer after `paths.ts` |
| `src/handlers/auto-consolidate.ts` | 2 | consolidation lock derived from injected root | edit | shares today's global lock across scopes |
| `src/handlers/pi-child-process.ts` | 3 | keep runtime discovery global (line 239) | edit | `AGENT_ROOT` doubles as pi module-discovery root |
| `src/store/skill-store.ts` | 2 | root threaded in | edit | bypasses config today |
| `src/store/recovery-maintenance.ts` | 1 | root parameter | edit | 1 reference |
| `src/constants.ts` | 0 | `buildMemoryTargetRoutingGuidance()` (line 230) rewritten to scope-relative wording | edit | the only prompt-side change; callers in `background-review.ts`, `correction-detector.ts` pass a boolean |
| `AGENTS.md` | 0 | fork-facing standing guidance; no task status | edit | upstream file points at historical `docs/0.2/TASKS.md` and an automated release path |

## 3. Deliberately untouched (and the reason it stays that way)

| Area | File(s) | Size | Why untouched | Conflict exposure |
| --- | --- | --- | --- | --- |
| Store engine | `src/store/memory-store.ts` | 1,309 lines | already honours `config.memoryDir` (`memory-store.ts:91`) — scope arrives through config, not through code | **zero hunks = clean merge**, even if upstream rewrites it |
| SQLite layer | `src/store/db.ts`, `sqlite-memory-store.ts`, `session-indexer.ts` | 1,227 + 1,262 + 730 | reads its directory from the store | none while untouched |
| Consolidation | `src/handlers/review-memory-ops.ts`, `skills-command.ts` | 996 + 1,334 | operates on whatever store it is handed | none |
| Retrieval / hybrid search | `src/store/session-anchor-search.ts` and friends | 472 | this fork exists to *keep* upstream's retrieval, not replace it | none |

Rule of thumb: **if a change can be expressed as an injected parameter or a
config value, it is not an engine change.** Every entry in §2 qualifies; none of
the entries in §3 do.

### 3.1 Scoped reimplementation: forced, drift, or additive

Most of `src/scoped/` restates an upstream handler at a different boundary. That
is legitimate **only** where the upstream path cannot run in-process. Every
difference must fall into one of three classes; anything else is a fork defect:

| Class | Test | Treatment |
| --- | --- | --- |
| **Forced** | upstream spawns a process, reads `process.env`/`os.homedir()`, needs `model`/`modelRegistry`, registers an inert rpc command, or assumes a project axis | rewrite + name the constraint in the file header |
| **Unforced drift** | a default or behavior differs with no such constraint (a hand-copied literal, an unread config field, a hardcoded threshold) | **defect** — delete it and read upstream's source of truth |
| **Additive** | a new option in a fork-owned type, touching no upstream file | allowed; document why |

Concretely: scoped handlers must **read `MemoryConfig`** (`nudgeInterval`,
`nudgeToolCalls`, `reviewRecentMessages`, `reviewEnabled`) rather than restate
the numbers, and must **import upstream's pure helpers** (`isCorrection`,
`collectMessageParts`, `buildDirectReviewUserPrompt`, prompt constants) rather
than re-derive them. A host-injected switch such as `reviewEnabled: false` must
actually stop the work. `src/scoped/review-flush.ts` originally hardcoded
`reviewEveryTurns ?? 6` while leaving `config.nudgeInterval` unread — that is
unforced drift, corrected when #21/#22 were wired.

When a forced constraint changes the counting or timing model, the upstream
guard that came free with the old model must be re-added explicitly. Counting
`turn_end` instead of user messages, for example, loses the implicit
"at least N user messages before review" protection and has to restore it as an
option.

## 3.2 Design records must be executable, not aspirational

Every design record under `docs/fork/` (`P2-OBSERVABILITY-DESIGN.md`,
`WIRING-RATIONALE.md`, `P4-TUNING-DESIGN.md`, …) is a **contract for the
implementation**, not a sketch. A reviewer must be able to implement from it
without guessing, and a reviewer must be able to find every claim's source.
Four things are mandatory. A design missing any one of them is incomplete:

1. **Accurate cross-references.** Every `§x.y`, file path, symbol name and
   line number cited in the record must point at the thing it claims. Check
   them after writing, not before. A wrong reference (`§5` for a guard that
   lives in `§5.1`) is a defect — it sends the implementer to the wrong place
   and silently produces a wrong implementation.
2. **Concrete call chain, with the actual code shape.** Do not say "pass the
   config through" or "wire the option". Show the chain from the host-facing
   type down to the handler, with the real assignment/mount call. Pay special
   attention to fields that **do not** travel through the normal config object
   — e.g. an additive option typed in a fork-owned interface cannot be folded
   into `MemoryConfig` and must be passed explicitly at `mount()`. Listing a
   field in a type without showing where it is read is exactly the "switch
   nobody reads" bug this fork treats as a defect.
3. **Impact surface: every file on the chain.** A table of files touched, each
   marked fork-owned / diverged, plus the **callers** of each changed
   signature. If a signature changes, list its existing call sites and say
   whether each was updated or intentionally left on the default. "No
   upstream file touched" must be demonstrated by naming the files checked,
   not asserted.
4. **Change risks, including default-value changes.** A new config source can
   silently change behavior when an old hardcoded default and the upstream
   default differ (scoped's `?? 20` vs upstream's `0` = all messages is the
   concrete case). Each such change must be stated explicitly with a decision
   — align and document, or keep and justify as additive — and recorded in
   the Risks section with its cost/semantics consequence. "Hoped for the
   best" is not a mitigation.

These obligations come from a real review finding: a design that said
"thresholds come from config" omitted that `nudgeMode` and
`minUserTurnsBeforeReview` are **not** config fields and need explicit
passing, omitted a default-value change, and carried a wrong section
reference. Two of those would have caused implementation rework; all three
were invisible until the record was checked line by line.

## 4. Upstream update checklist

Run these on **every upstream sync** — a release tag, an untagged `main` advance,
or a red fork-delta gate (`unregistered` / `moved-upstream` rows after a fetch):

1. `git fetch upstream --tags`
2. `npm run upstream:check` — read the four categories:
   - **unregistered** → we diverged without declaring it; declare or revert.
   - **stale** → upstream absorbed our change (or we lost it); re-probe the
     upstream file before flipping the entry back to `planned`.
   - **moved-upstream** → our declared file changed under us; this is the
     merge-conflict surface for the next drill, read it before merging.
3. For each `moved-upstream` row: `git diff <old-blob>..<new-blob> -- <file>` and
   re-check the anchors listed in §2 (symbol renamed? line moved? constant
   became a parameter upstream — the best outcome, delete our entry).
4. Merge on a `upstream-merge/<version>` branch, never on `main`.
5. `npm test` + `npm run check`; a merge that typechecks but drops tests is not a
   merge.
6. Re-pin `upstreamBaseline` / `baselineCommit` / every `baseBlob` in
   `docs/fork/divergences.json`. If the new upstream commit has **no tag**, record
   the base honestly as `vX+#<sha> (untagged <sha>)` — do not invent `vX+1`.
7. **Before bumping the fork tag**, run the full post-merge impact review
   ([wiring-verdict.md](../../skills/memory-wiring-design/wiring-verdict.md)
   §Post-merge impact review) and sync the docs in this order: `TASKS.md`
   backlog row first (verdict + named constraint + re-open condition), then the
   `CAP-NN` record (implementation detail only), then one pointer line in
   `CAPABILITY-INDEX.md`. A candidate row without a named verdict (wire /
   planned-blocked / not-applicable) is a defect — it creates a phantom todo;
   a candidate recorded only inside a CAP file is invisible to the next reader.
8. Bump the fork tag **only on a real upstream release**; an untagged merge keeps
   the current `-scoped.N` (see AGENTS.md §Releasing).

## 5. Why this gate is blocking (the delta from mcp-adapter)

mcp-adapter can claim "the engine is untouched" **structurally**: its engine
runs against a host *type* (`UniversalHostSurface` impersonates `ExtensionAPI`),
so a re-introduced coupling fails to compile. Its `check-pi-coupling.yml` is
therefore *advisory* (every branch ends in `exit 0`) — the compiler is the real
gate.

A hermes fork has no such barrier. The engine **must** diverge in 11 files, and
nothing in the type system fails when a twelfth edit slips in. So the two halves
of the discipline do not transfer equally:

- the **registry + evidence table** transfer as-is;
- the **advisory verdict does not** — `scripts/upstream-divergence.mjs` exits `1`
  on unregistered/stale rows by design. An advisory guard on a fork with no
  type boundary is a comment, not a control.

What still cannot be automated, and must be caught in review: a *wrong* change
inside a declared file. The gate proves "only declared files diverged"; it
cannot prove "the declared change is correct". That is what the test suite and
the merge drill are for.

---

## 6. Host wiring — agent-chat behind a memory-provider port

agent-chat does not hardcode any memory plugin. It defines a port
(`packages/protocol/src/memory-provider.ts`) and resolves an id from the
product manifest (`agent.memory: { provider: "hermes-scoped" }`). The fork's
job is therefore not "be drop-in compatible with scopedMemory" but "satisfy the
port", which is a smaller and more stable obligation:

```ts
// packages/server/src/memory-providers.ts (host side)
const tenant = openScopedHermesMemory({ storageRoot: ctx.storageRoot });
return {
  providerId: "hermes-scoped",
  selfInjects: false,           // the host owns prompt assembly
  factory: (pi) => tenant.mount(pi),
  promptSection: () => tenant.promptSection(),
  erase: () => tenant.erase(),
  dispose: () => tenant.dispose(),
};
```

Three consequences, each of which changed this fork's shape:

1. **`open()` and `mount()` are separate.** The host needs the prompt section
   while it builds `DefaultResourceLoader`, before any pi session exists.
   `openScopedHermesMemory(options)` therefore returns the tenant (store,
   `promptSection`, `erase`, `dispose`) and `handle.mount(pi)` attaches tools
   and hooks. `createScopedHermesMemory` remains as the one-call convenience.
2. **`selfInjects: false` is the correct answer here.** Upstream hermes appends
   its own section in `before_agent_start`; in a server that assembles the
   prompt, that is the wrong owner — and it silently does nothing whenever the
   host skips `bindExtensions`. The port forces the decision to be explicit, and
   the fork exposes `promptSection()` from the same builder the hook uses, so
   the two routes cannot drift.
3. **Admission still applies.** `extension-admission.ts` scans the declared
   extension file for `process.env`, `os.homedir()`, `child_process` and TUI
   registrations. The scoped entry passes ②③④; ① (default export) belongs to
   the adapter the host declares, not to this module.

Erasure is part of the port, so it had to become a first-class call:
`handle.erase()` closes the tenant's lock database and removes exactly the
tenant root. `tests/scoped/multi-tenant.test.ts` asserts the deletion succeeds
and that a neighbouring tenant's file survives.

### Diff counters after this slice

| Counter | Value |
| --- | --- |
| Upstream files modified | 3 (`package.json`, `src/config.ts`, `src/store/atomic-lock-coordinator.ts`) |
| Fork-owned files added | 10 |
| Engine files whose **existing** lines changed | 0 — all three edits are additions |
| Hunks inside functions upstream edits | 0 |

---

## 7. Packaging: the host consumes an npm package, not a source link

The host depends on a package, so the fork has to be consumable without a
TypeScript loader in the host's build. Three changes, all fork-owned:

| Change | Why |
| --- | --- |
| package name → `@njuptlzf/pi-hermes-memory` | the unscoped `pi-hermes-memory` on npm is upstream's; a fork publishing under it would either fail or shadow it |
| `exports` becomes conditional: `agent-chat-source` → `src/*.ts`, `default` → `dist/*.js` | matches the host repo's own convention: their tsc resolves source, their runtime loads `dist` |
| `build` / `prepack` scripts (`tsc -p tsconfig.json`) | `dist` is a build artifact, so it is produced at pack time and never committed (`dist/` stays gitignored) |

Verified end to end without a registry account, using the same code path a
registry install uses:

```bash
npm pack                        # -> njuptlzf-pi-hermes-memory-0.11.0-scoped.1.tgz
cd /tmp/npm-consumer && npm install /path/to/that.tgz
node -e "import('@njuptlzf/pi-hermes-memory/scoped-provider').then(m => m.default.open({ storageRoot }))"
# -> hermes-scoped 0.11.0-scoped.1, selfInjects: false, section 4114 chars, erase: true
```

That run used plain `node`, no `tsx`, no TypeScript in the host — which is the
actual requirement. Publishing itself is the only remaining step and it is not
a code change: `.github/workflows/publish.yml` already publishes on tag via OIDC
trusted publishing, so a tag from this fork publishes the scoped name.

Version discipline: `PROVIDER_VERSION` in `src/scoped/provider.ts` must equal
`package.json`'s `version`, and `tests/scoped/provider.test.ts` asserts it. A
release that bumps one and forgets the other makes the host report the wrong
engine version in its own logs, which is worse than not reporting one.

The host then declares it from the product side — no server code, one line of
manifest plus a three-line adapter file:

```yaml
agent:
  memory:
    provider: hermes-scoped
  memoryProviders:
    - ./memory/hermes-scoped.ts     # file inside the product dir, or a package specifier
```

## Diff counters after this slice

| Counter | Value |
| --- | --- |
| Upstream files modified | 3 (`package.json`, `src/config.ts`, `src/store/atomic-lock-coordinator.ts`) |
| Fork-owned files added | 12 |
| Engine files whose **existing** lines changed | 0 — all edits are additions |
| Hunks inside functions upstream edits | 0 |

---

## 8. Two-layer memory, and a policy prompt that cannot lie

Two additions, both from the decision that a tenant is not a single-user CLI.

**A cross-scope profile.** `sharedRoot` is a second root, one per *user*, holding
`<sharedRoot>/profile/USER.md`. `entry.ts` opens two stores and hands the engine a
target-routed facade (`layered-store.ts`): `target: "user"` goes to the profile,
`memory`/`failure` stay in the scope. The engine is not edited for this — no hunks
in `memory-tool.ts` — because the engine knows one store and a tenant layer is not
its concept.

Three constraints that are the whole design:

| Constraint | Why it is not negotiable |
| --- | --- |
| the two roots must be disjoint | otherwise "delete this qualification" takes a slice out of the user's identity, or "delete the user" misses data under a scope; `resolveScopedRoots` refuses both nestings |
| `erase()` is scope-only by default | `erase({ includeShared: true })` is account deletion, a separate explicit call — the same shape the host port uses |
| the facade throws on unrouted methods | a partial cast would compile and then fail somewhere else with a misleading message; failing at the boundary names the method to add |

**A policy prompt built from capabilities.** `src/scoped/policy.ts` replaces
upstream's `MEMORY_POLICY_PROMPT` for tenant use. Upstream's text is true for a
single-user CLI and false in a tenant: it promises "global notes", offers a
`project` target with no store behind it, and advertises `memory_search` — a tool
the scoped entry never mounts. A model told it has a tool will try to use it, and
that failure is a wasted turn, not a compile error, so nothing catches it. The
builder takes flags (`hasSearch`, `hasProjectStore`, `hasSharedProfile`, ...) and
each sentence is emitted only when the assembly actually has it.

Tests pin both halves: `tests/scoped/shared-layer.test.ts` asserts cross-scope
visibility, scope isolation, write routing, erasure split and root-overlap refusal,
plus the negative prompt assertions — no `global notes`, no `memory_search` when
unmounted.
