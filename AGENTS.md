# AGENTS.md

## What this repository is — read this before judging any capability

**The fork is an adapter, not a product.** Upstream (`chandra447/pi-hermes-memory`)
owns the behavior; this repo owns one question: *can that behavior run inside a
tenant boundary?* If it can, use the upstream path unchanged. If it cannot, change
the minimum needed to make it run — and record which constraint forced the change.

Three consequences, and every verdict in this repo derives from them:

1. **A needless rewrite is a defect.** Convenience, taste, "cleaner", and assumed
   performance are never reasons to diverge.
2. **The fork may not add capability.** No new channel, no new tool target, no new
   subject that upstream does not expose. A proposal that hands the agent a surface
   upstream reserves for the user is out of scope — not because we think it is
   unsafe, but because upstream does not have it. `forbidden` verdicts must cite
   the upstream line that scopes the channel; "governance" without that line is an
   invented rule.
3. **"The host does not call it yet" is a to-do, not a blocker.** Fork never
   decides what a product needs. A capability that runs but has no caller is
   `idle` — queued work, not a closed row.

When a verdict looks hard, the resolution is **never** to pick a label from the
taxonomy and argue backwards. Establish three facts from code first — what
upstream's channel is (`file:line`), whether it can run in a tenant, and whether a
real gap remains — then the class is the residue. See `skills/memory-wiring-design/wiring-verdict.md` §A.

## Project overview

This repository is the scoped fork of `pi-hermes-memory`: Hermes-style persistent memory for Pi, plus a host-neutral, multi-tenant adapter under `src/scoped/`. The upstream engine is kept close to upstream; fork-specific behavior lives under `src/scoped/`, `tests/scoped/` and `docs/fork/`.

## Architecture

- **Language**: TypeScript. Source is shipped directly; `dist/` is generated at pack time for npm consumers.
- **Runtime**: Pi extension API (`@earendil-works/pi-coding-agent`) and an in-process host via the scoped provider port.
- **Storage**: Markdown memory files plus per-scope SQLite FTS5 mirrors under host-computed roots.
- **Entries**
  - `src/index.ts` — upstream/Pi extension entry
  - `src/scoped/entry.ts` — scoped tenant composition
  - `src/scoped/provider.ts` — npm-facing provider descriptor

## Layout

| Path | Role |
|---|---|
| `src/store/`, `src/tools/`, `src/handlers/` | Upstream engine — edit only when unavoidable |
| `src/scoped/`, `tests/scoped/` | Fork-owned adapter and its tests |
| `docs/fork/` | Fork-owned ledger, mapping, baselines and design records |
| `dist/` | Build artifact, gitignored |

## Where work is tracked

- `docs/fork/TASKS.md` is the single source of truth for current fork work, status and commit hashes.
- `docs/fork/UPSTREAM-MAPPING.md` defines what may change and why.
- `docs/fork/divergences.json` registers every upstream-file delta for the CI gate.

Read the tracker before deciding what to work on next. Do not keep task status in this file.

`docs/fork/REGISTRATION-SURFACE.md` is the line-level inventory: every upstream
registration (top-level and inside a handler) with its scoped counterpart and
verdict. It answers "did this upstream line land somewhere"; `TASKS.md` answers
"is this capability done". Rule ⑪ keeps the two consistent.

### Documentation architecture — one authority, everything else points at it

Added 2026-12-09 after a reader could get three different answers for one
capability (`session_files` was described in three places and no file said which
won). The rule that came out of it: **each kind of fact has exactly one writer.**

```
                      ┌──────────────────────────────────────┐
                      │ TASKS.md   ← THE AUTHORITY           │
                      │ status · schedule · commit hash      │
                      │ ONE Status column, Backlog rows 1..N │
                      │ each row: verdict · constraint       │
                      │             · re-open condition      │
                      └──────────────────────────────────────┘
                                │  writes "→ TASKS #NN" (pointer, never a copy)
                                ▼
                         ┌──────┴───────┐
                         ▼              ▼
   ┌──────────────────────────┐             ┌────────────────────────────────┐
   │ CAPABILITY-INDEX.md      │ links to    │ capability/CAP-NN-*.md         │
   │ ROUTER — writes nothing  │             │ IMPLEMENTATION DETAIL          │
   │ capability name          │             │ file:line · call chain         │
   │   → TASKS row            │             │  · risks · tests               │
   │   → CAP record           │             │ does NOT adjudicate status     │
   │ multi-tenant · enablement│             │                                │
   └──────────────────────────┘             └────────────────────────────────┘
                                            │ links to
                                            ▼
                                            ┌────────────────────────────────┐
                                            │ *-DESIGN.md  (11)              │
                                            │ IMPLEMENTATION CONTRACT        │
                                            │ call chain · impact surface    │
                                            │  · risks · test cases          │
                                            │ stable; rarely edited          │
                                            └────────────────────────────────┘

  Rules layer (changes almost never):  skills/memory-wiring-design/{SKILL,
  wiring-verdict, fork-landing, design-record-template}.md  +  UPSTREAM-MAPPING.md
  Archive (evidence, not an index):    UPSTREAM-<n>-REVIEW.md  (one per sync)

  Layer counts: 1 authority · 1 router · 46 capability records · 11 design
  records · 4 rule docs.  On an upstream sync you edit: one TASKS row, one index
  pointer, and (only for a new/changed capability) one CAP record -- not the pile.
```

