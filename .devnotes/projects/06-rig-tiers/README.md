# 06: rig tiers, any driving rig and always the latest model

Track: [workflow](../../tracks/workflow.md). Ticket:
[261203-workflow-rig-tiers](../../tickets/open/261203-workflow-rig-tiers.md). Status: policy
written (phase 1), sweep next.

## Why

The skills were written with Claude Code driving, so they name Claude models as roles ("handed
to a Haiku agent at low effort"). The operator may drive a session from Claude Code, Codex or agy,
and an unknown harness may turn up in a vibes repo. Owner, 2026-12-03: "What we want is the lowest
quota and effort level that we approve on this platform." And: "We want to lean more generic
while also admitting that we're formally supporting these three and also leaving open the
possibility that an unexpected harness might be driving an unexpected agent in a vibes-repo and
they should know how to behave and we should be up front about those base assumptions."

On versions, the same day: "We'd prefer to always upgrade. So, 6.0 sol upgrades to 6.2 sol and
terra would upgrade to 6.2 when available and hydrogen would upgrade to 4.1 when available. We
rarely if ever want to hold back a released version ... older code should be redone to mean 'the
low tier at low in this current rig' and then the rig is up to date and then low-low has a
meaning that we inherit for free."

## The policy (one home)

[skills/delegate/references/rigs.md](../../../skills/delegate/references/rigs.md): the rig's
prerequisites (subagents, low/mid/high tiers, effort, AGENTS.md found unaided, quota as cost), the
tier table, always the latest release, effort, picking, an unlisted rig, reading old wording.
`delegate/SKILL.md` carries the short table and the lanes in tiers.

| Tier     | claude | codex | agy      |
| -------- | ------ | ----- | -------- |
| low      | haiku  | luna  | hydrogen |
| mid      | sonnet | terra | hydrogen |
| high     | opus   | sol   | neon     |
| frontier | fable  | astra | carbon   |

Frontier is avoided; Gemini 3.x and argon are deprecated (carbon treated so too).

## Prior art

vibes-model already holds part of this: `rig-core`'s `REVIEWERS` table resolves a reviewer name
to one model id, and `label-rig` says "Latest reviewer from rig-core's REVIEWERS (never a model id
in a tool)" and "Cheapest tier that passes". What it lacks: names are vendor models, not tiers;
ids are pinned by hand, so they drift (terra on `gpt-6.1-terra` while sol moved to 6.2 on
2026-11-18; `gemini-3.8-flash-*` and argon still callable; no neon).

## Phases

1. **Policy** (done, branch `docs/rig-tiers`): `rigs.md`, delegate's tier and lane sections,
   commit-everything in tiers.
2. **Sweep vibes-repo's skills** (one mid-tier agent, same branch). The survey
   ([reports/261203-model-name-survey.md](reports/261203-model-name-survey.md)) lists every hit.
   - Roles by model name to tiers: work-loop, board-upkeep, test-doctor, split-file,
     archive-upkeep, local-upkeep, disk-upkeep (asset-record), cross-repo, agents-doctor and its
     template, doc-rework, skills/README.md, docs/principles.md; the trust template keyed by tier.
   - Deprecated models out: agy-jobs' `gemini-3.8-flash-*` examples, argon in agent-workers.
   - Claude-only mechanics labelled as Claude's, with the rig-neutral statement beside them:
     the relay (`.claude/agents/`, `Agent(subagent_type)`), the Explore agent, scratch under
     `/private/tmp/claude-*`, "falls back to a Claude agent", the 3-minute backgrounding, CLAUDE.md
     as the entry file.
   - Leave alone: field notes, owner quotes, vendor setup facts (MCP configs, CLI state, auth).
3. **Floating ids in code** (vibes-model, its own ticket, cross-repo skill): `REVIEWERS` gains
   tier aliases per provider (`codex:low` and so on) that resolve to the newest family release;
   terra moves to 6.2 when `codex debug models` lists it; gemini 3.8 and argon entries go (or alias
   to hydrogen and neon); neon added; a pin carries its reason. A check that the table matches the
   vendors' lists, so drift shows up as a warning rather than a surprise. Code names its adapter
   per rig (rig-core's `providers/` already splits by vendor). Also doc-rework's `rig.py`, which
   launches workers by hard-coded name.
4. **Integration example: stock-vibes** after the release: pin the skills, then an
   agents-doctor pass so its AGENTS.md says "commits to a low-tier agent" instead of Haiku and
   Sonnet. Then the other customers at their next pin (the log notes the behavior change).

## Adapters

Owner, 2026-12-03: "Code should be clear about the adapter in use and we can bias towards how
claude does it for describing the generic feature ... If relay is just what claude calls it, be
clear what you mean by it and the harness performing the skill can decide for itself what it is
capable of." Also: "agy calls it 'swarms' which is just how claude does sub agents", and "codex
also can do sub agents ... We can presume that capability."

- Skills describe a feature once in Claude's words; a forked concept links one map,
  [skills/delegate/references/adapters.md](../../../skills/delegate/references/adapters.md)
  (subagent, agent definition, worker, relay; folders, formats, effort, continuing, headless
  calls), each row marked used, local or docs.
- Code names its adapter: a module, function or config per rig, never a Claude path presented as
  the only way. The relay template is now `relay-agent.claude.md`.
- Relays exist only for Claude Code so far. Codex and agy have agent definitions
  (`.codex/agents/*.toml`, `.agents/agents/*.md`), so a relay there is the same instructions in
  their format; build it when a session is first driven from one (phase 5).

## Phase 5: relays for Codex and agy

Write the relay as a Codex and an agy agent definition, probe each once (a turn, a continue), and
mark the adapters rows used. Open: continuing a finished subagent is not documented for either.

## Open question for the owner

- Where does an unlisted rig's tier line live: the repo's `AGENTS.md` (proposed), or `vibes.json`
  so tools can read it?
