# CAP-34 — Standing instructions (user-pinned rules)

| Field | Value |
|---|---|
| **Verdict** | TASKS #8 — pointer only; the fact lives in `TASKS.md`. |
| **Multi-tenant** | applicable (user-level file) |
| **Upstream surface** | `src/store/standing-instructions.ts`; `<standing-instructions>` block |
| **Fork state today** | `layout.standingFile`; rendered last in `promptSection()` |
| **Enablement** | `config.standingInstructionsEnabled` / `tuning.standingInstructions` |
| **Design record** | `docs/fork/P5-STANDING-DESIGN.md` |

## 1. What it does

Injects a short list of user-authored rules into **every** request, labelled as
the user's own directive, so a prohibition ("never use emojis", "always answer in
Chinese") holds without the user repeating it or the model choosing to search.

## 2. Is it applicable to a multi-tenant fork?

**Applicable, and placement was the hard part.** The rules belong to the *person*,
not the scope, so the file sits beside `USER.md` at the user level
(`profileDir`), falling back to the scope's memory dir when there is no shared
root. Keeping it per-scope would have been circular: "a rule pinned for this
course" has no meaning when the rule is about how the person wants answers.

## 3. Fork state today

- `roots.ts:132-133` — `standingFile = join(profileDir ?? memoryDir, STANDING_FILE)`,
  absolute (a bare name would resolve against `process.cwd()` and be shared by
  every tenant — P5 §4.1 finding D2).
- Built only when enabled, lazy-loaded once, rendered **last** in
  `promptSection()` (after policy and profile, so it reads as the final word).
- **No write surface** is mounted (CAP-14): authoring is the user's or host's.
- `tests/scoped/standing.test.ts` (8 cases).

## 4. What is missing

`none` for injection. Authoring UI is host-side by design.

## 5. How to turn it on

`config.standingInstructionsEnabled` (Chain A) or `tuning.standingInstructions`
(fork-owned switch, because upstream's field is config-file-bound and unreachable
from a multi-tenant host).

## 6. What capability it adds

Measured gap: the automatic retrieval router is English-only, so Chinese prompts
like `我们之前是怎么处理 migrations 的` do **not** trigger retrieval — the
automatic channel is effectively off for a Chinese host. And `MEMORY.md` is
recalled only if the model searches; auto-retrieval labels results "context, not
instructions" and demotes them (`policy.ts:52-54`).

After: pinned rules are present in every prompt as directives.

Measurement face: `promptSection()` content.

## 7. How the code implements it

```
promptSection() → policy block → profile block → standing block (last)
StandingInstructions constructed iff enabled → lazy read of standingFile
```

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported.
