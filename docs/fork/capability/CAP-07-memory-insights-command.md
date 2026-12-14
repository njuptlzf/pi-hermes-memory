# CAP-07 — `/memory-insights`

| Field | Value |
|---|---|
| **Verdict** | TASKS #10 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | not-applicable |
| **Upstream surface** | `src/handlers/insights.ts:71` (`registerInsightsCommand`) |
| **Fork state today** | `none` — no `registerCommand` under `src/scoped/` |
| **Enablement** | n/a |
| **Design record** | this file; TASKS backlog #10 |

## 1. What it does

Prints an inventory of everything stored in memory: memory entries, user profile
entries, and the active project's entries, formatted as a TUI panel.

## 2. Is it applicable to a multi-tenant fork?

**No — not applicable.** Two independent reasons, either sufficient:

- **Inert transport.** It is a `registerCommand` handler. Under rpc mode
  (`selfInjects:false`, host owns the UI) `registerCommand` is a no-op, so
  registering it produces dead surface. This is the forced class in
  `AGENTS.md`'s list.
- **No capability behind it.** The host can already read the same data: memory
  files live under `layout.memoryDir`, and `memory_search` answers the same
  questions. There is no information the command exposes that a host-side view
  or the mounted search tool cannot.

## 3. Fork state today

`grep -rn "memory-insights" src/scoped/` → no hits. Nothing is mounted.

## 4. What is missing

Nothing that should be added. The *data* is available; only the TUI presentation
is absent, and presentation belongs to the host.

## 5. How to turn it on

Not applicable. If a host wants an inventory view, it reads the tenant's files or
calls `memory_search`; no fork change is required.

## 6. What capability it adds

If wired: none observable from the host — it would print to a UI the host does
not own.

## 7. How the code implements it

Not implemented. Upstream implementation is a pure read of `store.get*Entries()`
plus `ctx.ui.notify` (`insights.ts:149`), i.e. presentation over data the fork
already exposes.

## 8. If not supported: why

**Rejected because**: (a) the command form has no consumer — dispatch works, but its `ctx.ui.notify` output needs a host that renders it, and the capability itself is the gap (TASKS #10 is 可接 as a handle method / tool action, not as the command);
(b) the underlying data is already reachable by the host. Neither is a
preference — (a) is a forced constraint, (b) is the no-real-consumer gate.
