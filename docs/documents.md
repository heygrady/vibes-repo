# Documents

This document owns the **document policy** for Markdown an agent or the owner reads to do work:
skills and their references, policy pages, package docs, and `AGENTS.md` files. It teaches how
to organize documents by domain, when to split or promote them, how long they may grow, and how
they route readers.

- **Reworking a grown document:** [doc-rework](../skills/doc-rework/SKILL.md) (the rig, audit, and
  reader tests).
- **The code policy this mirrors:** [code-organization](../skills/code-organization/SKILL.md).

**Provisional** (2026-11-13; updated 2026-11-18). This is a working document policy. The core
domain idea is the owner's and is firm; the signals, the damage list, the measures, and the
hierarchy, thresholds, and router duty added 2026-11-18 are provisional where marked and are
corrected as trials show what works.

## A document owns one domain

A good document is like a good code file: it stays on its domain seam, and what does not belong
is noticed and moved. The organization that holds for code
([code-organization](../skills/code-organization/SKILL.md)) holds here, adapted:

| In code                                               | In documents                                                           |
| ----------------------------------------------------- | ---------------------------------------------------------------------- |
| A package owns a domain; a file owns a responsibility | A skill or doc home owns a domain; a document owns one topic of it     |
| A feature folder holds a sub-domain                   | A reference file or `references/<domain>/` holds a sub-domain          |
| Promote a feature to a package when others need it    | Promote a reference folder to its own skill or doc when others need it |
| Callers import the owner, never a copy                | Other documents link to the owner, never restate it                    |
| Split by responsibility, not by line count            | Split by topic, not by length                                          |

**Good:** the domain is clear from the name and the first lines, every section is inside it, and
a sub-domain that is distinct enough has been bounced out to its own document with a link.

**Bad**, in the same three words as code
([hidden and shadow domains](../skills/code-organization/references/hidden-and-shadow-domains.md)):

- **A mixed domain**: the document holds things that belong to another owner. A skill that
  restates its reference, or another skill's rules; procedure, definitions and history in one
  section.
- **A hidden domain**: two topics under one name, so neither can be found or changed alone.
  Their tell is the same as in code: a different reader, a different reason to change, or a
  different lifetime inside one heading.
- **A shadow domain**: something every reader needs that no document owns, so each document
  half-states it. Until today this policy was one.

## Hierarchy and promotion

Documents follow the same promotion ladder as code (`function -> feature -> package -> repo`):

| Code level                       | Document level                                             |
| -------------------------------- | ---------------------------------------------------------- |
| Function or section in a module  | Section in `{docs, skills, devnotes/*}/`                   |
| Feature module (`features/x.py`) | Reference file (`references/<topic>.md`)                   |
| Feature folder (`features/x/`)   | Reference folder (`references/<domain>/README.md` + files) |
| Package (`packages/x/`)          | Own skill or doc folder                                    |

- **Promote:** a section becomes a `references/*.md` file when it is a distinct sub-domain; a
  reference file becomes `references/<domain>/README.md` with its own files when it holds
  sub-domains; a folder becomes its own skill or doc folder when another skill or doc needs it
  too (a second customer, like a feature becoming a package).
- **Demote:** when a reference folder shrinks to one file, demote it back to a flat
  `references/<domain>.md` file, as in code.
- **No stubs:** moves leave no stubs behind. Callers link directly to the new owner, just as code
  moves leave no shims.

## The router duty

Every document says, in its first lines: its domain, why it exists, and what it teaches. It also
routes to:

- **its sub-domains** (the references or files below it), and
- **its neighbours** (documents that an agent in the wrong place should be sent to),

with a one-line reason for each route and when to follow it. A document is a good router when a
reader who arrived by mistake is sent to the right place. A parent describes its children; it does
not restate them (one home per fact).

## Length is a signal

Organization and comprehension come first; length is the reason to move detail out, not a target
and never a reason to compress prose. Breaking detail out rests on two principles:

1. **File size (the why):** be respectful of the next agent that has to load this file into its
   context; extra material belongs elsewhere.
2. **Domains (the how):** split by domain seam so each document is a module.

