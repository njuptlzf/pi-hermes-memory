# CAP-14 — `/memory-pin` (authoring standing instructions)

| Field | Value |
|---|---|
| **Verdict** | TASKS #9 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable (user write) / forbidden (model write) |
| **Upstream surface** | `src/handlers/standing-pin.ts:52` (`registerStandingPinCommand`) |
| **Fork state today** | none; `layout.standingFile` is read-only, rendered last |
| **Enablement** | n/a |
| **Design record** | `docs/fork/P5-STANDING-DESIGN.md` |

## 1. What it does

Pins, lists, and removes standing instructions — short user-authored rules
injected into every session.

## 2. Is it applicable to a multi-tenant fork?

**Split, and every part still holds.**

- **Injection: wired.** `promptSection()` renders the STANDING block last.
- **User authoring: wired.** `registerStandingPinCommand` (`standing-pin.ts:52`)
  writes the tenant `layout.standingFile`. Upstream exposes it only as a user
  command; the fork registers the same command — nothing new is added.
- **Model authoring: forbidden.** The `memory` tool has no `standing` target
  (`memory-tool.ts:276`). Giving the agent a writable pin surface would let it
  promote its own text to "user-pinned" — and upstream does not expose that
  channel, so the fork may not invent it (§Porting: adapter, not product).

## 3. Fork state today

Read + user-authoring registered; TASKS #9 = 已实现 (the model-write face stays forbidden).

## 4. What is missing

Model-writable pins — deliberately not offered (see §2).

## 5. How to turn it on

Nothing to enable for the user command.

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

n/a — the command is supported (see §2). Status is kept in TASKS #9.
