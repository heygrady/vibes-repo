# Document kinds

Each kind of document carries its own contract with the reader. Pick the kind in step 1 of
[doc-rework](../SKILL.md), then check every section against that kind's job.

## Contents

- [Compass](#compass)
- [For people first](#for-people-first)
- [For agents first](#for-agents-first)
- [Devnotes](#devnotes)
- [Product and site copy](#product-and-site-copy)

## Compass

Two questions place any document: **what does the reader want?** (to do something, look something
up, understand, decide, or know what happened) and **how does it age?** (kept current, or dated and
left alone).

| Reader wants to    | Kept current                                             | Dated record                            |
| ------------------ | -------------------------------------------------------- | --------------------------------------- |
| Do something       | Package guide, Skill, Brief, Examples README             | Ticket (while open)                     |
| Look something up  | Reference page, Skill reference, `AGENTS.md`, Board      | Changelog entry, Field notes            |
| Understand         | Explanation page, Repo README, Package README, Repo docs | Project (when closed), Report           |
| Decide             | Product content policy, Track                            | Decision record (ADR)                   |
| Know what happened | Project (while running)                                  | Log, Closed ticket, Report, Field notes |

For a kind not listed below (a primer, roadmap, vision note, or runbook), answer the two questions
and borrow the nearest shape. A runbook is "do something, kept current" (follow a package guide or
skill); a vision note is "understand or decide, dated" (follow an ADR or report).

Every entry starts with **A good one**, followed by its lead, structure, truth source, and aging
rule.

## For people first

### Repo README

- **A good one:** lets a visitor decide in ten seconds whether this repo is for them and gives one
  working command to install and run it.
- **What leads:** name, one-sentence description matching the root manifest, shortest install and
  run commands.
- **Sections:** install, quick start, workspace or doc map, links to contributing and license.
- **Truth:** root manifest, CI workflow, root scripts, directory layout. Kept current.

### Package README

- **A good one:** lets a developer decide in the first ten lines whether this is the package they
  need (and says plainly when it is an internal part accessed through another package), gives an
  example that runs as pasted after the install line above it (including every imported package),
  and shows what comes out.
- **What leads:** name, description under 120 characters matching the manifest (add one there when
  it has none), install, example.
- **Sections:** quick start, links to `docs/` and packages the reader may want instead or next
  (which packages import this one belongs in the repo's package map), API summary or link,
  troubleshooting last, links to the repo's contributing guide and license.
- **Truth:** package manifest, exported API, tests, example runs. Kept current; a small package
  keeps guide, reference, and explanation as sections here until one earns its own page in `docs/`.

### Package docs

Guides, reference pages, and explanation pages under `packages/<name>/docs/`.

- **A good one:** stays in one register—executable steps (guide), checkable contracts (reference),
  or reasoning about trade-offs (explanation)—without mixing all three.
- **What leads:** the task, contract, or question answered, plus a link back to the package README.
- **Sections:** verb-led steps then verification (guide); intro sentence then tables or entries
  (reference); question, model, trade-offs, links (explanation).
- **Truth:** source code, types, tests, CLI help. Kept current with behavior changes.

### Repo docs

Development guides, architecture maps, and cross-repo policy pages under `docs/`.

- **A good one:** gives the one standing rule or map a contributor needs across packages, and
  points to the tool or skill that enforces it.
- **What leads:** what the page governs, who needs it, and links to related tools or skills.
- **Sections:** scope and routing links, model or rules in order, examples, exceptions with
  reasons, related documents.
- **Truth:** repo config, CI, workspace manifests, accepted ADRs. Kept current with policy changes.

### Decision records (ADR)

- **A good one:** shows the trade-off at the time and why the chosen option beat the alternatives,
  without relitigating the debate.
- **What leads:** title, date, status, and a one-paragraph statement of the choice.
- **Sections:** context, decision, alternatives considered, consequences, superseding link.
- **Truth:** decision discussion, owner direction, repo state on that date. Dated and left alone
  once accepted; a later change writes a new ADR and links it from the old status line.

### Examples README

- **A good one:** gets a developer from zero to expected output in one command, pointing at the
  exact lines to edit when adapting the example.
- **What leads:** what the example shows and the command that runs it.
- **Sections:** purpose, prerequisites (linked to setup), run command, expected output, files to
  read next.
- **Truth:** running the example against the current package. Kept current.

### Changelog and change files

- **A good one:** tells someone upgrading, in one line per change, what behaves differently and what
  action they need to take.
- **What leads:** version and date, grouped by impact (breaking, features, fixes).
- **Truth:** merged commits, diffs, release manifests. Dated and left alone once released;
  corrections go in the next release or a dated addendum.

## For agents first

### AGENTS.md

- **A good one:** holds what an agent could not work out from the code, and points to the rest.
- **What leads:** one-paragraph summary, where to start, and layout map.
- **Sections:** start here, layout, how we work, toolchain commands, package ownership table,
  standing rules, pointers to skills and docs.
- **Truth:** live scripts, manifests, layout, skill catalog. Kept current; nested `AGENTS.md` files
  hold only what is specific to their folder.

### Skill (SKILL.md)

- **A good one:** teaches judgement: the goal, the path, the reason behind each choice, and exact
  steps only where a slip is costly.
- **What leads:** frontmatter (`name`, third-person `description` up to 1,024 characters saying
  what it does and when to use it), then goal and key rules.
- **Sections:** goal, steps in order, roles or constraints, rubric or output shape, routing table
  to `references/`.
- **Truth:** actual scripts, commands, and workflow contracts. Kept current; aimed under 200 lines.

### Skill reference

- **A good one:** lets an agent load deep detail for one step without pulling unrelated rules into
  context.
- **What leads:** what it owns, which step of `SKILL.md` links here, and a table of contents if
  over 100 lines.
- **Sections:** organized by the sub-domain's tasks, kinds, or rules, one level deep under
  `references/`.
- **Truth:** source files, standards, or tools the sub-domain relies on. Kept current with its
  `SKILL.md`.

### Brief or prompt

- **A good one:** lets a worker start immediately without a follow-up question, with a finish line
  the lead can check.
- **What leads:** goal and done-when criterion.
- **Sections:** goal, done-when, inputs and sources, policy links, output path, report shape.
- **Truth:** purpose card, approved outline, current file paths. Dated record for one job.

## Devnotes

Templates and folder layout live in
[work-loop/references/devnotes.md](../../work-loop/references/devnotes.md). Dated records
(tickets, logs, reports, closed field notes) are written well once and left alone; a review adds a
dated line rather than rewriting what happened. Where the owner's own words set a direction, keep
the sentences that decide something, word for word and dated.

### Track

- **A good one:** fits on a page and lets a newcomer pick the next piece of work without asking.
- **What leads:** purpose, status, scope, and standing policies citing their source.
- **Truth:** open tickets, ADRs, owner decisions. Live sections stay current; finished bullets move
  unchanged to `History`.

### Ticket

- **A good one:** names a symptom someone could see, says why it matters, and ends in results a
  stranger could check. Once work has begun, its opening says what is done and what is not.
- **What leads:** front matter, problem framing, and `Done when`.
- **Truth:** code, reproduction steps, dated owner decisions. Append dated log lines while open;
  leave alone once closed.

### Project

`projects/<NN>-<slug>/README.md` for work longer than a ticket: research, an experiment, or a plan
that several tickets carry out.

- **A good one:** answers its question in the first paragraph—saying plainly what is done and what
  is not—even when the answer is "not yet, and here is what stands in the way". A project that
  ended without a closing pass gets one: rewrite its README as the answer, and leave the dated files
  beside it as they are.
- **What leads:** the question and the current answer.
- **Sections:** question and current answer; decisions the owner has to make, each with a
  recommendation and its cost; findings or plan, with the order of the tickets; method and links to
  scripts and data; what was learned, when closed.
- **Truth:** scripts, run receipts, linked reports. Kept current at the top while running; closed
  with what was learned.

### Report

Reviews, audits, diagnostics, and delegate write-ups.

- **A good one:** gives the decision-maker the answer on line one—including what is done and what
  is not—and backs every claim with a pointer, quote, or number they can verify.
- **What leads:** conclusion first, then evidence, then method.
- **Truth:** inspected files, commands run, receipts beside the report. Dated and left alone;
  follow-ups write a new report or add a dated note.

### Log

- **A good one:** lets someone returning after a week reconstruct what moved, what was decided, and
  what surprised the team in under a minute.
- **What leads:** date and short bullets linking tickets, commits, and decisions.
- **Truth:** work completed that day. Dated and append-only.

### Board

- **A good one:** shows everything open, running, waiting on a decision, or ready to read on one
  screen, with zero drift from the tickets.
- **What leads:** now, running, waiting on the owner, and owner's read.
- **Truth:** track `Now` sections and ticket front matter. Always current; when generated, updated
  by command rather than by hand.

### Field notes

- **A good one:** records one observation from real work with its date, setup, and numbers,
  linking to any rule it changed.
- **What leads:** date, setting, and the observation that changes what to do next.
- **Truth:** real runs, timings, measurements. Dated and left alone; standing rules live in their
  skill or policy doc.

## Product and site copy

### Product content policy

Each product keeps its own content policy beside its app docs rather than inside this guide.

- **A good one:** lets any writer or reviewer tell in seconds which editorial register a page uses,
  what words belong to the product, and what leads on that page type.
- **What leads:** what the product is, core concepts kept distinct, and a note that callers cite the
  policy instead of copying rules into prompts.
- **Sections:** identity and core concepts, canonical terms, editorial registers, page-intent table,
  links to visual or component conventions.
- **Truth:** live product, owner decisions, brand or UI style guide. Versioned and updated when
  concepts, registers, or page types change.
