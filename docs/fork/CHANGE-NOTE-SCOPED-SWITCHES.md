# Change note — scoped switch honoring: `skillsEnabled` + `quickCheckOnOpen`

**PR**: njuptlzf/pi-hermes-memory.scoped#77 (squash `11113a9`, merged to `main`
2026-12-06) · **Class**: defect fix (unforced drift, AGENTS.md porting
standard) · **Release state**: landed on `main`, **not yet on npm** —
`latest`/`next` are still `0.12.0-scoped.3`, which carries the defect. The fix
rides the next `0.12.0-scoped.4` bump.

## 1. What changed and why

Two `MemoryConfig` fields reached a scoped tenant through `foldConfig`
(`src/scoped/tenant-core.ts:95-112`, Chain A) and nothing read them — the
"shipping a switch that nobody reads" defect class AGENTS.md names. Found by
the config-switch honoring audit recorded as `TASKS.md` row #24 (43 fields,
full cross-check of upstream consumers vs `src/scoped/` reads).

| Field | Upstream consumption | Scoped before | Scoped after |
| --- | --- | --- | --- |
| `skillsEnabled` | `src/index.ts:345` gates `registerSkillTool` (also :309 project discovery, `prompt-context.ts:19` prompt strip) | `entry.ts` mounted `skill_manage` **unconditionally** and hardcoded `hasSkills: true` in `promptSection()` | one view-local `skillsEnabled` value (`entry.ts:279`) gates both the mount (`entry.ts:436`) and the declaration (`entry.ts:361`) — same shape as `sessionSearchEnabled`, so prompt and mount can never diverge |
| `quickCheckOnOpen` | `src/index.ts:134` forwards to `DatabaseManager.setQuickCheckOnOpen` before the first use | `tenant-core.ts:146` constructed the manager and never forwarded the knob — hosts could not skip the post-open `PRAGMA quick_check` integrity scan | forwarded at `tenant-core.ts:181`, before any first `getDb` |

Notable scope decisions:

- **`SkillStore` stays constructed unconditionally.** Upstream parity: the
  switch gates *registration*, not the store; `listSkills()` remains
  functional under `skillsEnabled: false` so a host can still read skills
  authored while the switch was on.
- **Default behavior unchanged.** Both fields default to `true` upstream; the
  `!== false` reading means a tenant with no config behaves exactly as
  `0.12.0-scoped.3` did. Only hosts that explicitly set `false` see the
  difference — which is the point: before this fix, `false` did nothing.
- The irony recorded in the tracker: the skills slice itself (#73,
  `SKILLS-WIRING-DESIGN.md` §Scenario) named "dead config key" as the defect
  class it was eliminating — it killed the dead `hasSkills` *declaration* but
  left the *switch* unread. This PR closes that.

## 2. Files touched (all fork-owned; zero upstream files, zero divergences)

| File | Δ |
| --- | --- |
| `src/scoped/entry.ts` | +1 variable with comment; `hasSkills` literal → variable; `registerSkillTool` call → `if (skillsEnabled)` |
| `src/scoped/tenant-core.ts` | +1 line `dbManager.setQuickCheckOnOpen(...)` with upstream-precedent comment |
| `tests/scoped/skills.test.ts` | +2 cases (5, 6) |
| `docs/fork/TASKS.md` | Done row for the fix; new candidate row #24 (the audit itself, incl. the flush-family re-verdict pointer) |

## 3. Method (cbm-investigate F1→F3)

- **F1 (cause check, graph-backed)**: cbm `search_code` across both repos
  mapped every `skillsEnabled`/`quickCheckOnOpen` consumer; upstream sites
  enumerated (`index.ts:309/345`, `prompt-context.ts:19`, `db.ts:198/324`);
  scoped reads proven absent. No edits.
- **F2 (failing test first)**: case 5 asserts `skill_manage` is *absent* and
  the policy text carries no skills line when `config.skillsEnabled:false`;
  case 6 prototype-spies `setQuickCheckOnOpen` and requires the value to
  arrive before `ready` resolves (first `getDb` runs during mirror seed).
  Both confirmed **red** on `main` before any source edit; cases 1–4 stayed
  green.
- **F3 (fix + rerun)**: the three source edits above → `skills.test.ts` 6/6
  green → scoped regression 48/48 (`tenant-pool`, `session-search`,
  `multi-tenant`, `prompt-blocks`, `provider`) → `npm run check` →
  docs-sync 6/6 (as of 2026-12-07; later grew to 10/10 with rules ⑥–⑧) →
  `upstream:check:ci` green → full suite 82/82 files (83/83 after upstream #326).
  CI all five checks green, merged squash.

## 4. Host-visible consequences

- **agent-chat** (when it eventually dep-bumps to `.4`): a product that sets
  `skillsEnabled: false` in its folded config now actually gets a no-skills
  tenant; `hasSkills:false` will reach its capability-aware prompt assembly.
  Nothing new to implement host-side — this is the provider finally reading
  config that already flows.
- **npm consumers**: none until `.4` is cut. Until then `0.12.0-scoped.3`'s
  switches are advisory only.

## 5. Follow-ups opened by the same audit

- **Row #25** (`TASKS.md`): the flush-knob re-adjudication — `flushOnShutdown`
  misgating (scoped gates flush on `reviewEnabled`, which upstream never does),
  `flushMinTurns` frozen at an implicit ~1 instead of 6, `flushRecentMessages`
  sharing review's budget. Design: `docs/fork/P7-FLUSH-KNOBS-DESIGN.md`
  (designed, not implemented).
- P4 §4.4 carries a pointer sentence marking its non-goal note superseded by
  that record.
