# Tenant pool design — shared tenant core + per-session handle views

> Fork-owned file. Design record per UPSTREAM-MAPPING.md §3.2 — an executable
> contract, not a sketch. Status: **implemented 2026-11-29** (pool slice;
> `src/scoped/tenant-core.ts` + entry/session-search/gate changes, suite
> `tests/scoped/tenant-pool.test.ts` 13 cases, §5 T1–T7 covered — the drain-
> abort case lands as "in-flight reindex aborts when erase lands mid-pass",
> consolidated-substrate covered by the gate onIdle primitives).
> Companions: `SESSION-SEARCH-DESIGN.md` (cursor/pass), `MEMORY-COMPACT-DESIGN.md`
> and `SESSION-REINDEX-DESIGN.md` (gates the pool must serialize),
> host side: agent-chat `docs/design/记忆维护动作端口设计稿.md` §2.5 (entry slice,
> which this record unblocks). Per WIRING-CONTRACT.md §5 host wiring detail lives
> in the host repo; §7 states only what the fork needs.
>
> Origin: repro `scripts/experiments/repro-dual-handle.ts` (2026-11-29, 3/3 PASS)
> + platform survey: agent-chat opens one provider handle **per chat run**
> (`session.ts:875-894`, no try/catch), so today a second concurrent session on
> the same `(userId, qual)` root dies with `SCOPED_ROOT_IN_USE`
> (`entry.ts:257-260`) surfacing as a generic run failure
> (agent-chat `server.ts:1915-1923`). The host cannot work around it: pi gives
> each session its own `ExtensionAPI` and `mount()` is handle-exclusive
> (`entry.ts:511-514`), and no agent in the product may mount onto another
> agent's pi (host rule `agentChat 作用域隔离设计.md` §1.2).

## 0. What this buys

- **Concurrent sessions per tenant**: two windows, same user + same subject,
  both chatting with memory — today the second one fails to open. Without:
  `createProductSession` → `memoryProvider.open()` throws (`agent-chat
  session.ts:876`), run dies as `internal/服务暂时不可用`. With: second `open()`
  returns a live view over the same tenant core; both sessions read/write one
  mirror through **one set of gates**, which is exactly the invariant every
  existing gate was designed to hold.
