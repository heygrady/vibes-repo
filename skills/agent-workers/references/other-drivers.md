# Relays when Codex or agy drives

The relay is the same everywhere: a thin low-low subagent of the driving rig that hands a brief to
the launcher and returns the worker's reply. Its steps have one home, the Claude relay
(`.claude/agents/<worker>.md`, from [templates/relay-agent.claude.md](../templates/relay-agent.claude.md));
the other rigs' adapters point at those steps instead of copying them. The steps are thin: the
launcher (`rig_core.worker`) works out what changed in every repo the worker may write
(`changed_by_repo`) and whether the brief asked for a commit (`commit_requested`), and that commit
is `vibes-flow commit --plan --paths-from <result>` in each touched repo, so a relay on any rig
runs the same commands and reads the same fields. What each rig calls the
parts: [delegate/references/adapters.md](../../delegate/references/adapters.md).

A worker of the driver's own vendor is just its own subagent: no relay. Results below were probed
on 2026-12-03 (vibes-repo `.devnotes/projects/06-rig-tiers/reports/261203-relays-on-codex-and-agy.md`).

## Codex drives: an agent definition

`.codex/agents/<worker>.toml` comes from
[templates/relay-agent.codex.toml](../templates/relay-agent.codex.toml): `pkg-doctor skills` renders
`helium`, `terra` and `sol` where the file exists; for a Claude worker (`haiku`, `sonnet`, `opus`)
copy it and change every `<worker>`. Codex finds project agents in a trusted project and starts them by
name; the relay runs on luna, low effort.

- **Reaching agy from inside a Codex worker** (terra or sol itself starting a helium relay) also
  needs agy's state folder writable: an opt-in, never the default
  ([sandbox.md](sandbox.md#codex-driving-agy-workers)).
- The `model` slug is Codex's concrete name for luna; `rig-core reviewers --check` reports when a
  newer luna ships, and the template moves with it.

## agy drives: a swarm brief

agy calls subagents **swarm agents**; its older sub-agents tool is deprecated and sees only
built-ins (`self`, `research`, `image-generator`), so a brief says "swarm", never "subagent".
`swarm add` takes a name and a brief, not an agent definition: agy does not load
`.agents/agents/<name>.md` for it. So the relay is carried in the brief:

1. `swarm` with action `add`, name `<worker>-relay`, and as the brief the body of
   `.claude/agents/<worker>.md` (after its frontmatter), a blank line, then
   `Message for the <worker> worker: <the brief>`.
2. Read its reply from the board (`swarm_wait`, `read_board`): the worker's response and the status
   line with the thread id.
3. A later turn: `post_message` with `@<worker>-relay thread <id> <the next turn>`.

The swarm agent runs on helium low (agy has no lower tier). Probed: an agy worker started a terra
relay this way, got its reply, and continued the same terra thread on a second turn.

## A Claude worker

For a Codex or agy driver, Claude is the other vendor: `haiku`, `sonnet` and `opus` are workers
like the others (`rig_core.worker sonnet ...`). The repo declares the sandbox in
`.agents/claude-worker.settings.json` ([templates/claude-worker.settings.json](../templates/claude-worker.settings.json)),
passed as `--settings`; keys are dropped so the turn runs on the plan's login. Probed: a write to
`.git` by shell and by the Write tool, and a write outside the repo, were all denied.
