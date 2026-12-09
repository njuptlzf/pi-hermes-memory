# CAP-38 — Tenant pool (shared core, per-session views)

| Field | Value |
|---|---|
| **Verdict** | TASKS #23 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable (fork lifecycle fix; no upstream counterpart) |
| **Upstream surface** | none — all touched files are fork-owned |
| **Fork state today** | `src/scoped/tenant-core.ts`; `entry.ts` view construction |
| **Enablement** | always on |
| **Design record** | `docs/fork/TENANT-POOL-DESIGN.md` |

## 1. What it does

Allows any number of concurrent sessions on the same tenant root to share one
store set and one mirror database, instead of the second open failing with
`SCOPED_ROOT_IN_USE`.

## 2. Is it applicable to a multi-tenant fork?

**Applicable — and it is fork-specific.** Upstream never faces this: a CLI has one
session per process. A host opens a provider handle per chat run, so two
concurrent runs on the same `(user, scope)` are normal. The pool is a lifecycle
fix, not a ported capability.

## 3. Fork state today

- `TenantCore` per scope root (stores, mirror DB, both gates, refcount) under view
  handles.
- `acquireTenantCore` / `releaseTenantView` / `eraseTenantCore`; erasure drains
  with a bounded `onIdle` gate.
- Merged cursor writeback (transactional read-diff-write) so two concurrent
  backfill passes cannot clobber each other.
- `tests/scoped/tenant-pool.test.ts` (13 cases).

## 4. What is missing

`none`.

## 5. How to turn it on

Always on. `openWithRoots` returns a view; the core is created on first acquire.

## 6. What capability it adds

Before: the host's per-run open died on the second concurrent session.
After: both sessions read/write one tenant through one gate pair.

Measurement face: second open succeeds; cross-view `memory_search` sees the other
session's write (test case 2).

## 7. How the code implements it

```
openWithRoots → acquireTenantCore(root) (refcount++)
  → view { mounted, currentSessionId }
dispose → releaseTenantView → rm when count hits 0
```

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported. There is no upstream version to compare against.
