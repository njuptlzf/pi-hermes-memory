# Post-merge impact review — upstream #326 (2026-12-08)

> Fork-owned design record. Triggered by `wiring-verdict.md` §Post-merge impact
> review because `upstream/main` advanced from `1588d9e` (v0.12.0) to `8fc3f1e`
> (`feat: project selected Pi custom messages as user input (#326)`) **without a
> new upstream tag**. Status: **review + merge drill executed** (option A,
> 2026-12-09): #326 is merged on `upstream-merge/0.12.0-326`, baselines re-pinned
> to `8fc3f1e`, and the fork-delta gate is green again. **No version bump** —
> the fork line stays `0.12.0-scoped.4` until upstream actually releases.
>
> Review HEAD: `fe1cb3f`. Graph evidence from cbm (rebuilt `moderate` at
> `2026-12-08T16:08:35Z`; 1554 nodes / 4754 edges). The rebuild was necessary:
> the previous index shard was absent from `CBM_CACHE_DIR=cbm-win`, so
> `hermes-memory` was unmounted; `.cbmignore` was added first at the skill's gate.

## Input diff

`git diff 1588d9e..8fc3f1e` — 19 files, +284/-169. Engine files touched:
`config.ts`, `types.ts`, `schema.ts`, `db.ts`, `session-indexer.ts`,
`session-parser.ts`, `session-anchor-search.ts`, `message-parts.ts`,
`background-review.ts`, `correction-detector.ts`, `session-flush.ts`,
`index-sessions.ts`, `session-search-tool.ts`, `index.ts`; new `src/user-message.ts`.

The capability: a host may designate Pi **custom message types** as user input,
so a native input (not a `role:"user"` message) counts for memory review,
correction detection, flush turn thresholds, and session search.

New config field: `MemoryConfig.userMessageCustomTypes?: string[]`
(`types.ts:151`, default `[]` at `config.ts:121`, file-config parse at
`config.ts:225-227`). New pure helpers: `projectUserMessage` /
`userMessageFromEntry` (`src/user-message.ts`).

## Q1 — Are wired capabilities affected?

Method: graph inbound traces on the three upstream pure functions the fork
imports, then read the changed bodies. Coverage: `collectMessageParts`
`callers_total: 10` (all returned), `indexCurrentSession` `callers_total: 10`
(all returned), `parseSessionManagerSnapshot` `callers_total: 8` (all returned).

| Wired capability (CAP) | Shared function | Upstream change | Verdict |
|---|---|---|---|
| CAP-17 review, CAP-18 flush, CAP-19 correction | `collectMessageParts` | signature gains **optional** 3rd arg `userMessageCustomTypes?` (`message-parts.ts:10`); body now also accepts `custom_message` entries via `userMessageFromEntry` | **compatible, no default behavior change** — with `[]`/undefined, `userMessageFromEntry` returns undefined and only ordinary `type:"message"` entries are collected |
| CAP-20/21/03 session search | `parseSessionManagerSnapshot` | optional 2nd arg `types?` (`session-indexer.ts:177`) | **compatible** — fork calls 1-arg form; `parseMessageEntry(entry, undefined)` projects no custom types |
| CAP-20/21/03 session indexing | `indexCurrentSession` | now reads `dbManager.userMessageCustomTypes` from the DB manager (`session-indexer.ts:195`) | **compatible** — fork's `DatabaseManager(layout.memoryDir)` (`tenant-core.ts:146`) leaves the new field at `[]` |
| CAP-28 retention prune | `pruneOldSessions` | **unchanged** — same `(sf.path IS NOT NULL AND sf.mtime_ms < cutoff) OR (sf.path IS NULL AND s.started_at < cutoff)` at upstream `session-indexer.ts:633-640` | **unaffected** — CAP-29's deferred verdict does not need re-adjudication |
| CAP-22/23 extended store + FTS | `schema.ts` / `db.ts` | two new columns (`session_files.projection`, `messages.custom_type`) plus auto-migration `ensureProjectionColumns` (`db.ts:420+`) | **compatible** — additive columns with defaults; no fork query names them |
| CAP-27 recovery maintenance | `copyMessages` / `copySessionFiles` in `db.ts` | now copy `custom_type` / `projection` | **improved** — fork reuses `DatabaseManager` unchanged |

