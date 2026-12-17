# CAP-36 — Project memory axis (host-injected project)

| Field | Value |
|---|---|
| **Verdict** | → TASKS #7 — pointer only; status, constraint and re-open condition live in `TASKS.md`. |
| **Multi-tenant** | applicable-with-constraint (the host names the project; the bucket stays under the tenant root) |
| **Upstream surface** | `src/project.ts` (`detectProject`), `projectStoreRef` / `ProjectNameRef`, `projects-memory/<project>`, `memory_add{target:"project"}` |
| **Fork state today** | wired — `ScopedHermesOptions.project` (`entry.ts:290`) → `MemoryStore` at `<tenant root>/projects/<slug>` (`entry.ts:441`); the npm provider port carries the same value as `ctx.project` (`provider.ts:54`, forwarded at `provider.ts:200`) |
| **Enablement** | `ScopedHermesOptions.project` (one path segment, optional) — or `ProviderContext.project` through `provider.open()`; advertised as `capabilities.projectAxis` (`provider.ts:135,178`) |
| **Design record** | `docs/fork/PROJECT-MEMORY-DESIGN.md` |

## 1. What it does

Upstream keeps one memory bucket per project under `projects-memory/<project>` and
routes the `project` memory target there. The fork keeps the storage shape and the
routing; only the step that *discovers* the project name moves to the host.

## 2. Wire shape

```ts
openScopedHermesMemory(storageRoot, { ...options, project: "conventions" })
// or through the npm provider descriptor — same field, one hop out:
provider.open({ storageRoot, project: "conventions" })   // ProviderContext.project
```

- `project` omitted → `projectStore` is `null`, `hasProjectStore:false`, and the
  memory tool answers "Project memory is not available (no project detected)."
- `project` present → `new MemoryStore({ ...config, memoryDir: <projectsRoot>/<slug> })`,
  created if missing on open (`entry.ts:447`), and passed to
  `registerMemoryTool`, `registerInsightsCommand`, `registerPreviewContextCommand`
  and `promptSection()` as the project ref (`entry.ts:645-703`).
- Invalid slug (not one path segment) → `open()` throws
  `SCOPED_PROJECT_SLUG_INVALID` before any tenant core is acquired; a slug is one
  segment, so `path.join(projectsRoot, slug)` cannot leave the tenant root.

## 3. What was forced

| Upstream line | Why unusable | Substitute |
|---|---|---|
| `resolveProjectsRoot()` joins `AGENT_ROOT` (`paths.ts:59-62`) | tenant root is host-computed | `layout.projectsRoot` (`roots.ts:56-57,132`) |
| `detectProject()` default cwd / `os.homedir()` (`project.ts:100-101`) | reads the process's own home and cwd | host passes `options.project`; the binder is passed as `undefined` |
| notice echoes `process.cwd()` (`switch-project.ts:70`) | process cwd is not the tenant | view binding (see CAP-10) |

Nothing else diverges: bucket layout, `§` counting, the policy line
(`- project: conventions tied to the current project`) and `target:"project"`
routing are upstream code.

## 4. Risks and limits

- **Lock handle outside the core.** The project store's Markdown mutation lock opens
  `<projectsRoot>/.pi-hermes-locks.sqlite` (`markdown-mutation-lock.ts:14-15`), which
  no tenant core owns. It is closed on `erase` (`entry.ts:822`) and on the last-view
  `dispose` (`entry.ts:837`); without that, Windows refuses to remove the tenant root.
- **Seed on open.** `MemoryStore.saveToDisk` writes its temp dir inside `memoryDir`
  (`memory-store.ts:997`), so the bucket directory is created at open time
  (`entry.ts:447`), not at first bind.
- **Project skills stay out.** `skillStore.projectSkillsDir` needs a filesystem path,
  not a slug; it stays `null` (TASKS #2 covers skill discovery separately).
- **No detection, no cwd.** A tenant never guesses a project from `process.cwd()` or
  a homedir — a host that wants cwd semantics computes the slug itself.

## 5. Tests

`tests/scoped/project-memory.test.ts` (6 cases): inert without the option; write +
advertise with it; two views of one tenant root stay apart; invalid slug throws;
`/memory-switch-project` lists the bucket and names the binding; empty tenant says
"No project memories found".
