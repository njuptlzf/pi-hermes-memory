# CAP-25 — Secret / injection scanning on write

| Field | Value |
|---|---|
| **Verdict** | — (wired) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | `src/store/content-scanner.ts:63` (`scanContent`) |
| **Fork state today** | inherited — every memory/skill write passes through it |
| **Enablement** | always on |
| **Design record** | this file |

## 1. What it does

Rejects content containing invisible unicode or credential-shaped material before
it is persisted to memory, so a pasted secret or an injection payload does not
become durable memory that gets injected into every future prompt.

## 2. Is it applicable to a multi-tenant fork?

**Yes, and it matters more than upstream.** A tenant's memory is injected into
that tenant's prompt only, but the same store is written by an LLM that may echo
another tenant's text or a user-pasted secret. Scanning on write is the last line
before persistence.

## 3. Fork state today

- `scanContent()` runs inside the store's write path; tools and background
  operations both go through it.
- `prepublishOnly` additionally rejects credential-shaped **files** in the npm
  package (`scripts/check-pack-contents.mjs`) — a different layer, same class.

## 4. What is missing

`none`.

## 5. How to turn it on

No switch. It is unconditional by design ("All memory/skill writes pass through
`scanContent()`", AGENTS.md §Security).

## 6. What capability it adds

Before: any pasted secret/token or invisible-unicode payload would persist and be
re-injected forever.
After: the write is rejected with a structured error; the store stays clean.

Measurement face: store contents after a rejected write — scanner unit tests.

## 7. How the code implements it

`store.add/replace/... → scanContent(content) → null ? persist : throw`. The
function checks invisible unicode (`content-scanner.ts:63-68`) and credential
shapes.

## 8. If not supported: why

Not applicable — supported, and mandatory.
