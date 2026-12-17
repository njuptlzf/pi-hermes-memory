# PROJECT MEMORY DESIGN — host-injected project axis (TASKS #7) and `/memory-switch-project` (TASKS #14)

| Field | Value |
|---|---|
| Status | as-built, 2026-12-17 |
| Authority | `TASKS.md` rows #7 / #14 (status, constraint, re-open). This file is the implementation contract only. |
| Records | `capability/CAP-36-project-axis.md`, `capability/CAP-10-switch-project-command.md` |
| Upstream files changed | **none** — no `divergences.json` entry |
| Fork files changed | `src/scoped/entry.ts`, `src/scoped/switch-project-command.ts` (new), `tests/scoped/commands.test.ts`, `tests/scoped/phantom-hints.test.ts`, `tests/scoped/project-memory.test.ts` (new) |

## 1. Constraint that shaped the design

The project axis exists upstream (`src/project.ts`, `projects-memory/<project>`,
`target:"project"`), but three of its lines cannot run inside a tenant:

- `resolveProjectsRoot()` joins `AGENT_ROOT` (`src/paths.ts:59-62`).
- `detectProject()` falls back to `os.homedir()` and `process.cwd()` when no cwd is
  passed (`src/project.ts:100-101`).
- The listing command's notice echoes `process.cwd()` (`src/handlers/switch-project.ts:70`).

What the fork replaces is **the resolution step only**: the host names the project.
Everything after the path — bucket layout, `§` counting, the `target:"project"`
routing, the policy line — is upstream code running unchanged.

The axis is **not** a shared dimension: `layout.projectsRoot` sits inside the tenant
root (`src/scoped/roots.ts:56-57,132`), and the scope key stays
`{userId, productId, qual}` (`src/scoped/provider.ts:42`). One tenant can therefore
hold several project buckets without ever sharing one with another tenant.

## 2. Contract

### Port (additive)

```ts
// src/scoped/entry.ts:290 — ScopedHermesOptions
/** One path segment naming a project bucket under this tenant's projectsRoot. */
readonly project?: string;

// src/scoped/provider.ts:54 — ProviderContext (npm provider descriptor)
/** The project this session belongs to, named by the host (backlog #7). */
readonly project?: string;
```

The provider port is not a second design: it is the same field, forwarded verbatim
(`provider.ts:200`) and advertised as `capabilities.projectAxis`
(`provider.ts:135,178`) so a host that owns a project concept can detect a provider
that would leave `target:"project"` silently inert. Without the flag the capability
claim and `open()`'s behaviour would disagree — the same defect class as claiming
`sharedProfile` while dropping `sharedRoot`.

