# Capability record template (CAP-xx)

Every capability record in this directory uses this shape. The index that reads
them is [`../CAPABILITY-INDEX.md`](../CAPABILITY-INDEX.md). Fields exist to answer
seven questions in a fixed order, so a reader can compare two capabilities
without re-learning the layout.

## Header table

| Field | Meaning |
|---|---|
| **Multi-tenant** | `applicable` / `applicable-with-constraint` / `not-applicable` |
| **Upstream surface** | Where upstream implements it (`file:line`) |
| **Fork state today** | Where the fork mounts/consumes it, or `none` |
| **Enablement** | The knob that turns it on, and where it is read |
| **Verdict** | **A pointer, never a decision**: `→ TASKS #NN`. Status, the named constraint and the re-open condition are written once, in that row. If the capability is wired and has no backlog row, write `— (wired)`. |
| **Design record** | Link to the deep record, or `this file` |

**Do not adjudicate status in this file.** Two files both claiming a verdict is
how the fork ended up with three copies of the same fact. The TASKS row is the
authority; this record explains *how* the capability works or would work.

## Body sections — answer in this order

1. **What it does** — one paragraph, host-expected behavioral language. No
   mechanism names for the capability itself.
2. **Is it applicable to a multi-tenant fork** — verdict first, then the
   classification: *forced* (upstream path structurally unusable: import-time
   env/homedir, subprocess, project axis, inert RPC command, host-never-passed
   model), *unforced drift* (a defect, not a defer reason), *additive* (new
   option in a fork-owned type), or *not-applicable* (no tenant-safe equivalent
   exists, or the carrier makes it meaningless/unsafe).
3. **Fork state today** — exact `file:line` for what is mounted and what is not.
   No "probably" and no stale anchors: re-check after writing.
4. **What is missing** — the concrete gap: a code path, a host field, a
   consumer, or `none`.
5. **How to turn it on** — knob name → consumer site → default. If it is
   always-on, say so and name the opt-out.
6. **What capability it adds** — before/after in user-visible terms, and the
   measurement face (`promptSection()` / `memory_search` / `session_search` /
   capability boolean / handle method).
7. **How the code implements it** — call chain with real shapes; name the fork
   file if new, and whether any upstream file is touched (target: none).
8. **If not supported: why** — only for `not-applicable`/`rejected`/`deferred`.
   Name the exact constraint, not a preference. "The host does not call it yet"
   is never a reason.

## Rules

- Every behavioral claim needs a `file:line`. A capability with no locator is a
  claim, not a record.
- Status lives in `docs/fork/TASKS.md` for backlog rows; this directory records
  *implementation facts*, not scheduling.
- New upstream capabilities get a new CAP record plus a row in the index — the
  index is the only entry point, so an unindexed record is invisible.
- Never write a second copy of a deep design record's content. Point at it.
