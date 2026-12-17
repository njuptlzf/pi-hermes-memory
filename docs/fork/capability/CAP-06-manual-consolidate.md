# CAP-06 — `/memory-consolidate` (manual consolidation)

| Field | Value |
|---|---|
| **Verdict** | TASKS #12 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable-with-constraint (TUI command is inert; exposed as `handle.compact()`) |
| **Upstream surface** | `src/handlers/auto-consolidate.ts:626` (`registerConsolidateCommand`), core at `:626+` |
| **Fork state today** | `src/scoped/compaction.ts`; `handle.compact()`; provider maps to `MaintenanceResult` |
| **Enablement** | `ctx.complete` (needs the injected LLM callback) |
| **Design record** | `docs/fork/MEMORY-COMPACT-DESIGN.md` |

## 1. What it does

Runs one bounded consolidation pass over this scope's memory and failure stores,
shrinking them back inside their capacity goal. It exists because an overflow
error tells the writer "consolidate manually" — without a call surface that
instruction is unfulfillable.

## 2. Is it applicable to a multi-tenant fork?

**Yes, with a forced substitution.** The upstream entry point is a TUI
`registerCommand`, whose output goes through `ctx.ui.*` and reaches only a host
that renders it — wiring the command would add a surface no consumer reads
surface. The fork exposes the same operation as a handle method instead
(`handle.compact()`), and the provider maps it to the host's `MaintenanceResult`
shape. The capability is identical; only the transport differs.

## 3. Fork state today

- `src/scoped/compaction.ts` — `runScopedCompaction({ store, complete, gate, ... })`:
  memory + failure only, within-goal no-op, `skipped`/`deferred` semantics.
- `handle.compact()` in `entry.ts`.
- `capabilities.memoryCompaction` declared (`provider.ts:151`), mapped to the
  host's `MaintenanceResult` (`provider.ts:216+`).
- Upstream `registerConsolidateCommand` is **not** registered.

## 4. What is missing

`none` on the fork side. The host-side call surface (`runMemoryMaintenance`)
landed in agent-chat PR #30.

## 5. How to turn it on

Requires `ctx.complete`. Without it, `compact()` reports `skipped` — the tenant
did not receive an LLM transport, so no consolidation can run. Callable directly
via the handle, or through the host port when `capabilities.memoryCompaction` is
read by the host.

## 6. What capability it adds

Before: a tenant at capacity had no way to shrink except waiting for an
automatic pass inside the overflow grace window.
After: one explicit call brings both stores back inside their goal, or says
honestly that it was skipped/deferred.

Measurement face: `tests/scoped/compaction.test.ts` (10 cases; case 5 pins the
overflow-grace loop under `memoryMode: legacy-inject`).

## 7. How the code implements it

```
handle.compact()
  → await ready                       (capacity must not read an unloaded tenant)
  → runScopedCompaction({ store, complete, gate, ... })     compaction.ts
       → capacityUsage(target) ≤ capacityGoal(target) ? no-op : consolidateViaCompletion
  → provider.compact() → MaintenanceResult { affected, errors, skipped?, deferred? }
```

Asynchronous-barrier note: `compact()` awaits `ready` first (`entry.ts:504+`);
before the disk load a tenant measures as empty-and-healthy, which would make the
within-goal gate a silent no-op (recorded as R3 in the design).

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported. The TUI command itself stays unwired by design
(no consumer for its output).
