# CAP-02 — `memory_search`

| Field | Value |
|---|---|
| **Verdict** | — (wired) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | `src/tools/memory-search-tool.ts:27` (`registerMemorySearchTool`) |
| **Fork state today** | mounted at `src/scoped/entry.ts:430` |
| **Enablement** | always on |
| **Design record** | this file; retrieval policy in `docs/fork/P4-TUNING-DESIGN.md` |

## 1. What it does

Searches the extended memory store (unlimited capacity, FTS5-backed) for entries
relevant to a query, optionally filtered by project or category. It is the
"recall beyond the injected prompt" channel: the system prompt carries a compact
policy section, and this tool reaches the full store on demand.

## 2. Is it applicable to a multi-tenant fork?

**Yes.** The tool is store-plus-database; both are injected. No environment or
process access. The only shared-dimension risk is the `project` filter, which
returns only entries already attributed to a project inside this tenant — it
cannot reach another tenant's data because the database handle is per-tenant.

## 3. Fork state today

- `src/scoped/entry.ts:430` — `registerMemorySearchTool(observedPi, dbManager, { usageTrackingEnabled: config.usageHitTrackingEnabled })`.
- Mirrors per-scope: `cfa6254` introduced one SQLite FTS5 mirror per tenant under
  `layout.memoryDir`, seeded from Markdown on open.
- `capabilities.hasSearch` is declared `true` only when the tool is actually
  mounted (`entry.ts` promptSection branch), so the prompt never promises an
  absent tool.

## 4. What is missing

`none` for the FTS5 path. Vector/hybrid retrieval is a **non-goal** — the repo
has never had embedding/vector code, and `docs/ROADMAP.md`'s "Hybrid Memory"
means a compact-context + full-injection + on-demand-search policy, not
embeddings (`TASKS.md` "Retrieval wiring" section).

## 5. How to turn it on

Always mounted; opt-out is not offered because search is the recall channel the
prompt policy refers to. Usage-hit tracking follows
`config.usageHitTrackingEnabled` (upstream field, default `true`).

## 6. What capability it adds

Before: memory recall was limited to whatever fit in the prompt section.
After: the model can query the unlimited extended store, including failure
entries, scoped to this tenant.

Measurement face: tool result rows; `tests/scoped/search.test.ts` and
`session-search.test.ts` §7 pin the query normalization on both retrieval faces.

## 7. How the code implements it

```
entry.mount → registerMemorySearchTool(observedPi, dbManager, {...})   entry.ts:430
  → pi.registerTool({ name: "memory_search", execute → searchMemory(db, query, filters) })
```

The FTS5 mirror lives in `src/store/sqlite-memory-store.ts` + `schema.ts`
(`memory_fts`); the shared query normalizer is `normalizeFts5Query`
(`src/store/fts-query.ts`), which also serves `session_search` (upstream #307 fix).

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — it is supported. Vector retrieval is rejected as a non-goal,
not blocked by multi-tenancy.
