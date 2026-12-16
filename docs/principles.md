# Principles

What this standard is for. The skills say how; this says why, so they can be refined without
losing the point. Owner direction, 2026-11-06, quoted where it matters.

## Comfortable, disciplined vibe coding

The goal is "alignment with known good practices for scalable software development" without the
ceremony that slows a solo builder and a handful of agents. Keep the discipline (tickets, tracks,
domain-owned packages, small files, green checks, atomic commits); drop the theater (approval
rounds, PRs nobody reviews, CI waits for a repo with no collaborators).

## Intent is the record, not the gate

- "Don't wait for the owner on every little thing and consider things approved; the important
  thing is the documentation of intent."
- "Soft, directional approval is the hardest approval possible. We are not making laws, we're
  making improvements."
- "Auto approved, respect the intent, fix the bugs, continuous optimization."

So: work is approved by default; the owner's word, however soft, is a decision; decisions are
written down where they are made and revised the same way. The only stops are things that cost
money, destroy what cannot be rebuilt, touch what others depend on, or face outward.

What cannot be rebuilt is mostly what was paid for or made by hand: labels, reviews, model
outputs bought by the hour. It goes in append-only ledgers, added to and never rewritten, so a
bad run adds rows to drop later instead of overwriting the good ones. Data on disk gets the same
care: resolve links before writing through them, treat an unmounted archive as a blocker, verify
a copy before deleting its source (`toolchain` skill, Local storage).

## Local first; GitHub is opt-in

"Default should be no GitHub at all." The branch-develop-check-commit loop runs on the machine.
A repo with collaborators or CI that matters opts into GitHub mode (PR, CI, merge on green); a
repo that wants an offsite copy pushes `main` as a backup. Neither is the default.

## Many agents, one tree

Several agents often work in one checkout at once, each on its own track. Branch juggling in a
shared tree breaks the others, so everyone works on one hot branch whose lifecycle is scheduled
like any job: "the purpose of tracks is to keep track of
exactly this tension." A track is an area of work, not an agent: a session may hold one track
or several, and that is fluid. Worktrees are for work that needs isolation.

## Commit everything, honestly

"Get *everything* in this repo committed using atomic conventional commits by package." Other
agents may be mid-feature or may have left lint errors before reaching their own check step: "Fix
it and commit it honestly and keep going. We're all in this together." The commit pass is
mechanical, so a low-tier agent does it.

## Offload the ceremony

The working agent stays on the work. Commits go to a low-tier agent and devnotes upkeep (tickets,
board, log) to a mid-tier agent, each following its skill: "putting their nose in the docs and the
charter of that ceremony means they'll do it better and you can stay focused." A delegate's work
is trusted as it is: "Haiku low made this commit and no one double checked it", and everyone can
tell from its trailer. Skills trust the
agent and guide it to the happy path: "we're managing the friction of the code management
ceremony."

**Lanes, not one agent.** Beyond the ceremony, work is sequenced into lanes (lead, detailed,
planned, bulk), each with the agents that suit it across vendors, so quota is spent evenly and the
lead stays on policy and the roadmap. Delegates are trusted and report red, yellow and green, so
"oversight can redirect without doubling all of the work"; what each agent has proved for each
kind of task is a record in the repo (`.agents/trust.md`). The `delegate` skill holds the lanes,
the brief, the report and the record; all of it is provisional while we learn which agent does
what well.

## Domains own code

Package-driven development pairs with domain-driven design: each domain is owned by one package,
apps compose, tools serve the repo. Files stay small and named for what they do, entry files only
gather, imports go to the owner, and moved code leaves nothing behind. Checks fail only on what
is always wrong and warn on drift: real damage (a broken import, lost rows), never an mtime,
a path or a hash that moved. Those are provenance, logged beside the result, not gates; a gate
that trips on them gets switched off, and then it catches nothing.

## General here, declared there

vibes-repo is how any repo is made and kept: a git-centric repo built on domain-driven design,
Yarn-style workspace packages and the code organization that goes with them, portable tools
(Yarn, uv, Vite+), and central tools that run the ceremonies. It captures process and ceremony,
repo-level policy and guides (owner, 2026-11-09). So every rule is in one of three states, and
says which:

- **default, opt-out**: every adopting repo gets it, and turning it off is declared (`vibes.json`,
  an `off` entry, a line in the repo's `AGENTS.md`);
- **opt-in**: off until a repo declares it (GitHub mode is the model);
- **the repo's own**: specific to one repo, so it is made generic before it lands here, or it
  stays in that repo at its discretion.

Customers refactoring messy apps are encouraged to bring their lessons here, and that is how the
standard grows. The cost is that a lesson can arrive still shaped like the repo it came from; a
skill that names a customer's paths or packages as the rule, not as an example, has a lesson to
elevate.

## A ticket is a symptom, not a plan

Tickets are filed by agents hitting a snag or translating the owner's intent; by the nature of
filing instead of doing, they are not researched plans unless research is attached. So before
the work, a ticket is reframed in domain terms (owner, 2026-11-09): usually it has met **missing
policy, bad policy, an existing footgun rule, or a domain violation** (mixed, hidden or shadow
domains). The fix that follows:

- is not a narrow footgun rule that sweeps in many false positives;
- applies broadly and is stable and reliable, not a short-sighted hack or workaround.

When the reframing changes the fix, the ticket is reworked to keep the intent and fit the
principles, or dropped.

## Domains grow into repos

Some domains outgrow a workspace here and get their own repo, as vibes-model and vibes-package
did. Watch for it: a domain with its own universe of sub-domains, enough tooling that customers
need it apart from the core, or a concept so foundational it needs room for its nuances (owner,
2026-11-09).

## Friendly tools guide the 5%, autofix the rest

Prose policy works when the tooling guides you to it (owner, 2026-12-16). Guiding beats
admonishing or throwing up roadblocks:

1. **The right thing happens by default.** Scripted ceremony belongs in the tools. If a tool can
   autofix an issue (formatting, Time Machine backup scope, scaffolding an `asset.json`), do it
   automatically rather than making an agent read or fix mechanical noise by hand (`yarn fmt`, not
   hand-fixing line length).
2. **Clear diagnostics, zero false alarms.** No silent fallbacks and no "unidentified error": say
   what is missing and how to fix it. Noisy or inaccurate checks waste more time than they save and
   train agents to ignore the tool.
3. **Linting owns the 5% finishing work.** The working agent gets the job 95% there; quiet,
   high-signal doctors (`job-doctor`, `repo-doctor storage`, `vibes-scheduler doctor`) catch the
   remaining 5%—efficiency, trust, storage contract, and memory contract—which specialist agents
   can finish cleanly without polluting the main context.
4. **Nudge at initialization to beat sunk-cost bias.** The highest-leverage moment is when a job,
   script, or datasource is first initialized. Starting a dataset in a scalable format (Parquet,
   WebDataset `.tar` + Parquet index, SQLite WAL) and a job with a clean storage contract saves
   weeks of downstream upkeep; existing high-churn stores are upgraded onto those patterns rather
   than patched forever.

## Build the tracks while running the train

The standard is refined by using it. vibes-repo follows its own rules, football-scans is the first
customer, and each rough edge found in a customer becomes a ticket here.
