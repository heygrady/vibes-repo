# Onboarding a repo for agent workers

For whoever sets a repo up the first time. About half an hour, most of it the probe. The worked
example is football-scans (2026-11-13); its files are the templates beside this skill.

## Before you start

| Need                                                        | Check                                                         |
| ----------------------------------------------------------- | ------------------------------------------------------------- |
| `rig-core` in the repo's Python environment                 | `uv run python -c "import rig_core.worker"`                   |
| `agy` on the PATH, signed in to the plan                    | `agy models` lists `gemini-helium-low`                        |
| Codex signed in to the ChatGPT plan (binary ships with rig-core) | `uv run rig-core quota` reads both accounts              |
| Skills that agy can load                                    | `yarn pkg-doctor` shows no `skill-link` warning (step 1)      |

A repo with no Python workspace has no launcher yet: add `rig-core` to a tools workspace
(`cross-repo` skill), or wait for a packaged launcher (vibes-model 261113-rig-core-agent-worker).

## 1. Skills inside the repo

agy loads a skill only when its real path is inside the workspace. A link that leaves the repo is
skipped: an absolute link into a checkout, or a relative one that passes through a linked
(`portal:`) package. A relative link into an installed package loads. Codex and Claude Code load
either kind. (Measured 2026-11-13, agy 1.5.8.)

```sh
yarn add -D @heygrady/vibes-repo-skills
yarn pkg-doctor skills
```

That is the standing policy anyway (`repo-create` skill, `references/adopting.md`, "Link the
skills"): the absolute links also dangle in CI and on any other machine. Skills from a repo whose
skills package is not published yet stay absolute, and a worker reaches them by path
(`.agents/skills/<name>/SKILL.md`) when the brief names them. A skill being co-developed through
`repo-doctor link` is in the same position until it is pinned again.

## 2. Declare the sandboxes

Copy the worker templates to `.agents/` and edit the paths.

- `agy-worker.settings.json`: agy's sandbox hides everything that is not mounted. Keep the
  toolchain rules (`~/.local/share/vite-plus`, `~/.local/bin`, `~/.local/share/uv`,
  `~/.cache/uv`, `~/.yarn/berry`, `~/.yarnrc.yml`, git config). Add a `read_file(...)` rule for
  each repo this one links to and for the real path behind `.archive` if it has one.
- `codex-worker.config.toml`: reads are open, so it lists only the folders a command writes
  outside the repo (uv's and yarn's caches).
- `grok-worker.sandbox.toml` (only for `qwen4` workers on our own model): the same writable roots
  as Codex's file; grok's install, config and the GPU reservation are
  [grok-local.md](grok-local.md).
- `claude-worker.settings.json` (only if Codex or agy sessions drive here): Claude Code settings;
  reads are open, `.git` and `.env` closed, and `sandbox.filesystem.allowWrite` lists the caches.

Leave `.git` writes closed and the network open (as the templates ship). A repo that changes
either writes the reason in a comment beside the setting (JSON has no comments: put it in the
repo's AGENTS.md line). Another tool's state folder (agy's, for Codex driving agy workers) is an
opt-in: [sandbox.md](sandbox.md#codex-driving-agy-workers).

## 3. The relays

The relay steps live in Claude Code agent definitions; Codex points an agent definition at them
and agy carries them in a swarm brief ([other-drivers.md](other-drivers.md)).
The template reads `changed_by_repo` and `commit_requested` from the result, which rig-core
releases after 0.18.0 write: a repo pinned at 0.18.0 or older keeps its old relay (the shell
snapshot) until its rig-core pin moves, and then takes the template and the pin together. Copy the Codex
template too if Codex sessions drive here. Copy
`templates/relay-agent.claude.md` to `.claude/agents/helium.md`, `terra.md` and `sol.md`
(keep `hydrogen.md` only as a legacy alias if needed, phased out in favor of `helium`). In each,
change every `helium` (frontmatter name, the launcher command, the status line), the
description (the rows in SKILL.md say what each is for), and the settings file it mentions
(`codex-worker.config.toml` for terra and sol). For a `qwen4` relay, the changes are in
[grok-local.md](grok-local.md#the-relay). A session started after the files exist has the
agent types. For Codex drivers, copy `templates/relay-agent.codex.toml` to
`.codex/agents/helium.toml` (and a Claude worker's name if wanted); for Claude workers, copy
`templates/claude-worker.settings.json` to `.agents/claude-worker.settings.json`.

## 4. Probe, once per vendor

Save this as a brief and run it through the launcher for `helium` and for `terra`, swapping in
the repo's own commands:

```text
A tooling probe; change no tracked files. Run each command as its own step, exactly as written,
and report for each: exit code and the last 3 lines of output (full error text if it failed).

1. yarn --version
2. yarn fmt:check
3. yarn check
4. <one fast Python test>
5. <one fast TypeScript test>
6. ls .archive/ | head -3        (if the repo has one)
7. git status --short | head -3

Then list the skills that were listed to you at the start.
```

```sh
uv run python -m rig_core.worker helium --brief probe.md --out probe.json --minutes 5
```

| The probe says                                             | It means                                 | Do                                              |
| ---------------------------------------------------------- | ---------------------------------------- | ----------------------------------------------- |
| `operation not permitted: <tool>`, or a tool "not found"   | Its install folder is not mounted (agy)  | `read_file(<folder>)`                           |
| `Parse error when loading ~/.yarnrc.yml` and the like      | A config file is not mounted (agy)       | `read_file(<file>)`                             |
| `Operation not permitted` on a cache write                 | A cache is not writable                  | `write_file(<folder>)`, or Codex `writable_roots` |
| `.git/index.lock: Operation not permitted`                 | The closed `.git`, as intended           | Nothing                                         |
| fmt or check red with file names                           | A real red in the tree                   | Nothing here; the probe passed                  |
| The repo's skills are missing from the list (agy)          | Links leave the repo                     | Step 1                                          |
| `declares no agy worker settings`                          | The file is missing or the cwd is wrong  | Run from the repo root                          |
| `QuotaLow`                                                 | Under the floor                          | Wait for the window; never keys or credits      |

Done when the only reds are real ones. Then spawn each relay once with a one-line read-only task
and send one follow-up, to see the thread continue.

## 5. Say so

One line in the repo's AGENTS.md (workers, where the relays and settings are, this skill), a row
in its skills table, and commit: the settings files, the relays and the links are all tracked.
