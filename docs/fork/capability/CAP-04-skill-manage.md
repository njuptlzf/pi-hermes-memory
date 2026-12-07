# CAP-04 — `skill_manage` (procedural skills)

| Field | Value |
|---|---|
| **Status** | wired — released in `0.12.0-scoped.3` (PR #73, `48aa25a`) |
| **Multi-tenant** | applicable-with-constraint (one forced edit: lazy `resolveAgentRoot()`) |
| **Upstream surface** | `src/tools/skill-tool.ts:92` (`registerSkillTool`), store `src/store/skill-store.ts` |
| **Fork state today** | gated by `config.skillsEnabled` at `entry.ts:436` |
| **Enablement** | `config.skillsEnabled` (upstream field) + `layout.skillsDir` (host-computed) |
| **Design record** | `docs/fork/SKILLS-WIRING-DESIGN.md` |

## 1. What it does

Lets the model create, read, update and delete **procedural skills** — reusable
how-to documents (`SKILL.md`) scoped to this tenant. Skills are durable
instructions the model writes for itself, distinct from memory entries (facts)
and standing instructions (user-pinned rules).

## 2. Is it applicable to a multi-tenant fork?

**Yes, with one forced constraint.** Upstream `skill-store.ts` imports
`AGENT_ROOT` at import time (via `paths.ts:5`), which an in-process host forbids.
The minimal edit makes resolution lazy — `resolveAgentRoot()` inside the
constructor — after which the whole upstream tool chain becomes import-safe and
is **reused directly** (no fork-owned tool wrapper). Every directory comes from
`layout.skillsDir`, so no host-global skill path is touched.

This is the fork's worked example of "minimise the forced surface": fork the
boundary, keep the engine.

## 3. Fork state today

- `entry.ts:436` — `if (skillsEnabled) registerSkillTool(observedPi, skillStore)`.
- `skillsEnabled` is computed once from `config.skillsEnabled` (`entry.ts:276`)
  and feeds **both** the mount and `hasSkills` (`entry.ts:361`), so the prompt
  cannot advertise a tool that is not mounted.
- `handle.listSkills()` (`entry.ts:232`) is the rpc-equivalent of the inert
  `/memory-skills` command.
- Divergence: `src/store/skill-store.ts` flipped planned → applied in
  `divergences.json`.

## 4. What is missing

`none` at the capability level. Host-side dependency bump and the host's call
surface for `listSkills()` are the host repo's slice, not this fork's.

## 5. How to turn it on

`config.skillsEnabled` (Chain A — upstream field, default `true`), read at
`entry.ts:276`. `layout.skillsDir` is computed by the host and never resolved
from the environment (`roots.ts:131`).

## 6. What capability it adds

Before: no skills; `skillsDir` was a computed-but-unread field and `hasSkills`
was a hardcoded `false`.
After: the model can author procedures that persist per tenant and appear in its
prompt as skills, isolated between tenants.

Measurement face: `tests/scoped/skills.test.ts` — 4 cases (tenant root, CRUD
roundtrip, two-tenant isolation, import-time env safety) plus cases 5–6 for the
switch and `listSkills()` parity.

## 7. How the code implements it

```
entry.mount
  → if (skillsEnabled) registerSkillTool(observedPi, skillStore)   entry.ts:436
      → upstream tool (unmodified) → SkillStore(layout.skillsDir, ...)
      → constructor calls resolveAgentRoot() lazily (not at import)
```

Upstream files touched: `src/store/skill-store.ts` only (registered in
`divergences.json`, `applied`).

## 8. If not supported: why

Not applicable — supported.
