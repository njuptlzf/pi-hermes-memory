# CAP-22 — Extended memory store (`memories` table)

| Field | Value |
|---|---|
| **Verdict** | — (wired) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | `src/store/schema.ts:74` (`memories`), `:92` (`memory_fts`) |
| **Fork state today** | same DB manager per tenant; mirror under `layout.memoryDir` |
| **Enablement** | always on |
| **Design record** | this file |

## 1. What it does

Stores memory entries without the prompt-character cap: the prompt carries a
compact policy section, and a searchable store holds everything else. This is
what makes "unlimited memory" true without unbounded prompt cost.

## 2. Is it applicable to a multi-tenant fork?

**Yes.** The table lives in the tenant's own SQLite file
(`layout.memoryDir/...`), created by the injected `DatabaseManager`. An entry has
`target` (memory/user/failure) and optional `project`; the latter is inert in the
fork (no project axis), not a leak.

## 3. Fork state today

- `memories` + `memory_fts` created by the schema (`schema.ts:74-120`), per tenant
  DB file.
- Writes flow from `memory_add/replace/remove` and from review/flush/
  consolidation through the store.
- `memory_search` reads it.

## 4. What is missing

`none`.

## 5. How to turn it on

No switch; the store is always present for a tenant.

## 6. What capability it adds

Before: memory was capped at the prompt budget.
After: unbounded entries, retrievable on demand.

Measurement face: `memory_search` rows; `tests/scoped/*` assert roundtrip.

## 7. How the code implements it

`MemoryStore` + `DatabaseManager` per tenant (pooled via `tenant-core.ts`); schema
at `schema.ts:74`; FTS triggers keep `memory_fts` in sync.

## 8. If not supported: why

Not applicable — supported.
