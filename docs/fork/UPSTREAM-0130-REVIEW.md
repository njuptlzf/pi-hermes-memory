# Post-merge impact review — upstream 0.13.0 / #331 (2026-12-12)

> **Trigger.** PR #92 (`docs/registration-surface`) went red on
> `Fork delta vs upstream` with `registered 146 · unregistered 13 ·
> stale 0 · moved-upstream 5`. Every offender was under `src/store/` or
> `tests/store/` — none of them touched by that PR. The gate compares the working
> tree to **`upstream/main`**, not to the last merged tag, so two days of upstream
> work surfaced as a red gate on an unrelated docs PR. Upstream had cut
> **`v0.13.0`** in the meantime.
>
> **Decision (user, 2026-12-12).** Full sync first, then merge #92. Not a
> minimal "make CI green" patch: the upstream change rewrites the SQLite driver
> layer the fork's stores sit on.

## Input diff

`v0.12.0` (fork's base, `1588d9e`) → `v0.13.0` (`dd852f8`): **3 commits**, two of
them substantive.

| Commit | What |
|---|---|
| `8fc3f1e` | #326 — project selected Pi custom messages as user input (already absorbed 2026-12-09) |
| `7b013f6` | **#331 — replace `better-sqlite3` with `node:sqlite`.** 20 files, +948/−757 |
| `dd852f8` | release prep for 0.13.0 |

Real change: **one engine refactor**, in the storage driver.

## Q1 — Are wired capabilities affected?

**No.** The refactor is internal to the driver layer; every module the fork
imports kept its public shape. Verified by reading each fork-used export:

| Fork dependency | Change | Verdict |
|---|---|---|
| `src/store/db.ts` → `DatabaseManager`, `isDatabaseClosedError`, `SQLITE_*` | `DatabaseLike` type and the bun/better-sqlite3 loader are removed; all `export`ed names unchanged | **unaffected** |
| `src/store/atomic-lock-coordinator.ts` → `AtomicLockCoordinator` | same: `getDatabaseCtor()` replaced by `openSqliteDatabase()`, public API unchanged | **unaffected** |
| `src/store/sqlite-memory-store.ts` (`searchMemories`, `SqliteMemoryEntry`) | untouched by #331 | **unaffected** |
| `src/scoped/*` direct sqlite use | none — the scoped layer reaches SQLite only through the two modules above | **unaffected** |

`npm run check` passed on the merged tree **before** any scoped edit — the
strongest single signal that no interface broke.

Evidence, all green after the merge: full suite **83/83 files**, `npm run check`
clean, `upstream:check:ci` **145 / 0 / 0 / 0**.

## Q2 — What improved for free?

- **`better-sqlite3` and `@types/better-sqlite3` are gone** from both
  `package.json` and `package-lock.json`. The fork no longer ships a native
  module, so the whole ABI-mismatch class disappears — including the brew-Pi
  recovery path the fork had patched (`207d304`) and the Windows path fixes in
  `sqlite-native.test.ts` (`2123c86`), both now obsolete because the module they
  described no longer exists.
- **Driver selection is one place** (`src/store/sqlite/index.ts`), so a future
  driver change lands once instead of in `db.ts` and
  `atomic-lock-coordinator.ts` separately.
- `engines.node` becomes `>=22.19.0`. Local runtime is v22.23.4; `node:sqlite`
  is available (still flagged experimental by Node, which is upstream's call).

## Q3 — Newly wireable / new candidates?

**None.** #331 adds no handler, tool, config field or export that the fork could
adopt; it removes a dependency. Checked the `src/store/sqlite/*` diff for
anything resembling a new capability surface — it is a driver abstraction only.
"No new candidate" is the finding, recorded here so the next sync does not
re-derive it.

## Q4 — Tracker / index update

- `TASKS.md` header: upstream base now records **0.13.0 absorbed 2026-12-12**
  without a fork version bump (fork stays `v0.12.0-scoped.4` — no behavior
  change reaches a host).
- `docs/fork/divergences.json`: dropped the stale `tests/store/sqlite-native.test.ts`
  entry (file deleted upstream) and re-pinned five moved baselines
  (`CHANGELOG.md`, `package.json`, `package-lock.json`,
  `atomic-lock-coordinator.ts`, `sqlite-lazy-load.test.ts`).
- `CHANGELOG.md`: `[Unreleased]` carries the upstream note; a `[0.13.0]` section
  records the engine change for readers tracking upstream.
- No CAP record changes: no capability verdict moved, because no capability
  surface moved.

## Merge conflicts — 4, all mechanical

| File | Resolution |
|---|---|
| `package.json` | kept the fork's name/version/`exports`; **took upstream's `imports: { "#sqlite": … }`** — `tests/extension-root-migration.test.ts` imports through that alias |
| `package-lock.json` | identity block only (2 small hunks); fork name/version kept, CRLF preserved so the diff stays 2 lines |
| `CHANGELOG.md` | kept the fork `[Unreleased]` section, added upstream's `[0.13.0]` |
| `tests/store/sqlite-native.test.ts` | **accepted the deletion.** It tested `sqlite-native.ts`, which #331 removed; the fork's edits there were Windows-path fixes for a module that no longer exists |

## One fork-side fix the merge required

`tests/store/sqlite/driver.test.ts` (new upstream file) failed on Windows: the
`SQLITE_BUSY` case spawns a lock-holder process and only calls `holder.kill()`
in `finally`, so the temp directory cleanup hits `EBUSY` while the child still
holds the handle. Fixed by awaiting the `exit` event (bounded to 3s) before
returning. Assertions unchanged; registered in `divergences.json` as a
portability fix. This is the same class as the earlier Windows-only test fixes,
and it fails **only** on Windows — upstream CI (Linux) would never see it.

## Risk carried forward

- `node:sqlite` is still flagged experimental by Node. If upstream drops or
  reshapes it, the driver layer is the single place to change — but the fork's
  tests all exercise it, so a regression surfaces in the suite rather than at
  runtime.
- The gate's base is `upstream/main`, not the last tag. Any PR opened while
  upstream is ahead will go red for reasons unrelated to that PR. That is by
  design (it is what forced this drill), but it means "gate red" alone does not
  identify a real defect — read the offender list.

## Coverage notes

- `git fetch upstream` needed the empty-proxy override
  (`GIT_CONFIG_COUNT=2 …`, see the repo memory); the first attempt reset the
  connection.
- `upstream:check:ci` runs with `--no-fetch` locally, so it reads the **local**
  `upstream/main`. CI fetches fresh. A locally-green gate is therefore not proof
  that CI will be green — this drill was triggered by exactly that gap.
