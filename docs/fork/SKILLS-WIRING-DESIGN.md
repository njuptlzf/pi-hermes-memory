# Skills wiring design — backlog #1 + #2 + #11

> Fork-owned file. Design record per `UPSTREAM-MAPPING.md` §3.2 — an executable
> contract, not a sketch. Status: **implemented** (squash `48aa25a`, PR #73). Companion to
> `SESSION-SEARCH-DESIGN.md` (same forced constraint: import-time `AGENT_ROOT`)
> and `WIRING-CONTRACT.md` §5 (host-side wiring lives in the host repo).

## 0. What this buys

**Capability statement (host-expected behavioral language, not mechanism):**
a tenant can persist procedural instructions as first-class "skills" in its own
scope — authored, listed, searched and deleted through the memory tool surface —
and those instructions are discoverable by the agent in later sessions of the
same tenant, under the same isolation as its declarative memory.

**Scenario proof:**
- Without: `openScopedHermesMemory()` mounts `memory` + `memory_search` +
  `session_search`; there is no skill store or skill tool. `policy.ts` sets
  `hasSkills:false` unconditionally (`src/scoped/entry.ts:344`), so a host that
  opted into `skillsEnabled` is silently ignored — a **dead config key**, the same
  defect class AGENTS.md names ("shipping a switch that nobody reads is the same
  class of bug as inventing a default").
- With: the same tenant, given a host-computed `layout.skillsDir`, can write a
  skill via the tool and recall it by name in a later session; a second tenant
  with a different root cannot see it. `hasSkills:true` is emitted only when a
  skill root exists, so the host can gate its own prompt section on the flag.
- Improvement surface: tool surface (`skill_manage` equivalent) + capability
  declaration (`hasSkills`) + prompt block (skills listing). Measured at:
  `tests/scoped/skills.test.ts` (new, multi-tenant isolation + tool roundtrip).

**Counterfactual (Q2, provider swap):** replace `hermes-scoped` with a Redis
provider that stores procedural memory in a vector index. "Persist and recall
tenant-scoped procedural instructions" remains meaningful; conformance can
assert "after writing skill X in scope A, scope B cannot recall X". The claim is
a **policy**, not a SQLite/AGENT_ROOT mechanism → legal to carry into a host
contract. (By contrast, "repair a SQLite FTS mirror from Markdown" fails this
gate — see backlog #16, which stays 不做.)

**Real consumer gate:** agent-chat has its own skills surface today, but it is
host-global, not tenant-scoped. A multi-tenant product that wants per-tenant
procedures is the consumer this slice enables; the fork's raison d'être is to
make the upstream capability wireable even where the host has not yet added the
call site (2026-11-26 ruling: "host doesn't call it yet" is a to-do, not a valid
blocker). Conformance assertions stay in the host repo once a product opts in.

## 1. Facts (verified against `main@4b387d4`, with file:line)

1. **Forced — import-time env.** `src/store/skill-store.ts:23` imports
   `AGENT_ROOT`; `src/paths.ts:5` evaluates `resolveAgentRoot()` at module load,
   reading `process.env.PI_CODING_AGENT_DIR` and `os.homedir()`. Importing
   `SkillStore` into any scoped module violates the host admission scan
   (`AGENTS.md` Conventions). Precedent: `src/scoped/session-search.ts:7-13`
   forks the tool wrapper for exactly this reason.
2. **All dirs are injectable in the constructor.** `SkillStoreOptions`
   (`skill-store.ts:25-30`) exposes `globalSkillsDir`, `piGlobalSkillsDir`,
   `projectSkillsDir`, `projectName`, `legacySkillsDir`, `migrationSentinelPath`.
   The constructor uses `agentRoot` only as `??` fallback (`skill-store.ts:165-173`).
   Therefore the minimal forced change is to make `AGENT_ROOT` a **lazy accessor
   inside the constructor** (called only when an option is absent), not a module
   import — no logic rewrite, and scoped passes all options so the accessor is
   never reached. This is the same shape as the already-registered `src/paths.ts`
   divergence (`docs/fork/divergences.json` paths.ts row). The
   `src/store/skill-store.ts` divergence row already exists (`planned`, baseBlob
   `d22419e…` == HEAD blob) — flip it to `applied`, no new row.
3. **No tool wrapper needed (revised after cross-check).** `src/tools/skill-tool.ts`
   imports only `SkillStore` + constants + view helpers (`:6-12`) — no
   `AGENT_ROOT` of its own. Once fact 2 makes the store lazy, the WHOLE chain is
   import-safe and upstream's `registerSkillTool(pi, store)` can be reused
   directly (contrast #3, where the tool file itself held `DEFAULT_SESSIONS_DIR =
   path.join(AGENT_ROOT, …)`). Reuse, do not re-derive (AGENTS.md).
4. **Discovery command.** `registerProjectSkillDiscoveryHandler`
   (`src/index.ts:82-90`) attaches `resources_discover` and reads `ctx.cwd` —
   both are available from the scoped pi event; but upstream's handler resolves
   project roots from `projectsMemoryDir` (a shared axis the host removed).
   **Additive scoped behavior**: discovery over the tenant's own skills root
   only; no project dimension (#7 stays 不做). The startup file-management half
   (`migrateLegacySkills` at `src/index.ts:303`, `ensureDiscoveredRoots` at
   `:304`) is **redundant (F3)**, not forced: every dir is injected
   (`tenant-core.ts:147-154`), the write path self-creates its dirs, and scoped
   `create` already writes `<slug>/SKILL.md`, so no legacy data exists to move.
5. **Command inertness.** `/memory-skills` (`skills-command.ts`, backlog #11)
   uses `registerCommand`, a no-op under rpc. Consistent with #9/#10/#13-#17:
   the listing is exposed as a **handle method + tool**, not a command.

## 2. Call chain — exact code shapes

```
host: openScopedHermesMemory({ layout: { skillsDir: <absolute tenant path> } })
  → src/scoped/entry.ts openWithRoots():
      const skillStore = new SkillStore({
        globalSkillsDir: layout.skillsDir,          // ALL options supplied
        piGlobalSkillsDir: layout.skillsDir,        // no host-global writes
        projectSkillsDir: null, projectName: null,  // no project axis
        legacySkillsDir: layout.skillsDir,          // no legacy migration
        migrationSentinelPath: path.join(layout.skillsDir, ".scoped-skills-migrated"),
      });
      const hasSkills = Boolean(layout.skillsDir);
   → mount(pi): registerSkillTool(pi, skillStore)  // upstream, now import-safe
   → mount(pi): pi.on("resources_discover", …) { skillPaths: [layout.skillsDir] }
                                               // #2 discovery half, gated by skillsEnabled
  → policy.ts buildScopedMemoryPolicy({..., hasSkills}) // skills block rendered
  → handle.listSkills(): Promise<SkillIndex>           // #11 rpc equivalent
  → provider descriptor: capabilities.skills?          // NO — see §7
```

**Enablement knob:** `layout.skillsDir` — ALREADY a host-computed absolute path
(`roots.ts:55`, resolved at `:131` as `<memoryDir>/skills`), but dead: no scoped
file reads it. This slice makes it live (Chain B: fork-only knob, no upstream
config field for a tenant root). Read in `openWithRoots`; never falls back to
`AGENT_ROOT` (all six constructor options are supplied).

**Async barrier:** none — skill store construction is synchronous; the tool
registers at mount time like `memory`/`session_search`.

## 3. Impact surface

| File | Change | Upstream? |
|---|---|---|
| `src/store/skill-store.ts` | `AGENT_ROOT` import → lazy `resolveAgentRoot()` call inside constructor | **yes** — register divergence with baseline blob |
| `src/scoped/skill-tool.ts` | NOT created — upstream `registerSkillTool` is import-safe after the lazy fix; reused directly | no |
| `src/scoped/entry.ts` | construct store from `layout.skillsDir`; `hasSkills`; mount wrapper; `listSkills()` | no |
| `src/scoped/layout.ts` | NO CHANGE — `layout.skillsDir` already exists (`roots.ts:55`, computed at `:131`) but has zero consumers; this slice wires it (kills a dead field) | no |
| `src/scoped/policy.ts` | skills prompt block already exists for `hasSkills` (`:81`) — no change | no |
| `tests/scoped/skills.test.ts` | NEW: CRUD roundtrip, two-tenant isolation, no env read at import | no |
| `docs/fork/divergences.json` | flip the EXISTING `src/store/skill-store.ts` row `planned → applied` (baseBlob `d22419e…` already matches HEAD — no new row) and refine its `change` text | no |

Full caller surface of the changed signature `SkillStore.constructor`:
`src/index.ts:119` (upstream, passes zero options → lazy accessor still works
because upstream runs outside the scoped boundary) and the new scoped call.
No other callers (`grep -rn 'new SkillStore'` verified).

## 4. Change risks

- **R1 — upstream behavior change.** Making `AGENT_ROOT` lazy moves evaluation
  from module load to constructor. Upstream calls `new SkillStore()` at
  `src/index.ts:119` after `AGENT_ROOT` is already read at :99 anyway; no
  observable default change. Mitigation: an upstream test that imports the
  module with a dirty `PI_CODING_AGENT_DIR` then constructs with no options —
  lazy path resolves the same value.
- **R2 — prompt isolation.** `hasSkills:true` must only be emitted when a
  non-empty absolute `layout.skillsDir` is supplied. A host that omits it sees
  `hasSkills:false` exactly as today — default behavior unchanged (additive).
- **R3 — project axis.** `projectSkillsDir:null` + `projectName:null` is not
  drift: the tenant root replaces the project dimension (#7 不做). The tool's
  optional `target:"project"` argument must be **rejected** in scoped (not
  silently routed to the scope root), with a stable code, so a host cannot
  believe it wrote a project skill when it wrote a scope skill.
- **R4 — capability declaration.** `capabilities.skills` is deliberately NOT
  added: the fork declares only capabilities whose absence the host can warn
  about via C6. `hasSkills` in the prompt policy is the declaration surface
  here; a host that needs a manifest flag can add one in its own contract when
  a product depends on tenant skills. Adding it now would violate the second
  gate (no real consumer yet).

## 5. Ship order

1. PR-1: upstream lazy `AGENT_ROOT` divergence + upstream test (no scoped change).
2. PR-2: scoped wrapper + layout + entry + tests (#1/#2 + listSkills #11).
3. Tracker verdict flips with dates in both PRs.

## 6. Host reachability

The host does NOT need a new contract field to consume this slice: `layout`
is already host-computed, and `hasSkills` already exists in the prompt policy.
When a product depends on tenant skills, the host adds its own manifest warning
(C6 pattern) in its own repo — see `WIRING-CONTRACT.md` §5.
