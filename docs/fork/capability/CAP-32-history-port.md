# CAP-32 — History port (host-owned session source)

| Field | Value |
|---|---|
| **Verdict** | — (wired) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable (this is the session-source contract) |
| **Upstream surface** | upstream reads `SessionManager` / disk JSONL |
| **Fork state today** | `src/scoped/history-types.ts`; `ctx.history` |
| **Enablement** | `ctx.history` optional; absent ⇒ live-session-only |
| **Design record** | `docs/fork/SESSION-BACKFILL-DESIGN.md` |

## 1. What it does

Lets the provider read the sessions the **host** saved for this scope, without
touching the host's storage internals: `list()` returns
`{ sessionId, updatedAt }` summaries, `load(id)` returns the raw entry array.

## 2. Is it applicable to a multi-tenant fork?

**Applicable — it is the substitute for the sessions directory.** Upstream walks a
disk directory it owns; a tenant owns no such directory. The port is read-only
and welded to one scope's closure by the host, so the provider has no cross-tenant
call path. The shape is provider-neutral: "list saved sessions, load one" any
provider can implement.

## 3. Fork state today

- `history-types.ts` mirrors the host's `MemoryHistoryPort` /
  `MemorySessionSummary` structurally (no SDK import; fields kept in sync:
  `sessionId`, `updatedAt`).
- Consumed by `startScopedHistoryBackfill` and `handle.reindexSessions()`.
- Optional everywhere: a host without it still gets live-session indexing.

## 4. What is missing

`none` for the capability. Note the deliberate field minimalism: no size/mtime/
path — those are filesystem mechanism (CAP-29).

## 5. How to turn it on

Inject `ctx.history` at `open()`. Its presence is what enables cross-session
`session_search` and `reindexHistory()`.

## 6. What capability it adds

Before: `session_search` could see only the live session.
After: it searches all of this scope's saved sessions.

Measurement face: `searchSessions` results spanning sessions saved before the
current one.

## 7. How the code implements it

```
history.list() → MemorySessionSummary[] (newest first, authoritative set)
history.load(id) → FileEntry[] | undefined   (undefined = not yet indexable)
  → shim → indexCurrentSession(dbManager, snapshot)
```

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported when injected; absent it degrades to live-session-only,
which is documented rather than silent.
