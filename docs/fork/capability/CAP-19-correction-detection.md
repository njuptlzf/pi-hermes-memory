# CAP-19 — Correction detection

| Field | Value |
|---|---|
| **Verdict** | TASKS #5 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable (needs injected `complete`) |
| **Upstream surface** | `setupCorrectionDetector` (two-pass pattern filter, immediate save) |
| **Fork state today** | `src/scoped/correction.ts:65` |
| **Enablement** | `config.correctionDetection` (default `true`) |
| **Design record** | this file; verdict in TASKS backlog #5 |

## 1. What it does

Notices when the user corrects the assistant ("no, that's wrong", "actually it's
X") and saves the correction to memory immediately, instead of waiting for the
next periodic review.

## 2. Is it applicable to a multi-tenant fork?

**Yes.** The detection is two upstream **pure** functions (`isCorrection` and
message collection); only the save needs an LLM, which arrives through the
injected `complete` via `runMemoryOps`. No subprocess, no env, no project axis,
no UI.

## 3. Fork state today

- `setupScopedCorrectionDetector(pi, { store, complete, config, gate })`
  (`entry.ts:501`).
- No-op when `config.correctionDetection === false` (`correction.ts:65`).
- Shares the `BackgroundGate` with review and flush — all three compete for one
  slot, so a correction and a review never apply operations concurrently.
- Failure-memory capture is included (a correction records why the prior answer
  was wrong).

## 4. What is missing

`none`.

## 5. How to turn it on

`config.correctionDetection` (Chain A, upstream field, default `true`).

## 6. What capability it adds

Before: a correction reached memory only at the next review (up to `nudgeInterval`
turns later), and might be summarised away.
After: the correction is captured at the moment it happens, attributed as a
correction/failure entry.

Measurement face: `store` entries after a corrective message —
`tests/scoped/correction.test.ts`.

## 7. How the code implements it

```
pi.on("message_end") → isCorrection(text)? (pure upstream helper)
  → gate.tryStart() → runMemoryOps({ complete }) → apply add/update
  → gate.finish()
```

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported.
