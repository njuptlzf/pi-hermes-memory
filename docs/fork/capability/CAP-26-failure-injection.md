# CAP-26 — Failure injection + failure aging

| Field | Value |
|---|---|
| **Verdict** | — (wired) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable |
| **Upstream surface** | `src/store/memory-store.ts:611-614`, `:232` (`getFailureEntries`) |
| **Fork state today** | store reads the folded config itself |
| **Enablement** | `config.failureInjectionEnabled`, `failureInjectionMaxAgeDays`, `failureInjectionMaxEntries` |
| **Design record** | this file |

## 1. What it does

Injects recent failure entries ("this did not work, here is why") into the prompt
so the model avoids repeating a known mistake, and ages them out after a
configured number of days so stale failures stop consuming context.

## 2. Is it applicable to a multi-tenant fork?

**Yes.** Failures are stored per tenant; the age window is a policy field in
`MemoryConfig` (calendar-based, provider-neutral). No environment access.

## 3. Fork state today

- `memory-store.ts:611-614` — reads `failureInjectionEnabled` and
  `failureInjectionMaxAgeDays` from the folded config.
- `getFailureEntries(maxAgeDays)` (`:232`) filters by age.
- Written by correction detection and explicit failure writes.

## 4. What is missing

`none`. Note: "memory aging" in older prose refers to this failure window; there
is no separate aging pass over ordinary memory entries.

## 5. How to turn it on

`config.failureInjectionEnabled` (default `true`) and
`failureInjectionMaxAgeDays` (default constant in `config.ts:105`).

## 6. What capability it adds

Before: a failure recorded once would either persist forever or be forgotten
immediately.
After: recent failures inform the prompt; old ones age out automatically.

Measurement face: prompt section includes/excludes failure entries by age.

## 7. How the code implements it

`buildPromptSection → getFailureEntries(maxAgeDays) → filter by date → inject`.
The cutoff is computed from the current date at read time (no cached timestamps).

## 8. If not supported: why

Not applicable — supported.
