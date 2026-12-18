# CAP-43 — Skill discovery (`resources_discover`) + startup migration

| Field | Value |
|---|---|
| **Verdict** | **split** — see `TASKS.md` #2. Two sub-surfaces with opposite verdicts; the breakdown is in §8, the pointer stays one row. |
| **Multi-tenant** | `resources_discover`: **applicable-with-constraint**. Migration: **redundant** (F3 — no real gap). |
| **Upstream surface** | `src/index.ts:82-90` (`resources_discover` → `resolveProjectSkillDiscovery`), `src/index.ts:303` (`migrateLegacySkills`), `src/index.ts:304` (`ensureDiscoveredRoots`, mkdir-only; 方法定义 `src/store/skill-store.ts:204-209`) |
| **Fork state today** | discovery: registered at `src/scoped/entry.ts:675` (gated by `skillsEnabled`); migration: none (redundant, 不做) |
| **Enablement** | discovery: `pi.on("resources_discover")` returning `{ skillPaths: [layout.skillsDir] }`, gated by `config.skillsEnabled`; migration: n/a |
| **Design record** | `docs/fork/SKILLS-WIRING-DESIGN.md` §1 item 4 |

## 1. What it does

Two independent things share this upstream surface:

1. **`resources_discover`** — the Pi runtime fires this hook on session start and
   on reload (`node_modules/@earendil-works/pi-coding-agent/dist/core/agent-session.js:1670`,
   `extendResourcesFromExtensions`). A registered handler returns extra
   `skillPaths` / `promptPaths` / `themePaths` for the runtime to load. Upstream
   uses it to advertise its generated skills directory.
2. **Startup file management** — `migrateLegacySkills` (`src/index.ts:303`,
   defined at `src/store/skill-store.ts:211-234`) is the actual migration: it
   copies a legacy skills directory and flattens top-level `SKILL.md` files into
   `<slug>/SKILL.md`. `ensureDiscoveredRoots` (`src/index.ts:304`, defined at
   `skill-store.ts:204-209`) only `mkdir`s the configured roots.

They are unrelated: one is a runtime callback, the other filesystem upkeep.

## 2. Is it applicable to a multi-tenant fork?

**Split verdict — the two halves answer differently.**

- **`resources_discover` → applicable-with-constraint.** The hook is fired by the
  *Pi runtime*, not by host code, so it reaches a scoped tenant exactly the way it
  reaches upstream. A scoped handler must not reuse `resolveProjectSkillDiscovery`
  (it reads `projectsMemoryDir` and the global skills dir — both host-removed
  axes), but the return shape `{ skillPaths }` is trivially expressible: the
  tenant has exactly one root, `layout.skillsDir`.
- **Migration → redundant (F3).** Both calls can run in a tenant: all six
  `SkillStoreOptions` are injected by `src/scoped/tenant-core.ts:147-154`, so no
  `AGENT_ROOT`/env/home axis is read (F2 passes). No real gap remains:
  `ensureDiscoveredRoots` only `mkdir`s, and the write path already creates its
  directories (`skill-store.ts:440-441`, `:925-927`) while the read path returns
  `[]` when the root is absent (`:831`); `migrateLegacySkills` has no source —
  scoped `create` writes `<slug>/SKILL.md` (`:440-454`), root-level `.md` is
  already scanned as a skill (`:805`, `:856`), and `legacySkillsDir ===
  globalSkillsDir` makes the legacy copy a source=target noop. Re-open if a
  flat-layout skill producer appears.

## 3. Fork state today

Discovery is wired: `src/scoped/entry.ts:675` registers
`pi.on("resources_discover", async () => ({ skillPaths: [layout.skillsDir] }))`
inside `mount()`, behind the same `skillsEnabled` gate as `registerSkillTool`
(`:660`). `SkillStore` is rooted at `layout.skillsDir`, so the announced path is
the tenant's own root — no global or project axis. Migration is not wired
(redundant, F3 — 不做). Pinned by `tests/scoped/skills.test.ts` cases 7–8 (default tenant gets one
handler returning only the tenant root; `skillsEnabled:false` gets none).

## 4. What is missing

`none` at the capability level. The discovery half is wired; the migration half
is 不做 as **redundant** (F3 — no data to migrate; see §2). A host that renders
"available skills" from Pi's loaded resource set
will now see this tenant's skills; a host that uses its own surface (agent-chat
`session.ts:271-303`) still lists them itself — that is the host's slice, not a
fork blocker.

## 5. How to turn it on

`config.skillsEnabled` — the same gate as `registerSkillTool` (`entry.ts:660`).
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

Wired at `src/scoped/entry.ts:675` inside `mount()`, beside
`registerSkillTool(observedPi, skillStore)` (`:660`), behind the same
`skillsEnabled` flag. When enabled:

```ts
pi.on("resources_discover", async () => ({ skillPaths: [layout.skillsDir] }));
```

When disabled the handler is not registered at all, so Pi's `hasHandlers`
short-circuit (`agent-session.js:1670`) still holds. Only the tenant's own
`layout.skillsDir` is announced — no global skills dir (which would point at the
host's `~/.pi/agent`), no project axis (#7 不做). Migration is intentionally
absent. Tests: `tests/scoped/skills.test.ts` cases 7–8.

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

What remains genuinely rejected is only the migration half, and the class is
**redundant** (F3), not forced `not-applicable`: the calls are runnable (all dirs
are injected — §2) but there is no gap to fill. The earlier "no `AGENT_ROOT`
legacy path" reason mislabelled an F3 failure as F2 and was corrected on
2026-12-18. Re-open only if a producer of flat-layout skills appears.
