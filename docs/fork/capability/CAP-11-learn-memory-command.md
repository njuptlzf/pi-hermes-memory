# CAP-11 — `/learn-memory-tool`

| Field | Value |
|---|---|
| **Verdict** | TASKS #15 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | not-applicable |
| **Upstream surface** | `src/handlers/learn-memory.ts:7` (`registerLearnMemoryCommand`) |
| **Fork state today** | `none` |
| **Enablement** | n/a |
| **Design record** | this file; TASKS backlog #15 |

## 1. What it does

Shows an interactive tutorial explaining how to use the memory tools.

## 2. Is it applicable to a multi-tenant fork?

**No — not-applicable.** It is pure documentation rendered through a TUI command
(`registerCommand` → inert in rpc). Usage guidance belongs in the host's docs or
system prompt, where it can be versioned with the product rather than shipped as
dead code inside a provider.

## 3. Fork state today

`grep -rn "learn-memory" src/scoped/` → no hits.

## 4. What is missing

Nothing to add. The host can put the same text in its own prompt/docs.

## 5. How to turn it on

Not applicable.

## 6. What capability it adds

None — it teaches, it does not enable.

## 7. How the code implements it

Not implemented. Upstream is a static menu of strings.

## 8. If not supported: why

**Rejected because** the transport is inert in rpc and the content is host-owned
documentation. Shipping it would be dead surface.
