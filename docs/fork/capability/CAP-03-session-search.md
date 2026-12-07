# CAP-03 — `session_search`

| Field | Value |
|---|---|
| **Status** | wired — current-session slice `2026-11-25`; cross-session via the host history port (`SESSION-BACKFILL-DESIGN.md`) |
| **Multi-tenant** | applicable-with-constraint (needs the host `history` port for cross-session recall) |
| **Upstream surface** | `src/tools/session-search-tool.ts:52`; two variants (`legacy` at `:68`, `anchors` at `:148`) |
| **Fork state today** | `src/scoped/session-search.ts` (`mountScopedSessionSearch`), mounted at `entry.ts:444` |
| **Enablement** | `tuning.sessionSearch` (default on) + `ctx.history` for the cross-session half |
| **Design record** | `docs/fork/SESSION-SEARCH-DESIGN.md`, `SESSION-BACKFILL-DESIGN.md` |

## 1. What it does

Searches the conversation history of **this scope** for text the user or
assistant said earlier — not just the live session, but previously saved
sessions of the same tenant. Two response shapes exist upstream: summarised
results (`legacy`) and compact source anchors (`anchors`).

## 2. Is it applicable to a multi-tenant fork?

**Yes, with a constraint.** The tool wrapper is forced into a fork-owned copy
because upstream's module imports `AGENT_ROOT` (a `DEFAULT_SESSIONS_DIR`
constant) at import time — structurally unusable in-process. Everything else is
reused: `searchSessions`, `getIndexedMessageCount`, `indexCurrentSession`.

Cross-session recall needs a source of other sessions. The tenant has no disk
sessions directory; the host supplies `MemoryHistoryPort` (`list()` + `load()`),
so the fork indexes host-provided entry arrays into a per-scope mirror.

## 3. Fork state today

- Current-session indexing: `attachScopedSessionIndex` (`session-search.ts:210`)
  indexes on `turn_end` and `session_shutdown` via `indexCurrentSession`.
- Cross-session: `startScopedHistoryBackfill` walks `history.list()`, loads
  changed sessions (`updatedAt` cursor), indexes them, and reconciles deletions.
- Tool wording is pinned to current-session scope where the port is absent
  (`SESSION-SEARCH-DESIGN.md` §4.2, test 10).
- `hasSessionSearch` (`entry.ts:359`) is `true` only when the tool is mounted.

## 4. What is missing

`none` for the capability as stated. Two known non-goals: the `anchors` variant's
`cwd` field is inert under a tenant (no project axis), and cross-**tenant**
search is deliberately impossible (the port is welded to one scope's closure).

## 5. How to turn it on

`tuning.sessionSearch` — a Chain-B boolean in `ScopedReviewFlushOptions`-style
fork-owned tuning; default on. Setting it `false` removes the tool and flips
`hasSessionSearch` to false, so prompt and mount cannot diverge.

## 6. What capability it adds

Before: the model could not recall anything said in an earlier session.
After: `session_search("how did we handle migrations")` returns matching turns
from this scope's saved sessions.

Measurement face: `searchSessions(db, query)` —
`tests/scoped/session-search.test.ts` (11 cases) and case 12 of §7 pin the
hyphenated-bareword normalization shared with `memory_search`.

## 7. How the code implements it

```
entry.mount
  → if (sessionSearchEnabled) {
      mountScopedSessionSearch(observedPi, dbManager)      entry.ts:444
      attachScopedSessionIndex(pi, dbManager, ready, ...)  entry.ts:445
    }
  → cross-session: startScopedHistoryBackfill(...)         entry.ts:320
       → history.list() → history.load(id) → indexCurrentSession(...)
       → cursor writeback (merged, transactional)          session-search.ts:290
```

Upstream files touched: **none**. The wrapper exists because of the import-time
constant (`SESSION-SEARCH-DESIGN.md` §1); it reuses upstream search functions
unchanged.

## 8. If not supported: why

Not applicable — supported. The constraint is that cross-session content only
exists when the host injects `ctx.history`; without it the tool still answers
for the live session, which is the documented degradation.
