# CAP-09 — `/memory-interview`

| Field | Value |
|---|---|
| **Verdict** | TASKS #13 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | not-applicable |
| **Upstream surface** | `src/handlers/interview.ts:13` (`registerInterviewCommand`) |
| **Fork state today** | `none` |
| **Enablement** | n/a |
| **Design record** | this file; TASKS backlog #13 |

## 1. What it does

Runs a short conversational interview to pre-fill the user profile, so the agent
"remembers you" from the first session instead of learning you over time.

## 2. Is it applicable to a multi-tenant fork?

**No — not-applicable.** It is an onboarding flow: a TUI command whose handler
drives `ctx.ui` dialogs. Under rpc mode the command does not exist. More
fundamentally, onboarding belongs to the host/product (which knows the user's
identity, the sign-up flow, and when to ask), not to a memory provider. The fork
cannot decide when a user is new, and must not own a UI conversation.

## 3. Fork state today

`grep -rn "memory-interview" src/scoped/` → no hits.

## 4. What is missing

Nothing to add at the provider layer. If a host wants onboarding, it writes
profile entries through the same store the provider reads — the data model
already supports it.

## 5. How to turn it on

Not applicable.

## 6. What capability it adds

If wired: none at the provider boundary; the output (profile entries) is already
writable via `memory_add(target:"user")`.

## 7. How the code implements it

Not implemented. Upstream handler is `INTERVIEW_PROMPT` + `ctx.ui` interaction
and then normal profile writes.

## 8. If not supported: why

**Rejected because** onboarding is a host/product responsibility and the command
has no consumer in the host, which owns its own onboarding. A provider that owns a first-run interview would also have to
own identity and consent, which it does not.
