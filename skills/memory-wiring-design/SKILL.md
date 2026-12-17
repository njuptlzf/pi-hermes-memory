---
name: memory-wiring-design
description: Guides wiring an upstream memory engine's capabilities into a multi-tenant fork — deciding technical feasibility, semantic worth, and source-repo/merge safety, writing design records, configuring the wired capability, and running the post-merge impact review (wired capabilities affected, gains, newly-wireable candidates, backlog updates) after an upstream sync. Use when asked whether an upstream/backlog capability should be wired into the fork, to write or review a fork wiring design record (docs/fork/*-DESIGN.md), to explain what is missing before wiring and gained after with scenarios, to decide how to enable a wired capability via fork config, or right after merging an upstream release into the fork. For wiring a third-party plugin INTO the agent-chat platform, use agentchat-plugin-wiring instead.
---

# Memory wiring design (fork side — toward the source repo)

This skill is for the **provider/fork side**: deciding whether and how to port a
capability from an upstream memory engine into a multi-tenant fork. Worked example:
`pi-hermes-memory.scoped` (scoped fork of `pi-hermes-memory`). It is **not** for wiring a
plugin into the agent-chat platform — that is `agentchat-plugin-wiring`.

**Terminal output: a wiring design record.** A successful run does not stop at a
verdict — it produces `docs/fork/<TOPIC>-DESIGN.md` using
[design-record-template.md](design-record-template.md), plus a pointer in
`docs/fork/TASKS.md`. The four questions below feed that record's sections.

## When to invoke

- "Should we wire X?" / "what's the next unwired upstream capability?"
- Writing or reviewing a fork design record (`docs/fork/*-DESIGN.md`).
- Explaining what a capability adds, with concrete before/after scenarios.
- Deciding how to enable a wired capability in the fork (config knobs).
- Re-checking a backlog verdict after its prerequisites landed.
- **After every upstream sync — including an untagged `main` advance or a red
  fork-delta gate, not just a release** — run the post-merge impact review
  ([wiring-verdict.md](wiring-verdict.md) §Post-merge impact review): wired
  capabilities affected? what improved? newly wireable / new candidates? Then
  sync the docs in the same PR, in this order — `TASKS.md` **first** (the
  candidate becomes a backlog row with its verdict, named constraint and re-open
  condition), then the `CAP-NN` record (implementation detail and wiring sites,
  never a verdict), then one pointer line in `CAPABILITY-INDEX.md`. A candidate
  whose only home is a CAP file is invisible; a candidate whose only home is
  prose is worse. Only then bump the version, and only on a real upstream
  release (`<new-base>-scoped.1`). A red gate is the upstream-ahead trigger, not
  a reason to register phantom divergences.

## Four questions — answer all with code evidence

| # | Question | Pass condition |
|---|---|---|
| 1 | **Feasible in the tenant boundary?** | An equivalent signal exists. Upstream path structurally unusable (import-time env/homedir, subprocess, project axis, host-never-passed model) ⇒ **forced** rewrite, record the constraint. Otherwise reuse upstream's pure function; a hand-copied default or unread config field is a **defect**. A `registerCommand` handler is **not** in this list — acceptance and dispatch are mode-independent; whether a command has a caller is an `idle` verdict, see `wiring-verdict.md` §A. |
| 2 | **Worth it?** | Restate in host-expected behavioral language; apply the provider-swap counterfactual (still meaningful + conformance writable?). Then check for a real consumer. Mechanism parameters never enter the host contract. |
| 3 | **Source-safe / merge-conflict safe?** | Fork the boundary, not the engine. Prefer injected config in fork-owned files; register every upstream-file delta in `divergences.json` with a baseline. Ask: after an upstream merge, how many conflict points? Zero is the target; >0 needs justification. |
| 4 | **Scenario proof** | Without: what concrete action fails/degrades today (`file:line`)? With: what works? Where does the improvement surface (prompt / retrieval / capability / admin)? |

