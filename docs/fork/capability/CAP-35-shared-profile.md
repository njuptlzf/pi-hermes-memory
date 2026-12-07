# CAP-35 — Cross-scope user profile (`sharedProfile`)

| Field | Value |
|---|---|
| **Status** | wired — `0e18097`; declared `0.11.0-scoped.5` (`14374c1`) |
| **Multi-tenant** | applicable |
| **Upstream surface** | `target:"user"` writes to `USER.md` in `globalDir` |
| **Fork state today** | `layout.profileDir` (`sharedRoot/profile`); `capabilities.sharedProfile: true` |
| **Enablement** | `ctx.sharedRoot` present |
| **Design record** | `docs/fork/UPSTREAM-MAPPING.md` §2, `P5-STANDING-DESIGN.md` |

## 1. What it does

Keeps one user profile across all of that person's scopes, so "prefers concise
answers" learned in one subject applies in another — while staying invisible to
other users.

## 2. Is it applicable to a multi-tenant fork?

**Applicable.** Upstream writes the profile to a global `globalDir`; the fork
needs it per **user**, not per scope and not global. `sharedRoot` is a separate
injected root (`<dataDir>/memory/<userId>/profile`), deliberately disjoint from
`storageRoot`: erasing a scope must not erase the user's identity, and deleting a
user must not require walking every scope.

## 3. Fork state today

- `roots.ts:52-57` — `sharedRoot` documented as "one per USER, shared by every
  scope"; overlap with `storageRoot` is rejected (`isInsideRoot` check).
- `profileDir` derives from it (`roots.ts:120`), or `null` in scope-only mode.
- `layered-store.ts` routes `target:"user"` to the profile store, `memory`/
  `failure` to the scope store.
- `erase()` deletes the scope by default; `erase({ includeShared: true })` also
  deletes the profile.
- Tests: `shared-layer.test.ts`, `multi-tenant.test.ts`.

## 4. What is missing

`none`.

## 5. How to turn it on

Inject `ctx.sharedRoot`. Without it the tenant is scope-only: no cross-scope
profile, nothing shared.

## 6. What capability it adds

Before: a user's preferences had to be relearned per scope.
After: one profile follows the person across scopes; the host can warn when a
product depends on this and the selected provider lacks it (C6 triad).

Measurement face: `capabilities.sharedProfile` + `store.getUserEntries()` across
two scopes of one user.

## 7. How the code implements it

```
sharedRoot → layout.profileDir → profileStore
layeredStore.write(target:"user") → profileStore; others → scopeStore
erase({includeShared}) → both
```

Upstream files touched: **none**.

## 8. If not supported: why

Not applicable — supported. Scope-only mode is a documented degradation, not a
failure.
