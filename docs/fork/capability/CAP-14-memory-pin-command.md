# CAP-14 — `/memory-pin` (authoring standing instructions)

| Field | Value |
|---|---|
| **Verdict** | TASKS #9 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | not-applicable (command) / applicable (injection) |
| **Upstream surface** | `src/handlers/standing-pin.ts:52` (`registerStandingPinCommand`) |
| **Fork state today** | none; `layout.standingFile` is read-only, rendered last |
| **Enablement** | n/a |
| **Design record** | `docs/fork/P5-STANDING-DESIGN.md` |

## 1. What it does

Pins, lists, and removes standing instructions — short user-authored rules
injected into every session.

## 2. Is it applicable to a multi-tenant fork?

**Split verdict, and the split matters.**

- **Injection: applicable and wired.** The fork reads `layout.standingFile`
  (absolute, beside `USER.md` at the user level) and renders it last in
  `promptSection()`. See CAP-34.
- **Authoring command: not-applicable (policy-shaped).** The command form has no consumer, and the write surface of user directives belongs to the host (P5). More
  importantly, an agent-writable pin surface is a governance problem: pinned
  rules are the *user's* directives, and letting the model write them would let
  it promote its own instructions to "user-pinned". Upstream's own placement
  (user level, beside `USER.md`) encodes the same judgement.

## 3. Fork state today

- `standingFile: path.join(profileDir ?? memoryDir, STANDING_FILE)`
  (`roots.ts:132-133`) — absolute, never resolved against `process.cwd()`.
- Read once, lazily, and rendered last in `promptSection()`.
- No write surface is mounted (P5 design §"no write surface").

## 4. What is missing

Authoring is left to the host/user: the host can write the file, or expose its
own UI. Nothing is missing at the injection layer.

## 5. How to turn it on

`config.standingInstructionsEnabled` (Chain A) or `tuning.standingInstructions`.
When enabled and the file exists, the block is injected.

## 6. What capability it adds

Before: user prohibitions had to rely on `MEMORY.md` being searched — fatal for
prohibitions (auto-retrieval labels results "context, not instructions" and
demotes them, `policy.ts:52-54`).
After: a short rule list holds on every request without being asked.

Measurement face: `tests/scoped/standing.test.ts` (8 cases).

## 7. How the code implements it

`StandingInstructions` built iff enabled → lazy load → rendered last in
`promptSection()`. Upstream files touched: **none**.

## 8. If not supported: why

The **authoring command** is rejected because rpc is inert and agent-writable
pins would blur user directive vs model suggestion. Injection is supported.
