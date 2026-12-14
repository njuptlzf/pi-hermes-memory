# CAP-09 — `/memory-interview`

| Field | Value |
|---|---|
| **Verdict** | TASKS #13 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | `src/handlers/interview.ts:13` (`registerInterviewCommand`) |
| **Fork state today** | `none` |
| **Enablement** | n/a |
| **Design record** | this file; TASKS backlog #13 |

## 1. What it does

Runs a short conversational interview to pre-fill the user profile, so the agent
"remembers you" from the first session instead of learning you over time.

## 2. Is it applicable to a multi-tenant fork?

**Yes — wired.** Needs only `store` and `ctx.ui.select`; the Q&A runs as a
dialog the host bridges. The earlier "onboarding belongs to the host" was a
product preference, not a constraint — AGENTS.md: what a host has not built
is a to-do, never a blocker (corrected 2026-12-15).

## 3. Fork state today

Registered in `entry.ts` §9 (`registerInterviewCommand`). TASKS #13 = 已实现.

## 4. What is missing

Nothing.

## 5. How to turn it on

Nothing to enable.

## 6. What capability it adds

If wired: none at the provider boundary; the output (profile entries) is already
writable via `memory_add(target:"user")`.

## 7. How the code implements it

Not implemented. Upstream handler is `INTERVIEW_PROMPT` + `ctx.ui` interaction
and then normal profile writes.

## 8. If not supported: why

n/a — the command is supported (see §2). Status is kept in TASKS #13.
