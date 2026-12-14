# CAP-13 — `/memory-preview-context`

| Field | Value |
|---|---|
| **Verdict** | TASKS #17 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | not-applicable |
| **Upstream surface** | `src/handlers/preview-context.ts:25` (`registerPreviewContextCommand`) |
| **Fork state today** | `none`; `handle.promptSection()` is the equivalent read |
| **Enablement** | n/a |
| **Design record** | this file; TASKS backlog #17 |

## 1. What it does

Previews the exact memory block that will be injected into the prompt, so a user
can debug what the model will see.

## 2. Is it applicable to a multi-tenant fork?

**No — not-applicable as a capability**, because the capability already exists in
a better shape: `handle.promptSection()` returns the exact string the host
injects. A debug consumer calls that directly. The upstream command is a TUI
wrapper (`ctx.ui.notify`) around the same text, plus branches for upstream's
`memoryMode` variants that the fork does not implement.

## 3. Fork state today

- `promptSection(): Promise<string>` on the handle (`entry.ts:212`).
- No command registered.

## 4. What is missing

`none` — the observable text is available programmatically.

## 5. How to turn it on

Call `handle.promptSection()`. No knob needed.

## 6. What capability it adds

If wired: nothing beyond `promptSection()`, minus the ability to call it from
code.

## 7. How the code implements it

The fork assembles the section in `promptSection` (policy + profile + standing +
retrieval block); a debug surface is a one-line call to it.

## 8. If not supported: why

**Rejected because** the host can obtain the same text by calling
`promptSection()`, which already returns the exact injected text (the host calls it at
`session.ts:1070`), and the command form adds no increment.
