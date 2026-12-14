# CAP-07 — `/memory-insights`

| Field | Value |
|---|---|
| **Verdict** | TASKS #10 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | `src/handlers/insights.ts:71` (`registerInsightsCommand`) |
| **Fork state today** | `none` — no `registerCommand` under `src/scoped/` |
| **Enablement** | n/a |
| **Design record** | this file; TASKS backlog #10 |

## 1. What it does

Prints an inventory of everything stored in memory: memory entries, user profile
entries, and the active project's entries, formatted as a TUI panel.

## 2. Is it applicable to a multi-tenant fork?

**Yes — wired.** The handler needs `store`, `dbManager` and the project refs
(pinned to `() => null`, so its project branch stays inert); its output goes
through `ctx.ui.notify`, which every deployed host bridges. The earlier
`not-applicable` verdict rested on "a command's output needs a TUI" — false:
dispatch is mode-independent and a web host renders `notify` (corrected
2026-12-15).

## 3. Fork state today

Registered in `src/scoped/entry.ts` §9 (`registerInsightsCommand`). TASKS #10 = 已实现.

## 4. What is missing

Nothing on the **command** face. The **model-facing** enumeration gap stays:
`memory_search` caps at 20 rows (`memory-search-tool.ts`) and the usage
signals have no read exit. That is a separate surface — do not treat it as
this row's remainder.

## 5. How to turn it on

Nothing to enable — the command is registered on every mount.

## 6. What capability it adds

If wired: none observable from the host — it would print to a UI the host does
not own.

## 7. How the code implements it

Not implemented. Upstream implementation is a pure read of `store.get*Entries()`
plus `ctx.ui.notify` (`insights.ts:149`), i.e. presentation over data the fork
already exposes.

## 8. If not supported: why

n/a — the command is supported (see §2). Status is kept in TASKS #10.