Thresholds **(provisional, mirroring `code-organization`)** — these numbers are where the look for a
seam is forced, and a document is never trimmed to meet them (split by responsibility, not line
count):

- **A line is a line at the house width, 100 columns** (the repo's `printWidth` and ruff
  `line-length`; Markdown prose is wrapped by hand at 100). A paragraph written as one long line
  counts as its length over 100, rounded up, so long lines are no loophole: 300 lines is about
  30,000 characters, about 7,500 tokens. Owner, 2026-11-18: "we're not expecting documents to be
  cleverly shrunken. We need to follow common sense. We want good docs. Good docs are concise and
  redirect to other focused docs."
- A document aims **well under 300 lines**.
- **Past 300 lines** is a warning: look for the domain seam; a document past 300 lines gets a
  table of contents.
- **Past 500 lines** must be split or carry a recorded exemption (one table, one procedure, or
  generated text).
- A **`SKILL.md`** aims **under 200 lines** (the repo `AGENTS.md` budget); **500 lines** is the
  skill-creator's ideal maximum, not a hard ceiling.

A long document is a reason to look for a second domain in it. If it is one domain, it is fine
long (with an exemption past 500); if it is two, it is split at the seam, and neither half is
trimmed to fit. Words and lines are reported in a rework and are never a target: a rewrite told
to be shorter joins lines and writes in shorthand, and is worse.

**Signals that a sub-domain should move out**, to act on before length forces it:

- a section a reader uses on its own, without the rest;
- a table, a list of cases or a set of examples that has become a dictionary;
- a section that changes for different reasons, or far more often, than the rest;
- detail one step needs, sitting in the path every reader reads;
- the next edit would mean reading past unrelated material to find where it goes.

Weak signals: a section that is merely long; a split that would produce a vague file ("notes",
"misc", "more").

## What a reader should be able to do

1. **Find** the part that answers their question without reading the rest.
2. **Act** on it correctly: the rule, its number and its limits are stated once, plainly.
3. **Extend** it: a new fact has one obvious place to go, so the next edit does not append a
   paragraph at the end.

## Kinds, and the domain each owns

| Kind                          | Owns                                                         | Is not the home of                    |
| ----------------------------- | ------------------------------------------------------------ | ------------------------------------- |
| Skill (`SKILL.md`)            | The path: what to do, in order, and the rules that bind it   | Detail one step needs; history        |
| Reference (`references/*.md`) | One sub-domain of its skill                                  | The path; another sub-domain          |
| Reference folder `README.md`  | Router and overview for a sub-domain's files `(provisional)` | Restating its child files             |
| Policy page                   | What things are: definitions and rulings, versioned          | How to find or label them             |
| Package doc                   | What the code promises; the spec its tests check             | Plans, tickets, run history           |
| `AGENTS.md`                   | What a new agent needs first, and where the rest lives       | Anything a skill or doc already holds |
| Field notes                   | What happened on one rig, dated, with its numbers            | Rules                                 |
| Proposal, ticket, log         | A dated record                                               | Current truth; it is never corrected  |

## Rules that follow

1. **One home per fact.** Stated in the document that owns it; linked from everywhere else.
2. **No contradictions**, inside a document or between two. An old statement left beside its
   replacement is a defect to settle.
3. **The path first.** What to do, in order, before why.
4. **A rule is stated as a rule.** The incident that taught it belongs to field notes; the reason
   stays when the rule cannot be applied without it.
5. **Current truth only.** History is dated and kept apart.
6. **One word for one thing**, defined once.
7. **Plain, whole sentences**, wrapped as the repo wraps.
8. **Nothing protected changes by rewording**: thresholds and budgets with their units, named
   policies and contracts, commands and flags, paths and names, enumerated sets, a skill's
   `name` and the triggers in its `description`.

## Measures being tried

None of these is a gate yet. Each rework reports them, and the ones that turn out to separate a
good rework from a bad one stay.

- **Domains**: the mixed, hidden and shadow domains found, before and after.
- **Comprehension**: a fresh reader with only the document answers a fixed set of questions,
  on the old and the new.
- **Placement**: a fresh reader is given a few plausible new facts and asked where each belongs.
- **Nothing lost**: every fact in the old document is kept, moved to a named home, or dropped
  on purpose.
