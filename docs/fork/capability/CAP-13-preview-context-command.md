# CAP-13 — `/memory-preview-context`

| Field | Value |
|---|---|
| **Verdict** | TASKS #17 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | `src/handlers/preview-context.ts:25` (`registerPreviewContextCommand`) |
| **Fork state today** | `none`; `handle.promptSection()` is the equivalent read |
| **Enablement** | n/a |
| **Design record** | this file; TASKS backlog #17 |

## 1. What it does

Previews the exact memory block that will be injected into the prompt, so a user
can debug what the model will see.

## 2. Is it applicable to a multi-tenant fork?

**Yes — wired.** `promptSection()` serves the **host** (it feeds the system
prompt); this command serves the **user** (what exactly gets injected, split
by section). Different consumers — so `promptSection()` existing does not
make the command redundant (corrected 2026-12-15).

## 3. Fork state today

Registered in `entry.ts` §9 (`registerPreviewContextCommand`). TASKS #17 = 已实现.

## 4. What is missing

Nothing.

## 5. How to turn it on

Nothing to enable.

## 6. What capability it adds

If wired: nothing beyond `promptSection()`, minus the ability to call it from
code.

## 7. How the code implements it

The fork assembles the section in `promptSection` (policy + profile + standing +
retrieval block); a debug surface is a one-line call to it.

## 8. If not supported: why

n/a — the command is supported (see §2). Status is kept in TASKS #17.