The three precedence rules that make this hold:

1. **Status questions → `TASKS.md`.** It is the only file allowed to say
   `wired` / `延后` / `不做`, and the only place a re-open condition is written.
   AGENTS.md itself is the top-level statement of this; the diagram is how the
   rest of the docs obey it.
2. **Implementation questions → `capability/CAP-NN.md`**, which links to the
   `*-DESIGN.md` contract when one exists. A CAP record stating a verdict is a
   defect: it becomes a second source of truth the moment the row changes.
3. **"Which capability is which" → `CAPABILITY-INDEX.md`.** It may restate stable
   properties (multi-tenant applicability, enablement knob) but never a verdict,
   a constraint or a why-not paragraph. If a pointer and its target disagree, the
   target is right and the pointer is a bug. Rules ⑥/⑦/⑧ in
   `tests/fork/docs-sync.test.ts` machine-gate exactly this: dangling row
   numbers, state-word contradictions and mismatched CAP pointers fail CI.
   Rule ⑨ additionally rejects a shipped row whose description still reads like
   an unwired one, unless the old wording is marked as history
   (`接线前(date): … 现状: …`). Rule ⑩ requires a `可接` row to name its wiring
   site and a `split` row to state every sub-surface verdict — a verdict with no
   obligation attached is a label, which is how #2's wireable half went missing.

The sync order in `skills/memory-wiring-design/wiring-verdict.md` §Post-merge
impact review is the mechanical form of this: **TASKS row first**, then the CAP
record, then the index pointer — writing them in the opposite order is how a
second source of truth starts. A candidate whose only home is a CAP file is
invisible; one whose only home is prose is worse.

When asked "what's next", answer only from that tracker. Roadmap and proposal docs (for example `docs/0.7/PROPOSAL.md` and `docs/ROADMAP.md`) describe possible future work; mention them only when explicitly asked, and label them as not current work.

## Commands

```bash
npm run check                 # tsc --noEmit
TEST_TIMEOUT=400 npm test     # full suite; Windows needs the larger timeout
npm run upstream:check:ci     # fork-delta gate, no network
pi -e ./src/index.ts          # local Pi extension smoke
```

Run `npm run check` and the targeted test files before opening a PR. The full suite plus the fork-delta gate must be green before merge.

## Conventions

- Every repository uses PRs; never push directly to `main`.
- **Fork the boundary, not the engine.** Prefer injected parameters/config in fork-owned files over edits to `src/store/`, `src/tools/` or `src/handlers/`.
- Register any upstream-file change in `docs/fork/divergences.json` with an upstream baseline blob.
- The scoped adapter never reads `process.env` / `os.homedir()`, never spawns processes, and never touches credentials. The host owns those.
- Observability is best-effort: a metric sink must never change a tool result or break a memory operation.
- Tool-call metrics are installed with a Proxy at the entry boundary; upstream tool files stay untouched.
- Windows paths: derive expectations with `path.join`; dynamic ESM imports need `pathToFileURL().href`; `*` is illegal in directory names.

### Porting upstream behavior into `src/scoped/`

A scoped reimplementation is justified **only** by a constraint that makes the
upstream code unusable — never by convenience, preference, or an assumption of
better performance. If the upstream path could run, use it; a needless rewrite
is a fork defect, not a feature. Before writing scoped code that mirrors an
upstream handler, classify every difference:

| Class | Test | Required treatment |
|---|---|---|
| **Forced** | The upstream path is structurally unusable in-process: it spawns a process, reads `process.env`/`os.homedir()`, needs `model`/`modelRegistry` the host never passes, or assumes a project axis the tenant root replaces | Rewrite, and record the constraint in the file header |
| **Unforced drift** | Behavior or defaults diverge with no such constraint — a literal default copied by hand, a config field left unread, a threshold hardcoded | **Defect.** Delete the drift and read upstream's source of truth |
| **Additive** | A new option upstream does not have, in a fork-owned type, changing no upstream file | Allowed; document why |

