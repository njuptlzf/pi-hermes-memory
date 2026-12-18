# Publishing

`@njuptlzf/pi-hermes-memory.scoped` ships to npm. [pi.dev/packages](https://pi.dev/packages) indexes it automatically from the `pi-package` keyword — there is no gallery submission step. The same workflow run that publishes to npm also creates the matching GitHub Release.

## Workflows

|Workflow|Trigger|Job|
|---|---|---|
|`publish.yml`|publishing a GitHub Release, `workflow_dispatch`, or a dispatch fired by `release.yml`. A pushed tag alone does not trigger it|verify → publish to npm → GitHub Release|
|`release.yml`|`workflow_dispatch`|bump `package.json`, promote `CHANGELOG.md`, commit to `main`, push the tag, then dispatch `publish.yml`|

Both run on `ubuntu-latest`. See [Runners](#runners) for why.

### `verify` — the release gate

Runs against the exact commit being published:

1. Resolves the target ref (tag, branch or SHA) and the publish mode.
2. Fails if a `v*` ref does not name exactly the `package.json` version.
3. Fails if the version is a prerelease published under `latest`.
4. Marks the version `already-published` if npm has it — **not** a failure: publishing is skipped and the rest of the pipeline still runs, so a re-run reconciles a missing GitHub Release instead of dying.
5. `npm ci`, `npm run check` (tsc), `npm test` (732 tests), `npm run check:production` (packs the tarball, installs it without peers, loads it through Pi's jiti loader and runs four loopback completions).
6. Warns if `CHANGELOG.md` has no section for the version.

Nothing reaches the registry unless all of that passes.

### `publish` — npm, via OIDC

`npm publish --access public --tag <dist-tag>` from the `publish` environment, using **trusted publishing**: GitHub mints a short-lived OIDC token from the workflow identity, so there is no `NPM_TOKEN` secret to leak or rotate. Provenance attestations are generated automatically — no `--provenance` flag needed.

`npm stage publish` instead of `npm publish` when the dispatch sets `stage: true`: the version lands in npm's staging area and stays invisible until a maintainer approves it with 2FA on npmjs.com.

### `release` — GitHub Release

Notes come from the version's `CHANGELOG.md` section. If that section is missing the release is still created, with `--generate-notes` and a warning annotation. Re-running a publish is safe: an existing release is left untouched.

## One-time setup: the npm trusted publisher

Trusted publishing is configured on npm, not in this repo. Pick either route — both need your npm account, 2FA, and write access to the package.

**CLI (from an authenticated checkout):**

```bash
npm login
npm trust github @njuptlzf/pi-hermes-memory.scoped \
  --file publish.yml \
  --repo njuptlzf/pi-hermes-memory.scoped \
  --env publish \
  --allow-publish \
  --allow-stage-publish
```

`npm trust list @njuptlzf/pi-hermes-memory.scoped` shows the current configuration. The registry allows **one** trust configuration per package — if one already exists, `npm trust revoke --id <id> @njuptlzf/pi-hermes-memory.scoped` first, then re-create it.

**Web UI:** npmjs.com → `@njuptlzf/pi-hermes-memory.scoped` → Settings → Trusted publishing → Add trusted publisher → GitHub Actions:

|Field|Value|
|---|---|
|Organization or user|`njuptlzf`|
|Repository|`pi-hermes-memory`|
|Workflow filename|`publish.yml` (filename only — no path)|
|Environment name|`publish` (must match `environment:` in the workflow; leave blank on npm to skip the environment claim)|
|Allowed actions|`npm publish` **and** `npm stage publish`|

> Configurations created after 2026-09-03 enable `npm stage publish` automatically. `npm publish` must be granted explicitly — via `--allow-publish` or the checkbox — or the direct publish step fails with a 403.

No repository secret is required. (`secrets.NPM_TOKEN` never existed — its absence is why the 2026-07-26 dispatch run died with `ENEEDAUTH`.)

### Fork note: the scoped name

This fork publishes as `@njuptlzf/pi-hermes-memory.scoped`. Two consequences that are not
optional:

- The trusted publisher is configured **per package**, so a config created for
  upstream's `pi-hermes-memory` does nothing here. Re-run the setup above with the
  scoped name; the registry allows one config per package.
- `npm publish --access public` is required for a scoped package to be publicly
  installable; the workflow already passes it.

**Version line.** `<upstream-base>-scoped.N`, where `<upstream-base>` is the
upstream version most recently merged into the fork. **Merging a new upstream
release resets `N` to 1**: after upstream `0.12.0` landed (merge drill #61), the
next fork release is `0.12.0-scoped.1` — not `0.11.0-scoped.11`. The counter is
per-base on purpose: `N` counts fork builds *of that engine*, so
`0.12.0-scoped.1 > 0.11.0-scoped.10` semver-wise and npm resolves the upgrade
correctly. The merge drill (`UPSTREAM-MAPPING.md` §4) re-pins the divergence
baseline before any bump on the new line.

`[待核实: 首次发布能否走 OIDC trusted publishing]` — npm's trusted-publishing
flow assumes the package already exists; for a brand-new name the first publish
may have to be a manual `npm publish --access public` (or a `stage` dispatch) from
an authenticated checkout. Verify against npm's docs before the first release, or
just try a `stage: true` dispatch — it either lands in staging or fails with a 403
that names the missing permission.

## Releasing

### Normal release — one dispatch

**Actions → Prepare release → Run workflow**

- `bump`: `patch` | `minor` | `major` — or
- `version`: an explicit version such as `0.10.0` (required for prereleases)
- `dist-tag`: `latest`, or `next` for a prerelease
- `dry-run`: `true` prints the computed version and validates the changelog without committing anything

It then bumps `package.json`, moves everything under `## [Unreleased]` into `## [<version>] - <date>`, commits `chore(release): v<version>` to `main`, pushes the tag, and dispatches `publish.yml` with that tag. It is a dispatch, not a reusable-workflow call, because npm validates the trusted publisher against the top-level workflow — which must be `publish.yml`.

Write the `[Unreleased]` section before dispatching; it becomes the release notes verbatim. The promotion never rewrites the prose.

### Release by tag

For a manually prepared release (bump and changelog already merged), push the tag and then start the pipeline for it. Pushing the tag does not start it:

```bash
git tag -a v0.9.11 -m v0.9.11
git push origin v0.9.11
```

Then **Actions → Publish to npm → Run workflow** with `ref: v0.9.11` — or publish a GitHub Release for that existing tag. The tag must match `package.json` exactly, or `verify` fails.

### Release-first: the GitHub Release is the trigger

Publishing a GitHub Release starts the pipeline (`release: types: [published]`), which is npm's own documented pattern — write the notes in the GitHub UI, hit **Publish release**, and npm publish follows. The tag comes from the release, so the tag↔version guard still applies.

**The tradeoff is ordering.** In this path the Release page is public *before* the package is installable. If the publish then fails, the release advertises a version npm does not have until you re-dispatch. The tag-first paths keep the stronger invariant: a release exists only once the package is live on npm.

The pipeline is idempotent, so a repeat is safe:

- A second run for a version already on npm finds it there: publishing is skipped, the run stays green, and no second publish happens even in principle — npm rejects re-publishing a version regardless.
- Creating a release for a **new** tag also pushes that tag, but a tag push does not trigger `publish.yml`, so exactly one run starts. That single trigger is the point: two simultaneous runs race on the registry check (it can lag by well over 20 seconds) and the loser fails at `npm publish`.
- A release you wrote by hand keeps its own notes: the `release` job finds it and leaves it untouched rather than overwriting it with the `CHANGELOG.md` section.
- A release created by our own workflow uses `GITHUB_TOKEN`, which cascades nothing, so it cannot re-trigger this workflow.

Prereleases published through the Releases UI default to the `next` dist-tag. A dispatch has no such context and must name it explicitly.

### Re-run, backport or dry-run

**Actions → Publish to npm → Run workflow** with:

- `ref`: the tag, branch or SHA to publish (`v0.9.11`, `main`, a commit)
- `dry-run: true`: runs the whole gate plus `npm publish --dry-run`
- `stage: true`: stages for 2FA approval instead of publishing

Dispatch a failed publish again with the same `ref` once the cause is fixed — the `verify` gate re-checks the registry, so a version that did land stops the run instead of double-publishing.

### Prerelease

Version `0.10.0-beta.1` plus `dist-tag: next`. A prerelease with `latest` is rejected, and the GitHub Release is marked prerelease so it does not become "Latest".

### Fork line: manual release checklist

The `*-scoped.N` line is cut by hand (AGENTS.md §Releasing, `scripts/publish-scoped.mjs`)
— never through `release.yml`, which checks out `main`'s pre-fork version and would
publish the wrong package. The bump leaves the fork's own docs holding "current state"
claims (the TASKS.md header tag, the "Official npm state" line, `待 release` markers on
rows that just shipped). Those drift silently between releases if updated by memory, so
**fold the docs-sync step into the release, don't leave it to later archaeology** —
this is the fork-side counterpart of the host's `docs-boundary.test.ts` rules ④/⑤.

In order, on the release branch:

1. Bump `package.json`, `package-lock.json` (both version fields) and `PROVIDER_VERSION`
   in `src/scoped/provider.ts` together.
2. Add the `## [<version>] - <date>` section to `CHANGELOG.md`.
3. **Update the docs-sync anchors** so the next session reads a correct baseline:
   - `docs/fork/TASKS.md` header — "Status verified **<date>** on `main` at `<sha>`" and
     "Current fork tag: `v<version>`";
   - flip any `待 release` marker to `已发布 \`<version>\`` for rows this release carries;
   - re-check the assessment summary paragraph against the verdict table (if rows moved
     out of 延后, the prose follows — rule ⑤ gates this);
   - re-verify any host-repo state quoted in fork docs (e.g. "agent-chat packages are
     at vX") against the host's HEAD — machine gates cannot see another repo;
   - the "Official npm state" line is left for step 6 (it is registry state, not repo state).
4. `npx tsx --test tests/fork/docs-sync.test.ts` must be green — it asserts rules ①–⑤
   (package.json↔PROVIDER_VERSION↔CHANGELOG↔TASKS header tag are one version; summary
   prose does not contradict the verdict table). As of 2026-12-09 the suite also
   runs rules ⑥–⑧ (index/backlog pointers, Not-wired states, CAP Verdicts) and two
   parser self-checks — 10 tests total. It cannot
   see npm dist-tags, which is exactly why step 3 updates the header and step 6 verifies
   the registry separately.
5. Commit, tag `v<version>`, then `node scripts/publish-scoped.mjs` (guards version
   drift / dirty tree / duplicate / credentials; publishes under `next`).
6. After the tag lands: verify `next` on the official registry, promote `latest` by hand
   if this build becomes the default install, and update the TASKS.md "Official npm
   state" line with the real `npm view @njuptlzf/pi-hermes-memory.scoped dist-tags` output
   (`--registry=https://registry.npmjs.org --prefer-online`, never the local mirror).
7. Sync the host's dependency pin and re-run its conformance (separate repo).

### Recovery

|Symptom|Action|
|---|---|
|`verify` failed|Fix on `main`, then re-dispatch `publish.yml` with the same `ref`|
|`publish` failed after `verify` passed|Re-dispatch `publish.yml` with the same `ref`; if the version did land, the publish step is skipped and the run still finishes green|
|Package published, GitHub Release missing|Re-dispatch `publish.yml` with the same `ref` — publishing is skipped and the Release is created from the `CHANGELOG.md` section|
|Bumped and tagged, but publish failed|The tag exists; re-dispatch `publish.yml` with `ref: v<version>`|
|`npm error You cannot publish over the previously published versions`|Two publishes ran for one version within the registry's propagation delay (for example a dispatch right after publishing a Release). The first one published; the failed run is harmless — confirm with `npm view @njuptlzf/pi-hermes-memory.scoped version`|
|`403` from npm on publish|The trusted publisher is missing or does not allow `npm publish` — see [One-time setup](#one-time-setup-the-npm-trusted-publisher)|

## Runners

Everything runs on GitHub-hosted `ubuntu-latest`. Blacksmith is not an option for this repository, for two independent reasons:

1. **Blacksmith is limited to GitHub organizations** — ["not available for personal repositories"](https://docs.blacksmith.sh/introduction/quickstart). `njuptlzf/pi-hermes-memory.scoped` is owned by a personal user account, so its jobs cannot be scheduled on Blacksmith at all.
2. **Even in an org, the publish job must stay on GitHub-hosted runners.** npm's trusted publishing supports GitHub-hosted runners only — self-hosted runners (which is the class Blacksmith registers into) are explicitly unsupported — and provenance asks for a cloud-hosted runner too. That is the whole mechanism that lets this repo publish without an `NPM_TOKEN`.

Cost is not a factor either way: Actions on public repositories is free, including the per-minute platform charge introduced in 2026. Blacksmith is a paid service with a 3,000 min/month free tier, and its wins — ~2× faster CPUs, 4× faster caches — would trim a ~3-minute test job.

If the repo later moves into a GitHub organization and CI wall-clock becomes a real cost, the split would be: `ci.yml` jobs on `blacksmith-2vcpu-ubuntu-2404`, `publish.yml` untouched on `ubuntu-latest`. Note that transferring the repo would require re-pointing the npm trusted publisher and that `package.json`'s `repository` URL must keep matching (case-sensitive) for provenance.

## Verifying a release

```bash
npm view @njuptlzf/pi-hermes-memory.scoped version dist-tags
npm audit signatures           # verifies registry + provenance attestations
gh release view v0.9.11
pi install npm:@njuptlzf/pi-hermes-memory.scoped
```

## Known gap

`CHANGELOG.md` stops at `0.9.4`; releases `0.9.5`–`0.9.10` exist only as GitHub Releases. `release.yml` keeps the file current from here on, but those six sections still need backfilling by hand if the changelog file matters to you.

## Reference

- [Trusted publishing for npm packages](https://docs.npmjs.com/trusted-publishers)
- [Staged publishing](https://docs.npmjs.com/staged-publishing)
- [Generating provenance statements](https://docs.npmjs.com/generating-provenance-statements)
- [Pi Packages docs](https://github.com/badlogic/pi-mono/tree/main/packages/coding-agent/docs/packages.md)