Semantics: `undefined` or `""` → no project bucket, behaviour identical to the
pre-change build (byte-identical guide text, `hasProjectStore:false`, tool answers
"No project memory is available (no project detected)."). A non-empty string that is
not exactly one path segment (`.`/`..`, any `/` or `\`, a drive prefix) throws
`SCOPED_PROJECT_SLUG_INVALID` from `open()` — before any tenant core is acquired, so
a rejected value cannot leave the root claimed. One segment cannot escape
`projectsRoot`, so no second containment check is needed. A silent rebind would put
a host typo's writes in an unnamed bucket.

### Handle

```ts
readonly project: string | null;              // entry.ts:343
readonly projectStore: MemoryStore | null;    // entry.ts:345
```

`erase()` also removes the project bucket, because it lives under the tenant root it
already deletes.

## 3. Call chain (as built)

```
openScopedHermesMemory(storageRoot, options)
  ├─ openWithRoots(options, roots)
  │    ├─ normalizeProjectSlug(options.project)   // pure, BEFORE the core is acquired   entry.ts:409-419
  │    ├─ acquireTenantCore(options, roots)       // view refcount; core may be shared
  │    ├─ projectStore = project === null ? null
  │    │                 : new MemoryStore({ ...config, memoryDir: path.join(layout.projectsRoot, project) })   entry.ts:441
  │    ├─ projectStore?.setRepairHint(SCOPED_PROJECT_REPAIR_HINT)
  │    ├─ if (project !== null) mkdirSync(<projectsRoot>/<slug>, { recursive: true })   entry.ts:447
  │    │     forced: MemoryStore.saveToDisk writes its temp dir inside memoryDir (memory-store.ts:997)
  │    └─ promptSection() → buildScopedMemoryPolicy({ ..., hasProjectStore: projectStore !== null })   entry.ts:561
  └─ mount():
       registerMemoryTool(observedPi, store, () => projectStore, dbManager, () => project,
                          undefined, SCOPED_SYNC_HINTS)                        entry.ts:645-652
       registerInsightsCommand(observedPi, store, () => projectStore, () => project, dbManager)        entry.ts:692
       registerSwitchProjectCommand(pi, { projectsRoot: layout.projectsRoot, project })                entry.ts:697
       registerLearnMemoryCommand(pi, scopedLearnOverrides(projectStore !== null))                     entry.ts:702
       registerPreviewContextCommand(..., () => projectStore, () => project, config, standingStore)    entry.ts:703
```

`bindProjectFromCwd` is deliberately passed as `undefined`: the host owns project
resolution (`AGENTS.md` §Porting — the forced line is resolution, not storage), and
injecting an upstream cwd binder would reintroduce `process.cwd()` inside a tenant.

Read surface after binding (all upstream, unchanged): `memory_add` /
`memory_search` / `memory_get` accept `target:"project"` (`src/tools/memory-tool.ts:366-372,481`),
`buildDirectReviewUserPrompt` receives `currentProject`, and
`buildScopedMemoryPolicy` renders `- project: conventions tied to the current project`.

## 4. Impact surface

| File | Change | Callers / notes |
|---|---|---|
| `src/scoped/entry.ts` | `project` option, `normalizeProjectSlug`, project `MemoryStore`, `mkdirSync`, handle fields, five mount calls, guide override filter, lock-handle release | `provider.ts:open()` builds the options field by field (`provider.ts:190-201`); `openScopedHermesMemory` is the only entry |
| `src/scoped/provider.ts` | `ProviderContext.project` (`:54`), forwarding (`:200`), `capabilities.projectAxis` (`:135,178`) | the npm provider descriptor is how a host actually opens a tenant; without this hop the field existed but was unreachable |
| `tests/scoped/provider.test.ts` | **new case** — project named through the port reaches `promptSection()`; unnamed stays inert; capability claim matches | pins the port, not just the entry |
| `src/scoped/switch-project-command.ts` | **new** — `registerSwitchProjectCommand(pi, { projectsRoot, project })` | called only from `entry.ts:697` |
| `tests/scoped/commands.test.ts` | ported command set 6 → 7, excluded set 3 → 2, guide no longer must omit the switch command | pins registration surface |
| `tests/scoped/phantom-hints.test.ts` | drops `/memory-switch-project` from the phantom list; box/spacing assertions unchanged | pins the no-project guide text |
| `tests/scoped/project-memory.test.ts` | **new**, 6 cases | e2e over temp tenant roots |

No signature in `src/store/`, `src/tools/` or `src/handlers/` changed. Two fork-owned
types gained an **optional** field (`ScopedHermesOptions.project`,
`ProviderContext.project`) and the capability record gained an optional flag
(`projectAxis`), so no existing caller changes shape; a host that never names a
project sees the pre-change behaviour.

## 5. Decisions and risks

- **D1 — default preserved.** Without `project`, every observable (guide text,
  policy block, tool error string, `hasProjectStore`) is identical to the previous
  build. Aligned, not merely additive: "absent" must not silently mean "projects
  disabled forever", so `hasProjectStore` is derived from the binding rather than
  hardcoded false (`entry.ts:564,630`).
- **D2 — the learn guide's `Targets:` line is conditional.** Upstream's guide lists
  the four memory targets; a tenant with a bound project legitimately has a fifth.
  The override is filtered by `scopedLearnOverrides(hasProject)` (`entry.ts:199`), so
  the no-project text stays byte-identical — `phantom-hints.test.ts` pins both.
- **D3 — lock-handle lifecycle (Windows).** A Markdown mutation opens an
  `AtomicLockCoordinator` DB one directory above the file
  (`src/store/markdown-mutation-lock.ts:14-15`), i.e. at
  `<projectsRoot>/.pi-hermes-locks.sqlite` — outside what the tenant core tracks.
  The view closes it on `erase` (`entry.ts:825`) and on the last-view `dispose`
  (`entry.ts:840`); closing it per-view would drop a live handle another view holds,
  and not closing it at all makes `rmSync` of the tenant root fail with EPERM.
- **D4 — `skillStore.projectSkillsDir` stays `null`.** Upstream's project skills dir
  is a filesystem path derived from the project's *working directory*; a slug is not
  a path, and the host owns the filesystem. Project-scoped skill discovery therefore
  remains covered by #2's discovery half (unrelated to this change).
- **D5 — slug validation runs before acquisition.** See §2: `normalizeProjectSlug`
  is pure and called ahead of `acquireTenantCore`, because a throw past that point
  would leave the root claimed with an open SQLite handle (the same class of leak
  the lock-handle note in D3 describes).

## 6. Test evidence (2026-12-17)

- `node_modules/.bin/tsc --noEmit` — clean.
- `tests/scoped/project-memory.test.ts` — 6/6: inert without the option; writes
  `<projectsRoot>/<slug>/MEMORY.md` and advertises `- project: conventions tied to
  the current project`; two bound views of one tenant root stay apart; invalid slug
  throws; command lists buckets and names the binding; empty tenant says so.
- `tests/scoped` + `tests/fork` — 213/213 pass.
- `tests/fork/docs-sync.test.ts` — green after the tracker/index updates.
- `tests/scoped/provider.test.ts` — 7/7, including the port case added with the
  `ProviderContext.project` hop (capability claim, forwarded value, inert default).

## 7. Deliberately not done

- **No real switch.** `registerSwitchProjectCommand` upstream only lists; a command
  that rebinds a live view would be a capability upstream does not have
  (`AGENTS.md` rule 2). Rebinding is a host action: open a view with a different
  `options.project`.
- **No cwd-derived binding.** See §3.
- **No new core dimension.** The bucket is a path under the tenant root, not a new
  isolation key.
