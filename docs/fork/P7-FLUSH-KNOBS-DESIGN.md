# Flush knobs wiring design — backlog #25 (re-adjudication of P4 §4.4)

> Fork-owned file. Design record per `UPSTREAM-MAPPING.md` §3.2 — an executable
> contract, not a sketch. Status: **implemented and released** — PR #79
> (`d13d546`), shipped in `0.12.0-scoped.4`. This record
> supersedes the `flushMinTurns`/`flushRecentMessages` non-goal note in
> `P4-TUNING-DESIGN.md` §4.4 and closes the pending re-verdict recorded in
> `TASKS.md` row #24 (config-switch honoring audit, 2026-12-06).

## 0. What this buys

**Capability statement (host-expected behavioral language):** a deployment can
decide, per tenant, *when the last-chance save runs before a conversation is
lost* — whether it runs at session end at all (`flushOnShutdown`), how long a
session must be before it is worth one LLM turn (`flushMinTurns`), and how much
recent verbatim conversation that save reads (`flushRecentMessages`). Today all
three are frozen inside the provider at values that differ from upstream's.

**Scenario proof:**
- Without (today): a host that folds `config.flushOnShutdown: false` still gets
  a shutdown flush — the switch is a dead key (AGENTS.md: "a capability the
  host injects must actually be honored"). A host that sets
  `flushMinTurns: 20` still flushes after a single turn. A host that tunes
  `reviewRecentMessages: 5` to keep periodic reviews cheap *unknowingly also
  truncates the final flush* — upstream keeps those two budgets separate.
- With: every field of the flush family is read at exactly one site in
  `src/scoped/review-flush.ts`, and the defaults equal upstream's, so a tenant
  with no config behaves like upstream and a tenant with config gets what it
  asked for.
- Counterfactual (Q2, provider swap): "flush runs at session end / requires N
  user turns / reads the last M messages" is behavior any provider can
  reproduce and conformance can assert — these are **policy-shaped** fields,
  which is why leaving them unread was a defect, not a mechanism difference.

## 1. Re-adjudication basis (why P4's non-goal is overturned)

P4 §4.4 recorded "`flushMinTurns`/`flushRecentMessages` are not wired in this
slice ... no observed need". Two independent grounds reverse that, neither
invented here:

1. **The 2026-11-26 ruling** (working rules, `WIRING-CONTRACT.md`): "host does
   not call it yet" is not a blocker for wiring an upstream capability; the
   test is whether it is implementable under the tenant-root model. It is —
   all three fields are pure counters/switches over events the scoped entry
   already receives.
2. **New evidence from the #24 audit (2026-12-06)**: the fields reach the
   tenant verbatim through `foldConfig` (`src/scoped/tenant-core.ts:95-112`
   spreads `options.config`) and nothing reads them. That is the "dead config
   key" class by definition, and one of them is worse than dead — see §2.3.

Additionally the audit surfaced a coupling P4 did not mention: scoped gates the
shutdown flush on `config.reviewEnabled` (`review-flush.ts:183`). Upstream
never does this — `reviewEnabled` is consumed only by background review
(`src/handlers/background-review.ts:201`); flush is gated by `flushOnShutdown`
(`src/handlers/session-flush.ts:285`). A host disabling review to stop
*periodic* writes silently also disables the *final* save. Unforced drift,
defect class.

## 2. Changes (one file; exact sites, current line numbers post-#77)

All in `src/scoped/review-flush.ts` (`setupScopedReviewFlush`). No upstream
file changes; no `divergences.json` row.

### 2.1 `flushOnShutdown` — replaces the wrong gate (§1.3)

```ts
// site: line 183, inside pi.on("session_shutdown", ...)
// before: if (config.reviewEnabled === false) return;
// after:  if (config.flushOnShutdown === false) return;
```

`reviewEnabled` stays the gate for review only (`turn_end` path, lines 135-157)
— matching upstream's consumption set exactly.

### 2.2 `flushMinTurns` — real threshold via the counter that already exists

```ts
// site: line 184
// before: if (turnsSinceReview === 0) return; // nothing new since the last review
// after:  if (userMessages < config.flushMinTurns) return;
```

`userMessages` is counted at line 130 from `message_end` user events — the same
counter upstream's flush uses (`session-flush.ts:158-160`, compared at :170).
No reset: cumulative session length, upstream semantics. The old
`turnsSinceReview === 0` optimization ("nothing happened since review") is
dropped: upstream has no such coupling, and with `flushMinTurns` honored the
cost it guarded (one LLM turn) is bounded by the same threshold upstream
accepts. Note this makes flush fire even right after a review met the
threshold — upstream's compact/shutdown flushes have the same property
(`session-flush.ts:277-289` does not check review recency).

### 2.3 `flushRecentMessages` — split the shared budget

```ts
// site: line 188 (shutdown flush; review path line 151 keeps `recentMessages`)
// before: const parts = conversationParts(ctx, recentMessages);
// after:  const parts = conversationParts(ctx, config.flushRecentMessages ?? 0);
```

Line 119 (`recentMessages` from `options.recentMessages ?? config.reviewRecentMessages`)
stays as the *review* budget only. Option override for the flush budget: add
`flushRecentMessages?: number` to `ScopedReviewFlushOptions` (fork-owned type,
additive, line ~78), same option-over-config shape as the existing knobs.

### 2.4 Out of scope here (recorded so the next session does not re-litigate)

- `flushOnCompact` / `flushCompactTimeoutMs` stay **wired-to-nothing legitimately**:
  the host never emits `session_before_compact` (verified against agent-chat
  server sources, zero emitters) — the inert-event class of AGENTS.md's forced
  list. Re-open only if the provider `compact()` maintenance port
  (`MEMORY-COMPACT-DESIGN.md`) gains a flush-before-shrink hook; that is a new
  capability, not these two fields.
- Upstream's `event.reason === "reload"` skip (`session-flush.ts:285`): the
  scoped shutdown handler ignores the event object. Under an in-process host,
  "reload" has no producer; no-op to wire. Flag for the next upstream sync in
  case a reason is ever introduced.

## 3. Impact surface

| File | Change |
| --- | --- |
| `src/scoped/review-flush.ts` | 3 gate/budget sites (§2.1-2.3) + 1 option field on `ScopedReviewFlushOptions` |
| `src/scoped/entry.ts` | none — the `mount()` call site (line 490-500) already passes `config` (Chain A) and `tuning`; new option fields are optional |
| `src/scoped/provider.ts` | none — no contract change (fields ride `MemoryConfig` via `options.config`; host-facing exposure, if ever wanted, is a separate policy promotion per `WIRING-CONTRACT.md`) |
| `tests/scoped/review-flush.test.ts` | "flush fires once at shutdown" (line 128) feeds **one** turn — under aligned `flushMinTurns=6` it must send ≥6 user messages, or pass `config: {flushMinTurns: 1}` explicitly to keep testing the one-turn path |
| `tests/scoped/` (new cases, same file) | 7: `flushOnShutdown:false` no-flush (review still runs); `flushMinTurns` high bar skips / low bar flushes; `reviewEnabled:false` no longer suppresses flush; flush budget independent of review budget |
| Upstream files | zero — nothing to register in `divergences.json` |

## 4. Risks and decisions (default-value changes stated explicitly)

- **R1 — behavior change: short sessions stop flushing.** Today a 1-turn
  session flushes at shutdown; with `flushMinTurns` honored (upstream default
  6) it will not. Decision: **align with upstream and document** — the current
  behavior is the drift, and the LLM-per-trivial-session cost is precisely
  what upstream's threshold exists to bound. Hosts wanting today's behavior
  pass `config: {flushMinTurns: 1}`.
- **R2 — behavior change: `reviewEnabled:false` now keeps flush.** Hosts that
  (accidentally) used `reviewEnabled:false` as "no background LLM writes at
  all" will now still get one shutdown flush. Decision: **align** — that is
  upstream's semantic; "no background writes whatsoever" composes as
  `{reviewEnabled:false, flushOnShutdown:false}`. No existing scoped test
  asserts flush-suppression via `reviewEnabled` (verified 2026-12-06: zero
  hits in `review-flush.test.ts`).
- **R3 — cost**: honoring `flushRecentMessages` default 0 (= all messages)
  makes the shutdown flush read the whole branch even when review is tuned
  down. That is upstream's combination; `flushMinTurns` is the cost lever, as
  P4 already argued for `reviewRecentMessages` (same alignment rationale,
  reaffirmed by #24).
- **R4 — pooled views**: `flushed`/counters are per-view mount state
  (unchanged by this design); config is folded by the first opener (Chain A,
  `TENANT-POOL-DESIGN.md` §2.1 R2), so one tenant cannot have two different
  flush policies. No new pool consideration.

## 5. Verification plan

Targeted: `npx tsx --test tests/scoped/review-flush.test.ts` (existing + new
cases 7-10); `npm run check`; docs-sync (untouched anchors); full suite +
fork-delta gate before merge, per AGENTS.md. Release: rides the next
`0.12.0-scoped.N` like every fork slice.

## 6. As implemented (2026-12-07)

All three sites landed exactly as §2 specified, in `src/scoped/review-flush.ts`:

| Site | Before | After |
| --- | --- | --- |
| `:183` shutdown gate | `config.reviewEnabled === false` | `config.flushOnShutdown === false` |
| `:184` shutdown threshold | `turnsSinceReview === 0` | `userMessages < config.flushMinTurns` |
| `:192` shutdown budget | `conversationParts(ctx, recentMessages)` | `conversationParts(ctx, flushRecentMessages)` |

`flushRecentMessages` resolves option → config → 0, and the
`ScopedReviewFlushOptions.flushRecentMessages` field was added (§2.3). Review's
`recentMessages` and its `reviewEnabled` gate are untouched — matching
upstream's consumption set.

Tests: `tests/scoped/review-flush.test.ts` — two existing cases now pass
`config.flushMinTurns: 1` explicitly (they test the one-turn path), plus four
new cases in a `scoped flush knobs (#25)` suite: `flushOnShutdown:false`
suppresses flush but keeps review; `reviewEnabled:false` keeps the flush;
`flushMinTurns` bars below and fires at the bar; flush budget independent of
`reviewRecentMessages: 2` (all four turns reach the prompt). 11/11 green.

One pre-existing case needed strengthening rather than changing:
`tests/scoped/tuning.test.ts` "honours reviewEnabled: false" fired five turns
with zero user messages, so after the fix it would have passed **for the wrong
reason** (flush barred by `flushMinTurns`, not review suppressed). It now feeds
one user message with `flushMinTurns: 1` and asserts zero **review** calls, and
a new sibling case pins the split: `reviewEnabled:false` produces exactly one
completion and it is not a review (upstream's two-switch semantics).

Gates: `npm run check` clean; `npm run upstream:check:ci` → registered 96,
unregistered 0 (no `divergences.json` row needed — zero upstream files touched,
consistent with §3). Full suite 82/82 files; CI (Lint / Type Check / Tests /
Min Supported SDK / Fork delta) green on PR #79. Released as
`0.12.0-scoped.4` (tag `v0.12.0-scoped.4`, `latest` and `next` both promoted).
