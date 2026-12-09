# CAP-39 — Memory compaction port (`session.compact()`)

| Field | Value |
|---|---|
| **Verdict** | TASKS #12 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | none (upstream has a manual command only — CAP-06) |
| **Fork state today** | `provider.ts` `compact()` → `MaintenanceResult` |
| **Enablement** | `ctx.complete` |
| **Design record** | `docs/fork/MEMORY-COMPACT-DESIGN.md` |

## 1. What it does

Exposes "shrink this tenant's memory back inside its capacity goal" as a host
call, returning a bounded result rather than rich provider detail.

## 2. Is it applicable to a multi-tenant fork?

**Applicable.** This is the host-port face of CAP-06: the host vocabulary is
`MaintenanceResult { affected, errors, skipped?, deferred? }`, which is
provider-neutral. The rich per-target detail stays on the fork handle for direct
users.

## 3. Fork state today

- `provider.ts:150+` maps `handle.compact()` to `MaintenanceResult`.
- `capabilities.memoryCompaction: true` (`provider.ts:139`, `:153`).
- Naming note: the handle method is `compact()`, the capability is
  `memoryCompaction`, the host result type is `MaintenanceResult` — different
  layers by design, documented at the forward site.

## 4. What is missing

`none`.

## 5. How to turn it on

Requires `ctx.complete`; otherwise the call reports `skipped`.

## 6. What capability it adds

Before: a host had no way to trigger or observe compaction.
After: one call returns affected count and structured errors.

Measurement face: `MaintenanceResult` from the port.

## 7. How the code implements it

```
provider.compact() → handle.compact() → runScopedCompaction(...) → MaintenanceResult
```

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported.
