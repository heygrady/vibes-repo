# flow

The workflow ceremonies as one command (`vibes-flow`): the policy of the work-loop skill's GitHub
mode written in code, so an agent runs one command where it used to run fifteen. Incubating here;
the plan is [project 04-vibes-flow](../../.devnotes/projects/04-vibes-flow/README.md).

```sh
yarn vibes-flow status        # where the work stands, and the next step
yarn vibes-flow status --json
```

## What's here

- `status`: read only. The branch, the open BRANCH OPEN / RELEASE CEREMONY lines, open holds,
  unpushed commits, dirty files, the PR as a state machine, cross-repo links and the next step.
- `src/features/ceremony/`: the log lines (parse, write, "what is open"), holds, the steps and their check-box progress.
- `src/features/finish/`: the PR state machine, the typed refusals and the next step.
- `branch`, `finish`, `hold`, `unhold`, `log close`: open or join, the scripted merge tail, holds, the late done line.
- `working <package>`: declare work in a package until a time (`src/features/working/`); whole-tree commit passes leave it out.
- `board` (`src/features/board/`): the generated board, from the tracks' Now and the tickets.
- `src/features/branch/`: the name validator and open or join.
- `land` (`src/features/land/`): GitHub mode's merge and release in code: wait for the PR's CI,
  merge it, watch the release run when the PR versioned something (CI tags and publishes), finish
  on an up-to-date `main`. Resumable, with check-box progress.
- `ceremony`: the resumable release ceremony; in GitHub mode it versions on the branch (no tags), commits the done line before its one push and ends by landing the PR, outside it
  it versions, waits for CI and merges (`--checkpoint` or `publish.checkpoint` stops ready to merge for `--merge`); `commit --plan` / `--apply`: the
  commit flow. All are in [docs/run.md](docs/run.md).

How it works: [docs/run.md](docs/run.md).
