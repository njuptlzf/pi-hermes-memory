# CAP-18 — Session flush at shutdown

| Field | Value |
|---|---|
| **Status** | wired — P0 `1cb50de`; knobs released in `0.12.0-scoped.4` (PR #79) |
| **Multi-tenant** | applicable (needs injected `complete`) |
| **Upstream surface** | `src/handlers/session-flush.ts:285` (shutdown gate) |
| **Fork state today** | `src/scoped/review-flush.ts:180` (`session_shutdown` handler) |
| **Enablement** | `config.flushOnShutdown`, `flushMinTurns`, `flushRecentMessages` |
| **Design record** | `docs/fork/P7-FLUSH-KNOBS-DESIGN.md` |

## 1. What it does

Before a conversation ends, makes one last pass to save anything the periodic
review missed — the "last-chance save" so knowledge from the final turns is not
lost.

## 2. Is it applicable to a multi-tenant fork?

**Yes.** Same transport substitution as review (child process forbidden → inject
`complete`). The three flush knobs are policy-shaped: "flush at session end",
"only after N user turns", "read the last M messages" are behavior any provider
can reproduce, so they legitimately ride `MemoryConfig`.

## 3. Fork state today

- `review-flush.ts:180-206`:
  - `if (config.flushOnShutdown === false) return;`
  - `if (userMessages < config.flushMinTurns) return;`
  - `conversationParts(ctx, flushRecentMessages)` where
    `flushRecentMessages = options.flushRecentMessages ?? config.flushRecentMessages ?? 0`.
- `flushed` guard makes it at-most-once.
- Before PR #79 the gate was wrongly `reviewEnabled` (which upstream never does)
  and the threshold was a review-recency counter — both fixed.

## 4. What is missing

`none`. `flushOnCompact` / `flushCompactTimeoutMs` stay legitimately unwired: the
host never emits `session_before_compact` (inert-event class).

## 5. How to turn it on

`config.flushOnShutdown` (default `true`), `flushMinTurns` (default 6),
`flushRecentMessages` (default 0 = whole branch). Folded through `foldConfig`
(`tenant-core.ts:95-112`), read at `review-flush.ts:117-121`.

## 6. What capability it adds

Before (pre-#79): a host that set `flushOnShutdown:false` still got a flush, and
one that set `flushMinTurns: 20` still flushed after one turn — dead keys.
After: all three knobs are honored; disabling review no longer kills the final
save.

Measurement face: whether `complete` is called at shutdown —
`tests/scoped/review-flush.test.ts` (4 new #25 cases).

## 7. How the code implements it

```
pi.on("session_shutdown")
  → flushed? return
  → flushOnShutdown === false? return
  → userMessages < flushMinTurns? return
  → gate.tryStart() → collectMessageParts(branch, flushRecentMessages)
  → runMemoryOps({ systemPrompt: DIRECT_FLUSH_SYSTEM_PROMPT, complete })
```

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported.
