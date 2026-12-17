# CAP-41 — Data retention policy (`ctx.policy`)

| Field | Value |
|---|---|
| **Verdict** | TASKS #4 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable (policy-shaped) |
| **Upstream surface** | none (upstream has no governance policy) |
| **Fork state today** | `provider.ts:85` `ctx.policy`; folded `tenant-core.ts:97` |
| **Enablement** | `ctx.policy.dataRetentionDays` |
| **Design record** | `docs/fork/P6-SESSION-MAINTENANCE-DESIGN.md`, `WIRING-CONTRACT.md` |

## 1. What it does

Lets a host declare a governance requirement ("conversation content older than N
days must not be retrievable from the memory layer") and have the tenant honour
it, with a capability declaration the host can check before relying on it.

## 2. Is it applicable to a multi-tenant fork?

**Applicable — this is the model case for the contract gate.** The claim survives
a provider swap: "N-day-old content is no longer retrievable" is assertable for a
Redis-vector provider too, unlike `size`/`mtime`/mirror-repair. So it is a
**policy**, not a mechanism, and may enter the host contract.

## 3. Fork state today

- `ctx.policy?: { dataRetentionDays?: number }` (`provider.ts:85`), structurally
  mirrored from the host's `MemoryPolicy` (no SDK import).
- Folded at `tenant-core.ts:97` with **precedence policy > tuning**.
- `capabilities.dataRetention: true` (`provider.ts:143`, `:175`).
- Enforcement is CAP-28 (`pruneOldSessions` via `started_at`).

## 4. What is missing

`none` for the policy. A finer clock is CAP-29 (deferred).

## 5. How to turn it on

Pass `ctx.policy.dataRetentionDays`. Absent = upstream defaults (no retention).

## 6. What capability it adds

Before: a host could not impose a retention requirement, and had no way to know
whether the provider honoured one.
After: the host declares, the provider declares capability, and the promise is
verifiable on the retrieval face.

Measurement face: `capabilities.dataRetention` + `searchSessions` after the window.

## 7. How the code implements it

```
ctx.policy → foldConfig (outranks tuning) → config.sessionRetentionDays
  → runScopedSessionRetention → pruneOldSessions
```

Layering rule: the host verifies declaration→ctx crossing; the provider verifies
behaviour. The host never reads provider internals.

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported. This is also the template for how future governance
fields should enter: policy language + capability boolean + conformance assertion.