Verdict format: `wire` / `defer (blocker: …)` / `reject (reason: …)`. Only a
forced constraint or a missing real consumer is a valid blocker — "the host
does not call it yet" is a to-do, not a blocker.

**The gate is two-stage — "wireable" does not mean "wire".** Passing the
tenant-root feasibility test removes "the host does not call it" as a blocker;
it does not authorize the wiring by itself. A candidate then clears three more:
① provider-swap counterfactual (Q2 — policy, not mechanism); ② a real consumer
*or* the fork's raison d'être (a capability the fork exists to make wireable is
a to-do even with no current host call site); ③ **behavioral safety in the
tenant carrier** (the seam-test gate below). A real gap does not override ①:
Markdown→SQLite repair (#16) has a genuine defect, but repair is SQLite-FTS-
specific and survives no provider swap → 不做. "Gap exists" answers Q1/Q4,
not Q2.

## Scenario template (fill verbatim)

```
Candidate: <name>
1. Feasible? equivalent signal <…> or forced constraint <…>, evidence <file:line>
2. Worth it? behavioral restatement "<…>"; swap-provider counterfactual <complete|broken>
3. Source-safe? upstream files touched <none|list + divergences row>; expected merge conflicts <0|N>
4. Scenario:
   - Without: <action that fails today>, evidence <file:line>
   - With: <same action works>; gained: <…>
   - Improvement surface: <…>, measured at: <test/interface>
Enablement: <config knob / port field / handle method + file:line>
```

## Fork-specific essentials

- **Enablement surfaces**: `ScopedMemoryTuning` (additive switches — must be read
  somewhere), `ctx.policy` (provider-neutral governance, outranks tuning),
  `ctx.history`/`ctx.complete` (host-injected ports; absent ⇒ degrade),
  `layout` (host-computed absolute roots), `capabilities` (declaration, default false).
  See [fork-landing.md](fork-landing.md).
- **Design record contract** (four mandatory elements): accurate cross-references
  with `file:line` checked *after writing*; concrete call chain including fields
  bypassing config at `mount()`; full impact surface including every caller of a
  changed signature (use inbound graph trace); explicit change risks including
  default-value decisions. Plus §0 "what this buys", facts, tests, ship order.
- **CI gate**: `npm run upstream:check:ci` — every new fork-owned file, **including
  a design doc**, needs a `divergences.json` row or the PR fails. Check whether
  the row already exists in `planned` state before adding one — a planned row
  whose `baseBlob` matches HEAD only needs flipping to `applied` (#1's
  `skill-store.ts` row did; a duplicate row would be a new drift).
- **Reverse-scan for unwired capabilities**: a host-computed field with zero
  consumers is a missed-wiring signal, not just an unread-config defect. `layout.skillsDir`
  was computed (`roots.ts:131`) and ignored by the whole scoped tree; a config
  key (`skillsEnabled`) was passed through to a `hasSkills:false` constant. When
  sweeping a backlog, grep for layout/config fields that are **produced but
  never read** — that finds gaps a candidate-row diff misses.
- **Minimize the forced surface before forking a wrapper.** When an upstream
  module imports an import-time env constant, check whether the offending value
  is only a `??` default behind injectable options. If so, the minimal edit is
  to make resolution lazy (`AGENT_ROOT` import → `resolveAgentRoot()` call inside
  the constructor) and inject every option from the host — the whole upstream
  tool chain then becomes import-safe and can be **reused** (skills #1: no scoped
  tool wrapper needed). Fork a wrapper only when the tool file itself owns the
  import-time constant (#3 session-search's `DEFAULT_SESSIONS_DIR`). A needless
  wrapper is the same defect class as a needless rewrite.

**Seam-test gate (behavioral safety before wiring a data-mutating capability).**
Feasibility and worth are necessary but not sufficient when the upstream code
**writes, deletes, or repairs**. Before wiring, run the upstream function against
the fork's carrier with realistic host-supplied data and inspect the result:
- Check every selective predicate for **collapse under carrier migration** — a
  condition that discriminates upstream (file-row presence, cwd project, temp
  marker) may be constant in the tenant model. `NOT EXISTS(session_files)` was
  the discriminator for real-vs-ephemeral sessions upstream; in scoped every
  row lacks that table row, so `pruneEphemeralReviewSessions` collapses to a
  content-only `LIKE` and **deletes legitimate conversations** (PR #72).
- A noop verdict needs a test, not an assertion. "The pollution class cannot
  occur here" was claimed twice on backlog #4 without evidence and both times
  wrong: first "covered by cursor", then "wire it defensively". The seam test
  settled it — wiring was a data-loss defect, not a noop.
- The verdict cell must cite the test file + case number. "Judged unneeded" with
  no test is not a verdict, it is a guess that outlives its author.
- **Status** lives in `docs/fork/TASKS.md`, not here. When asked "what's next",
  answer only from that tracker.
- **Doc-state drift is a release defect, not housekeeping.** The tracker's
  current-state anchors (header tag/verified-date, `待 release` markers, npm-state
  line) go stale one release behind unless updated inside the release PR — the
  host repo hit exactly this across three dep-bumps before machine-gating the
  discipline (`docs-boundary.test.ts` rules ④/⑤ of `agentchat-plugin-wiring`).
  The fork port: `tests/fork/docs-sync.test.ts` (runs in CI's `npm test`)
  reconciles `package.json` ↔ `PROVIDER_VERSION` ↔ CHANGELOG top section ↔
  TASKS.md header tag, plus rule ⑤ (summary prose must not contradict the
  verdict table); `docs/PUBLISHING.md` §Fork line: manual release checklist
  folds the doc flip into the release cut. Machine gates cover same-commit
  version anchors only — **after any wiring lands or release cuts, sweep the
  two shapes CI cannot see**: narrative summaries restating the table, and
  host-repo state quoted in fork docs (re-verify against the host's HEAD; a
  tracker written days ago quotes the host as it was). See
  [wiring-verdict.md](wiring-verdict.md) §Release-cut doc sync for the sweep
  order. Two design rules inherited from the
  host: only same-commit invariants get gated (external registry state goes into
  the checklist as a verification step instead), and prose carrying history
  markers is exempt — better a false positive costing one marker than a missed
  drift.

## Production flow (to the design record)

1. Read `docs/fork/TASKS.md` for the candidate's current verdict and prerequisites.
2. Answer Q1–Q4 with `file:line` evidence (use the code graph, not guesses).
3. Decide the enablement knob and locate its consumer site.
4. Write `docs/fork/<TOPIC>-DESIGN.md` from
   [design-record-template.md](design-record-template.md). Re-check every
   `file:line` **after** writing (§8 of the template).
5. Add a `divergences.json` row for the new file in the same PR.
6. Add a pointer in `docs/fork/TASKS.md` (status stays 延后/design-only until
   implementation lands).
7. **Cross-check the host-side record for the same contract** (agent-chat
   `docs/design/…设计稿.md`, produced by `agentchat-plugin-wiring`): contract
   identifiers — capability and method names — follow the HOST's naming (this
   record cites, never renames); re-read every conformance assertion on both
   sides and ask what the asserting party can actually observe. Naming drift and
   unverifiable assertions are the two defect classes this step exists to catch
   (both were caught this way on the #12/#18 pair).
8. PR base/head both `njuptlzf/pi-hermes-memory.scoped`; `npm run upstream:check:ci`
   must be green before merge.

## References

- [design-record-template.md](design-record-template.md) — **the output contract**:
  required sections, question→section map, completion checklist. Load before writing.
- [wiring-verdict.md](wiring-verdict.md) — forced/drift/additive, counterfactual
  gate, C6 triad, stale verdicts, merge-conflict avoidance. Read when judging Q2/Q3.
- [fork-landing.md](fork-landing.md) — config enablement, design-record contract,
  CI gate, a worked scenario example.