**No broken capability.** No fork-owned call site passes the new arguments:
`review-flush.ts:97`, `correction.ts:101` call `collectMessageParts(branch, budget)`
(2 args); `session-search.ts` calls `parseSessionManagerSnapshot(snapshot)` via
the shim; `tenant-core.ts:146` constructs `DatabaseManager` with one argument.

## Q2 — What improved for free?

Two genuine **free improvements**, both inherited through reused upstream code:

1. **Schema migration coverage**: a tenant DB opened after the merge gains
   `session_files.projection` and `messages.custom_type` automatically via
   `ensureProjectionColumns`, so a future wiring of custom types will not need a
   hand-written migration.
2. **Index accounting correctness**: `indexSessionOnce` replaces the racy
   `after.count - before.count` with `INSERT ... .changes` and adds `removed`
   (`session-indexer.ts:107-170`), so concurrent writers can no longer make a
   pass report a wrong `messagesIndexed`. CAP-20/CAP-40 stats inherit this.

**Important correction to a prior speculation**: I previously said the fork
might "automatically gain" the custom-message projection. It does **not**. The
improvement only activates when a caller passes a non-empty type list. The fork
passes none, so CAP-17/18/19/03 keep their current behavior exactly. This is the
same lesson as #25: "the code path runs" is not "the new behavior is on".

## Q3 — Newly wireable / new candidates?

**Yes, one new candidate** — do not write "no new surface" here.

- **Candidate CAP-45 (proposed): host-designated custom messages count as user input.**
  Feasible in the tenant boundary: it is a pure projection over entries already
  received through `ctx.history.load()` / `ctx.sessionManager`, with no env, no
  spawn, no file root. Gate 1 (provider swap): "a host may decide which input
  types carry user intent" is a **policy** restatement, assertable for any
  provider (a Redis-vector provider can still decide what counts as user input).
  Upstream helpers `projectUserMessage` / `userMessageFromEntry` are reusable
  unchanged.
  Gate 2 (real consumer): **fails today** — agent-chat HEAD `0ea8bd2` has zero
  hits for `userMessageCustomTypes` / `customType` in `packages/server/src` and
  `packages/protocol/src`. No product asks for it yet.
  **Verdict: candidate recorded, not wired** — re-open when a host passes the
  field. If it lands, it must be threaded into `collectMessageParts` calls at
  `review-flush.ts:97` and `correction.ts:101`, into `parseSessionManagerSnapshot`
  shims in `session-search.ts`, and into `DatabaseManager` at `tenant-core.ts:146`
  — four fork-owned sites, zero upstream edits.

- Stale verdicts rechecked: **none flip**. CAP-29 (`session_files`) stays deferred
  — the prune predicate is unchanged, and although upstream now writes a new
  `projection` column, it does so only for its own disk-backed path; the fork's
  `started_at` fallback is still live. CAP-30 stays rejected — no predicate
  narrowing occurred.

## Q4 — Tracker / index update

- `docs/fork/TASKS.md`: add a dated sync row recording the review, the new
  candidate, and "no verdict flips".
- `docs/fork/CAPABILITY-INDEX.md`: add the candidate as an explicit **planned**
  row (not wired, not rejected) so the next reader does not have to rediscover
  #326; update the "last reconciled" line.
- `docs/fork/divergences.json`: baselines **re-pinned to `8fc3f1e`** on the merge
  branch. `upstreamBaseline` is recorded honestly as
  `v0.12.0+#326 (untagged 8fc3f1e)` — not `v0.12.1`, which upstream has not cut.
  Five `baseBlob`s changed (`CHANGELOG.md`, `config.ts`, `index-sessions.ts`,
  `index.ts`, `session-search-tool.ts`); one stale blob for the long-gone
  `docs/0.7/PROPOSAL.md` was left as-is because the gate only checks files that
  still exist.
