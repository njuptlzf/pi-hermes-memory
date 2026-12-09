# Capability index — the single wiring-fact document

> Fork-owned file. This is the **entry point** for "what does this fork support,
> what is missing, and how is it enabled". Detailed records live in
> [`capability/`](capability/); backlog scheduling lives in
> [`TASKS.md`](TASKS.md); the rules for wiring at all live in
> [`WIRING-CONTRACT.md`](WIRING-CONTRACT.md) and [`WIRING-RATIONALE.md`](WIRING-RATIONALE.md).

Last reconciled: 2026-12-09 at `fe1cb3f`, fork line `0.12.0-scoped.4`,
upstream base `0.12.0` (`upstream/main` has one untagged commit after the base:
#326 — see `UPSTREAM-326-REVIEW.md`).

## How to read this

- **Status** answers "is it in the fork": `wired` / `deferred` / `rejected` /
  `partial`.
- **Multi-tenant** answers "does the tenant model allow it":
  `applicable` / `applicable-with-constraint` / `not-applicable`.
- **Enablement** answers "what turns it on".
- A `deferred` row has a named re-open condition; a `rejected` row has a named
  constraint. Those are different: deferred = not yet, rejected = deliberately no.
  Do not treat either as an oversight.
- Every row links to a record with `file:line` evidence for the current state.

## The table

### Tools

| ID | Capability | Status | Multi-tenant | Enablement |
|---|---|---|---|---|
| [CAP-01](capability/CAP-01-memory-write-tools.md) | `memory_add` / `memory_replace` / `memory_remove` | wired | applicable | always on |
| [CAP-02](capability/CAP-02-memory-search.md) | `memory_search` | wired | applicable | always on |
| [CAP-03](capability/CAP-03-session-search.md) | `session_search` | wired | applicable-with-constraint | `tuning.sessionSearch` + `ctx.history` |
| [CAP-04](capability/CAP-04-skill-manage.md) | `skill_manage` | wired | applicable-with-constraint | `config.skillsEnabled` |
| [CAP-05](capability/CAP-05-tool-result-renderer.md) | shared tool-result renderer | wired | applicable | none |

### Commands and their rpc equivalents

| ID | Capability | Status | Multi-tenant | Enablement |
|---|---|---|---|---|
| [CAP-06](capability/CAP-06-manual-consolidate.md) | `/memory-consolidate` → `handle.compact()` | wired | applicable-with-constraint | `ctx.complete` |
| [CAP-07](capability/CAP-07-memory-insights-command.md) | `/memory-insights` | rejected | not-applicable | — |
| [CAP-08](capability/CAP-08-memory-skills-command.md) | `/memory-skills` → `handle.listSkills()` | wired | applicable-with-constraint | `config.skillsEnabled` |
| [CAP-09](capability/CAP-09-memory-interview-command.md) | `/memory-interview` | rejected | not-applicable | — |
| [CAP-10](capability/CAP-10-switch-project-command.md) | `/memory-switch-project` | rejected | not-applicable | — |
| [CAP-11](capability/CAP-11-learn-memory-command.md) | `/learn-memory-tool` | rejected | not-applicable | — |
| [CAP-12](capability/CAP-12-sync-markdown-command.md) | `/memory-sync-markdown` | rejected | not-applicable | — |
| [CAP-13](capability/CAP-13-preview-context-command.md) | `/memory-preview-context` | rejected | not-applicable | `handle.promptSection()` instead |
| [CAP-14](capability/CAP-14-memory-pin-command.md) | `/memory-pin` | partial (injection wired, authoring rejected) | not-applicable (command) | see CAP-34 |
| [CAP-15](capability/CAP-15-index-sessions-command.md) | `/memory-index-sessions` → `handle.reindexSessions()` | wired | applicable-with-constraint | `ctx.history` |

### Background capabilities

| ID | Capability | Status | Multi-tenant | Enablement |
|---|---|---|---|---|
| [CAP-16](capability/CAP-16-auto-consolidation.md) | auto-consolidation on overflow | wired | applicable | `ctx.complete` + `memoryOverflowStrategy` |
| [CAP-17](capability/CAP-17-background-review.md) | background review | wired | applicable | `config.reviewEnabled`, `nudgeInterval` |
| [CAP-18](capability/CAP-18-session-flush.md) | session flush at shutdown | wired | applicable | `flushOnShutdown`, `flushMinTurns`, `flushRecentMessages` |
| [CAP-19](capability/CAP-19-correction-detection.md) | correction detection | wired | applicable | `config.correctionDetection` |
| [CAP-20](capability/CAP-20-session-backfill.md) | session backfill | wired | applicable-with-constraint | `ctx.history` + `tuning.sessionSearch` |
| [CAP-21](capability/CAP-21-live-session-index.md) | live session index | wired | applicable | `tuning.sessionSearch` |

### Storage and policy

| ID | Capability | Status | Multi-tenant | Enablement |
|---|---|---|---|---|
| [CAP-22](capability/CAP-22-extended-memory-store.md) | extended memory store (`memories`) | wired | applicable | always on |
| [CAP-23](capability/CAP-23-fts5-mirror.md) | FTS5 mirror + query normalization | wired | applicable | always on |
| [CAP-24](capability/CAP-24-auto-retrieval.md) | per-turn automatic retrieval | wired | applicable | `options.autoRetrieve` (opt-out) |
| [CAP-25](capability/CAP-25-secret-scanning.md) | secret / injection scanning on write | wired | applicable | always on |
| [CAP-26](capability/CAP-26-failure-injection.md) | failure injection + failure aging | wired | applicable | `failureInjectionEnabled`, `failureInjectionMaxAgeDays` |
| [CAP-27](capability/CAP-27-recovery-maintenance.md) | recovery sidecar convergence | wired | applicable-with-constraint | runs in `ready` |
| [CAP-28](capability/CAP-28-session-retention.md) | session retention prune | wired | applicable | `ctx.policy.dataRetentionDays` |
| [CAP-29](capability/CAP-29-session-files-metadata.md) | `session_files` metadata | **deferred** | applicable-with-constraint | — (re-open condition in record) |
| [CAP-30](capability/CAP-30-ephemeral-prune.md) | ephemeral review-session prune | **rejected** | not-applicable | — |

### Platform, contract and lifecycle

| ID | Capability | Status | Multi-tenant | Enablement |
|---|---|---|---|---|
| [CAP-31](capability/CAP-31-completion-contract.md) | completion injection (`ctx.complete`) | wired | applicable | pass `ctx.complete` |
| [CAP-32](capability/CAP-32-history-port.md) | history port (`ctx.history`) | wired | applicable | pass `ctx.history` |
| [CAP-33](capability/CAP-33-tuning-passthrough.md) | tuning passthrough | wired | applicable | `ctx.tuning` |
| [CAP-34](capability/CAP-34-standing-instructions.md) | standing instructions injection | wired | applicable | `standingInstructionsEnabled` |
| [CAP-35](capability/CAP-35-shared-profile.md) | cross-scope user profile | wired | applicable | `ctx.sharedRoot` |
| [CAP-36](capability/CAP-36-project-axis.md) | project memory axis | **rejected** | not-applicable | — |
| [CAP-37](capability/CAP-37-prompt-modes.md) | prompt modes / `legacy-inject` | **rejected** | not-applicable | — |
| [CAP-38](capability/CAP-38-tenant-pool.md) | tenant pool (shared core, views) | wired | applicable | always on |
| [CAP-39](capability/CAP-39-compaction-port.md) | `session.compact()` port | wired | applicable | `ctx.complete` |
| [CAP-40](capability/CAP-40-history-reindex-port.md) | `session.reindexHistory()` port | wired | applicable | `ctx.history` |
| [CAP-41](capability/CAP-41-data-retention-policy.md) | data retention policy | wired | applicable | `ctx.policy` |
| [CAP-42](capability/CAP-42-observability.md) | observability metrics | wired | applicable | `ctx.onMetric`, `ctx.traceId` |
| [CAP-43](capability/CAP-43-skill-discovery.md) | skill discovery / migration | **rejected** | not-applicable | — |
| [CAP-44](capability/CAP-44-startup-migration.md) | startup migration / repair | **rejected** | not-applicable | — |
| CAP-45 | host-designated custom message types count as user input | **planned** — new from upstream #326 | applicable-with-constraint | needs a host to pass `userMessageCustomTypes` |

CAP-45 has no record yet: the post-merge review
(`UPSTREAM-326-REVIEW.md` §Q3) records the feasibility/worth verdict, the four
future wiring sites (`review-flush.ts:97`, `correction.ts:101`, `session-search.ts`
shims, `tenant-core.ts:146`), and the reason it is not wired today (no consumer
at agent-chat HEAD `0ea8bd2`). Write the full CAP record when the re-open
condition is met, not before.

## Counts

- **wired**: 31
- **partial**: 1 (CAP-14: injection wired, authoring command rejected)
- **deferred**: 1 (CAP-29)
- **rejected**: 11 (CAP-07, 09, 10, 11, 12, 13, 30, 36, 37, 43, 44)
- **planned**: 1 (CAP-45, new from upstream #326 — no consumer yet)

"Wired" includes four capabilities whose entry point is a handle method rather
than a TUI command (CAP-06, 08, 15) or a host port (CAP-39, 40) — the TUI form is
inert in rpc, the capability is not.

## What each record must answer

See [`capability/CAP-00-TEMPLATE.md`](capability/CAP-00-TEMPLATE.md). In short:
what it does · whether the tenant model allows it (and the forced/drift/additive
classification) · the fork's current state with `file:line` · the concrete gap ·
the enablement knob and where it is read · the capability gained and the face it
is measured on · the implementation chain · and, when not supported, the exact
constraint.

## Adding a new upstream capability

1. Diff the upstream capability surface (`src/tools/`, `src/handlers/`,
   `src/index.ts` `pi.on(...)`, new `MemoryConfig` fields) against this table.
2. Create `capability/CAP-NN-<slug>.md` from the template. Answer all eight
   sections; do not write "TBD".
3. Add a row to the table above, in the right group, with a link.
4. Update `TASKS.md` with the backlog verdict if it is not already there.
5. Register the new markdown file in `docs/fork/divergences.json` (`status:
   applied`, reason "fork-owned capability record") — the CI gate rejects an
   unregistered file, including docs.
6. Run `npm run upstream:check:ci` and `npx tsx --test tests/fork/docs-sync.test.ts`.

A new upstream release does not make a row stale by itself; the post-merge impact
review (`skills/memory-wiring-design/wiring-verdict.md` §Post-merge impact review)
decides which rows flip, and this index is updated in the same PR as that review.

## Relationship to the deep design records

Eleven capabilities have a pre-existing deep record (`SKILLS-WIRING-DESIGN`,
`P4-TUNING-DESIGN`, `P5-STANDING-DESIGN`, `P6-SESSION-MAINTENANCE-DESIGN`,
`P7-FLUSH-KNOBS-DESIGN`, `SESSION-SEARCH-DESIGN`, `SESSION-BACKFILL-DESIGN`,
`SESSION-REINDEX-DESIGN`, `MEMORY-COMPACT-DESIGN`, `P2-OBSERVABILITY-DESIGN`,
`TENANT-POOL-DESIGN`). Those records remain the implementation contract (call
chains, impact surface, risks, tests). The CAP record is the **capability-level**
summary: multi-tenant verdict, current state, gap, enablement, gained capability,
and the "why not" when it applies. Neither duplicates the other — if a fact
appears in both, the deep record wins and the CAP record links to it.

## Known gaps in this index (honest state)

- CAP-37's `memoryMode: legacy-inject` still exists at the **store** layer
  (`tests/scoped/compaction.test.ts` case 5 exercises the overflow-grace loop
  under it); only the prompt-level mode is rejected.
- CAP-26 covers the failure-age window; there is no separate aging pass over
  ordinary memory entries, despite "memory aging" appearing in older prose.
- CAP-29's cost/benefit analysis assumes `started_at` pruning is acceptable
  (P6 §R5). If a product reports an early-pruned active session, that row must be
  reopened — the record names the three re-open conditions.
