# Documents

**Provisional** (2026-11-13). This is the first draft of a document policy, written from two
trial reworks. It is hard to get right, so it commits to little: the idea in the next section is
the owner's and is firm; the signals, the damage list and the measures are what is being tried,
and each is corrected as trials show what works. How a grown document is reworked is the
[doc-rework](../skills/doc-rework/SKILL.md) skill.

It covers the Markdown an agent or the owner reads to do work: skills and their references,
policy pages, package docs, AGENTS.md files.

## A document owns one domain

A good document is like a good code file: it stays on its domain seam, and what does not belong
is noticed and moved. The organization that holds for code
([code-organization](../skills/code-organization/SKILL.md)) holds here, adapted:

| In code                                          | In documents                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------- |
| A package owns a domain; a file owns a responsibility | A skill owns a domain; a document owns one topic of it         |
| A feature folder holds a sub-domain              | A reference file holds a sub-domain of its skill                    |
| Promote a feature to a package when others need it | Move a sub-domain to its own document when it is distinct enough  |
| Callers import the owner, never a copy           | Other documents link to the owner, never restate it                 |
| Split by responsibility, not by line count       | Split by topic, not by length                                       |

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

## Length is a signal

Code has a line that warns (300) and one that fails (500), and the rule is still "split by
responsibility": the limit only forces the look. Documents get the same treatment and, for now,
no numbers. A long document is a reason to look for a second domain in it. If it is one domain,
it is fine long; if it is two, it is split at the seam, and neither half is trimmed to fit.
Words and lines are reported in a rework and are never a target: a rewrite told to be shorter
joins lines and writes in shorthand, and is worse.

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

| Kind                  | Owns                                                       | Is not the home of                    |
| --------------------- | ---------------------------------------------------------- | ------------------------------------- |
| Skill (`SKILL.md`)    | The path: what to do, in order, and the rules that bind it | Detail one step needs; history        |
| Reference             | One sub-domain of its skill                                | The path; another sub-domain          |
| Policy page           | What things are: definitions and rulings, versioned        | How to find or label them             |
| Package doc           | What the code promises; the spec its tests check           | Plans, tickets, run history           |
| `AGENTS.md`           | What a new agent needs first, and where the rest lives     | Anything a skill or doc already holds |
| Field notes           | What happened on one rig, dated, with its numbers          | Rules                                 |
| Proposal, ticket, log | A dated record                                             | Current truth; it is never corrected  |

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
