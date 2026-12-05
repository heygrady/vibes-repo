# How a repo publishes: the contract

A repo's `vibes.json` `publish` and `apps` say what it publishes and where; the tools carry it
out (`vibes-publish`, the workflows). This page splits "publishing" into the domains it mixes,
fixes the words, and says what to do when a release goes wrong. Owner (2026-11-07): "We're just
making that optimal, full featured capabilities path the default and the glide path."

## The domains

| Domain | The question | Where it lives |
| --- | --- | --- |
| **Versioning** | which version each workspace is at | conventional commits since each tag (no kept files; [ADR 0003](../../../docs/decisions/0003-versions-from-git-history.md)), `vibes-publish version`; a `<folder>@<version>` tag for every workspace, apps included (bump policy: `packages/publish/docs/policy.md`) |
| **Library distribution** | how another repo or machine gets a package without checking this repo out | TS: GitHub Packages, `release:destinations` (destination `github-packages`). Python: the pushed tag, pinned as a uv git source (destination `git-tag`); a package index later (`py-index`) |
| **App deployment** | where a runnable app runs | `vibes.json` `apps`: `host` per `apps/<name>`; CI deploys (the web host stage). `host: "none"` is local only |
| **Integration** | how a change reaches `main` | work-loop: the hot branch, or GitHub mode (PR, CI gate) |
| **Credentials** | which token each step uses | gh-repo skill, Which token does what |

Keep them apart when a release goes wrong, too: a red deploy is not a bad version, and a 403 is
not a bad build.

## "Private" means three things

| Word | What it means | Set by |
| --- | --- | --- |
| a **private repo** | who can read the code | `vibes.json` `visibility`; GitHub |
| a **restricted package** | who can install it from the registry: the repo's readers | `publishConfig.access: "restricted"`; GitHub Packages follows the repo |
| npm's **`"private": true`** | **not a library**: never uploaded to any registry | `package.json` |

So: **every workspace outside `apps/` is a library and is published**: no `"private": true`, a
`publishConfig` for GitHub Packages, built to `dist` (`vp pack`; toolchain
`references/sharing.md`); a Python one by its tag. The registry stays private and managed. The
point is no barriers: another repo installs a package with Yarn instead of cloning fifteen
repos, and moving a domain into its own repo later costs nothing (owner, 2026-11-07: "there's
no friction stopping you from bouncing some stuff out to another repo to manage that domain
separately").

**Apps are `"private": true`** (not libraries), and are still versioned and tagged. An app is
"published" by being **deployed**, from its tag, to a host; which host is CI configuration
(`apps`), never a registry upload. An app uses the repo's packages through Yarn workspaces.

## App hosts

Each app declares its host in `vibes.json` `apps` (opt-in; no entry, or `host: "none"`, is local
only). What each host's deploy looks like so far (2026-11-07):

| Host | How it deploys | Example |
| --- | --- | --- |
| Firebase Hosting | a workflow on the release: `yarn build`, then `FirebaseExtended/action-hosting-deploy` with a service-account secret | e.g. the blog |
| Vercel | Vercel's Git integration, no workflow: `vercel.json` and a `vercel-build` script; the host needs a registry token | e.g. hexagonoids |
| Cloudflare (Pages or Workers) | none yet: `host: "cloudflare"`, a `project`, and a deploy job on release (`wrangler deploy` with a `CLOUDFLARE_API_TOKEN` secret); write the recipe here from the first real one | — |
| `none` | local dev only | e.g. stock-vibes' research app |

Two shadow domains the hosts show, each to settle when an app first deploys:

- **The host's registry token.** A host that installs the repo's private packages needs a
  `read:packages` token. Prefer the host's environment variable `YARN_NPM_AUTH_TOKEN`, which is
  what CI uses, over a script that rewrites `.yarnrc.yml` (e.g. hexagonoids' `inject-npm-auth.sh`).
- **What triggers a deploy.** Key it on the release (the app's tag, or the release job's
  outcome), not on a commit message (e.g. the blog's "Version Packages" match).

## When a release goes wrong

A release always comes back to `main`, and almost always with a hiccup the first time. **`main`
is never left undefined**: the manifests on `main` say what the versions are, and every release
step catches up to them. `vibes-publish release` and `vibes-publish ci` tag only versions
without a tag (`ci` pushes them only after publishing), and
`release:destinations` runs with `--tolerate-republish`. A failed release is a release that has
not finished.

1. **Read the failure first** (`gh run view <id> --log-failed`; gh-repo skill), and name its
   domain from the table above.
2. **Cause outside the tree** (an expired secret, a registry or runner outage, a token without
   the scope): fix that, then `gh run rerun <id>`. This is the one case where a rerun is the fix.
3. **Cause in the tree** (a build that fails, a wrong manifest): a fix commit, `fix(<scope>):`,
   through the normal path. Its push to `main` runs the release again, which finishes the job. A
   release fix may take the fast lane: merged as soon as CI is green, or on a human's word if
   CI itself is what is broken, and the PR says so. Quick fix commits after a
   release are normal and expected.
4. **Never** move or delete a tag, unpublish a version, force-push `main`, or hand-edit a
   version. A bad version that went out is fixed by the next version.
5. **Partly published** (some packages are up, some are not): fix the cause and rerun; the
   packages already up are skipped.

**Before a big release** (the first one, or many packages at once), from the branch:
`yarn vibes-publish version --dry-run` (what will bump), `yarn build`, and
`yarn workspaces foreach -A --no-private npm publish --dry-run` (what each package would
upload). In GitHub mode `vibes-flow land` merges the version PR and watches the release run; a
red run hands back with its URL (step 1 above).

**The version PR's own CI.** GitHub does not start workflows for a PR opened with the
workflow's `GITHUB_TOKEN`, so `release.yml` opens the version PR (`vibes-publish ci`'s "version
packages") with the release GitHub App's token instead (owner, 2026-12-04; gh-repo skill, The
release App). CI runs on it, `main` requires `check-test`, and `vibes-flow land` waits for its
checks before merging it. A repo that still opens it with `GITHUB_TOKEN` gets no checks there and
so has **no required status check** on `main`. Never a bypass step or `--admin` to get past a
required check.