- No version bump: `0.12.0-scoped.4` remains current.

## Merge drill execution (2026-12-09, option A)

1. Branch `upstream-merge/0.12.0-326` from `main`; `git merge --no-ff upstream/main`.
   One conflict — `CHANGELOG.md`: the fork's release sections vs upstream's new
   `Unreleased → Added` block. Resolved by keeping all fork release sections and
   placing #326 under `Unreleased → Upstream (not yet released)` with a pointer
   back to this review. The other 18 files auto-merged.
2. Verified the fork's two upstream-file divergences survived:
   `src/config.ts` still imports `AGENT_ROOT` for `DEFAULT_CONFIG_PATH` (`:24`,
   `:137-142`), `src/store/skill-store.ts:23/168` still calls `resolveAgentRoot()`
   lazily, and `atomic-lock-coordinator.ts` still carries
   `discardCachedDb` / `closeHandles`.
3. `npm run check` — clean. Full suite — see PR checks.
4. Re-pinned baselines; `npm run upstream:check:ci --no-fetch` →
   **registered 144 · unregistered 0 · stale 0 · moved-upstream 0**.

This drill absorbs #326's **engine** changes; it does not wire CAP-45. The four
fork-owned wiring sites named in Q3 stay untouched because no host passes
`userMessageCustomTypes`.

## Blocking finding — the fork-delta gate was red (now resolved)

Before the merge drill, `npm run upstream:check:ci` (same command CI runs at
`.github/workflows/upstream-divergence.yml:40`, which fetches `upstream/main`
fresh) reported:

```
registered 147 · unregistered 13 · stale 0 · moved-upstream 5
FAIL — fix the rows above.
```

- 13 unregistered: the 11 files #326 changed but the fork has not merged
  (`background-review.ts`, `correction-detector.ts`, `message-parts.ts`,
  `session-flush.ts`, `db.ts`, `schema.ts`, `session-indexer.ts`,
  `session-parser.ts`, `session-anchor-search.ts`, `types.ts`, plus two test
  files) and two files the fork does not have yet (`user-message.ts` [D],
  `user-message-projection.test.ts` [D]). These are **upstream-ahead deltas**,
  not fork drift.
- 5 moved-upstream: registered files whose `baseBlob` no longer matches
  (`CHANGELOG.md`, `config.ts`, `index-sessions.ts`, `index.ts`,
  `session-search-tool.ts`).

The gate compares working tree to `upstream/main`, **not to the `v0.12.0` tag**.
Consequence: any PR opened before the fork absorbs #326 will fail this check in
CI. This is the gate working as designed — it is telling us the merge drill is
due, even though upstream has not cut a release.

This review deliberately does **not** perform that drill: it would touch 14
engine files and re-pin multiple baselines, which is step 2, not analysis.
The next action is either (a) run the merge drill now and re-pin, or (b) mark the
gate's base explicitly to the tag if the fork intends to stay on `v0.12.0` until
upstream releases — a policy decision for the fork owner.

## Risk carried forward

If upstream releases `v0.12.1` with this commit, the merge will touch 14 engine
files. The fork-delta gate will flag changed `baseBlob`s for registered upstream
files; the merge drill must re-pin them before the next `scoped.N` bump. The
four wiring sites named in Q3 are the exact places where "the config field
arrived but nobody reads it" would recur — they belong in the implementation
record when CAP-45 is wired.

## Coverage notes

- Graph traces were complete (`callers_total` == rows returned) for the three
  audited functions.
- `index_status` reports `not_indexed.dirs_count: 10` / `files_count: 77` under
  `moderate`; this review did not rely on those paths. Host-side custom-type
  absence is a `grep`-based **file-read** finding at agent-chat HEAD `0ea8bd2`,
  not a cross-repo graph claim (the graph stops at the project boundary).
