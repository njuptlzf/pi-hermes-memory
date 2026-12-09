# CAP-40 — History reindex port (`session.reindexHistory()`)

| Field | Value |
|---|---|
| **Verdict** | TASKS #18 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | none (upstream has the TUI command only — CAP-15) |
| **Fork state today** | `provider.ts` `reindexHistory()` → `MaintenanceResult` |
| **Enablement** | `ctx.history` + `tuning.sessionSearch` |
| **Design record** | `docs/fork/SESSION-REINDEX-DESIGN.md` |

## 1. What it does

Exposes "rebuild this tenant's session search index now" as a host call with a
bounded result.

## 2. Is it applicable to a multi-tenant fork?

**Applicable.** Same split as CAP-39: the host vocabulary is the capability name
(`historyReindex`), and the fork's handle method is `reindexSessions()`. The
mapping comment at the forward site records the deliberate name difference so it
is not mistaken for drift.

## 3. Fork state today

- `capabilities.historyReindex: true` (`provider.ts:148`, `:153`).
- `provider.ts` maps `handle.reindexSessions()` to `MaintenanceResult`, including
  the `deferred` flag when the per-tenant gate is busy.

## 4. What is missing

`none`.

## 5. How to turn it on

Requires `ctx.history`; rejects with a stable code when history or session-search
is absent.

## 6. What capability it adds

Before: a host could not force a full reindex, only wait for incremental passes.
After: one call makes the whole history searchable and reports the outcome.

Measurement face: `MaintenanceResult.affected` + `searchSessions` afterwards.

## 7. How the code implements it

```
provider.reindexHistory() → handle.reindexSessions() → backfillScopedHistoryOnce(mode:"full")
  → MaintenanceResult { affected, errors, deferred? }
```

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported.
