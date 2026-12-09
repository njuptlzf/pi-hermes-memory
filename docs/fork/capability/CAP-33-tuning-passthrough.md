# CAP-33 — Tuning passthrough (`ScopedMemoryTuning` + `ctx.tuning`)

| Field | Value |
|---|---|
| **Verdict** | TASKS #21/#22 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | `MemoryConfig` thresholds (`nudgeInterval`, `nudgeToolCalls`, `reviewRecentMessages`, `reviewEnabled`) |
| **Fork state today** | `entry.ts` `ScopedMemoryTuning`; `provider.ts` `ctx.tuning`; `tenant-core.ts:95-112` fold |
| **Enablement** | `ctx.tuning` (Chain B) + `ctx.policy` (precedence) |
| **Design record** | `docs/fork/P4-TUNING-DESIGN.md` |

## 1. What it does

Lets a host tune review cadence, review budget, and a few additive switches per
tenant, without a config file and without leaking provider internals into the
host contract.

## 2. Is it applicable to a multi-tenant fork?

**Applicable, with the two-gate test applied per field.** Fields that survive a
provider swap as behaviour (`reviewEnabled`, `nudgeInterval`, `nudgeToolCalls`,
`reviewRecentMessages`, retention days) ride `MemoryConfig` through
`options.config` / `ctx.tuning`. Mechanism-only knobs (`nudgeMode` — a review
bookkeeping detail, `minUserTurnsBeforeReview`) are fork-owned additive options
passed explicitly at `mount()`, never in the host contract.

## 3. Fork state today

- `foldConfig` (`tenant-core.ts:95-112`): `...defaultMemoryConfig()`,
  `...options.config`, then tuning overrides (`nudgeInterval`, `nudgeToolCalls`,
  `reviewRecentMessages`, `reviewEnabled`, `standingInstructions`), then
  `retentionDays` from `ctx.policy` (precedence: policy > tuning), then
  `memoryDir` pinned to `layout.memoryDir`.
- Chain B knobs (`nudgeMode`, `minUserTurnsBeforeReview`) are passed at
  `entry.ts:498-499` — a field bypassing the config object must be passed
  explicitly at `mount()`.

## 4. What is missing

`none`. Adding a knob requires the counterfactual gate first (see
`WIRING-CONTRACT.md`).

## 5. How to turn it on

Pass `ctx.tuning` (and/or `ctx.policy.dataRetentionDays`). Absent = upstream
defaults.

## 6. What capability it adds

Before: scoped review/flush used fixed defaults; `reviewEnabled` etc. were dead
keys.
After: a host can tune each tenant, and every knob it sets is actually read.

Measurement face: `tests/scoped/tuning.test.ts` — including case 10, which fails
if the entry forgets to pass the additive knobs.

## 7. How the code implements it

```
open(ctx) → foldConfig(options, layout)
  → config = { ...defaults, ...options.config, ...tuning overrides, memoryDir: layout.memoryDir }
  → mount passes config (Chain A) + nudgeMode/minUserTurnsBeforeReview (Chain B)
```

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported. Some candidate knobs stay out deliberately: e.g.
`flushOnCompact` has no event to ride (host never emits
`session_before_compact`), and `sessionSearch` is an engine mechanism, not a host
policy.
