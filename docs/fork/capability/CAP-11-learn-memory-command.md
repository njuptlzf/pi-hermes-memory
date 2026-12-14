# CAP-11 — `/learn-memory-tool`

| Field | Value |
|---|---|
| **Verdict** | TASKS #15 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | `src/handlers/learn-memory.ts:7` (`registerLearnMemoryCommand`) |
| **Fork state today** | `none` |
| **Enablement** | n/a |
| **Design record** | this file; TASKS backlog #15 |

## 1. What it does

Shows an interactive tutorial explaining how to use the memory tools.

## 2. Is it applicable to a multi-tenant fork?

**Yes — wired.** Static guidance text shown through `ctx.ui.select`; no store,
no env, no model. The earlier "content belongs to the host's docs" was a
preference; upstream ships the guide and the fork may not drop a path that
runs (corrected 2026-12-15).

## 3. Fork state today

Registered in `entry.ts` §9 (`registerLearnMemoryCommand`). TASKS #15 = 已实现.

## 4. What is missing

Nothing.

## 5. How to turn it on

Nothing to enable.

## 6. What capability it adds

None — it teaches, it does not enable.

## 7. How the code implements it

Not implemented. Upstream is a static menu of strings.

## 8. If not supported: why

n/a — the command is supported (see §2). Status is kept in TASKS #15.
