# CAP-11 — `/learn-memory-tool`

| Field | Value |
|---|---|
| **Verdict** | TASKS #15 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | `src/handlers/learn-memory.ts:25` (`registerLearnMemoryCommand`) |
| **Fork state today** | `diverged` — optional `lineOverrides` parameter (empty default = upstream text) |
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

Registered in `entry.ts` §9 (`registerLearnMemoryCommand(pi, SCOPED_LEARN_OVERRIDES)`,
`src/scoped/entry.ts:585`). TASKS #15 = 已实现.

The registration takes an optional second argument because the guide's text is
upstream's *machine-wide* tutorial: it advertises `/memory-consolidate`,
`/memory-switch-project`, `/memory-index-sessions` and `/memory-sync-markdown`
(none registered here), a `~/.pi/agent/memory/` path the host never uses, a
`projects-memory/<project>/` axis this entry does not have, and a
`memoryMode="legacy-inject"` switch it does not have. Following any of them led
to "unknown command" or a missing file.

## 4. What is missing

Nothing functional. The wording fix landed 2026-12-16: upstream strings are
still the default (`src/index.ts` calls the registration with one argument), and
`SCOPED_LEARN_OVERRIDES` (`src/scoped/entry.ts:141`) supplies the tenant
replacements. If upstream rewords one of the matched lines, the override goes
dead — `tests/scoped/phantom-hints.test.ts` asserts every `match` still exists
in the default guide, so the failure surfaces instead of the phantom returning.

## 5. How to turn it on

Nothing to enable.

## 6. What capability it adds

None — it teaches, it does not enable.

## 7. How the code implements it

`ctx.ui.select` picks a section; the handler pushes literal strings into a
`lines[]` array. Upstream then calls `ctx.ui.notify(lines.join("\n"), "info")`.
The fork inserts one call before that: `applyLineOverrides(lines, lineOverrides)`
(`src/handlers/learn-memory.ts:215`) walks the lines, and for each line applies
the first override whose `match` substring occurs in it — `replacement: null`
drops the line, any other string replaces the whole line. A replacement is never
re-scanned, so a two-entry table cannot cascade.

Per-line replacement is enough because every false statement in the guide lives
on its own line, including the two rows dropped from the "Searchable on Demand"
ASCII box (the box stays closed; the tenant test pins the resulting row count).
Wiring: `src/scoped/entry.ts:141` defines the table, `:585` passes it.
Registration: `divergences.json` (`src/handlers/learn-memory.ts`, `risk: edit`).

## 8. If not supported: why

n/a — the command is supported (see §2). Status is kept in TASKS #15.

