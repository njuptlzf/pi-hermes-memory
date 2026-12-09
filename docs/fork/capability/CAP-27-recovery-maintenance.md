# CAP-27 — Recovery maintenance (sidecar convergence)

| Field | Value |
|---|---|
| **Verdict** | TASKS #4 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable-with-constraint (layered facade, no `projectsRoot` walk) |
| **Upstream surface** | `src/handlers/recovery-maintenance.ts:52-66` (`runRecoveryMaintenance`) |
| **Fork state today** | `src/scoped/layered-store.ts:58`; `tenant-core.ts:221` |
| **Enablement** | runs inside `ready` |
| **Design record** | `docs/fork/P6-SESSION-MAINTENANCE-DESIGN.md` |

## 1. What it does

Cleans up recovery sidecar files left by interrupted atomic writes, so a crashed
write does not leave debris that confuses later reads.

## 2. Is it applicable to a multi-tenant fork?

**Yes, with a forced substitution.** Upstream's wrapper `runRecoveryMaintenance`
calls `listMemoryStoreDirs`, which walks `projectsRoot` and constructs a store per
directory — a project axis plus disk-root discovery the tenant model replaces. The
fork calls the existing store instance's `maintainRecoveryFiles()` instead, over a
layered facade (scope store + profile store).

## 3. Fork state today

- `layered-store.ts:58-59` — `maintainRecoveryFiles()` fans out to
  `scopeStore.maintainRecoveryFiles()` and `profileStore.maintainRecoveryFiles()`.
- Called from the `ready` chain (`tenant-core.ts:221`).
- Verified by `tests/scoped/session-maintenance.test.ts` cases 1-3 (stale retired
  sidecar pruned; profile sidecar pruned too).

## 4. What is missing

`none`.

## 5. How to turn it on

Always runs during `ready`. No knob — cleanup is not optional.

## 6. What capability it adds

Before: a crash mid-write could leave a sidecar that later reads had to tolerate.
After: the sidecar is converged on open.

Measurement face: filesystem after open — maintenance test cases 1-3.

## 7. How the code implements it

```
ready → tenantCore → layeredStore.maintainRecoveryFiles()
  → scopeStore.maintainRecoveryFiles() + profileStore.maintainRecoveryFiles()
```

Upstream files touched: **none**. The upstream wrapper is avoided for the forced
reason above.

## 8. If not supported: why

Not applicable — supported.
