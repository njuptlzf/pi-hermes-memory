# CAP-10 — `/memory-switch-project`

| Field | Value |
|---|---|
| **Verdict** | → TASKS #14 — pointer only; status, constraint and re-open condition live in `TASKS.md` (split: list face / switch face). |
| **Multi-tenant** | listing: **applicable-with-constraint** (two forced lines) · switching: **not-applicable** (no upstream surface exists to port) |
| **Upstream surface** | `src/handlers/switch-project.ts:16` (`registerSwitchProjectCommand`) |
| **Fork state today** | wired — `src/scoped/switch-project-command.ts:37`, mounted at `entry.ts:697` |
| **Enablement** | `ScopedHermesOptions.project` (decides the "bound to" line); the command itself has no knob |
| **Design record** | `docs/fork/PROJECT-MEMORY-DESIGN.md` §3, §7 |

## 1. What it does

Lists the project memory buckets that exist in **this tenant** and how many entries
each one holds. It does **not** switch anything: upstream
`registerSwitchProjectCommand(pi, config?)` is handed no store and no name ref
(`switch-project.ts:16`), and its 75-line handler only reads directories
(`switch-project.ts:22-37`), counts `§`-delimited entries (`switch-project.ts:56-65`)
and prints a notice. Upstream's entry comment calls it "list project memories"
(`src/index.ts:18`) and the README row reads "List all project memories and their
entry counts" (`README.md:453`); the real project write path is
`memory_add{target:"project"}` (`memory-tool.ts:366-372,481`), covered by CAP-36.

## 2. What was forced

- `resolveProjectsRoot()` joins `AGENT_ROOT` (`paths.ts:59-62`) → replaced by the
  injected `layout.projectsRoot` (`roots.ts:56-57,132`), which sits inside the
  tenant root, so a listing can never cross a tenant boundary.
- The notice's last line was `process.cwd()` (`switch-project.ts:70`) → replaced by
  the view's binding (`project` or "(no project injected by the host)"). The process
  cwd is meaningless in a multi-tenant host and would misreport the bucket.

Everything else is upstream verbatim: same box, same `MEMORY.md` filter, same
`split("\n§\n")` count, same `ctx.ui.notify` channel. Only the empty-state text
("No project memories found…") is upstream's and is true in a tenant that has no
bucket yet.

## 3. As built

```ts
// src/scoped/switch-project-command.ts:37
registerSwitchProjectCommand(pi, { projectsRoot: layout.projectsRoot, project });
```

- `projectsRoot` is the tenant's `<root>/projects`; the command lists its
  directories that contain a `MEMORY.md`.
- `project` names the bucket this view is bound to (CAP-36); when `null` the tail
  says the host injected none.
- Registered beside the other user commands (`entry.ts:697`), independent of any
  storage toggle — visibility follows whatever the host does with `registerCommand`.
- No data is written and no view state changes; rebinding is a host action (open a
  view with a different `options.project`).

## 4. Switch face — absent upstream, stays absent

The handler mutates no ref and receives none, so a "switch" sub-surface has nothing
to port; implementing one would add a capability upstream does not have
(`AGENTS.md` rule 2). A host that wants switching opens a view with another
`options.project` — that is the port's own contract, not this command.

## 5. Tests

`tests/scoped/project-memory.test.ts`:
- lists the bucket created by CAP-36's writer and names the binding;
- prints the empty-state notice on a tenant with no buckets;
`tests/scoped/commands.test.ts` pins the registration surface (7 ported commands,
`/memory-switch-project` among them) and `phantom-hints.test.ts` pins that the
tenant guide no longer calls the command phantom or advertises a machine-wide path.
