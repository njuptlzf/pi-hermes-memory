# CAP-43 — Skill discovery (`resources_discover`) + startup migration

| Field | Value |
|---|---|
| **Verdict** | TASKS #2 (不做) — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | not-applicable (host owns discovery) |
| **Upstream surface** | `src/index.ts:88` (`resources_discover` handler), `ensureDiscoveredRoots` |
| **Fork state today** | `none` — no `resources_discover` under `src/scoped/` |
| **Enablement** | n/a |
| **Design record** | `docs/fork/SKILLS-WIRING-DESIGN.md` |

## 1. What it does

Upstream announces its skill roots to Pi's discovery mechanism and migrates legacy
skill directories into place, so external tooling can enumerate skills.

## 2. Is it applicable to a multi-tenant fork?

**No — not-applicable.** Two reasons:

- **Discovery is host-owned.** In-process, the host decides what resources exist;
  a provider announcing roots would inject provider layout into host discovery.
  The tenant's `layout.skillsDir` is already the only root that matters, and the
  host computes it.
- **Migration has no source.** `ensureDiscoveredRoots` migrates legacy paths that
  are derived from `AGENT_ROOT`; tenant roots are host-computed, so there is
  nothing to migrate from (backlog #20, rejected for the same reason).

## 3. Fork state today

`grep -rn "resources_discover" src/scoped/` → no hits. `SkillStore` is rooted at
`layout.skillsDir` and works without any discovery announcement.

## 4. What is missing

Nothing that should be added. If a future host wants automatic skill discovery,
that is a host-side feature over the directory it already computed.

## 5. How to turn it on

Not applicable.

## 6. What capability it adds

If wired: none — the same skills are already reachable via `skill_manage` /
`listSkills()`.

## 7. How the code implements it

Not implemented.

## 8. If not supported: why

**Rejected because** discovery belongs to the host and legacy migration has no
source directory under host-computed tenant roots. Both are forced constraints,
not preferences.
