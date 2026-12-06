# The gh doctor (`src/gh/`, `repo-doctor gh`)

Read-only checks of a repo's GitHub side, against the settings its mode wants (gh-repo skill,
Settings by mode; work-loop `references/github-mode.md`). `--repo owner/name` names the repo;
without it `gh repo view` finds it from the working folder, and none found is a usage error
(exit 2). `--json` prints `{ repo, mode, rows: [{ check, status, detail, fix? }] }`. Exit 0 when
every row is ok, 1 when any is `warn`. Mode is `github` when `vibes.json` `publish.prs` is true,
else `backup`.

Nothing is changed: a warning carries the command that would fix it, for the owner to run or
approve. Secrets are listed by name; no token or value is read or printed. The two machine rows read
`~/.yarnrc.yml` and `~/.npmrc` as files and print only file, line and key.

## Design goals (the tests check these)

- **Every call goes through one injectable `Runner`** (`runner.ts`): `gh` and `yarn` only. The
  tests hand in recorded responses (`tests/gh/recorded.ts`); an unrecorded call fails, so no test
  touches the network.
- **The machine rows read files under a `home` it is handed** (the real one from the command),
  so the tests use a temp home on policy and never read the person's own.
- **An unreadable API is a warning, not a crash**: a token without admin cannot list rulesets or
  secrets, and says so.

## The rows

| Row | Ok when | Mode |
| --- | --- | --- |
| `gh auth` | logged in; the token has `repo`, and `workflow` if the repo has workflows | both |
| `registry token` | `yarn npm whoami --scope <owner>` works (Yarn's classic token, not gh's) | `publish.strategy` is `registry` |
| `home secrets` | `~/.yarnrc.yml` and `~/.npmrc` name their tokens (`${NAME}`); none holds one literally or is world-readable while it does ([registry.md](registry.md)) | both |
| `registry config` | the two files agree on our scope's route, the token's source and the age gate, and each exempts every scope it routes to its own registry (`repo-doctor registry --apply` writes both) | both |
| `repo settings` | visibility matches `vibes.json`; merge commits only | the merge rules in GitHub mode |
| `delete on merge` | `delete_branch_on_merge` on; fix `gh api -X PATCH repos/<r> -F delete_branch_on_merge=true` | GitHub mode |
| `main ruleset` | active rulesets on `main` forbid deletion and force push (the PR rule comes from `gh protect`) | both |
| `required checks` | `check-test` on `main` when a workflow runs that job on PRs and, where a workflow runs `changesets/action` (a version PR), a workflow mints a GitHub App token (`src/gh/checks.ts`, `wantedChecks`; GitHub mode has no version PR since ADR 0004, so it needs no token); missing is the warning, fix `yarn repo-doctor gh protect --apply`. Without that token a PR opened with `GITHUB_TOKEN` runs no checks, and a required one would block it for good: present is the warning, naming the checks; fix `gh protect --apply` (it removes the rule) or remove it at `github.com/<r>/rules`. Otherwise other checks are listed, not judged | both |
| `classic protection` | none (rulesets replace it) | both |
| `actions` | default token `read` | repos with workflows |
| `actions PRs` | "Allow GitHub Actions to create and approve pull requests" on (`can_approve_pull_request_reviews`), for a repo whose CI opens a PR; fix `gh api -X PUT repos/<r>/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true` | `changesets/action` |
| `actions secrets`, `dependabot secrets` | every `secrets.NAME` in `.github/workflows` (Actions) or `.github/dependabot.yml` (Dependabot) is in its store; `GITHUB_TOKEN` is the runner's and skipped; a secret nothing reads is noted | both |
| `collaborators` | listed, never judged: one human with CI is a fine GitHub-mode repo | both |
| `packages` | the repo's npm packages are as private as the repo | `registry` |

The organization-level secrets and per-package Actions grants are not read (the gh-repo skill
does not use them).

## The Keychain secrets bin (`repo-doctor gh secrets [<owner/repo>] [--apply]`)

