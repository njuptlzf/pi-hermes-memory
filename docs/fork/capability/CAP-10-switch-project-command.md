# CAP-10 — `/memory-switch-project`

| Field | Value |
|---|---|
| **Verdict** | TASKS #14 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | not-applicable |
| **Upstream surface** | `src/handlers/switch-project.ts:16` (`registerSwitchProjectCommand`) |
| **Fork state today** | `none` |
| **Enablement** | n/a |
| **Design record** | this file; TASKS backlog #7 / #14 |

## 1. What it does

Switches the "active project" for project-scoped memory, so subsequent reads and
writes target that project's memory bucket.

## 2. Is it applicable to a multi-tenant fork?

**No — not-applicable, by design.** This depends on the project memory axis
(backlog #7), which the fork deliberately removed: in the tenant model the
**scope root is the boundary**, and a project axis would reintroduce a shared
dimension the host intentionally deleted. There is nothing to switch between:
`projectStoreRef` is `() => null` at `entry.ts:429`, and `layout.projectsRoot`
exists only for upstream-compatible layout, not for tenant-visible buckets.

## 3. Fork state today

- The memory tool is mounted with `() => null` as the project resolver, so
  `target:"project"` is inert rather than dangerous.
- No switch command is registered.

## 4. What is missing

Nothing that should be added. Adding it would require reintroducing the project
axis, which is a rejected capability (#7), not a missing prerequisite.

## 5. How to turn it on

Not applicable without reversing #7.

## 6. What capability it adds

If wired: the ability to split one tenant's memory by project — the exact shared
dimension the host removed. Not desirable.

## 7. How the code implements it

Not implemented. Upstream handler mutates a project-name ref consulted by every
store operation; the fork's ref is constant `null`.

## 8. If not supported: why

**Rejected because** the tenant root replaces the project axis. A project
switch inside a tenant would either be a no-op or create cross-scope leakage —
both worse than absence.
