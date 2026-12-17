# CAP-15 — `/memory-index-sessions` (manual session reindex)

| Field | Value |
|---|---|
| **Verdict** | TASKS #18 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable-with-constraint (command inert; exposed as `handle.reindexSessions()`) |
| **Upstream surface** | `src/handlers/index-sessions.ts:32` (`registerIndexSessionsCommand`), unbounded `indexAllSessions` |
| **Fork state today** | `handle.reindexSessions()`; `src/scoped/backfill-gate.ts` |
| **Enablement** | requires `ctx.history` + `tuning.sessionSearch` on |
| **Design record** | `docs/fork/SESSION-REINDEX-DESIGN.md` |

## 1. What it does

Rebuilds this scope's session search index from scratch — the manual, unbounded
path, distinct from the bounded incremental backfill that runs on open.

## 2. Is it applicable to a multi-tenant fork?

**Yes, with a forced substitution.** Upstream's entry point is a TUI command
(no consumer for its output) and its `indexAllSessions` walks a sessions **directory**, which a
tenant does not have. The fork reuses the same walk over the host's `history`
port instead, exposes it as `handle.reindexSessions()`, and maps it to the host's
`reindexHistory()` port + `MaintenanceResult`.

## 3. Fork state today

- `handle.reindexSessions()` (`entry.ts:221`) — call-time retention, rejects with
  stable codes when history or session-search is absent.
- `src/scoped/backfill-gate.ts` — per-tenant serial gate: an open-time pass drops
  when busy (lossless; the manual pass never drops).
- `capabilities.historyReindex` declared (`provider.ts:159`), mapped to
  `reindexHistory()` (`provider.ts:232`).
- Divergence fix (2026-11-28): the retention cutoff now applies to **both**
  incremental and full modes, matching upstream's `indexChangedSessions`.

## 4. What is missing

`none`. Host-side call surface landed in agent-chat PR #30.

## 5. How to turn it on

Requires `ctx.history` (else the call rejects) and `tuning.sessionSearch` not
disabled. No separate switch — the handle method is the surface.

## 6. What capability it adds

Before: only the bounded incremental pass existed, capped at 50 sessions per
open, so a large history could take many opens to become searchable.
After: one call makes the whole history searchable, retention-guarded so it never
re-adds pruned content.

Measurement face: `searchSessions` after the call —
`tests/scoped/session-reindex.test.ts` (11 cases; case 4 pins the R2 retention
guard end-to-end through `searchSessions`).

## 7. How the code implements it

```
handle.reindexSessions()
  → backfillGate (serial; manual never dropped)
  → backfillScopedHistoryOnce({ mode: "full", retentionCutoffMs })
       → history.list() → history.load(id) → indexCurrentSession
       → cursor writeback (merged, transactional)
  → SessionBackfillStats → provider.reindexHistory() → MaintenanceResult
```

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported. The command itself is rejected only as inert
transport; the capability is delivered by the handle and host port.
