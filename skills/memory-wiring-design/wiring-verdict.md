# Wiring verdict framework — details

Companion to `SKILL.md`. Read when judging question 2 (semantic worth) or
re-checking a stale backlog verdict.

## Difference classification (the fork-side test)

When scoped code mirrors an upstream handler, classify **every** difference:

| Class | Test | Treatment |
|---|---|---|
| **Forced** | Upstream path structurally unusable in-process: import-time `process.env`/`os.homedir()`, subprocess spawn, project axis replaced by tenant root, inert RPC command, `model`/`modelRegistry` the host never passes | Rewrite in fork-owned files; record the constraint in the file header and design record |
| **Unforced drift** | Literal default copied by hand, config field left unread, threshold hardcoded | **Defect** — delete it and read upstream's source of truth. Never a "defer" reason |
| **Additive** | New option in a fork-owned type, no upstream file changed | Allowed; document why |

Rules that follow: read upstream config numbers (`MemoryConfig` fields), don't
copy them; reuse upstream pure functions (`isCorrection`, `collectMessageParts`,
`pruneOldSessions`, etc.) by import; a capability the host injects must actually
be honored (a switch nobody reads is the same class of bug as an invented default).

## Counterfactual gate (semantic worth)

Ask: **swap the current implementation for a different one — does the field/claim
still have complete meaning, and can a conformance assertion still be written?**

- `dataRetentionDays` → "N-day-old session content is no longer retrievable"
  survives any provider → **policy**, may enter the host contract.
- `nudgeMode` ("review counts turns vs tool calls") → a vector-memory provider
  has no review pace → **mechanism**, never in the contract; stays as provider config.
- A user-valuable capability with no behavioral restatement → reject or defer.

Second gate: **no real consumer, no reserved field.** A capability field with no
consumer is not "future-proofing" — it is an unenforced promise. Wait for a real
product demand, then re-enter with policy language, not the old mechanism name.

## C6 triad (host-side, when capability is asymmetric)

When a product may depend on a capability some providers lack:

1. provider declares `capabilities.<name>: true` (default false = unsupported;
   no "declare absence" tax on other providers);
2. product manifest declares `agent.memory.requires<Capability>` (a **dependency
   declaration**, not a switch — the host does not fabricate the capability);
3. host emits a mismatch warning at session creation, still opens the session.

Conformance pairs each capability boolean with an assertion. Cost lives in
contract maintenance (one boolean + one assertion per capability), not in every
provider declaring every absence.

## Scenarios where verdicts go stale

A verdict like "depends on #3–#4; nothing to index" becomes a **dead statement**
once #3/#4 land. Before acting on a backlog row, re-verify its rationale against
current code. Re-checking a queue is the cheapest place to catch a wrong verdict
before it mis-prioritizes work.

**Re-read the code path the rationale points to, not just the prerequisite
flags.** "#12: automatic consolidation already covers capacity" was overturned
by the overflow grace window itself — the store deliberately defers the auto
path during grace and tells the writer to consolidate manually, which no in-host
surface can do. A rationale that cites a mechanism must be checked against the
mechanism's current shape; a rationale whose blockers all landed is not the only
stale form.

Two historic false-verdict patterns:

- "Host doesn't call it" → invalid blocker; the point of wiring is often to add
  the host call surface (which then belongs to the host repo's contract work).
- "Auto-backfill already indexes, so a manual full reindex is redundant" → false
  when the upstream has two distinct paths (bounded incremental vs unbounded
  manual); verify by reading both call chains, not by name similarity.

## Merge-conflict avoidance

- Fork: register upstream-file deltas in `divergences.json` with a baseline blob;
  the CI gate (`npm run upstream:check:ci`) blocks unregistered changes. New
  fork-owned files must also be registered — the gate checks additions too.
- Host: add optional fields/methods at the port boundary; keep implementation
  facts (thresholds, file paths, provider names) out of protocol and core. The
  product/fixture owns product facts.

## Post-merge impact review (after every upstream sync)

The merge drill (`UPSTREAM-MAPPING.md` §4) lands the code; it does not answer the
wiring questions. After every merge of an upstream release, run this review on the
merge branch before the release bump — and record it as a dated sync row in
`docs/fork/TASKS.md`. The sync is done when the row exists, not when CI is green.

1. **Wired capabilities — affected?** Diff the upstream range for engine files
   (`git diff --name-status <old-base>..<new-base> -- src/ tests/`), then trace
   each changed symbol INTO the fork's wired call chains with the inbound graph
   (not grep intuition). State per capability: unaffected / improved / broken,
   with `file:line` evidence plus the full-suite result.
2. **What improved?** An upstream fix is free quality for every wired capability
   riding the same engine path. Name the user-visible before/after (which input
   shape failed before, what works now) — it belongs in the release CHANGELOG and
   the host's dependency-bump note.
3. **Newly wireable? Any new candidates?** Two checks: (a) re-run the stale-verdict
   pass above against the new code — a `延后` whose blocker named an upstream defect
   just fixed flips to `wire`; (b) diff the capability surface between bases
   (handler/tool/config/export files, not store internals) — new upstream files
   become TASKS candidate rows. "No new surface" is also a finding: write it.
4. **Update `docs/fork/TASKS.md`**: flip stale verdicts with dated evidence, add
   surfaced candidates, record the sync row (new base, affected surface, verdicts).
   The version line then follows AGENTS.md §Releasing — `<upstream-base>-scoped.1`,
   counter reset.

Worked example (0.12.0 sync, 2026-11-29, PR #61): the range touched one engine
file (`src/store/fts-query.ts` — #307 quotes hyphenated barewords) plus tests.
Step 1: both wired search faces ride `normalizeFts5Query` — `memory_search` via
`store/sqlite-memory-store.ts:853`, scoped `session_search`/backfill via
`store/session-search.ts:160` — improved, not broken; 79/79 test files green.
Step 2: before, `alpha OR policy-only` died `no such column: only`, the message
unrecognized by `isFts5QueryError` so the #122 retry never ran and the raw SQLite
error surfaced; after, the bareword is quoted and the search returns. Step 3: the
range added zero capability surface (no handler/tool/config/export files) — no
candidate rows, no stale verdict flips. Step 4: TASKS sync row; release
`0.12.0-scoped.1` with N reset per the version rule.
