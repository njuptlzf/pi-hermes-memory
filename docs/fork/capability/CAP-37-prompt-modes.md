# CAP-37 — Prompt modes / `legacy-inject` (rejected)

| Field | Value |
|---|---|
| **Verdict** | TASKS #19 (不做) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | not-applicable |
| **Upstream surface** | `memoryMode: "legacy-inject"`, `memoryPolicyStyle` `full/compact/custom/none`, full `<memory-context>` block |
| **Fork state today** | always `buildScopedMemoryPolicy()`; `selfInjects:false` |
| **Enablement** | n/a |
| **Design record** | this file; TASKS backlog #19 |

## 1. What it does

Upstream offers several ways to inject memory into the prompt: a full legacy
`<memory-context>` block, or a compact policy section with style variants.

## 2. Is it applicable to a multi-tenant fork?

**No — not-applicable.** The fork is a **port** with `selfInjects: false`: the host
assembles its own prompt and calls `promptSection()` for the memory part. A
`legacy-inject` mode conflicts with that contract in two ways:

- It injects a large context block the host did not ask for and cannot size
  against its own budget;
- It raises the token/isolation risk of one tenant's content appearing in a prompt
  the host believed it fully controlled.

The compact policy section is the shape that fits: it is a *section* the host can
place, not a whole-prompt rewrite.

## 3. Fork state today

- `promptSection()` always builds `buildScopedMemoryPolicy()` + profile + standing
  + retrieval block.
- `grep -rn "memoryMode" src/scoped/` → no hits: the mode switch is never read.
- One exception exists in tests: `compaction.test.ts` case 5 pins the
  overflow-grace loop under `memoryMode: legacy-inject` on the **store** layer,
  not the prompt layer.

## 4. What is missing

Nothing to add. Hosts that want a different style tune the policy text, not the
injection mode.

## 5. How to turn it on

Not applicable.

## 6. What capability it adds

If wired: a bigger prompt block, at the cost of host control and tenant isolation.
Rejected.

## 7. How the code implements it

Not implemented for the prompt. `promptSection()` is the single assembly point.

## 8. If not supported: why

**Rejected because** `legacy-inject` contradicts `selfInjects:false` and raises
token/isolation risk. The host owns prompt assembly; the provider supplies a
section.
