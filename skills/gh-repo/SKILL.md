---
name: gh-repo
description: The GitHub side of a vibes-style repo, through the gh CLI - the gh doctor (read-only checks of auth, token scopes, repo settings, rulesets, Actions permissions, secrets, collaborators and packages), which token does what (gh's OAuth token, a classic token, the workflow's GITHUB_TOKEN, the release GitHub App's token that pushes tags and makes releases, a repo secret), publishing and installing private npm packages on GitHub Packages, local secrets in the keychain (every env-var token on a person's machine, exported from ~/.zprofile), the settings a GitHub-mode repo and a backup-only repo want, and debugging a CI run (gh run view --log-failed). Use when a push, PR, CI run, package publish or install fails on GitHub, a PR shows no CI, a new repo needs the release App, a 403 or "does not match expected scopes", setting up or checking a repo's GitHub settings, "gh doctor", adding a collaborator, registering or rotating a token or API key on a machine, a secret in a dotfile, or before changing a workflow.
---

# gh-repo

GitHub is where a repo is backed up, and in GitHub mode where it collaborates (work-loop
`references/github-mode.md`). Most of what goes wrong there is a token with the wrong kind or
scope, or a setting nobody can see from the tree. Read first, with the doctor below; reading is
free. **Changing** a setting, ruleset, secret, collaborator or package access is on the stop
list (credentials and access, shared resources): propose the change with the command, and run
it on the owner's word.

## The gh doctor

Read-only. Run it when anything GitHub-side fails, and when a repo is set up or adopted:

```sh
yarn repo-doctor gh          # a table: each row ok, or what is off and the fix to propose
yarn repo-doctor gh --json   # for programs; --repo owner/name from outside a clone
yarn repo-doctor gh secrets [owner/repo] [--apply]   # the Keychain secrets bin (below)
yarn repo-doctor gh protect [owner/repo] [--apply]   # the "main by PR only" ruleset (below)
yarn repo-doctor registry [--apply]   # this machine's ~/.yarnrc.yml and ~/.npmrc (below)
```

`gh` moved from pkg-doctor to repo-doctor (add `@heygrady/repo-doctor` as a devDependency;
`pkg-doctor gh` is gone). `registry` is new; it writes the machine's files, so run it from any repo that has repo-doctor
(vibes-repo does).

It checks gh auth and scopes, the registry token, merge settings and delete-on-merge, the `main`
rulesets (`check-test` required once `release.yml` mints the App token: Settings by mode), Actions permissions
(Actions may create PRs, in GitHub mode), every secret the
workflows and `dependabot.yml` read, collaborators and packages, and this machine's rc files
(`home secrets`: no token held literally; `registry config`: the two files agree); exit 1 when
anything is off. The raw commands below are the fallback, and what each row runs. `R=heygrady/<repo>`.

```sh
gh auth status                                           # who, and the OAuth token's scopes
yarn npm whoami --scope heygrady                         # the registry token Yarn uses works
gh api repos/$R --jq '{visibility,default_branch,allow_merge_commit,allow_squash_merge,allow_rebase_merge,delete_branch_on_merge,allow_auto_merge}'
gh api repos/$R/rules/branches/main --jq '.[]|.type'     # what main enforces now, any reader
gh api repos/$R/rulesets --jq '.[].id' | xargs -I{} gh api repos/$R/rulesets/{} \
  --jq '{name,enforcement,rules:[.rules[].type],bypass:[.bypass_actors[]?.actor_type]}'
gh api repos/$R/branches/main/protection 2>&1 | head -1  # classic protection (rulesets replace it)
gh api repos/$R/actions/permissions/workflow             # default token permissions; can Actions open PRs
gh secret list -R $R                                     # names only, never values
gh secret list -R $R --app dependabot                    # Dependabot's own store
gh api repos/$R/collaborators --jq '.[]|.login+" "+.role_name'
gh api 'user/packages?package_type=npm' --jq '.[]|.name+" "+.visibility+" "+(.repository.full_name//"-")'
```

