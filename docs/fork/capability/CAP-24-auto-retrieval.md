# CAP-24 — Per-turn automatic retrieval

| Field | Value |
|---|---|
| **Verdict** | — (wired) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | upstream `before_agent_start` retrieval block (v0.7 slice) |
| **Fork state today** | `src/scoped/retrieval.ts:135` (`attachRetrieval`) |
| **Enablement** | `options.autoRetrieve` (opt-out), `injectPrompt` |
| **Design record** | this file; `P4-TUNING-DESIGN.md` |

## 1. What it does

Before each user turn, searches memory for content relevant to that prompt and
appends a small "retrieved context" block, so the model sees relevant memories
without calling a tool.

## 2. Is it applicable to a multi-tenant fork?

**Yes.** It reads the tenant's own FTS mirror and appends to the prompt the host
allows it to touch. The block is explicitly labelled as context, **not
instructions** (`policy.ts:52-54`) so retrieved text cannot act as a directive.

## 3. Fork state today

- `attachRetrieval(pi, dbManager, { injectPrompt, ready, ...budget })`
  (`entry.ts:453`), mounted after `ready` so a first-turn query sees the seeded
  mirror.
- Follows `injectPrompt`: a host that assembles the whole prompt
  (`selfInjects:false`) still owns per-turn context.

## 4. What is missing

`none`.

## 5. How to turn it on

Opt-out: `options.autoRetrieve !== false`. Budget knobs ride `RetrievalBudget`
(upstream `retrievalBudget` passthrough).

## 6. What capability it adds

Before: the model had to decide to call `memory_search`.
After: relevant memory is present in-context on every turn.

Measurement face: prompt content on `before_agent_start` — `tests/scoped/*`
retrieval cases.

## 7. How the code implements it

```
pi.on("before_agent_start") → event.messageType === "user"
  → await ready → retrieveMemoryBlock(dbManager, prompt, budget)
  → append labelled block (context, not instructions)
```

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported.
