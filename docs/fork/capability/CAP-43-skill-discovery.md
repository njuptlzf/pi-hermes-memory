# CAP-43 — Skill discovery (`resources_discover`) + startup migration

| Field | Value |
|---|---|
| **Verdict** | **split** — see `TASKS.md` #2. Two sub-surfaces with opposite verdicts; the breakdown is in §8, the pointer stays one row. |
| **Multi-tenant** | `resources_discover`: **applicable-with-constraint**. `ensureDiscoveredRoots`: **not-applicable** (forced). |
| **Upstream surface** | `src/index.ts:85-91` (`resources_discover` → `resolveProjectSkillDiscovery`), `src/index.ts:305` (`ensureDiscoveredRoots`) |
| **Fork state today** | `none` for both — no `resources_discover` handler under `src/scoped/`, no migration call |
| **Enablement** | discovery: `pi.on("resources_discover")` returning `{ skillPaths: [layout.skillsDir] }`, gated by `config.skillsEnabled`; migration: n/a |
| **Design record** | `docs/fork/SKILLS-WIRING-DESIGN.md` §1 item 4 |

## 1. What it does

Two independent things share this upstream surface:

1. **`resources_discover`** — the Pi runtime fires this hook on session start and
   on reload (`node_modules/@earendil-works/pi-coding-agent/dist/core/agent-session.js:1670`,
   `extendResourcesFromExtensions`). A registered handler returns extra
   `skillPaths` / `promptPaths` / `themePaths` for the runtime to load. Upstream
   uses it to advertise its generated skills directory.
2. **`ensureDiscoveredRoots`** — a startup migration that moves skills out of
   legacy paths derived from `AGENT_ROOT`.

They are unrelated: one is a runtime callback, the other a filesystem migration.

## 2. Is it applicable to a multi-tenant fork?

**Split verdict — the two halves answer differently.**

- **`resources_discover` → applicable-with-constraint.** The hook is fired by the
  *Pi runtime*, not by host code, so it reaches a scoped tenant exactly the way it
  reaches upstream. A scoped handler must not reuse `resolveProjectSkillDiscovery`
  (it reads `projectsMemoryDir` and the global skills dir — both host-removed
  axes), but the return shape `{ skillPaths }` is trivially expressible: the
  tenant has exactly one root, `layout.skillsDir`.
- **`ensureDiscoveredRoots` → not-applicable (forced).** It migrates legacy paths
  derived from `AGENT_ROOT`. Tenant roots are host-computed, so there is no legacy
  path to migrate from — the same forced constraint as backlog #20.

## 3. Fork state today

`grep -rn "resources_discover" src/scoped/` → no hits. `SkillStore` is rooted at
`layout.skillsDir` and works without any discovery announcement, which is why the
gap has not hurt day-to-day: `skill_manage` and `listSkills()` reach the same
files. What is missing is only the *announcement* to Pi's resource loader.

## 4. What is missing

Only the scoped handler: register `pi.on("resources_discover")` at `mount()`,
return `{ skillPaths: [layout.skillsDir] }` when `skillsEnabled`, do not register
otherwise. No `projectsMemoryDir`, no `ctx.cwd` use, no migration.

## 5. How to turn it on

`config.skillsEnabled` — the same gate as `registerSkillTool` (`entry.ts:436`).
With it false, skip registration entirely rather than returning an empty list:
not registering keeps the runtime's `hasHandlers` short-circuit
(`agent-session.js:1670`), and an empty `skillPaths` with no handler is
behaviourally identical.

## 6. What capability it adds

Skills become visible to Pi's own resource enumeration in addition to being
callable through `skill_manage`. For a host that renders "available skills" from
the runtime rather than from the provider's tool, this is the difference between
an empty list and the tenant's actual skills. It does **not** add skill CRUD —
that is #1, already shipped.

## 7. How the code implements it

Not implemented. Intended site: `src/scoped/entry.ts` inside `mount()`, beside
`registerSkillTool(observedPi, skillStore)` (`:436`), behind the same
`skillsEnabled` flag.

## 8. If not supported: why — and why half of it was wrong

This record previously returned a single **rejected** verdict for both halves,
arguing "discovery belongs to the host". **That argument was wrong.** The
`resources_discover` hook is fired by the Pi runtime on every session start, not
by host code, so "the host never calls it" is not a constraint at all — searching
the host's source for the string finds nothing because the string lives in the
runtime, not the host.

The mistake is exactly the shape `WIRING-CONTRACT.md` §3.3 rule 7 now forbids:
collapsing a surface that has one forced sub-surface and one expressible
sub-surface into a single "不做", which silently discards the expressible half.

What remains genuinely rejected is only the migration half, and only because
`AGENT_ROOT`-derived legacy paths have no equivalent under host-computed tenant
roots.