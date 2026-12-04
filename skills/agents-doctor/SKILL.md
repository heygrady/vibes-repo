---
name: agents-doctor
description: Bring a repo's AGENTS.md files on policy and keep them there - the root AGENTS.md as the bootstrap a new agent reads first (what the repo is, tracks and tickets, the work loop and subagent policy, the skills, the toolchain and commands, packages, layout, rules), nested AGENTS.md files only where a folder needs them, CLAUDE.md as @AGENTS.md beside each, within a line budget, with every fact in one home. Usually handed to a mid-tier agent. Use when asked to "use the agents-doctor skill on <repo>", when adopting a repo, after a skill changes the command contract or the workflow, when an AGENTS.md is over budget or code-rules flags agents-md, or when an agent was sent wrong by an AGENTS.md.
---

# Agents doctor

Every agent reads `AGENTS.md` first, every session, so its faults compound: a messy one wastes
tokens in every session and spreads stale policy into every task; a thin or outdated one leaves
the agent to guess. The policy below says what goes in it; the procedure brings a repo onto it.

## The policy

**Where they live.**

- `AGENTS.md` at the root: the bootstrap. `CLAUDE.md` (Claude's entry file) beside it is one line,
  `@AGENTS.md`; `AGENTS.md` is the rig-neutral file.
- A **nested `AGENTS.md`** only for a folder with rules an agent working there must know and
  would not find in the package's `README.md` and `docs/`: a folder of tools sharing a hazard, a
  workspace with a protocol. It says only what differs from the root, and has its own
  `CLAUDE.md` of `@AGENTS.md` (Claude Code reads nested `CLAUDE.md` files, not `AGENTS.md`).
  The root's Layout section lists the nested files.
- No per-agent files (`GEMINI.md`, `.cursorrules`): other agents read `AGENTS.md` as it is.
- Only files git tracks count: an `AGENTS.md` under `.local/`, a scratch copy or `.devnotes/`
  (notes, vendored kits) is not live instructions and is out of scope.

**What the root says, in this order** (the template: [references/template.md](references/template.md)):

1. **What the repo is**, in two to four lines, and its backup (a remote to push, or none).
2. **How work moves:** tracks and tickets in `.devnotes/` (the board, a track's Now, the log), the
   `work-loop` skill for every task, the hot branch and repo jobs, the model tiers line (what low,
   mid and high mean on each rig, so no agent guesses; the template's wording), the subagent policy
   in tiers (low-tier commits, mid-tier board upkeep, delegated sweeps and doctors; only for a rig outside
   claude, codex and agy, one line naming its low, mid and high models, see
   [rigs](../delegate/references/rigs.md)), and the opt-ins and opt-outs the repo declares (`Diagnostics: on`, GitHub mode...; work-loop `references/choices.md`),
   and, for the humans, the operator's primer by its GitHub URL (the template's line).
3. **Skills:** a table of the linked skills, one line each saying what it is for, then the optional-skills line from the
   template
   (uncommon tasks have optional skills in the skills package, not linked: `pkg-doctor skills
   --add <name>`; the catalog is the package's `README.md`).
4. **Toolchain:** the hybrid monorepo in a few lines (Yarn 4 workspaces and Vite+ for TS; one uv
   workspace with ruff, ty and pytest for Python) and only what this repo adds or pins, plus
   one line pointing at `vibes.json` for the repo-level decisions (kind, visibility, publishing,
   environments): they live there, so AGENTS.md does not restate them.
5. **Commands:** the root scripts this repo has (the contract: toolchain skill,
   `references/commands.md`), the focused-test forms, one app's dev command, the repo's own
   scripts (the few that earn a root name, one line each; a tool's commands belong in its own
   docs, "Scripts and tasks: what earns a name" in the same reference), and that the operator owns the dev servers (agents ask, test, and borrow one only to debug it).
6. **Packages:** the ownership map (code-organization skill), or a link to where it lives.
7. **Layout:** the folders, storage links (`.archive`), nested `AGENTS.md` files.
8. **Rules:** this repo's own stop-list additions and domain rules, one or two lines each;
   **Shared resources** (a GPU ledger, memory or job booking shared with another repo) as one
   bullet linking the doc that holds the protocol.
9. **Not Claude?:** the three-line note for other agents.

**What does not belong.**

- **A skill's procedure.** Name the skill and stop: "commits go to a low-tier agent (the
  `commit-everything` skill)", not its steps. The skill is the one home; a restated copy drifts.
- **History.** "It was X before 2026-11-07", "on trial since", "the trap that held up v7",
  "owner, 2026-10-22", "wired in on X, removed on Y": the log and the closed tickets keep that. A rule states what is true now.
- **Volatile facts.** Counts ("103 workspaces"), model versions, reviewer ids, ports that
  change: link the file that owns them, or say the stable part.
- **Domain detail.** A rule that only matters inside one package goes in that package's `docs/`.
  A rule owned by one package but binding code elsewhere (who may read player identities, how
  the article corpus is cited) goes in a nested `AGENTS.md` in the owning package, and the root
  keeps a one-line pointer naming it. A cross-cutting rule with a long protocol (memory
  admission, reviewer quotas) goes in the repo's own `docs/` or a `.devnotes/primers/` file,
  with one root bullet.
- **Copies.** The README links to `AGENTS.md` for commands rather than repeating the table; a
  primer or a tool README is linked, not summarized at length.

**Budget.** The root file stays under **150 lines** (aim for about 120), a nested one under
**60**, lines wrapped at 100 columns. Past budget is a signal to move detail out, not to
compress prose into fragments. `code-rules` warns past budget (rule `agents-md`). Tables count:
the skills table alone is about 20 lines, so a repo near budget moves rules out, not the table.

**Writing.** Imperative and present tense; one fact per bullet; the reason in a clause beside a
caution ("never re-OCR a finished source: tuning runs use new sources"). Bold the one phrase
an agent scanning must not miss, not whole sentences. Plain prose, no MUST/SHOULD tiers: a rule
is a rule.

## The procedure

Run it from the repo root. It edits Markdown only, unless a rule moves into a package's docs.

1. **Inventory.** `git ls-files '*AGENTS.md' '*CLAUDE.md'`, `wc -l` each, and the `agents-md`
   findings: `yarn check:rules`, or in a repo without Yarn
   `node ~/projects/vibes-repo/packages/code-rules/src/cli.ts 2>&1 | grep -A1 agents-md`
   (commands that do not exist, broken links, budgets, missing `CLAUDE.md`; clean prints only
   `code rules: ok`). Read the root `package.json` scripts (and, in a legacy Deno-first repo, its
   `deno.json` tasks). Run `yarn pkg-doctor skills`: a missing core link is added here, in this
   pass (and an old absolute link repaired), and gets a table row. If it says the package is not
   installed, or the repo's `pkg-doctor` has no `skills` command, the repo still links a vibes-repo
   checkout. Adopt the package first (repo-create `references/adopting.md`, step 1), as its own
   step: it changes manifests, not only Markdown.
2. **Sort every line** of each file into keep, move or drop. Keep what is true and specific to
   this repo. Move domain detail to the owning package's `docs/` or a nested `AGENTS.md`, and
   duplicates of a primer or tool README to a link. Drop restated skill procedure and history
   (check that the log or a ticket already has it; it nearly always does).
3. **Move first.** Write each moved rule into its new home before removing it, so nothing is
   lost; a moved rule keeps its wording.
4. **Rewrite the root** from the template, section by section, keeping the repo's facts. Commands
   must match the scripts that exist; if a script is off contract (`format`, `lint`, `test:fast`),
   rename it everywhere it is named (scripts, docs, hooks config, CI) rather than documenting the
   old name. A root script that is neither contract nor a listed repo command becomes a doc line
   in its workspace and a deletion (`root-scripts` rule), not a new row. When renames are out of this pass's scope (a legacy repo, a caller's brief), document
   the real names and list the renames in the report, for their own repo job. A legacy Deno-first
   repo documents its real tasks until its migration (toolchain skill); Deno kept by one package
   is the template's one-line exception.
5. **Verify.** `yarn check:rules` shows no `agents-md` findings; every skill in the table is in
   `.agents/skills/`; run `yarn fmt` (table rows can pass 100 columns); every moved rule is findable (`grep` a phrase); the root is under budget.
   Then read the root top to bottom as an agent new to the repo: could you start a task, run
   one test, and commit, without opening anything else first?
6. **Report** before and after line counts per file, what moved where, what was dropped and
   why, and anything that needs the owner (a rule that contradicts another, a fact you could
   not verify).

On a hot branch with other agents, a root rewrite is a short repo job (work-loop skill): log it,
land it in one pass, log it done.

## When to run it

- **Adoption:** a repo joining the standard (repo-create `references/adopting.md`, step 2).
- **After a contract change:** a skill renames a command, changes the workflow or adds a core
  skill; vibes-repo's log names the change, and each customer's `AGENTS.md` gets a pass.
- **Past budget**, or when code-rules reports `agents-md`.
- **After a wrong turn:** an agent misled by an `AGENTS.md` (a diagnostic report names it).

Handing it off: "Use the agents-doctor skill on <repo path>" to a mid-tier agent, as a repo job
logged in that repo's daily log. It reports back to its caller; the caller commits.
