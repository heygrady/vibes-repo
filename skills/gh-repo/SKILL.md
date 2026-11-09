---
name: gh-repo
description: The GitHub side of a vibes-style repo, through the gh CLI - the gh doctor (read-only checks of auth, token scopes, repo settings, rulesets, Actions permissions, secrets, collaborators and packages), which token does what (gh's OAuth token, a classic token, the workflow's GITHUB_TOKEN, a repo secret), publishing and installing private npm packages on GitHub Packages, the settings a GitHub-mode repo and a backup-only repo want, and debugging a CI run (gh run view --log-failed). Use when a push, PR, CI run, package publish or install fails on GitHub, a 403 or "does not match expected scopes", setting up or checking a repo's GitHub settings, "gh doctor", adding a collaborator, or before changing a workflow.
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
yarn pkg-doctor gh          # a table: each row ok, or what is off and the fix to propose
yarn pkg-doctor gh --json   # for programs; --repo owner/name from outside a clone
yarn pkg-doctor gh secrets [owner/repo] [--apply]   # the Keychain secrets bin (below)
yarn pkg-doctor gh protect [owner/repo] [--apply]   # the "main by PR only" ruleset (below)
```

It checks gh auth and scopes, the registry token, merge settings, the `main` rulesets (a required
status check is off policy), Actions permissions, every secret the
workflows and `dependabot.yml` read, collaborators and packages; exit 1 when anything is off. The
raw commands below are the fallback, and what each row runs. `R=heygrady/<repo>`.

```sh
gh auth status                                           # who, and the OAuth token's scopes
yarn npm whoami --scope heygrady                         # the registry token Yarn uses works
gh api repos/$R --jq '{visibility,default_branch,allow_merge_commit,allow_squash_merge,allow_rebase_merge,delete_branch_on_merge}'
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
| a repo secret holding a classic token | `gh secret set <NAME> -R $R` (the owner's step) | CI reading another repo's private packages (e.g. `HEYGRADY_TOKEN`, `read:packages`) | — |

- **An npm 403 "does not match expected scopes": read the token's scopes first**, without
  printing it: `curl -sI -H "Authorization: token $T" https://api.github.com/user | grep -i
  x-oauth-scopes` with `$T` from `$GITHUB_PACKAGES_TOKEN` (or the keychain). A classic token's scopes can be widened
  on github.com/settings/tokens and its value stays the same, so nothing local changes.
- **A uv git source from another private repo** (CI) needs git to authenticate to it: a git
  `url.<base>.insteadOf` rewrite that puts a fine-grained token (`contents: read` on the host
  repos) in the https URL, set in the job from a secret, plus the registry token above for TS.
  The token must reach every host repo the git sources pin, or `uv sync` gets a 403 (e.g. tecmo
  pinning a football-scans package); `pkg-doctor gh secrets` names them.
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
  matches the repo's age gate (e.g. 7 days), with our own `@heygrady/*` excluded.
- **A repo that both installs another repo's packages and publishes its own** sets the secret
  for the job and overrides `YARN_NPM_AUTH_TOKEN` with `GITHUB_TOKEN` on the publish step
  (e.g. stock-vibes' `release.yml`).
- **Publishing a hot-branch repo's packages** (e.g. vibes-repo): `.github/workflows/publish.yml` on
  pushed `<folder>@<version>` tags or `gh workflow run publish.yml`, with `GITHUB_TOKEN`. The
  owner's Mac token stays read-only.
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
| Merge methods | merge commits only; delete branch on merge | defaults are fine |
| `main` ruleset | **"main by PR only" in every repo, standard** (`pkg-doctor gh protect --apply`): target the default branch (`~DEFAULT_BRANCH`), no deletion, no force push, a PR with 0 approvals, **no bypass actors**, no required status checks (a required check blocks the version PR, whose CI never runs). Never bypass it, never `--admin` | same: backup-only repos on GitHub get it too |
| Actions | default token `read`; allow Actions to create PRs (the changesets action opens one) | only if the repo has workflows |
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
registry 403 (the token table above), an age gate refusing a fresh package of ours (preapprove
the scope), Yarn not on the runner's `PATH` (a committed `yarnPath` avoids Corepack).

**A slow run:** read the step times (`gh run view <id> --json jobs --jq '.jobs[].steps[]|.name'`
plus the log's timestamps). Downloads and Yarn's link step are cached by the reference job
(toolchain `references/commands.md`, The CI contract, Caching); what is left is the work, and a
slow `test` is a test-doctor matter (Tiers), not a cache one.

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).

## The local registry token lives in the keychain

The standard (owner, 2026-11-09): a person's classic token for GitHub Packages is a keychain item,
not a line in a file. `~/.yarnrc.yml` names it and the shell profile exports it; Yarn fills
`${NAME:-}` from the environment (documented Yarn interpolation; unset gives "No authentication
configured", not a crash).

```yaml
# ~/.yarnrc.yml (no secret in it)
npmRegistries:
  "https://npm.pkg.github.com/":
    npmAuthToken: "${GITHUB_PACKAGES_TOKEN:-}"
```

- **macOS:** `security add-generic-password -U -s vibes-local -a GITHUB_PACKAGES_TOKEN -w`
  (prompts), and in `~/.zprofile`:
  `export GITHUB_PACKAGES_TOKEN="$(security find-generic-password -s vibes-local -a GITHUB_PACKAGES_TOKEN -w 2>/dev/null)"`.
  Moving an existing literal token: pipe `add-generic-password ... -w "<token>"` into
  `security -i` (stdin, so the value is never in argv), check the read-back, then swap the line.
- **Linux with a desktop keyring** (libsecret, `libsecret-tools`):
  `secret-tool store --label="GitHub Packages (yarn)" service vibes-local account GITHUB_PACKAGES_TOKEN`,
  and `secret-tool lookup ...` in `~/.profile`.
- **Headless Linux** (WSL, servers; no keyring running): the literal token in `~/.yarnrc.yml`,
  `chmod 600`. CI uses a repo secret (below), never this.
- Service `vibes-local` holds the person's own tokens for their machine; `vibes-ci` holds what the
  owner pushes to repos (next section). Programs that skip the login profile (GUI git clients,
  launchd) get no token; only installs need it.

## Repo secrets come from the Keychain

The standard (owner, 2026-11-08): the owner files each CI token once in the login Keychain
(`security add-generic-password -U -s vibes-ci -a NAME -w`) and `yarn pkg-doctor gh secrets`
lists what the repo needs (the `secrets.NAME` in its workflows) against the Keychain and the
repo; `--apply` pipes each into `gh secret set` on stdin. Never paste a secret in the GitHub UI
and never put a value in a command line. The first `--apply` per repo is the owner's go-ahead.
See pkg-doctor `docs/gh.md`.

## Protecting `main` (`pkg-doctor gh protect`)

Owner, 2026-11-08: feature-branch ceremony is the baseline for every repo. `yarn pkg-doctor gh
protect [owner/repo]` is a dry run that says whether the "main by PR only" ruleset exists or
differs; `--apply` creates it (POST), or updates a same-named one (PUT), never a duplicate. Run it
for every new GitHub repo, and once per existing one. Details: pkg-doctor `docs/gh.md`.
