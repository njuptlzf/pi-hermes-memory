# CAP-36 — Project memory axis (rejected)

| Field | Value |
|---|---|
| **Verdict** | TASKS #7 (不做) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | not-applicable |
| **Upstream surface** | `src/project.ts` (`resolveProjectName`, `detectProjectSkills`), `projectStoreRef`, `projects-memory/<project>` |
| **Fork state today** | `none`; project resolver is `() => null` at `entry.ts:429` |
| **Enablement** | n/a |
| **Design record** | this file; TASKS backlog #7 |

## 1. What it does

Upstream splits memory by the current working directory's project: each project
gets its own bucket under `projects-memory/<project>`, and `target:"project"`
reads/writes there.

## 2. Is it applicable to a multi-tenant fork?

**No — not-applicable by design.** The project axis is a **shared dimension**
keyed on `cwd`. In the tenant model the scope root *is* the isolation boundary; a
cwd-keyed axis would either (a) collapse all tenants' projects together if the
key were global, or (b) duplicate the scope boundary with a second, weaker key.
The host deliberately removed this dimension. `layout.projectsRoot` exists only to
keep upstream-compatible layout, not to expose per-project buckets.

## 3. Fork state today

- `registerMemoryTool(observedPi, store, () => null, dbManager)` — the project
  resolver is constant `null`, so `target:"project"` is inert rather than
  dangerous.
- `buildDirectReviewUserPrompt({ ..., currentProject: null })`.
- `sqliteProjectFor("project")` maps to `memory` with no project name.

## 4. What is missing

Nothing that should be added; adding it means reversing #7.

## 5. How to turn it on

Not applicable.

## 6. What capability it adds

If wired: per-project memory inside one tenant. Rejected because it reintroduces
the shared dimension the host removed and would create a second, weaker isolation
key.

## 7. How the code implements it

Not implemented. The `null` resolver keeps every upstream call site safe.

## 8. If not supported: why

**Rejected because** the project axis assumes a cwd-shared environment; the tenant
root replaces it. This is a forced exclusion, not a missing prerequisite.
