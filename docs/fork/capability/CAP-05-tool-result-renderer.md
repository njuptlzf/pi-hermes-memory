# CAP-05 — Shared tool-result renderer

| Field | Value |
|---|---|
| **Verdict** | — (wired) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | `src/tools/shared-output-view.ts`, `src/tools/tool-result-views.ts` |
| **Fork state today** | inherited automatically — every mounted tool passes `createSharedToolResultRenderer(...)` |
| **Enablement** | none (no switch) |
| **Design record** | this file |

## 1. What it does

Renders tool results in a compact, consistent shape inside the Pi UI so the user
can read what memory/session/skill operations returned, instead of raw JSON.

## 2. Is it applicable to a multi-tenant fork?

**Yes.** It is a pure presentation function of the tool result; it touches no
storage, no environment, no host state. Multi-tenancy is irrelevant to it.

## 3. Fork state today

Every tool the fork mounts keeps its upstream renderer:
`memory-tool.ts:426`, `memory-search-tool.ts:52`, `session-search-tool.ts:95`
and `:163`, `skill-tool.ts:108` — all
`renderResult: createSharedToolResultRenderer(<view>)`. Because the fork mounts
upstream tools rather than re-implementing them, the renderer comes along free.

## 4. What is missing

`none`.

## 5. How to turn it on

No knob. It is part of tool registration.

## 6. What capability it adds

Before (hypothetical): raw JSON in the transcript. After: readable result cards.
Measurement face: `tests/tools/tool-result-renderer-wiring.test.ts` asserts
`renderResult` is present on `memory`, `memory_search`, both `session_search`
variants, and `skill_manage`.

## 7. How the code implements it

`registerTool({ ..., renderResult: createSharedToolResultRenderer(view) })` in
each upstream tool file; the fork mounts them unchanged.

## 8. If not supported: why

Not applicable — supported.

## Note on the tool-call metrics proxy

The fork wraps tool registration in a Proxy (`instrumentToolRegistration`,
`entry.ts:428`) to observe `execute()` outcomes for metrics. The renderer is not
affected: the proxy forwards `renderResult` unchanged, so instrumentation cannot
alter what the user sees.
