# CAP-17 — Background review (turn-triggered)

| Field | Value |
|---|---|
| **Verdict** | TASKS #6 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable (needs injected `complete`) |
| **Upstream surface** | `src/handlers/background-review.ts` (`setupBackgroundReview`) |
| **Fork state today** | `src/scoped/review-flush.ts:133` (`turn_end` handler) |
| **Enablement** | `config.reviewEnabled`, `nudgeInterval`, `nudgeToolCalls`, `tuning.nudgeMode` |
| **Design record** | `docs/fork/P4-TUNING-DESIGN.md` |

## 1. What it does

Periodically asks the model to review the recent conversation and save anything
worth remembering — preferences, corrections, durable facts — without waiting for
the user to say "remember this".

## 2. Is it applicable to a multi-tenant fork?

**Yes.** Upstream runs review through `pi.exec` (forbidden) or a direct path
requiring `model`/`modelRegistry` the host never passes. Both are structurally
unusable, so the fork routes the same prompts through the injected `complete`.
Thresholds are **read from `MemoryConfig`**, not copied: `nudgeInterval`,
`nudgeToolCalls`, `reviewRecentMessages`, `reviewEnabled`.

## 3. Fork state today

- `turn_end` increments `turnsSinceReview` / `toolCallsSinceReview`, then checks
  `reviewEnabled`, `minUserTurnsBeforeReview`, and the nudge threshold
  (`review-flush.ts:133-178`).
- `nudgeMode` (`turn` / `tool` / `either`, default `either`) is a fork-owned
  additive knob passed explicitly at `mount()`.
- Shares one `BackgroundGate` with flush and correction detection — never two
  memory operations at once.

## 4. What is missing

`none`.

## 5. How to turn it on

`config.reviewEnabled` (default `true`), `nudgeInterval` (default 6),
`nudgeToolCalls`; `tuning.nudgeMode` selects the counter. All read at
`review-flush.ts:117-121`.

## 6. What capability it adds

Before: memory only received what the model chose to write explicitly.
After: durable facts are captured automatically every N turns.

Measurement face: completion call count + resulting `store.getUserEntries()` —
`tests/scoped/tuning.test.ts`, `review-flush.test.ts`.

## 7. How the code implements it

```
pi.on("turn_end") → counters++ → reviewEnabled? → userMessages ≥ min?
  → due? → gate.tryStart() → collectMessageParts → buildDirectReviewUserPrompt
  → runMemoryOps({ complete }) → gate.finish()
```

Upstream pure functions reused: `buildDirectReviewUserPrompt`,
`collectMessageParts`, `DIRECT_REVIEW_SYSTEM_PROMPT`.

## 8. If not supported: why

Not applicable — supported when `complete` is injected; without it, review simply
does not mount.
