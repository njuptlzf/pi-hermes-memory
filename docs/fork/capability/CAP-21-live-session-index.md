# CAP-21 — Live session index

| Field | Value |
|---|---|
| **Verdict** | TASKS #3/#4 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | `src/store/session-indexer.ts:251` (`indexCurrentSession`), `:257` (`indexLiveSession`) |
| **Fork state today** | `src/scoped/session-search.ts:210` (`attachScopedSessionIndex`) |
| **Enablement** | `tuning.sessionSearch` (default on) |
| **Design record** | `docs/fork/SESSION-SEARCH-DESIGN.md` §3.1 |

## 1. What it does

Keeps the current conversation searchable while it is happening: every turn and
at shutdown the live session is written into the mirror, so `session_search` can
find something said ten turns ago without reopening.

## 2. Is it applicable to a multi-tenant fork?

**Yes, with one documented trap avoided.** Upstream's `indexLiveSession` first
checks `sessionManager.getSessionFile()`; in a host with in-memory sessions that
accessor is `undefined` and `indexLiveSessionOnce` **bails** — a silent no-op
(`SESSION-SEARCH-DESIGN.md` §3.1). The fork calls `indexCurrentSession` directly,
which parses the `SessionManager` snapshot with no file requirement.

## 3. Fork state today

- `attachScopedSessionIndex` registers `turn_end` and `session_shutdown`, both
  calling `indexCurrentSession(dbManager, ctx.sessionManager)` (`:228`, `:238`).
- `noteHeader` records the live session id so backfill reconcile never deletes it
  (B5 protection).

## 4. What is missing

`none`.

## 5. How to turn it on

`tuning.sessionSearch` (same flag as the tool; default on).
`hasSessionSearch` reads the same value so prompt and mount cannot diverge.

## 6. What capability it adds

Before: nothing said in the current session was searchable until it was saved and
backfilled on a later open.
After: it is searchable from the next turn onward.

Measurement face: `session_search` over the live session —
`session-search.test.ts` case 5 (shutdown flushes an entry appended after the last
`turn_end`).

## 7. How the code implements it

```
pi.on("turn_end") / pi.on("session_shutdown")
  → noteHeader(ctx)
  → await ready
  → indexCurrentSession(dbManager, ctx.sessionManager)   // no getSessionFile()
```

Upstream files touched: **none**. The trap is why the fork path is a fork-owned
file rather than a direct reuse of `indexLiveSession`.

## 8. If not supported: why

Not applicable — supported.
