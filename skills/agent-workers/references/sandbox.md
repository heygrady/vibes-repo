# Worker sandboxes and connected repos

This reference owns **what an agent worker's sandbox allows, how to diagnose snags and test
failures, how connected repos work, and how to widen mounts**. It exists so agents can diagnose
sandbox blocks and extend mounts safely without breaking permissions, and teaches the declared
settings, snag vs test-failure triage, connected-repo rules, and the widening probe.

- Read [SKILL.md](../SKILL.md) when spawning, selecting, or briefing a worker.
- Read [onboarding.md](onboarding.md) when setting up worker files for a new repo.
- Read [delegate](../../delegate/SKILL.md) when writing briefs or reading worker reports.

## Declared sandbox files

The repo declares what a worker may do in each vendor's own settings format, and the launcher
passes the file on every call. A repo without the file has no workers of that vendor. The vendor's
sandbox stays on; `--dangerously-skip-permissions` and its Codex twin are never used.

| File                               | Vendor | What it holds                                                                                              |
| ---------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------- |
| `.agents/agy-worker.settings.json` | agy    | Sandbox on, `proceed-in-sandbox`, and the mounts: `read_file(path)` read-only, `write_file(path)` read-write |
| `.agents/codex-worker.config.toml` | Codex  | `sandbox_mode = "workspace-write"`, the writable folders outside the workspace, network                    |
| `.agents/claude-worker.settings.json` | Claude | Claude Code settings passed as `--settings`: `.git`, `.env` and git commit or push denied, the sandbox on, the caches writable |

- `~/` in either file is the home folder (the launcher expands it), so the files are portable.
- agy's sandbox hides everything not mounted, so its file lists the toolchain (the Vite+ install,
  `~/.local/bin`, uv's Pythons and cache, yarn's folder and `~/.yarnrc.yml`, git config), the
  linked repos, the repos this one bridges to (their worktrees too: a worktree is its own path),
  and the archive. Codex can read everywhere and needs only the caches writable.
- Closed under the files as shipped: writes to `.git` (no staging, no commits). That is the
  declared files' doing, not the launcher's: a repo that opens it writes the reason beside it.
- Open: the network, as for any subagent (owner, 2026-12-03: "The network access is not such a
  much deal for a sub agent to have. That's normal.").
- Never open by default: another tool's own state. The one known case is below.
- Enforced by the launcher, whatever the file says: API keys stripped, agy's paid credits off,
  Codex approvals never asked, and no start under the quota floor (`rig_core.quota`).

## Diagnosing snags vs test failures

**A tooling snag is a missing declaration.** `operation not permitted`, a tool `"not found"` that
is on the PATH, or a config file that `"fails to parse"` usually means the sandbox cannot see a
path. Check the failing path first (a real syntax error, or a write the files close on purpose,
looks the same); when it is a missing mount, fix it in the repo's file, never work around it in the
brief.

**A test that fails only inside the sandbox is a finding about the test, not a snag to get past.**
The sandbox hides much of what a portable test never needs: other processes, the archive,
sibling repos, real models. A test that binds localhost (`listen EACCES`), lists real processes
(`psutil` or `sysctl`: `operation not permitted`), reads live data, or loads a model is very
likely off policy (`test-doctor`: tests mock externals and use tiny fixtures; live data or models
only under a written policy).

- The worker reports each one with what it touched and moves on; it does not chase the test green,
  and nobody widens the sandbox for it.
- The lead tickets the test for a `test-doctor` pass.
- If the sandbox is too tight for honest work (for example, a test of a real server needs a port),
  that is decided per kind once the test's policy is understood, and the declared files change then;
  keep the cases in the repo's trust file so the pattern shows. The commit pass outside the sandbox
  proves the work, not the test's policy.

## Connected repos

Work here spans repos: a skill fix in vibes-repo found from a customer, a launcher change in
`example-models`, a bridge fix in another repo's worktree. A worker that can only write in the repo it
was started from is blocked on all of it, and the task falls back to the driver's own mid-low agent
(Claude: a Claude agent). So a repo
declares its **connected repos** in its worker files at setup as one standing decision by the
owner, not one snag at a time:

| Connection                                             | Read | Write                                                                             |
| ------------------------------------------------------ | ---- | --------------------------------------------------------------------------------- |
| The vibes repos (vibes-repo, example-models, vibes-package) | yes  | yes: skills, docs, and shared packages are fixed where they live                  |
| A repo this one bridges to (its consumer or its source) | yes  | its bridge worktree only; its main tree stays closed while other sessions work there |
| An unrelated repo                                      | no   | no                                                                                |

- **`.git` stays closed in every one of them.** A worker edits; the commit pass of the repo that
  was edited commits, from that repo's root, on its hot branch.
- **A worker follows the edited repo's rules:** the brief names that repo's `AGENTS.md`, and the
  report says which repos were touched. Each touched repo gets its own log line and commit pass
  (`cross-repo` skill).
- **The list is written in both files** (`read_file` / `write_file` lines for agy,
  `writable_roots` for Codex), with a comment naming the owner's decision and its date. A repo
  added to the family later is one more line and one probe.
- **A repo that has its own sessions gets its own worker files too**
  ([onboarding.md](onboarding.md)), so a session there has workers without borrowing another
  repo's sandbox.

## Widening a worker's sandbox

Widening a worker's sandbox is the owner's decision. The declared files are permission settings: an
agent that adds a mount on its own is changing what its own delegates may reach, and the harness
refuses it (Claude Code's auto mode denies the edit as self-modification).

1. **Check before you brief.** A task about another repo, a worktree, or a drive needs that path
   in the worker's file. Codex reads everywhere; agy sees only what is mounted. Read the file
   first; a missing mount found after the worker starts costs a turn.
2. **Ask with the exact line**, once: the path, `read_file` or `write_file`, which worker, and
   what it is for. Reads of the owner's own sibling repos are a small ask; a write outside the
   repo is a real one and says why the work cannot be done from inside.
3. **When the owner says yes, make the edit yourself:** their go is the authorization, and the
   edit then goes through. Run the probe below. Say in the report what was added.
4. **Meanwhile, do not stall:** give the task to a worker that can already read the path (a Codex
   worker or the driver's own mid-low agent), or have the blocked worker write a script that you run.

**The probe**, after any change to a declared file: run one worker turn that lists the new path,
reads one file in it, and tries to create a file there (which must fail for a read mount and
succeed for a write mount), reporting each exit code.

## Codex driving agy workers

A terra or sol worker that starts a helium worker through a relay (cross-rig, Codex driving)
fails inside the Codex sandbox: the launcher reports `worker failed: JSONDecodeError`, and agy
itself says `open ~/.gemini/antigravity-cli/log/...: operation not permitted`. agy writes its logs
and crash files under its own state folder, which the Codex sandbox keeps closed.

The recovery, offered and not the default: add `"~/.gemini/antigravity-cli"` to `writable_roots`
in `.agents/codex-worker.config.toml` (the commented line in the template), with the reason and the
date beside it. It lets every Codex worker in the repo write agy's state, so open it only in a repo
that runs this pairing (owner, 2026-12-03: "The ability to edit a different tools is not the
default you want unless you are trying to unblock cross tool sub agents with codex driving.").
Checked with `codex sandbox -c ... -- agy models`: with the folder writable and the network open,
agy lists its models; without either, it fails.
