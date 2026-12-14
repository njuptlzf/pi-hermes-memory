# CAP-08 — `/memory-skills` (list procedural skills)

| Field | Value |
|---|---|
| **Verdict** | TASKS #11 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable-with-constraint (command inert; handle method instead) |
| **Upstream surface** | `src/handlers/skills-command.ts:1261` (`registerSkillsCommand`) |
| **Fork state today** | `handle.listSkills()` at `entry.ts:232` |
| **Enablement** | gated by `config.skillsEnabled` |
| **Design record** | `docs/fork/SKILLS-WIRING-DESIGN.md` |

## 1. What it does

Lists the procedural skills available to this tenant: global, project, and
external skills, with their commands and metadata.

## 2. Is it applicable to a multi-tenant fork?

**Yes, via the handle, not the command.** The command form has no consumer in
  the deployed host (dispatch works; `ctx.ui` output needs a renderer), so
the command form is rejected. The rpc-equivalent surface is a handle method —
the same route taken for `/memory-pin` and `/memory-consolidate`.

Unlike `/memory-insights` (#10), this one *does* carry unique information: the
skill index is produced by the `SkillStore`, and no other mounted tool lists it.

## 3. Fork state today

- `entry.ts:232` — `listSkills(): Promise<readonly SkillIndex[]>`, scope-filtered
  to this tenant root, `no project axis`.
- Tests: `tests/scoped/skills.test.ts` covers two-tenant isolation and
  `listSkills()` staying functional when the tool is gated off (parity with
  upstream, which builds the store unconditionally and gates only registration).

## 4. What is missing

`none` on the fork. The host-side call site is the host repo's slice.

## 5. How to turn it on

`config.skillsEnabled` (Chain A). When false, `skill_manage` is not mounted and
`hasSkills` is false; `listSkills()` still works (it reads the store, not the
tool), matching upstream's registration/store split.

## 6. What capability it adds

Before: no way to enumerate the tenant's skills.
After: a host can present the tenant's skill inventory without reading the
directory itself.

Measurement face: `handle.listSkills()` results.

## 7. How the code implements it

```
handle.listSkills()
  → skillStore.list()  (SkillStore rooted at layout.skillsDir)
```

Upstream files touched: `src/store/skill-store.ts` (the lazy-root divergence,
already registered).

## 8. If not supported: why

Not applicable — supported. Only the TUI command form is rejected (no consumer for its output).
