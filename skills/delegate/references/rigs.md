# Rigs and tiers

A **rig** is the CLI harness that drives a session: Claude Code, Codex, agy, or another. The
operator picks the rig, and may switch between them from one session to the next. The skills name
**tiers** (low, mid, high), never one vendor's models, so they read the same under any rig.
"Handed to a low-low agent" means the driving rig's low-tier model at low effort.

Owner, 2026-12-03: "We want to lean more generic while also admitting that we're formally
supporting these three."

## What every skill assumes of the rig

These are prerequisites. Claude Code, Codex and agy meet all of them out of the box.

1. **It can start subagents**, briefed in full, that run in the repo and report back.
2. **It has a low, mid and high tier** that the operator approves (the table below for the three
   supported rigs; the repo's `AGENTS.md` for any other), and it can start a subagent on any of
   them.
3. **It can set a subagent's effort** (low or medium). A rig that cannot runs the model's default
   and says `default effort` wherever a skill asks for the effort (a commit trailer).
4. **A subagent finds the rules itself**: it reads `AGENTS.md` and the skills in `.agents/skills/`
   without being told where they are.
5. **Quota is the cost that matters.** Each vendor's quota is separate; the tier sets how fast a
   task spends it.

What each rig calls these features and where it keeps them (Claude's subagents are agy's swarms;
agent definitions live in `.claude/agents/`, `.codex/agents/` or `.agents/agents/`):
[adapters.md](adapters.md).

A rig that cannot start subagents does the delegated steps itself, in the same order, and says so
in its report. Expect it to fill its context faster.

## The tiers

| Tier     | For                                                                        | claude | codex | agy    |
| -------- | -------------------------------------------------------------------------- | ------ | ----- | ------ |
| low      | Bulk and mechanical passes: the commit pass, tagging, scans, rough drafts  | haiku  | luna  | helium |
| mid      | The workhorse: planned work with a decent process and stable policy        | sonnet | terra | helium |
| high     | Detailed work with many decisions in it                                     | opus   | sol   | neon   |
| frontier | Experimental. Avoid it; use it only for a named, rare case with the owner's go | fable  | astra | carbon |

- **agy has two active tiers, not three** (ignoring Free and Enterprise-only models). **Gemini
  Helium** (`gemini-helium-low`, `-medium`, `-high`, `-xhigh` — note `gemini-helium-*`, not
  `gemini-4-helium-*`) is the workhorse approved for both low and mid work (same tier as Sonnet).
  **Gemini Neon** (`gemini-4-neon-*`) is the high/best tier (same tier as Opus). Gemini's models
  do not line up with the other vendors' three tiers; the quota tier is what the table follows.
  Helium at low effort does audits, research and commit passes, at medium it codes; Neon at low is
  for background coding that needs more.
- **Never use:** `Gemini Carbon` (`gemini-4-carbon-*`), `Gemini Argon` (enterprise-only), or any
  `Gemini 3.x` line (`3.8 Flash`, `3.7 Flash`, `3.6 Flash`, `3.1 Pro`, `flash`, `flash_lite`,
  `pro`). Off policy, not forbidden (below). Carbon's cost per turn does not fit our plan.
- **Retired:** `Gemini Hydrogen` (`gemini-4-hydrogen-*`, `hydrogen`; owner, 2026-12-21), replaced
  by Helium. `agy models` may still list it; never call it, reason or not. Records keep the name.

## Always the latest release

A tier names a model **family**, and the family means its newest release on the rig: sol is
whichever GPT sol the vendor ships now (6.0, then 6.2), terra moves to 6.2 when it ships, helium
to its newest release. Nobody decides an upgrade; it is the default, and "the low tier at low effort on the
current rig" gets better for free.

- **Text names tiers, never versions.** "Low tier, low effort" stays true across every release;
  `gpt-6.1-terra` in a skill is stale the day 6.2 ships.
- **Where a tool must name an exact id** (a reviewer table, a relay's frontmatter, a CLI config),
  it comes from one table per repo or package, or from a floating alias where the CLI has one
  (Claude Code's `model: haiku`). Moving that table to the newest release is routine work, not a
  decision: check the vendor's list (`codex debug models`, `agy models`) and move.
- **Records name the exact id called** (a commit trailer, a run manifest, a trust row's
  evidence), so history stays exact while the policy floats. A trust row belongs to the family
  and tier; a release in the same family keeps it.
- **Skipping a release is the one hold, and it is central.** Owner, 2026-12-03: "We lean upgrade
  unless it's a very rare exception ... if, say, it becomes our policy that model foo X.Y is not
  reliable even though it's the published latest ... we'd want to be able to centrally skip that
  version but otherwise support the generic model codes." The skip goes in one list with the
  owner's word and date (`example-models`: rig-core's `SKIPPED`); the family stays on its last good
  release, the generic names keep working, and the next release moves on. A skipped id asked for
  by name is off policy. A pin anywhere else is drift, and drift is a bug.

## Naming a model

Owner, 2026-12-03: "We don't want to put up brutal roadblocks and we don't want silent
fallbacks. We want graceful upgrade paths."

| Level | Looks like | When |
| --- | --- | --- |
| Tier and effort | `mid-low`, `high-medium` | Delegating in skills and briefs: the session's own rig's models |
| Vendor or family, and effort | `terra-low` = `codex-mid-low`, `helium-low` = `agy-mid-low`, `neon-low` = `agy-high-low` | Tools that run a chosen model on purpose: a label rig's reviewer, a worker, vendor docs |
| A family alone | `terra`, `sol`, `helium`, `neon` | Allowed: newest release, low effort; prefer a form with the effort |
| An off-policy model | `carbon`, `argon`, `gpt-6-sol`, `gemini-3.8-flash`, `gemini-3.1-pro` | Never use without a written reason |

Owner, 2026-12-03: "terra-low is the same as codex-mid-low and distinct from mid-low, which would
be for whatever the host harness is, which is the preferred for most cases unless we're in
model-specific docs or code."

Skills and briefs name a delegate as tier-effort: "a mid-low agent" means the session rig's mid
tier at low effort (sonnet on Claude, per the table above). Owner, 2026-12-03:
"mid-low is more for the skills and for the sub-agents skills. Launch a sonnet low agent should be
launch a mid-low agent."

- **The session's rig is for delegation, not for tools.** A skill that says "a mid-low agent"
  means the rig running the session. A tool that calls a model (a label rig, a reviewer) names
  it, and does not switch with the rig. Owner, 2026-12-03: "label mining rigs are often very
  specific like terra-low and that's intentional. So we're not really pushing mid-low and
  switching the mining rig based on whatever cli tool is running the session."
- **Off policy means unusual, not banned**: a frontier or deprecated model, or one pinned
  version. Owner: "Being specific to an specific off-policy model is allowed so long as it's
  clear that this is unusual and there's a documented reason for it." The reason sits beside the
  name where it is chosen and goes into the run's record with the id called.
- **No silent fallbacks.** Asked for an off-policy model without a reason, a tool stops and says
  what replaced it and which tier-effort name to ask for instead; with a reason, it calls exactly
  that model and prints one warning. It never swaps in another model quietly.
- `example-models`' rig-core reviewer table is the worked example (`reviewer(name, reason=...)`).

## Effort

- **Low by default, at every tier and in every table.** Most tasks get low effort; a default
  of medium is a bug.
- **Medium when you know the task benefits**: a tier with a known record of needing it, or many
  decisions in a mid-tier task.
- **Never high or above on the low tier.** Above medium on any tier needs a stated reason.

## Picking a tier

- **Prefer the lowest tier that suits**, then the lowest effort. Move up when the task proves
  it needs it, and record that (`SKILL.md`, Trust is earned per kind of task).
- **Use the driving rig's own tier first.** Another vendor's agent at the same tier (the
  `agent-workers` skill) is the way to spread work across quotas, not the default.
- **Name the real model wherever a skill asks for it.** A commit trailer, a lane note or a trust
  row says `luna (low)` or `helium (low)`, not the tier. That is how the record learns which
  model does which task well.

## A rig not listed here

Any other harness follows the skills as written once its low, mid and high models are named.
The owner decided (2026-12-03) that the repo's `AGENTS.md` names them, in one line beside the
subagent policy. If that line is missing, ask the operator once which models fill the three
tiers, add the line, and carry on. Assume nothing more of an unknown rig than the prerequisites
above.

## Old wording

Older text, and every owner quote, may name Claude models as roles ("a Haiku agent", "Sonnet
does the board"). Read them as tiers: Haiku is low, Sonnet is mid, Opus is high. Quotes keep
their words; the rule text says the tier.
