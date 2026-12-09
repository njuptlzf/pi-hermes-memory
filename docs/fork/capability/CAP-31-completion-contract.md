# CAP-31 — Completion injection contract (host LLM callback)

| Field | Value |
|---|---|
| **Verdict** | — (wired) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable (this is the enabling contract) |
| **Upstream surface** | upstream uses `pi.exec` (`src/handlers/pi-child-process.ts`) |
| **Fork state today** | `src/scoped/completion-types.ts`; `ctx.complete` |
| **Enablement** | `ctx.complete` optional; absent ⇒ background work skipped |
| **Design record** | `docs/fork/P4-TUNING-DESIGN.md`, `WIRING-CONTRACT.md` |

## 1. What it does

Gives the provider a way to make an LLM call without spawning a process: the host
passes a `complete(systemPrompt, userPrompt) → text` callback, owns the model,
timeout and budget. Four capabilities depend on it — consolidation, review,
flush, correction.

## 2. Is it applicable to a multi-tenant fork?

**Applicable — in fact required.** This is the substitution that makes the whole
background family wireable: upstream's two transports both fail in-process
(`pi.exec` forbidden; the direct path needs `model`/`modelRegistry` the host never
passes). The contract is provider-neutral: "run one bounded completion" is
meaningful for any provider.

## 3. Fork state today

- Structural mirror: `completion-types.ts` (`MemoryCompletion`), no host SDK
  import — structural typing keeps the provider host-neutral.
- Defensive guard: `completion-guard.ts` adds a 15s timeout, one transient retry,
  per-tenant serialisation (250ms min interval). Host limits still win.
- Consumers: `consolidation.ts`, `review-flush.ts`, `correction.ts` — all through
  `runMemoryOps`.

## 4. What is missing

`none`. Optional by design: without it the tenant mounts read/write/search but no
background LLM work.

## 5. How to turn it on

Pass `ctx.complete` at `open()`. No knob; presence is the switch.

## 6. What capability it adds

Before: consolidation/review/flush/correction were unwireable — no legal LLM
transport.
After: all four run whenever the host injects the callback.

Measurement face: whether `complete` is invoked, and the resulting store contents.

## 7. How the code implements it

```
host → ctx.complete → openScopedHermesMemory({ complete })
  → guardCompletion(complete, limits) → runMemoryOps({ complete })
  → prompt built by upstream pure builders → complete(system, user) → apply ops
```

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported and foundational.
