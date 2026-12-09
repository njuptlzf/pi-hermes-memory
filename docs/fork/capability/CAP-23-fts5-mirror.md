# CAP-23 — FTS5 search mirror + query normalization

| Field | Value |
|---|---|
| **Verdict** | — (wired) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | `src/store/sqlite-memory-store.ts`, `src/store/schema.ts`, `src/store/fts-query.ts` |
| **Fork state today** | one mirror per scope under `layout.memoryDir` |
| **Enablement** | always on |
| **Design record** | this file; `TASKS.md` "Retrieval wiring" |

## 1. What it does

Makes memory and session content full-text searchable with SQLite FTS5, and
normalizes user queries so punctuation-heavy or hyphenated input does not produce
SQL errors or empty result sets.

## 2. Is it applicable to a multi-tenant fork?

**Yes.** The mirror is a per-tenant SQLite file; there is no shared index. No
environment or process access. The query normalizer is a pure function shared by
both retrieval faces.

## 3. Fork state today

- Mirror seeded from Markdown on open, kept in sync by writes (tools pass
  `dbManager`).
- `normalizeFts5Query` (`fts-query.ts`) serves `memory_search`
  (`sqlite-memory-store.ts:853`) and `session_search` (`session-search.ts:160`),
  so the upstream #307 hyphenated-bareword fix benefits both.
- Regression coverage: `tests/scoped/search.test.ts` +
  `session-search.test.ts` §7 case 12 (PR #67).

## 4. What is missing

`none`. Vector/hybrid is a non-goal (see CAP-02).

## 5. How to turn it on

No switch. Disabling `session_search` removes only the session face; the memory
mirror stays.

## 6. What capability it adds

Before: memory could only be injected, not queried; a query like
`alpha OR policy-only` crashed upstream FTS parsing.
After: both faces answer safely, including hyphenated barewords.

Measurement face: `memory_search` / `session_search` results.

## 7. How the code implements it

`memory_fts` / `message_fts` tables + triggers (`schema.ts:92-120`); query
normalization before `MATCH`; seeding and mirroring through `DatabaseManager`.

## 8. If not supported: why

Not applicable — supported.
