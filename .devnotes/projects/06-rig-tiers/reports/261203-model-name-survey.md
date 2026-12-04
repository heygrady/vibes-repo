# Model names as roles: survey of vibes-repo (2026-12-03)

By a haiku (low) Explore agent, read-only, over `skills/`, `docs/`, `AGENTS.md`, templates
(CHANGELOGs skipped). Overseer probe: 20 files outside field notes still name haiku, sonnet or
opus (matches). One finding corrected: "sol, low" in agent-workers is sol's effort, not its tier.

Buckets: **A** role by model name (becomes a tier), **B** Claude-only mechanics stated as
universal, **C** legitimately vendor-specific or historical (leave).

## A: roles by model name

| Where | Phrase | Becomes |
| --- | --- | --- |
| skills/README.md:18, 31, 32 | "Sonnet sub-agent", "(Haiku)", "(Sonnet)" | mid, low, mid tier |
| work-loop/SKILL.md:67, 68, 165, 171, 174 | Haiku agent, Sonnet agent | low, mid tier |
| work-loop/references/triage.md:39 | "Sonnet usually, Opus when warranted" | mid usually, high when warranted |
| board-upkeep, test-doctor, split-file descriptions | "Usually handed to a Sonnet agent" | mid-tier agent |
| archive-upkeep:58, 66; local-upkeep:56, 62 | "Tagging (Haiku)", "Doctor (Sonnet)" | low, mid tier |
| disk-upkeep/references/asset-record.md:10, 148, 178 | haiku agent, Haiku, Sonnet | low, mid tier |
| cross-repo/SKILL.md:110 | "the usual Haiku brief" | low-tier brief |
| agents-doctor/SKILL.md:30-31, 54, 126 | "Haiku commits, Sonnet board upkeep" | tiers |
| agents-doctor/references/template.md:27-30, 51-52 | Haiku, Sonnet, "Sonnet or Explore" | tiers; Explore is B |
| agent-workers/SKILL.md:9, 12, 35, 63; templates/relay-agent.claude.md:3 | Haiku relay, "like a Sonnet agent" | low-tier relay, mid-tier agent |
| doc-rework/SKILL.md:25-27, 189 | Manager "Claude (Sonnet)", "Claude share" | mid tier, the driver's share |
| delegate/templates/trust.md:14-15 | rows keyed haiku, sonnet | tier and family |
| docs/principles.md:50, 54-55 | "a light agent (Haiku)", Haiku/Sonnet | tiers (quotes keep words) |

## Deprecated models still named

- agy-jobs/SKILL.md:110, 135: `gemini-3.8-flash-*` slugs and "flash at medium" (Gemini 3.x).
- agent-workers/SKILL.md:58: argon.
- Nowhere: neon (agy high); luna only in delegate.

## B: Claude-only mechanics stated as universal

- agent-workers: `Agent(subagent_type: ...)` (:31), relay in `.claude/agents/` with `model: haiku`
  (:35, templates/relay-agent.claude.md:4-5), nested subagents spawning relays (:39); AGENTS.md:33.
- agent-workers/references/launcher.md:33: the 3-minute shell backgrounding.
- agent-workers/references/sandbox.md:61, 97-98: "falls back to a Claude agent".
- agents-doctor/references/template.md: the Explore agent type.
- disk-upkeep:96-98, references/survey.md:25: scratch under `/private/tmp/claude-<uid>/`.
- disk-upkeep:117: Claude Code's auto mode as the permission layer.
- agents-doctor:16, 20; repo-create/references/adopting.md: CLAUDE.md as the entry file (true for
  Claude; label it and keep AGENTS.md as the rig-neutral file).
- commit-everything trailer and effort (fixed in phase 1).
- doc-rework/scripts/rig.py: workers launched by hard-coded name (phase 3).

## C: leave

docs/field-notes.md (history and owner quotes), docs/operating.md ("Examples use Claude Code; any
agent that reads AGENTS.md works"), browser-lifecycle's per-vendor MCP configs, disk-upkeep's
agent-CLI state paths, agy-jobs headless flags and quota readers, gh-repo auth files, toolchain's
`.claude/**` ignores, every "Not Claude?" section.

## Hidden assumptions no doc stated (now in rigs.md, prerequisites)

1. The driver starts a subagent with a chosen model and effort per call.
2. Named subagent types exist (Explore, relays loaded at session start).
3. A subagent's result returns to the caller; nested spawning works.
4. The driver knows its own model id and effort (the commit trailer).
5. The harness has a permission layer that refuses some actions.
6. Each vendor's quota is readable.
7. CLAUDE.md and `.claude/skills` are the entry points (others read AGENTS.md and `.agents/skills`).
8. Scratch lives under the Claude scratchpad.
9. A Claude agent is always available as the fallback.

Items 2, 3, 5, 8 and 9 are not yet answered in rigs.md; phase 2 labels them where they appear.
