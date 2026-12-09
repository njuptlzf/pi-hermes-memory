# CAP-42 — Observability metrics

| Field | Value |
|---|---|
| **Verdict** | — (wired) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | none (upstream has no per-tenant metric sink) |
| **Fork state today** | `src/scoped/observability.ts`; tool proxy at `entry.ts:428` |
| **Enablement** | `ctx.traceId` + `ctx.onMetric`; `handle.metrics()` |
| **Design record** | `docs/fork/P2-OBSERVABILITY-DESIGN.md` |

## 1. What it does

Reports per-tenant operational signals — operation success rate, P95 duration,
cost, tool-failure counts — correlated by the host's trace id, so one tenant's
problems are observable without exposing its content.

## 2. Is it applicable to a multi-tenant fork?

**Applicable.** The sink is injected and best-effort: a metric that throws must
never change a tool result or break a memory operation (AGENTS.md invariant). Tool
metrics are installed with a Proxy at the entry boundary so upstream tool files
stay untouched.

## 3. Fork state today

- `createScopedTelemetry({ traceId, onMetric })` (`observability.ts:160`).
- `instrumentToolRegistration(pi, telemetry)` (`entry.ts:428`) — Proxy observes
  `execute()` outcomes.
- Bounded window; `snapshot()` (`:86`) exposes success/P95/cost/tool-failures.
- `handle.metrics()` and the provider session `metrics()`.

## 4. What is missing

`none`.

## 5. How to turn it on

Pass `ctx.onMetric` (and optionally `ctx.traceId`). Without them telemetry still
accumulates in-process; `metrics()` works either way.

## 6. What capability it adds

Before: no per-tenant visibility; a slow or failing tenant was invisible.
After: bounded aggregates per tenant, correlated to the host's trace.

Measurement face: `handle.metrics()`; `onMetric` events.

## 7. How the code implements it

```
open(ctx) → createScopedTelemetry({ traceId, onMetric })
mount → instrumentToolRegistration(pi, telemetry) → Proxy wraps execute()
        → telemetry.record({ operation, durationMs, ok, ... })
```

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported.
