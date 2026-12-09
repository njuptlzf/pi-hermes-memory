# CAP-45 — Host-designated custom messages count as user input

| Field | Value |
|---|---|
| **Multi-tenant** | applicable-with-constraint (needs a host field to designate types) |
| **Upstream surface** | `src/user-message.ts` (`projectUserMessage`, `userMessageFromEntry`), `MemoryConfig.userMessageCustomTypes` (`types.ts:151`) |
| **Fork state today** | engine merged (PR #83), **not wired** — all fork call sites keep the old arity |
| **Enablement** | n/a until a host passes `ctx.config.userMessageCustomTypes` |
| **Verdict** | **not here** — see `TASKS.md` backlog row #26. This record carries implementation detail only; it does not decide status. |
| **Design record** | `docs/fork/UPSTREAM-326-REVIEW.md` §Q3 |

## 1. What it does

Lets a host designate Pi custom message types (native inputs that are not
`role:"user"` messages) as user input. Such messages then count for memory
review turn thresholds, correction detection, flush turn thresholds, and are
indexed into session search — so a host whose UI delivers input as a custom
message does not lose all memory behavior.

## 2. Is it applicable to a multi-tenant fork?

**Applicable with a constraint, but not wired.** Feasible: the projection is a
pure function over entries the fork already receives through `ctx.history.load()`
and `ctx.sessionManager`, with no env, no spawn, no file root.

Gate 1 (provider-swap counterfactual) passes: "a host may decide which input
types carry user intent" is a **policy** restatement that survives a provider
swap — a Redis-vector provider can still decide what counts as user input.

Gate 2 (real consumer) **fails today**: agent-chat HEAD `0ea8bd2` has zero hits
for `userMessageCustomTypes` / `customType` in `packages/server/src` and
`packages/protocol/src`. The verdict and its re-open condition are written in
`TASKS.md` backlog row #26; this record only analyses feasibility.

## 3. Fork state today

The engine change is merged (PR #83), but **the fork does not pass the new
argument anywhere**:

- `src/scoped/review-flush.ts:97` — `collectMessageParts(branch, budget)` (2 args)
- `src/scoped/correction.ts:101` — `collectMessageParts(branch, recentMessages)` (2 args)
- `src/scoped/session-search.ts` shims — `parseSessionManagerSnapshot(snapshot)` (1 arg)
- `src/scoped/tenant-core.ts:146` — `new DatabaseManager(layout.memoryDir)` (1 arg, new field defaults `[]`)

`src/user-message.ts`'s helpers are available but uncalled from `src/scoped/`.
No behavior changed for the fork — the upstream diff's optional parameters are
exactly what makes this safe.

## 4. What is missing

A host that passes `userMessageCustomTypes` **and** a product need for it. Both
must exist before wiring: one without the other is either a dead config field or
an unrequested behavior change.

## 5. How to turn it on

Not turnable today. When re-opened, the enablement will be
`ctx.config.userMessageCustomTypes` (Chain A, upstream `MemoryConfig` field),
folded through `foldConfig` at `tenant-core.ts`, then threaded into the four
sites in §3. Upstream helpers are reused unchanged; no fork-owned rewrite is
needed.

## 6. What capability it adds

Before: a host delivering input as a Pi custom message sees no review counting,
no correction detection, no flush threshold, and no session-search hits for that
input.
After: the designated types are treated exactly like `role:"user"` messages at
the memory boundary.

Measurement face: the four upstream unit cases in
`tests/store/user-message-projection.test.ts` already prove the engine side;
fork wiring would need seam tests on `collectMessageParts` call sites (CAP-17/18/19)
and `session_search` over a custom-message entry.

## 7. How the code implements it

Not implemented in the fork. The planned call chain, once a consumer exists:

```
ctx.config.userMessageCustomTypes → foldConfig → config
  → review-flush.ts:97 / correction.ts:101: collectMessageParts(branch, budget, types)
  → session-search.ts shim: parseSessionManagerSnapshot(snapshot, types)
  → tenant-core.ts:146: new DatabaseManager(root, { userMessageCustomTypes: types })
  → upstream projectUserMessage / userMessageFromEntry (unchanged)
```

Upstream files touched when implemented: **none** (four fork-owned sites only).

## 8. If not supported: why

The status, the named blocker and the re-open condition live in
`TASKS.md` backlog row #26 — read them there, not here. This section keeps only
the part that is implementation detail: without a consumer, wiring this would add
a config field nobody sets and behavior nobody asked for — the inert-capability
defect the fork's contract gate exists to prevent.
