# CAP-29 — `session_files` metadata (deferred)

| Field | Value |
|---|---|
| **Verdict** | TASKS #4 (延后) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable-with-constraint (needs a last-activity signal) |
| **Upstream surface** | `src/store/schema.ts:31` (table); writer `session-indexer.ts:338`; reader/prune `:694-697` |
| **Fork state today** | `none` — `src/scoped/` has zero references |
| **Enablement** | n/a |
| **Design record** | this file; `TASKS.md` row #4 |

## 1. What it does

Upstream caches each session JSONL file's `path`/`size`/`mtime_ms` so it can (a)
skip re-indexing unchanged files, (b) decide retention by file mtime, (c) avoid
re-indexing pruned files, (d) recognise ephemeral subprocess sessions by "no file
row".

## 2. Is it applicable to a multi-tenant fork?

**Partly — three of four jobs already have tenant equivalents, the fourth is
harmful.** Classification: the upstream path is *forced* (assumes a sessions
directory the tenant replaces), but that is not the whole verdict:

- Incremental skip → already covered by the `updatedAt` cursor + equality skip.
- "Pruned does not come back" → already covered by the cursor/reconcile rules.
- Ephemeral recognition → see CAP-30: in the tenant carrier the predicate
  collapses to a content match and deletes real conversations. Wiring it is a
  data-loss defect.
- Retention **clock** → the only genuine difference: upstream prunes by last file
  modification, the fork prunes by `started_at`. A long session that is still
  active can be pruned early (P6 §R5, accepted as upstream-aligned).

## 3. Fork state today

`grep -rn "session_files" src/scoped/` → no hits. `upsertSessionFileMetadata`
(`session-indexer.ts:338`) accepts an injected `metadata`, so writing rows is
technically possible without touching upstream files — the blocker is not the
API.

## 4. What is missing

A *last-activity* signal per session. The host summary exposes only
`sessionId` + `updatedAt` (agent-chat `memory-provider.ts:87-90`), and `updatedAt`
is the change cursor, not necessarily "last touched". Also missing: a real
consumer asking for mtime-precise retention.

## 5. How to turn it on

Not turnable today. If wired, it would be a backfill-side `upsertSessionFileMetadata`
call with synthetic `path` and `mtimeMs = Date.parse(updatedAt)` — and it must
cover **both** index paths (`indexCurrentSession` at `session-search.ts:228`/`:238`
and backfill at `:452`), or it creates a mixed state where unwritten rows remain
exposed to CAP-30's predicate.

## 6. What capability it adds

If wired correctly and completely: retention follows last activity instead of
session start, so a still-active long session is not pruned early. User-visible
benefit today: approximately zero, because the `started_at` fallback already
honours the policy promise and no consumer reports the edge case.

## 7. How the code implements it

Not implemented.

## 8. If not supported: why

**Deferred, not rejected.** Re-open only when one of these becomes true:

1. a sync drops the `session_files.path IS NULL → started_at` fallback, or makes
   retention mtime-only;
2. the host exposes a policy-shaped last-activity field (not raw size/mtime) **and**
   a real consumer needs it;
3. a product reports a case where `started_at` pruning deleted an active session.

Mechanism note: raw `size`/`mtime` fails the provider-swap counterfactual
(a Redis-vector provider has no files), so it can never enter the host contract
directly. The policy restatement is "content idle for N days is no longer
retrievable" — that is the shape any future wiring must take.
