# CAP-44 — Startup migration / repair (rejected)

| Field | Value |
|---|---|
| **Verdict** | TASKS #20 (不做) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | not-applicable |
| **Upstream surface** | `src/project-memory-migration.ts`, `src/memory-initialization.ts`, extension-root migration |
| **Fork state today** | `none`; per-open mirror reconciliation is the repair path |
| **Enablement** | n/a |
| **Design record** | this file; TASKS backlog #20 |

## 1. What it does

Upstream migrates legacy on-disk layouts (old extension root, old per-project
memory dirs, legacy skill dirs) and can repair the SQLite mirror.

## 2. Is it applicable to a multi-tenant fork?

**No — not-applicable.** Migration presupposes a *previous on-disk layout under a
root the extension controlled*. Tenant roots are host-computed and fresh: there is
no legacy `AGENT_ROOT`-derived tree to migrate from, and no process-level startup
the provider runs (the host opens a handle).

The repair half is CAP-12, rejected separately by the provider-swap gate.

## 3. Fork state today

- No migration command or startup migration is mounted.
- `reconcileMarkdownMemoryScope` runs per open as the only repair, non-forced.

## 4. What is missing

Nothing to add: there is no source layout.

## 5. How to turn it on

Not applicable.

## 6. What capability it adds

If wired: none — it would scan for directories that do not exist.

## 7. How the code implements it

Not implemented.

## 8. If not supported: why

**Rejected because** tenant roots are host-computed, so the upstream legacy
sources do not exist. This is a forced exclusion (no input), not an oversight.
