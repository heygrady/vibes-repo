# The gh doctor (`src/gh/`, `pkg-doctor gh`)

Read-only checks of a repo's GitHub side, against the settings its mode wants (gh-repo skill,
Settings by mode; work-loop `references/github-mode.md`). `--repo owner/name` names the repo;
without it `gh repo view` finds it from the working folder, and none found is a usage error
(exit 2). `--json` prints `{ repo, mode, rows: [{ check, status, detail, fix? }] }`. Exit 0 when
every row is ok, 1 when any is `warn`. Mode is `github` when `vibes.json` `publish.prs` is true,
else `backup`.

Nothing is changed: a warning carries the command that would fix it, for the owner to run or
approve. Secrets are listed by name; no token or value is read or printed.

## Design goals (the tests check these)

- **Every call goes through one injectable `Runner`** (`runner.ts`): `gh` and `yarn` only. The
  tests hand in recorded responses (`tests/gh/recorded.ts`); an unrecorded call fails, so no test
  touches the network.
- **An unreadable API is a warning, not a crash**: a token without admin cannot list rulesets or
  secrets, and says so.

## The rows

| Row | Ok when | Mode |
| --- | --- | --- |
| `gh auth` | logged in; the token has `repo`, and `workflow` if the repo has workflows | both |
| `registry token` | `yarn npm whoami --scope <owner>` works (Yarn's classic token, not gh's) | `publish.strategy` is `registry` |
| `repo settings` | visibility matches `vibes.json`; merge commits only and delete-on-merge | the merge rules in GitHub mode |
| `main ruleset` | active rulesets on `main` forbid deletion and force push (no PR rule: everyone who can push bypasses it) | both |
| `required checks` | no `required_status_checks` rule on `main` (off policy: it blocks the version PR, whose CI never runs) | both |
| `classic protection` | none (rulesets replace it) | both |
| `actions` | default token `read`; Actions may create PRs when a workflow runs `changesets/action` | repos with workflows |
| `actions secrets`, `dependabot secrets` | every `secrets.NAME` in `.github/workflows` (Actions) or `.github/dependabot.yml` (Dependabot) is in its store; `GITHUB_TOKEN` is the runner's and skipped; a secret nothing reads is noted | both |
| `collaborators` | listed, never judged: one human with CI is a fine GitHub-mode repo | both |
| `packages` | the repo's npm packages are as private as the repo | `registry` |

The organization-level secrets and per-package Actions grants are not read (the gh-repo skill
does not use them).
