# CAP-20 — Session backfill (cross-session indexing)

| Field | Value |
|---|---|
| **Status** | wired — `0.11.0-scoped.6`+ ; cursor merge in `0.12.0-scoped.2` |
| **Multi-tenant** | applicable-with-constraint (needs `ctx.history`) |
| **Upstream surface** | `src/store/session-indexer.ts` `indexAllSessions` / `indexChangedSessions` |
| **Fork state today** | `src/scoped/session-search.ts` (`startScopedHistoryBackfill`) |
| **Enablement** | `tuning.sessionSearch` + `ctx.history`; `config.sessionRetentionDays` guard |
| **Design record** | `docs/fork/SESSION-BACKFILL-DESIGN.md` |

## 1. What it does

On open, indexes previously saved sessions of this scope into the search mirror,
bounded per open, so `session_search` can recall conversations from before the
current session.

## 2. Is it applicable to a multi-tenant fork?

**Yes, with a forced data-source substitution.** Upstream's bulk path is
directory-based (`getSessionFiles(sessionsDir)` + `parseSessionFile` +
`session_files` metadata), none of which exists for a tenant. The host supplies
`MemoryHistoryPort` (`list()` + `load()`), whose entries have the same shape the
live parser consumes, so the fork reaches the same `indexSession` through a
two-closure snapshot shim.

## 3. Fork state today

- `startScopedHistoryBackfill(...)` (`entry.ts:320`), bounded at 50 sessions per
  open (`BACKFILL_SESSIONS_PER_OPEN`).
- Cursor: `updatedAt` per session, written back with a **merged, transactional
  read-diff-write** (`session-search.ts:290+`) so two handles sharing a file
  cannot clobber each other's progress.
- Reconcile deletes cursor entries only for ids absent from `history.list()`;
  the live session is unconditionally protected.

## 4. What is missing

`none`. `session_files` metadata is a separate, deferred mechanism (CAP-29).

## 5. How to turn it on

`ctx.history` must be injected and `tuning.sessionSearch` not disabled. Retention
guard: `config.sessionRetentionDays` (0 = off) is applied in both incremental and
full modes.

## 6. What capability it adds

Before: only the live session was searchable.
After: earlier sessions of the same scope are recallable.

Measurement face: `searchSessions(db, query)` returns rows from previously saved
sessions — `tests/scoped/session-backfill.test.ts`.

## 7. How the code implements it

```
entry open → startScopedHistoryBackfill(dbManager, history, ready, ..., cutoff)
  → await ready → history.list()
  → for changed ids (cursor[sid] !== updatedAt, within retention, cap 50)
       → history.load(sid) → indexCurrentSession(shim)
  → merged cursor writeback
```

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported when the host injects `history`. Without it the tenant
still indexes the live session (documented degradation).
