# CAP-08 — `/memory-skills` (list procedural skills)

| Field | Value |
|---|---|
| **Verdict** | TASKS #11 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable-with-constraint |
| **Upstream surface** | `src/handlers/skills-command.ts:1261` (`registerSkillsCommand`) |
| **Fork state today** | `handle.listSkills()` at `entry.ts:232` |
| **Enablement** | gated by `config.skillsEnabled` |
| **Design record** | `docs/fork/SKILLS-WIRING-DESIGN.md` |

## 1. What it does

Lists the procedural skills available to this tenant: global, project, and
external skills, with their commands and metadata.

## 2. Is it applicable to a multi-tenant fork?

**Yes — wired, in three shapes.** The command lists this tenant's
`layout.skillsDir`; the `skill_manage` tool lets the agent read/write there;
`handle.listSkills()` serves the host and tests. Command registration is
mode-independent — the earlier "command inert / handle instead" wording was
the same false premise (corrected 2026-12-15).

## 3. Fork state today

Command + tool both mounted (`entry.ts` §9 and the tool block); `config.skillsEnabled` gates the tool exactly as upstream gates `index.ts:345`. TASKS #11 = 已发布.

## 4. What is missing

Nothing.

## 5. How to turn it on

`config.skillsEnabled` (default true) gates the **tool**; the command lists whatever the tenant store holds.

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

n/a — the command is supported (see §2). Status is kept in TASKS #11.
