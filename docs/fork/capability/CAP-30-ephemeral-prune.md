# CAP-30 — Ephemeral review-session prune (rejected)

| Field | Value |
|---|---|
| **Verdict** | TASKS #4 (不做) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | not-applicable (unsafe on the tenant carrier) |
| **Upstream surface** | `src/store/session-indexer.ts:280-317` (`pruneEphemeralReviewSessions`) |
| **Fork state today** | `none` — `pruneEphemeralReviewSessions` has one caller, upstream `src/index.ts` |
| **Enablement** | n/a |
| **Design record** | this file; `tests/scoped/session-maintenance.test.ts` case 10 |

## 1. What it does

Upstream deletes rows created by background-review subprocesses that ran with
`--no-session`: temporary prompt-directory sessions that should never become
durable memory.

## 2. Is it applicable to a multi-tenant fork?

**No — not-applicable, and wiring it would be a data-loss defect.** The upstream
predicate is a conjunction (`session-indexer.ts:301-311`):

```sql
NOT EXISTS (SELECT 1 FROM session_files sf WHERE sf.session_id = s.id)
AND EXISTS (... m.content LIKE '<file name="%pi-hermes-prompt-%prompt.md">%')
```

In the tenant mirror **every** row satisfies the first conjunct (the fork never
writes `session_files`), so the predicate collapses to a content match. Host user
text reaches `m.content` verbatim through `ctx.history.load()`
(`session-parser.ts:48-71`), so a user pasting that wrapper at the start of a
message has the same shape as an ephemeral session.

Seam test case 10 constructs exactly that on a real tenant DB: the legitimate
conversation is indexed, then deleted (`removed === 1`, remaining ids `[]`).

## 3. Fork state today

Not mounted. Inbound graph trace: `callers_total: 1`, only `src.index` (the
upstream entry). `src/scoped/` never calls it.

## 4. What is missing

Nothing to add. The **producer** of these sessions is absent too: scoped review
runs through `runMemoryOps` + injected `complete`, never `pi.exec`, and
`src/scoped/` has zero `child_process`/`spawn` references. `pi-child-process.ts:307/323`
(`-p --no-session`) and `:450` (`mkdtemp('pi-hermes-prompt-')`) are upstream-only.

## 5. How to turn it on

Not turnable. If a future version wrote complete `session_files` coverage, the
first conjunct would become always-false and the function would return 0 forever —
inert, still not a capability (see CAP-29 §5 on the mixed-state hazard).

## 6. What capability it adds

If wired today: none — it would delete real conversations. If wired after full
metadata coverage: none — it would be a permanent no-op.

## 7. How the code implements it

Not implemented.

## 8. If not supported: why

**Rejected because** the discriminating signal does not survive the carrier
migration: the file-row absence that identifies an ephemeral session upstream is
constant here, leaving a content-only pattern that matches legitimate user text.
Two secondary reasons reinforce it: no producer exists in the tenant, and a full
metadata backfill would turn the function into dead code rather than a working
cleanup.

Re-open only if upstream narrows the predicate to a non-content signal (e.g. a
dedicated column) that cannot match user-authored text.