**A `registerCommand` handler is not a forced constraint.** The registration is
accepted in every mode (`loader.js:191`), `getCommand` does not filter by mode
(`runner.js:361-398`), and `prompt()` dispatches a leading `/` to it
(`agent-session.js:715`). Whether a command has a consumer is a
**idle** verdict on that sub-surface, never a reason to rewrite upstream
code. `wiring-verdict.md` §A carries the full verdict taxonomy.

Rules that follow from this:

- **Read upstream's config, do not copy its numbers.** Thresholds, budgets and
  limits come from `MemoryConfig` (e.g. `nudgeInterval`, `nudgeToolCalls`,
  `reviewRecentMessages`, `reviewEnabled`). A literal like `?? 6` next to a
  config field with a different value is drift, and it also makes the config
  field dead.
- **Reuse upstream's pure functions instead of re-deriving them.** Helpers such
  as `isCorrection()`, `collectMessageParts()`, `buildDirectReviewUserPrompt()`
  and the prompt constants are safe to import from `src/handlers/` and
  `src/constants.ts`; importing reads upstream, it does not modify it.
- **A capability the host injects must actually be honored.** If
  `reviewEnabled: false` reaches the tenant, review must not run. Shipping a
  switch that nobody reads is the same class of bug as inventing a default.
- **Only the forced list earns a divergence.** If a change touches no upstream
  file and adds nothing to `divergences.json`, it had better be either forced
  or additive — otherwise the fork is drifting for no reason.

When scoped behavior must differ because a forced constraint changes the
counting or timing model, say so explicitly in the design record and preserve
the upstream guard that the new model no longer gets for free (for example,
counting `turn_end` instead of user messages loses the implicit
`minUserTurns` protection and must re-add it as an option).

**Design records are implementation contracts.** Before writing scoped code,
the design record under `docs/fork/` must contain all four of: accurate
cross-references (§numbers, symbols, paths, line numbers checked after
writing), the concrete call chain with real code shapes (especially fields
that bypass the normal config object and must be passed explicitly at
`mount()`), the full impact surface (every file plus every caller of a changed
signature), and explicit change risks including default-value changes (state
the decision: align and document, or keep and justify as additive). A record
missing any of these is incomplete — see `UPSTREAM-MAPPING.md` §3.2 for the
rationale and the review finding that produced this rule.

## Engine invariants

- Upstream entry injects a frozen memory snapshot at session start; do not mutate memory mid-session.
- Memory writes are atomic (temp file + rename).
- `§` is the entry delimiter, matching Hermes.
- Upstream session indexing reads Pi's `SessionManager`; the scoped adapter owns a per-scope SQLite FTS5 mirror.

## Releasing

Fork releases are **manual**, not via the upstream GitHub Actions release workflow:

1. Version rule: the fork line is `<upstream-base>-scoped.N`, where `<upstream-base>`
   is the upstream version most recently merged into the fork. **When an upstream
   release is merged, `N` resets to 1** — e.g. after merging upstream `0.12.0` the
   next fork release is `0.12.0-scoped.1`, never `0.11.0-scoped.11`. Do not edit
   `package.json` by hand across that boundary; the merge drill
   (`UPSTREAM-MAPPING.md` §4) re-pins the divergences baseline, then the bump
   follows the new base.
2. Bump `package.json`, `package-lock.json` (both version fields) and
   `PROVIDER_VERSION` in `src/scoped/provider.ts` together.
3. Update `CHANGELOG.md`.
4. Commit, tag `v<upstream-base>-scoped.N`, then run `node scripts/publish-scoped.mjs`.
5. Verify the `next` dist-tag on the official npm registry, not the local mirror.

See `docs/PUBLISHING.md` and `docs/fork/TASKS.md` for details and recovery paths.

## Security

- All memory/skill writes pass through `scanContent()` before persistence.
- `prepublishOnly` rejects credential-shaped files; keep secrets out of the package directory.
- Metric events contain status, duration, truncated error text and usage only — never memory content or prompts.

## Installation (for users)

```bash
pi install npm:@njuptlzf/pi-hermes-memory.scoped
```

## Gotchas

- **2026-11-21**: a full Windows `npm test` previously failed on POSIX-only path assumptions; fixed in PR #4. Keep using `path.join` / `pathToFileURL` for path-derived expectations.
- **2026-11-21**: work status lives only in `docs/fork/TASKS.md`; do not infer current work from other task files.