- **Sub-agent / forked-session memory (pi capability previously blocked)**:
  pi supports one process spawning child/forked sessions, and every session
  mounts its own extensions — but each child's `provider.open()` on the parent's
  tenant died on the same one-handle lock. Pooling makes an agent fan-out
  (sub-sessions inheriting a tenant's memory) work through the same shared
  core, with one cursor writer and one gate pair across the whole family.
- **Scenario proof (Q4)**: admin maintenance entry (设计稿 §2.5 option "复用活跃
  句柄") becomes trivial — a transient handle no longer contends with the user's
  live session; the pool, not `claimedRoots` rejection, arbitrates.
- **Counterfactual (Q2)**: host-facing behavior only. A different provider that
  natively pools needs nothing here; the port contract (`open` → session,
  `dispose`) is unchanged — this is an internal lifecycle correction, not a
  contract extension. No new ctx/policy/capability fields.

## 1. Facts (verified against `6d588b1`, with file:line; repro against `144bb26`)

1. **The claim is in-process only, and its rejection is the bug surface.**
   `claimedRoots` is a module-level `Set<string>` (`entry.ts:248`); check+add
   are synchronous and atomic within a tick (E2: 160 attempts → 1 winner).
   It rejects legitimately concurrent hosts (per-run open) and silently misses
   cross-process contention (Set is per-process).
2. **Two handles on one root lose cursor data — reproduced.** Pass-shaped two
   connections (read blob `session-search.ts:372` → whole-blob writeback
   `:442`): the later writeback clobbered ALL 200 earlier entries; row writes
   survived (`repro-dual-handle.ts` E3). `busy_timeout=5000`
   (`store/db.ts:75`) serializes statements, not read-modify-write across a
   pass. **Forced constraint for the design: at most one live pass pipeline
   per tenant, ever — which means shared gates, not more handles.**
3. **Handle state splits cleanly into tenant vs session.** Tenant-shaped:
   `dbManager` (`entry.ts:344`), `ready` disk load, `store`/`profileStore`,
   `backgroundGate` (`:420`), `backfillGate` (`:430`), cursor, `config`.
   Session-shaped: `mounted` (`:348`, hard reject `:512`), `currentSessionId`
   single mutable slot (`:431`, written by live index `:563`, read by backfill
   reconcile exemption `session-search.ts:428`), every `pi.on(...)` registration
   inside `mount()` (`:516-601`).
4. **`mount()` bodies already carry per-view closures.** review/flush/correction
   capture the calling options' `complete` per mount (`:591-602`); the single
   cross-view write is `store.setConsolidator(...)` (`:583`) — store is the
   shared tenant object, so under pooling the last mount wins for the
   overflow-consolidation completion. Decision in §4 R3.
5. **erase/dispose assume sole ownership today.** `erase` (`:641-660`) closes
   `dbManager`, releases locks, `claimedRoots.delete` (`:654`), rm -rf — safe
   only because ≤1 handle exists. Pooling creates the first real
   "erase while other views live" surface; §2.3 defines it.
6. **Upstream conflict surface: zero.** `openScopedHermesMemory`,
   `createScopedHermesMemory`, `openWithRoots`, `claimedRoots`, all gates, the
   cursor blob, and `provider.ts` open-mapping are fork-owned
   (`src/scoped/*`); `src/store/db.ts` and `src/handlers/*` are only **imported
   as-is** (`transaction` `db.ts:145`, `withCorruptionRecovery` `:249`). No
   upstream file changes; expected merge conflicts: 0 (AGENTS.md Q3).
7. **Host needs no change** (survey `144bb26`): 6 `createProductSession`
   callers, all keep per-run open/dispose; `agentchat-integrate` manifest
   unchanged; flow members keep `memoryScopeKey` job roots (still valid —
   distinct roots stay independent tenants; pooling makes the key *optional*,
   not wrong). The old refusal test
   `tests/scoped/multi-tenant.test.ts:98-105` inverts (§5 T1) — that is the
   point of the change, not a regression.

## 2. Call chain — exact shapes

### 2.1 Split

```
// src/scoped/tenant-core.ts (new, fork-owned) — as-built shape after PR #64
interface TenantCore {
  readonly roots: ScopedRoots; readonly layout: ScopedLayout;
  readonly config: MemoryConfig;           // snapshot of the FIRST open (R2)
  scopeStore; profileStore; store; standingStore;   // stores are core-level
  dbManager: DatabaseManager; ready: Promise<void>;
  backgroundGate: BackgroundGate; backfillGate: ScopedBackfillGate;
  // telemetry is per-VIEW, not core: the provider hands each open its own
  // trace-bearing window, and the review/flush closures a view mounts capture
  // that view's telemetry. (Implementation correction to this record's first
  // draft, which put `telemetry` on the core as a "shared window".)
  dbClosed: boolean;                        // core-level: getDb() throws after close
  state: "live" | "erasing" | "closed";     // §2.3 drain marker (was `erasing: boolean`)
  refcount: number;
  consolidatorViews: number;                // first-wins overflow binding (R3)
  backfillArmed: boolean;                   // kickoff runs once per tenant (R1)
}
const tenantCores = new Map<string, TenantCore>(); // key: scopedLayout(roots).memoryDir

// openWithRoots(options, roots) becomes:
//   core = acquireTenantCore(options, roots)  // create|bump; throws SCOPED_TENANT_ERASING when state!=="live"
//   return view handle                         // mounted=false, own currentSessionId, per-view telemetry/complete
```

The **view handle** keeps today's `ScopedHermesHandle` interface verbatim
(port `provider.ts:154-199` unchanged — `factory` mounts `pi`, `dispose`
releases). Per-view fields: `mounted`, `currentSessionId`, its own `dispose()
= releaseView()`. `promptSection/compact/reindexSessions` read through
`core.*` with the view's `currentSessionId`.

**Complete-per-open (R3 decision)**: options that legitimately differ per open
— `complete`, `history`, `policy`, `tuning`, `telemetry.traceId` — are NOT
frozen into the core except where the existing design already froze them:
`config` stays first-open (fold runs once; documented, R2), `policy`/`history`
become **per-view** (each reindex call uses its view's port — matching the
call-time-cutoff rule already in `reindexSessions`, entry.ts:627-633), and
`store.setConsolidator` moves to **first-registration-wins** with a
telemetry note on later attempts (§4 R3): overflow consolidation model is a
tenant-level behavior, switching it mid-flight per mount is the drift we are
avoiding; later mounts with a *different* complete keep their own
review/flush/correction (already per-view closures, fact 4).

### 2.2 Cursor whole-blob → transactional merge (the "+", ~20 lines)

```
// session-search.ts writeBackfillCursor → writeBackfillCursorMerged
//   db.transaction(() => {
//     latest = read();
//     merged = { ...latest };
//     for (id of keys(after))  merged[id] = after[id];            // this pass indexed/kept, applied last
//     for (id of keys(before)) {
//       if (after[id] === undefined && latest[id] !== undefined)
//         delete merged[id];                                      // OUR reconcile-delete, only if still present
//     }                                                           // (a foreign add of an id we deleted keeps OUR delete)
//     write(merged);                                              // foreign ids never in `before` are untouched
//   });
//   // as-built (§290): matches the above; the first draft's delete branch read
//   // `!(id in latest)`, which is a no-op — corrected at implementation.
```

Read-diff-write inside one `transaction` (better-sqlite3 is synchronous; the
window collapses to zero **in-process**). Cross-process, last-writer can only
lose *their own concurrent pass interval*, never an earlier whole batch.
Call sites: both pass flavors (kickoff `:442` shape; manual full mode
`reindexScopedHistory`). `emptyStats`/`SessionBackfillStats` unchanged.

### 2.3 erase / dispose / final-close

- `view.dispose()`: `refcount--`; **never** touches dbManager/locks while
  `refcount > 0`.
- Last release (`refcount → 0`): close `dbManager`, `closeHandle` lock DB
  (`:651/:668` shape), `tenantCores.delete(key)`. Windows rm-after-dispose
  contract preserved (E1 evidence: `claimedRoots`/lock release test exists at
  multi-tenant.test.ts:107-121 — its semantics carry to the last-view close).
- `view.erase()`: **tenant-exclusive drain** (`eraseTenantCore`).
  `core.state = "erasing"` (new opens → `SCOPED_TENANT_ERASING`; the core's
  `dbClosed` flag makes every live view's `getDb()` paths fail closed — one
  flag on the shared core, not per-view, because teardown is a tenant event),
  `await` both gates idle (`onIdle(): Promise<void>` on both gate interfaces),
  bounded by `ERASE_DRAIN_TIMEOUT_MS = 30_000` (R5), then full close + rm +
  pool-exit. Views' `dispose()` after an erase no-op on the non-live core.
  Host keeps its ordering contract (session_shutdown → dispose → erase); this
  makes concurrent-tenant cases honest instead of accidental.

## 3. Impact surface — every file and every caller

| File | Change | Ownership |
|---|---|---|
| `src/scoped/tenant-core.ts` | NEW: `TenantCore`, `tenantCores` map, create/acquire/release, `state`/`refcount`/`consolidatorViews`/`backfillArmed`, `acquireTenantCore` (`:219`), `releaseTenantView` (`:242`, refcount + post-`ready` re-check), `eraseTenantCore` (`:274`, drain + rm + pool-exit), `tenantCoreStats` seam (`:294`) | fork |
| `src/scoped/entry.ts` | `openWithRoots` (`:246`) = view construction; per-view `currentSessionId` (`:269`) + `mounted` + telemetry/complete; kickoff arms once per tenant via `core.backfillArmed` (`:295-296`); consolidator first-wins `core.consolidatorViews` (`:447-448`) with `consolidator-not-rebound` note on the retrying view (`:455`); `erase` → `eraseTenantCore` (`:525`), `dispose` → `releaseTenantView` (`:534`); `claimedRoots` + `SCOPED_ROOT_IN_USE` removed | fork |
| `src/scoped/backfill-gate.ts` | `onIdle()` (`:46/:57/:77`) — resolves at the settled-tail snapshot | fork |
| `src/scoped/background-gate.ts` | `onIdle()` (`:25/:44`) — re-check loop survives a finish→re-claim gap | fork |
| `src/scoped/session-search.ts` | `writeBackfillCursorMerged` (`:290`); pass body snapshots `cursorBefore` at entry (`:404`) and writes through the merge at pass end (`:474`); `db.transaction` optional-fallback keeps mock paths single-writer-identical | fork |
| `src/scoped/provider.ts` | **none** (mapping already per-open) | — |
| `src/scoped/compaction.ts` | **none landed** — call shape reads gate/store already core-reachable | — |
| `tests/scoped/tenant-pool.test.ts` | NEW, 13 cases (§5 list; T1 cross-view `memory_search` hit on the shared mirror, erase drain-abort, mid-pass foreign cursor survival) | fork |
| `tests/scoped/tools.ts` | NEW, shared fakes (history port with indexable entries, fake complete) | fork |
| `tests/scoped/multi-tenant.test.ts` | §5 T1 inversion (`:98`, pool co-existence + shared-file assertion) | fork |
| `docs/fork/divergences.json` | rows for the 6 modified + 1 new (no upstream files) | — |

Callers of changed signatures: `openScopedHermesMemory` — provider.ts (unchanged
shape), ~15 test files via `createScopedHermesMemory` (wrapper `entry.ts:676-688`
kept verbatim; **`createScopedHermesMemory` returns the old single-mount fn —
tests that double-open a root today (multi-tenant :98) are the only inversion**).
`writeBackfillCursor` is module-private, one call site each flavor.

## 4. Risks

| ID | Risk | Decision / mitigation |
|---|---|---|
| R1 | Two views, two `attachScopedSessionIndex`, one shared `currentSessionId` **slot per view** but backfill reads… whose? | The slot stays per-view (fact 3); backfill/kickoff belongs to the **first-opened view** (the one that armed the kickoff) and reads that view's slot. Manual `reindexSessions()` on view B reads B's live id — reconcile protects B's current session only; A's live session is protected via §2.2 merge (never whole-clobbled). Stated: cross-view protect-exemption is **approximate by design**; merge keeps it safe, gate keeps it serial. |
| R2 | `config`/policy drift: second open had different `policy`/`tuning` | `config` frozen at first open (matches "one disk layout per tenant" reality); `policy` per-view as §2.1. Host today passes identical values from one product config (agent-chat `session.ts:876-894`), so drift is theoretical — document, don't build a reconciliation. |
| R3 | `store.setConsolidator` last-mount-wins → overflow consolidation may run on another session's model | **First-registration-wins** (`core.consolidatorViews === 0` guard) with a `consolidator-not-rebound` telemetry note recorded on the RETRYING view's own window — a host debugging "why isn't my completion driving overflow" reads that view's metrics (as-built refinement of this record's original counter-sketch). Overflow consolidation is a tenant maintenance action, not a per-chat feature; pinning to the first opener matches §2.1 config-frozen logic. |
| R4 | Shared `ready`/disk load: second open skips reload — correct only if disk did not change externally | Reuse of `ready` IS the point (one load per tenant). External drift (host rm'd files mid-session) is out of contract; upstream's own snapshot model assumes handle-lifetime stability. Documented. |
| R5 | erase drain hangs on a wedged gate | `onIdle` bounded by existing gate timeouts (review/flush already bounded); kickoff pass is capped (50/…); reindex bounded per-session with abort (R2 guard). Erase adds `Promise.race` with 30 s then force-close + report in result (best-effort, never silent). |
| R6 | Default-value change visibility | `SCOPED_ROOT_IN_USE` **removed**; replaced by pool semantics + `SCOPED_TENANT_ERASING`. One existing test asserts the old throw (fact 7) — inverted in the same PR. CHANGELOG must state it: consumers that *caught* it (none today in host) would stop seeing failures. |
| R7 | Windows EBUSY regression | Last-view close mirrors today's single-close sequence exactly (`dbManager.close()` → `closeHandle` → rm); erase test keeps the rm-immediately-after contract (multi-tenant:107-121). |

## 5. Tests (tests/scoped/tenant-pool.test.ts, new; + multi-tenant edits)

1. **T1 (inverted gate)**: second `createScopedHermesMemory` on the same root
   **succeeds**; both handles share one mirror (write via A, search visible in
   B), `first !== second` handle objects.
2. Two views mount two fakePi instances independently (tools registered twice,
   `mounted` not shared) — kills `ALREADY_MOUNTED` across views.
3. refcount: dispose A → B still functional (`getDb()` live); dispose B →
   directory removable (Windows contract, mirror of :107-121); reopen builds
   fresh core.
4. Concurrent passes: A kickoff backfill in flight, B `reindexSessions()` →
   **deferred** on shared `backfillGate` (existing semantics, now cross-view);
   final cursor contains both passes' entries (merge §2.2; time anchors
   relative).
5. Cursor merge unit: before/after snapshots with foreign ids added in
   between → foreign ids survive, own deletes honored, no resurrection of
   reconcile-deleted ids (face: `readBackfillCursor`).
6. erase drain: two views, erase → third open rejects
   `SCOPED_TENANT_ERASING`; in-flight B write fails structured (no hang), dir
   gone, map entry gone.
7. consolidator first-wins: second open with different `complete` → overflow
   path still runs first closure; telemetry counter = 1.

## 6. Ship order

design → `tenant-core.ts` + entry split (T1 fails-then-passes first) →
`session-search` merge (T5) → erase/dispose drain (T3/T6) → full
`TEST_TIMEOUT=400 npm test` → `npm run upstream:check:ci` (0 new upstream rows;
7 fork rows added/extended) → PR (base/head `njuptlzf/pi-hermes-memory.scoped`) →
TASKS.md row #23 → **then** the host entry-slice design draft consumes
"复用活跃句柄" for free; host may additionally queue per-root if it wants strict
single-writer UX (its choice, zero coupling).

## 7. Host reachability

Port contract unchanged: `open()` → `MemoryProviderSession`, `dispose()` per
session, `erase()` admin-only. Host-side notes for the agent-chat wiring doc
(NOT owned here, WIRING-CONTRACT §5): transient admin handles become safe
(same tenant → shared core, E3 clobber structurally impossible in-process);
flow `memoryScopeKey` job-roots stay valid but are no longer *required* for
coexistence; the generic internal-error path for `SCOPED_ROOT_IN_USE`
(server.ts:1915-1923) simply stops firing.

## 8. Cross-references checked (after writing)

| Claim | Source | Verified |
|---|---|---|
| claim Set / reject / delete | entry.ts:248,257-260,654 | ✓ `6d588b1` |
| mount once + gates constructed pre-mount | entry.ts:348,420,430,511-514 | ✓ |
| per-view closures at mount | entry.ts:583-602 | ✓ |
| cursor read/writeback sites | session-search.ts:372,442 | ✓ |
| reconcile exemption | session-search.ts:428 | ✓ |
| busy_timeout / transaction / recovery | store/db.ts:75,145,249 | ✓ |
| provider open mapping | provider.ts:154-199 | ✓ |
| E1/E2/E3 | scripts/experiments/repro-dual-handle.ts (run 2026-11-29) | ✓ 3/3 |
| host per-run open, no catch, error face | agent-chat session.ts:875-894, server.ts:1915-1923 | ✓ `144bb26` |
| 6 createProductSession callers | cbm trace_path inbound depth 2 | ✓ |
| old refusal test to invert | tests/scoped/multi-tenant.test.ts:98-105 | ✓ |

**As-built re-check (2026-11-29, after PR #64 on base `8d6730a`)**: the §1/§8
anchors above cite the PRE-refactor `entry.ts`/`session-search.ts` lines
(baseline `6d588b1`) — they are the design-time evidence and stay frozen as the
investigation record. The refactor moved them; §3 carries the post-pool lines
(`tenant-core.ts:219/242/274/294`, `entry.ts:246/269/295-296/447-448/455/525/534`,
`session-search.ts:290/404/474`, gates `backfill-gate.ts:46/:57/:77`,
`background-gate.ts:25/:44`). Two first-draft shapes were corrected during
implementation, not merely re-lined: `telemetry` stays per-VIEW (the provider
opens with a fresh traceId per run, so a core-level "shared window" was wrong),
and the drain marker is a `state` enum (`live|erasing|closed`) rather than a
bare `erasing` boolean (closed must also be distinguishable for the
last-release path).
