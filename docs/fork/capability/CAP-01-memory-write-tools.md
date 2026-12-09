# CAP-01 — Memory write tools (`memory_add` / `memory_replace` / `memory_remove`)

| Field | Value |
|---|---|
| **Verdict** | — (wired) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | `src/tools/memory-tool.ts:281` (`registerMemoryTool`); names at `src/constants.ts:199` |
| **Fork state today** | mounted at `src/scoped/entry.ts:429` |
| **Enablement** | always on (no switch; upstream has none either) |
| **Design record** | this file |

## 1. What it does

Lets the model persist durable facts across sessions: add one entry, replace an
entry by substring match, remove an entry by substring match. Each entry is
attributed to a target (`memory` = agent's notes, `user` = user profile,
`failure` = recorded failure). Memory survives the session and is recalled later
through the injected prompt and `memory_search`.

## 2. Is it applicable to a multi-tenant fork?

**Yes — applicable, and already wired.** No forced constraint applies: the tool
is a pure function over an injected store, with no `process.env`, no
`os.homedir()`, no subprocess. The only upstream coupling is the project axis
(`target: "project"`), which the fork neutralises by passing `() => null` as the
project-store resolver rather than editing the tool.

## 3. Fork state today

- Registration: `src/scoped/entry.ts:429` — `registerMemoryTool(observedPi, store, () => null, dbManager)`.
- The second argument is the project-store ref; `() => null` makes `target:"project"`
  inert instead of leaking a shared dimension (backlog #7, rejected).
- `dbManager` is passed so writes are mirrored into this tenant's FTS5 index
  (otherwise the tool works but `memory_search` never sees new entries).
- Tool-call metrics are observed through the `instrumentToolRegistration` proxy
  at `entry.ts:428`, so upstream tool files stay untouched.

## 4. What is missing

`none`. The write path, the secret scan on persist, and the mirror sync are all
live.

## 5. How to turn it on

Always on when `mount(pi)` is called. There is no configuration switch — upstream
has none, and a tenant that could not write memory would have no capability at
all. Per-tenant isolation comes from `storageRoot` / `layout.memoryDir`, not from
a flag.

## 6. What capability it adds

Before: the model could not persist anything; every session started blank.
After: a fact stated once is written to the tenant's Markdown store and mirrored
into FTS5, so it appears in `promptSection()` on the next open and is findable by
`memory_search`.

Measurement face: `store.getMemoryEntries()` / `getUserEntries()` after a tool
call (`tests/scoped/*` assert this), and `memory_search` results.

## 7. How the code implements it

```
entry.mount(pi)
  → instrumentToolRegistration(pi, telemetry)        entry.ts:428
  → registerMemoryTool(observedPi, store, () => null, dbManager)   entry.ts:429
      → pi.registerTool({ name: "memory_add" | ... })              memory-tool.ts:447-495
      → execute → store.add/replace/remove → scanContent → mirror write
```

Upstream files touched: **none**. Fork-owned file: `src/scoped/entry.ts` (already
registered in `divergences.json`).

## 8. If not supported: why

Not applicable — it is supported.