Report it (the command's table, or by hand) as a short table: each line ok, or what is off and the change you propose.

## Which token does what

| Token | Where | Does | Does not |
| --- | --- | --- | --- |
| gh's OAuth token (`gho_`) | `gh auth login`; `gh auth token` | git over https, the API, PRs, issues, runs | **npm on GitHub Packages**: it is refused (403 "does not match expected scopes") even with `write:packages` |
| a classic token (`ghp_`) | the keychain, named in `~/.yarnrc.yml` `npmRegistries` as `${GITHUB_PACKAGES_TOKEN:-}` (below; user level, never a repo) | install (`read:packages`) and publish (`write:packages`, plus `repo` for a package linked to a private repo) | fine-grained tokens do not work for npm on GitHub Packages |
| the workflow's `GITHUB_TOKEN` | Actions, `YARN_NPM_AUTH_TOKEN` in the job's `env` | install and publish **this repo's** packages (`permissions: packages: write` to publish) | another repo's private package, unless that package grants this repo Actions access |
| the release App's installation token | `actions/create-github-app-token` in `release.yml`, from `vars.RELEASE_APP_ID` and `secrets.RELEASE_APP_KEY` (The release App, below) | push tags, make GitHub Releases, close a version PR left open from before; its events **do** start workflows (whether the release still needs it, now there is no version PR, is open: ADR 0004) | publish packages (that stays `GITHUB_TOKEN`) |
| a repo secret holding a classic token | `gh secret set <NAME> -R $R` (the owner's step) | CI reading another repo's private packages (e.g. `HEYGRADY_TOKEN`, `read:packages`) | — |

- **An npm 403 "does not match expected scopes": read the token's scopes first**, without
  printing it: `curl -sI -H "Authorization: token $T" https://api.github.com/user | grep -i
  x-oauth-scopes` with `$T` from `$GITHUB_PACKAGES_TOKEN` (or the keychain). A classic token's scopes can be widened
  on github.com/settings/tokens and its value stays the same, so nothing local changes.
- **A uv git source from another private repo** (CI) needs git to authenticate to it: a git
  `url.<base>.insteadOf` rewrite that puts a fine-grained token (`contents: read` on the host
  repos) in the https URL, set in the job from a secret, plus the registry token above for TS.
  The token must reach every host repo the git sources pin, or `uv sync` gets a 403 (e.g. tecmo
  pinning a football-scans package); `repo-doctor gh secrets` names them.
- `gh auth refresh -s <scope>` adds scopes to gh's own token only. It never fixes an npm 403.
- Tokens are the owner's. Never write one into a repo file, a ticket, a log or a PR.

## Private packages on GitHub Packages

- **Publishing:** from CI with `GITHUB_TOKEN` (`permissions: packages: write`; the publish
  skill's GitHub mode) needs no personal token. From a machine, the
  owner's classic token with `write:packages` (publish skill, the github stage).
- **Visibility** follows the repo the package names in `repository`; a private repo gives a
  private package. Toolchain `references/sharing.md` has the manifest.
- **Another repo's CI installing it:** the consumer keeps a repo secret `HEYGRADY_TOKEN`, a
  classic token with `read:packages` only, and its workflow sets
  `YARN_NPM_AUTH_TOKEN: ${{ secrets.HEYGRADY_TOKEN }}` for installs (e.g. tone-studio).
  One secret covers every package; it expires, so the consumer's docs say how to renew it. The
  alternative, a per-package Actions grant (package settings, web UI only), is not used.
- **Dependabot** has its own secret store: a consumer whose lockfile has private packages sets
  the same token as a Dependabot secret (`gh secret set HEYGRADY_TOKEN --app dependabot -R $R`)
  and names the registry in `.github/dependabot.yml` (`registries`, `type: npm-registry`,
  `url: https://npm.pkg.github.com`). Without it, Dependabot's npm job fails. Its `cooldown`
  matches the age gate, excluding the same scopes (toolchain `references/sharing.md`, The age gate).
- **A repo that both installs another repo's packages and publishes its own** sets the secret
  for the job and overrides `YARN_NPM_AUTH_TOKEN` with `GITHUB_TOKEN` on the publish step
  (e.g. stock-vibes' `release.yml`).
- **Publishing a GitHub-mode repo's packages** (e.g. vibes-repo): `.github/workflows/release.yml`
  on a push to `main` that changes a `CHANGELOG.md` (`vibes-publish ci`: tag what the PR
  versioned, publish, make the Releases; [ADR 0004](../../docs/decisions/0004-lean-ci-one-release-run.md))
  or `gh workflow run release.yml`; `GITHUB_TOKEN` publishes, the release App's token pushes the
  tags (below). The owner's Mac token stays read-only.
- **A collaborator installing it:** access to the owner repo, and their own classic
  `read:packages` token (the keychain section below). On a **user-owned repo there is no Read
  role**: `PUT .../collaborators/<login> -f permission=pull` is refused ("Cannot assign ...
  permission of read") and a collaborator gets write. Write is the only level there, and the
  "main by PR only" ruleset (Protecting `main`, below) is what keeps it safe. Whether a
  collaborator can read the private packages is provable only with their own token: they run
  `yarn npm info @heygrady/pkg-doctor`; the owner's token cannot show it.

## Settings by mode

| Setting | GitHub mode | Backup only |
| --- | --- | --- |
| Merge methods | merge commits only; delete branch on merge. No auto-merge: `vibes-flow land` merges with the owner's `gh` once CI is green | defaults are fine |
| `main` ruleset | **"main by PR only" in every repo, standard** (`repo-doctor gh protect --apply`): target the default branch (`~DEFAULT_BRANCH`), no deletion, no force push, a PR with 0 approvals, **no bypass actors**. Never bypass it, never `--admin` | same: backup-only repos on GitHub get it too |
| Required check | **`check-test`** (`repo-doctor gh protect --apply`), once `release.yml` mints the release App's token, so a click on Merge on GitHub is gated too (owner, 2026-12-04, ticket 261204-gh-app-token-ci-gate). `vibes-flow land` also waits for CI on the feature PR. **None** while `release.yml` has no App token (`repo-doctor`'s rule still keys on it, from when a version PR opened with `GITHUB_TOKEN` never ran its checks) | `check-test` when `ci.yml` runs it on PRs |
| Actions | default token `read`; allow Actions to create PRs (only a repo that still opens a version PR needs it) | only if the repo has workflows |
| Secrets | only what CI needs, named for their use | none |

## Debugging a CI run

```sh
gh pr checks <n>                                   # or: gh run list -b <branch> -L 5
gh run view <id> --log-failed | grep -E 'YN0|rror|✗' | head -40
gh run view <id> --job <job-id> --log              # the whole job when the failure needs context
gh run rerun <id> --failed                         # only for a runner flake you can name
gh workflow run <file> --ref <branch>              # a workflow with workflow_dispatch
```

Read the failure, fix the cause on the branch, push, watch again (work-loop GitHub mode,
Finish). Common first-run causes: a `portal:` link (the repo must pin, cross-repo skill), a
registry 403 (the token table above), an age gate refusing a fresh package of ours (exempt the
scope: `yarn pkg-doctor fix`, rule `age-gate`), Yarn not on the runner's `PATH` (a committed
`yarnPath` avoids Corepack).

**A slow run:** read the step times (`gh run view <id> --json jobs --jq '.jobs[].steps[]|.name'`
plus the log's timestamps). Downloads and Yarn's link step are cached by the reference job
(toolchain `references/ci.md`, The CI contract, Caching); what is left is the work, and a
slow `test` is a test-doctor matter (Tiers), not a cache one.

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).

## Local secrets live in the keychain

The standard (owner, 2026-11-09): every secret a tool reads from an env var on a person's machine
(the GitHub Packages token, `RUNPOD_API_KEY`, `GHCR_READ_TOKEN`...) is a keychain item under
service `vibes-local`, account = the variable's name; never a line in a dotfile. Register it with
`security add-generic-password -U -s vibes-local -a NAME -w` (it prompts, so the value is never in
argv), export it from `~/.zprofile` (agents run `zsh -lc`, which never reads `~/.zshrc`), and let
the rc files name it: `npmAuthToken: "${GITHUB_PACKAGES_TOKEN:-}"` in `~/.yarnrc.yml`,
`_authToken=${GITHUB_PACKAGES_TOKEN}` in `~/.npmrc`; `yarn repo-doctor registry --apply` writes both
from one policy (route, token, the age gate and its exemptions: toolchain
`references/sharing.md`). `vibes-ci` holds what the owner pushes to repos (next section). The items are per machine: they do not sync through iCloud. Moving a
literal, Linux, headless hosts, what is out of scope: [references/local-secrets.md](references/local-secrets.md).

## Repo secrets come from the Keychain

The standard (owner, 2026-11-08): the owner files each CI token once in the login Keychain
(`security add-generic-password -U -s vibes-ci -a NAME -w`) and `yarn repo-doctor gh secrets`
lists what the repo needs (the `secrets.NAME` in its workflows) against the Keychain and the
repo; `--apply` pipes each into `gh secret set` on stdin. Never paste a secret in the GitHub UI
and never put a value in a command line. The first `--apply` per repo is the owner's go-ahead.
See repo-doctor `docs/gh.md`.

## Protecting `main` (`repo-doctor gh protect`)

Owner, 2026-11-08: feature-branch ceremony is the baseline for every repo. `yarn repo-doctor gh
protect [owner/repo]` is a dry run that says whether the "main by PR only" ruleset exists or
differs; `--apply` creates it (POST), or updates a same-named one (PUT), never a duplicate. It
requires `check-test` when a workflow runs that job on PRs and `release.yml` mints the
release App's token; otherwise it requires none and says why (Settings by
mode), and removes a required check it finds. Run it from the repo's clone (it reads the working
folder's workflows), for every new GitHub repo, once per existing one, and again after the App
token lands. Details: repo-doctor `docs/gh.md`.

## The release App

Why: an event caused by the workflow's `GITHUB_TOKEN` never starts a workflow (GitHub's rule
against loops; `workflow_dispatch` and `repository_dispatch` aside). With it, the version PR
`vibes-publish ci` used to open never ran CI, so `main` could not require a check and a human's
Merge click had no server-side gate. There is no version PR any more
([ADR 0004](../../docs/decisions/0004-lean-ci-one-release-run.md)); the token remains, and whether
it is still needed is an open question there. A GitHub App's
installation token is not `GITHUB_TOKEN`: what it pushes and opens starts workflows as a person's
would.

The App: **heygrady-vibes-release** (owner's, made 2026-12-04), permissions contents and pull
requests read/write, installed on vibes-repo, vibes-model, vibes-package and stock-vibes. Each repo
holds two values:

| Name | Kind | Holds |
| --- | --- | --- |
| `RELEASE_APP_ID` | Actions **variable** | the App's numeric id (not a secret) |
| `RELEASE_APP_KEY` | Actions **secret** | the App's private key (PEM) |

`release.yml` mints the token as its first step and hands it to the checkout (git pushes) and to
`vibes-publish ci` (`GH_TOKEN`, the `gh` calls); `GITHUB_TOKEN` keeps publishing to GitHub
Packages (`YARN_NPM_AUTH_TOKEN`), with only `contents: read` and `packages: write`:

```yaml
- uses: actions/create-github-app-token@v3
  id: app-token
  with:
    app-id: ${{ vars.RELEASE_APP_ID }}
    private-key: ${{ secrets.RELEASE_APP_KEY }}
    permission-contents: write
    permission-pull-requests: write
- uses: actions/checkout@v6
  with:
    token: ${{ steps.app-token.outputs.token }}
    fetch-depth: 0
# ...
- run: yarn vibes-publish ci
  env:
    GH_TOKEN: ${{ steps.app-token.outputs.token }}
```

The repo-doctor `ci-workflow` rule (key `app-token`) flags a `release.yml` that runs
`vibes-publish ci` without it. **A new repo gets it** in four steps, the first two the owner's:
install the App on the repo (github.com/settings/installations, the App, Repository access); set
the variable (`gh variable set RELEASE_APP_ID -R $R --body <id>`) and the secret from stdin, never
argv or the web form (`gh secret set RELEASE_APP_KEY -R $R < <key.pem>`; a multi-line PEM does
not round-trip through `security -w`, so it is not a Keychain item); add the steps above to
`release.yml`; land it, then `yarn repo-doctor gh protect --apply` to require `check-test`. Never
print, echo or log the key. The token lives an hour, far past the job's timeout.
