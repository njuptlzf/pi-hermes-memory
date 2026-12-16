# CAP-12 — `/memory-sync-markdown` (mirror repair)

| Field | Value |
|---|---|
| **Verdict** | TASKS #16 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | not-applicable |
| **Upstream surface** | `src/handlers/sync-markdown-memories.ts:255` (`registerSyncMarkdownMemoriesCommand`) |
| **Fork state today** | `none` — the mirror is reconciled on every open instead |
| **Enablement** | n/a |
| **Design record** | this file; TASKS backlog #16 |

## 1. What it does

Repairs drift between the Markdown memory files and the SQLite FTS5 mirror, so
entries edited outside the extension become searchable again.

## 2. Is it applicable to a multi-tenant fork?

**No — not-applicable.** The original verdict ("every open reconciles, so there
is no gap") was **wrong** and was corrected on 2026-11-30: `loadFromDisk()` only
calls `setEntries` and never fires the mutation observer
(`memory-store.ts:180-190` vs `:899`), and `reconcileMarkdownMemoryScope` skips
on hash+row-count when `force` is absent — so an externally edited Markdown file
does not repair the mirror even after a reload.

The real reason is the **contract gate**, not the absence of a gap. Repair is a
mechanism specific to a SQLite FTS5 mirror: swap in another provider (e.g. Redis
vector memory) and "repair the mirror" has no meaning. It therefore fails the
provider-swap counterfactual and must not enter the host contract. There is also
no real consumer asking for it.

## 3. Fork state today

- No command registered.
- Per-open reconciliation: `reconcileMarkdownMemoryScope` runs during `ready`.
- `handle.reindexSessions()` exists for the *session* mirror, which is a
  different store; it does not repair memory Markdown.
- **The tool no longer points at this command (fixed 2026-12-16).**
  `src/tools/memory-tool.ts` used to name `/memory-sync-markdown` in three
  user-facing strings — replace `matched === 0`, remove `matched === 0`, and the
  degraded-FTS5 repair message (`syncReplaceToSqlite`, `syncRemoveFromSqlite`,
  `degradedRepairMessage`). A tenant registers no such command
  (`tests/scoped/commands.test.ts:56`), so the advice was unreachable.
  `registerMemoryTool()` now accepts an optional trailing
  `MemoryToolSyncHints`; `DEFAULT_SYNC_HINTS` keeps the upstream text verbatim
  for the Pi entry (`src/index.ts` unchanged in behavior), and
  `src/scoped/entry.ts` injects wording that says the Markdown file is the
  source of truth instead of naming a command. Pinned by 4 cases in
  `tests/tools/memory-tool.test.ts`; the upstream-file delta is registered in
  `docs/fork/divergences.json` (`src/tools/memory-tool.ts`, `risk: "edit"`).
- **The last occurrence is fixed too (2026-12-16):** the exhausted lock-retry
  error used to name the command from inside `MemoryStore`, where there was no
  injection point. Its actionable tail now lives in `DEFAULT_REPAIR_HINT`
  (`src/store/memory-store.ts:48`) and is overridable through `setRepairHint()`
  (`:104`); the error site is `:976` and `src/scoped/tenant-core.ts:127` injects
  tenant wording. The two invariant sentences before the tail stay hardcoded, so
  the default text is byte-identical to upstream and
  `tests/store/memory-store.test.ts:2435` still asserts it. Cross-checked by a
  second store case and by an end-to-end mounted-tenant case in
  `tests/scoped/phantom-hints.test.ts`; registered in `divergences.json`
  (`src/store/memory-store.ts`, `risk: "edit"`). TASKS #16 carries the status.

## 4. What is missing

A memory-mirror repair path. Deliberately absent — see §8.

## 5. How to turn it on

Not applicable. If a future provider exposes a provider-neutral "reindex memory"
promise, it must re-enter under policy language, not as this mechanism.

## 6. What capability it adds

If wired: externally edited Markdown would become searchable without reopening
with `force`. Real but mechanism-bound.

## 7. How the code implements it

Not implemented. Upstream walks Markdown, diffs against the mirror, re-inserts.

## 8. If not supported: why

**Rejected because** repair is SQLite-FTS-specific (fails the provider-swap
counterfactual) and no consumer requires it. The genuine gap does not override
the contract gate — a "real gap" answers feasibility, not semantic worth.