The standard way a repo gets its CI secrets (owner, 2026-11-08): never paste a secret in the
GitHub UI. The owner files each token once in the macOS login Keychain, which prompts for the
value so nothing is on a command line or in history:

```sh
security add-generic-password -U -s vibes-ci -a NAME -w
```

The repo defaults to the origin `gh repo view` finds. The names a repo needs are every
`secrets.NAME` in `.github/workflows/*.yml` (`GITHUB_TOKEN` skipped).

- **Dry run (default):** per name, whether the Keychain has it (the exit status of
  `security find-generic-password -s vibes-ci -a NAME`, never `-w`) and whether the repo has it
  (`gh secret list`). A missing name prints the exact `security add-generic-password` command.
  Exit 1 when any needed name is missing from the Keychain, else 0.
- **`--apply`:** each name in the Keychain is read with `-w` and piped to
  `gh secret set NAME -R <repo>` on stdin. The value is never in argv, output, logs or a file and
  is not kept past the call. A name missing from the Keychain is refused for that name and the
  command exits 1 at the end; nothing is skipped silently.

Setting a secret is repo machinery on the stop list: the first `--apply` per repo is the owner's
go-ahead. Dependabot's store and a list in `vibes.json` are not read yet (no such key exists).

Design goals (`tests/gh/secrets-bin.test.ts`): `security` and `gh` are stubs on PATH; the dry
run never asks for a value; `--apply` sets only Keychain names and refuses the rest; the value
appears in no captured stdout or stderr and in no `gh` argv.

## The main ruleset (`repo-doctor gh protect [<owner/repo>] [--apply]`, `src/gh/protect.ts`)

Standard for every GitHub repo (owner, 2026-11-08: feature-branch ceremony is the baseline). The
ruleset "main by PR only": target `branch`, include `~DEFAULT_BRANCH`, rules `deletion`,
`non_fast_forward` and `pull_request` (0 approvals), **no bypass actors**, active. Never bypass it,
never merge with `--admin`. **`check-test` required** (owner, 2026-12-04, ticket
261204-gh-app-token-ci-gate), not strict, when the working folder's workflows earn it
(`wantedChecks`, `src/gh/checks.ts`): a workflow runs a `check-test` job on pull requests and,
where a `changesets/action` version PR comes, a workflow mints a GitHub App token
(`actions/create-github-app-token`). GitHub mode has no version PR ([ADR 0004](../../../docs/decisions/0004-lean-ci-one-release-run.md)),
so it needs no token. Otherwise it requires none, prints why, and a `required_status_checks` rule
on the same-named ruleset is a difference `--apply` removes: a PR opened with `GITHUB_TOKEN`
never runs its checks, so a required one would block it (the 2026-11-09 rule). Run it from the repo's clone.

- **Dry run (default):** reads `repos/<r>/rulesets` and says `in place`, `missing`, or `differs`
  with what differs (bypass actors, rules, enforcement, coverage). Exit 1 when not
  in place.
- **`--apply`:** `gh api -X POST repos/<r>/rulesets --input -` when absent; `-X PUT
  repos/<r>/rulesets/<id>` when the same-named ruleset differs; nothing when it matches. The body
  goes on stdin. Exit 1 if the API is unreadable or a write fails.

Design goals (`tests/gh/protect.test.ts`, a stub `gh` on PATH): a dry run writes nothing; apply
creates once with the exact body; a second apply is a no-op; a differing ruleset is updated, never
duplicated; an unreadable API is a reported failure; it requires `check-test` (created with it,
added to a ruleset without it, left alone once there), in GitHub mode on `GITHUB_TOKEN` too; where
a `changesets/action` version PR comes without an App token, a required check found on the
ruleset is removed. `tests/gh/required-checks.test.ts`: the row wants `check-test` and warns while
it is missing, in GitHub mode with or without the App token; with a `changesets/action` version
PR and no token it is ok with none and warns on one, naming it and the fix; in backup mode it
wants `check-test` from `ci.yml` and lists what is required.
