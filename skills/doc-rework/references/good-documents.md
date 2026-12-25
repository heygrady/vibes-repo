# What good documents look like

This reference owns the standard behind [doc-rework](../SKILL.md): how to define a document's
purpose, keep one subject per file, organize for the reader, choose a voice, and align with
published standards.

## Contents

- [The purpose card](#the-purpose-card)
- [One subject per document](#one-subject-per-document)
- [Organization and order](#organization-and-order)
- [The promotion ladder](#the-promotion-ladder)
- [Length as a signal](#length-as-a-signal)
- [Routing to neighbours](#routing-to-neighbours)
- [Voice and relationship with the reader](#voice-and-relationship-with-the-reader)
- [Leading with the way that works](#leading-with-the-way-that-works)
- [Where we follow published standards, and where we differ](#where-we-follow-published-standards-and-where-we-differ)

## The purpose card

Write the purpose card before touching a document. Describe the reader in words the reader would
use, as if no document existed yet. Five lines keep every later choice honest:

- **Reader:** who opens this, and what they already know.
- **Question:** what they came to find out or do.
- **Outcome:** what they can do or decide when they leave.
- **Tasks:** two or three concrete things this reader will try to do with the document (find X, do
  Y, decide Z), used later for acceptance and blind comparison.
- **Neighbours:** what this reader might also want, and the document that owns it.

Example card for a package README:

- **Reader:** a TypeScript developer adding `@acme/retry` to a service for the first time.
- **Question:** is this the package I need, and how do I wrap one request?
- **Outcome:** they have one working retry call and know where to look for policy options.
- **Tasks:** (1) confirm whether the package supports Node 24 and `Retry-After`; (2) wrap a `fetch`
  call with custom backoff; (3) find where to run the package tests locally.
- **Neighbours:** full option reference in `docs/options.md`; release history in `CHANGELOG.md`.

## One subject per document

A document owns one domain seam, much like a module in code
([code-organization](../../code-organization/SKILL.md) finds seams the same way). The title and
first lines make that subject clear, and every section serves it.

- **One home per fact.** State a fact, threshold, or rule in one place—inside the document as well
  as across files—and link there from everywhere else. Copies drift apart, and links stay right. A
  quick reference earns its place in a lookup document only when it is the sole place holding those
  facts.
- **Split mixed subjects.** When a file holds two readers, two reasons to change, or two lifetimes
  (such as current behavior alongside old design history), give the second subject its own document
  and link to it.
- **Give shared subjects an owner.** When several documents repeat the same partial explanation,
  that topic wants a home of its own that everyone can link to.

## Organization and order

Put what the reader needs first at the top, and arrange the remaining sections in the order they
will reach for them.

- **Headings tell the story.** A reader skimming only the headings should be able to predict the
  document's argument and jump straight to the section they need.
- **Name what is inside.** Prefer descriptive sentence-case headings ("Install and first call",
  "Retry policy options") over generic labels such as "Overview" or "Introduction".
- **Group by task or question.** Start with context only as far as the reader needs it to act, then
  follow with steps or reference facts. Put troubleshooting last, where a reader with a problem
  looks for it.
- **Tables for short facts; prose for reasons.** Use a table when a reader compares or looks up
  short facts. Write reasons and stories as prose under a heading.

## The promotion ladder

When a topic outgrows a section, move it up one rung instead of trimming useful detail or cramming
it into a crowded file:

| Level            | Where it lives                                   | When it belongs here                                     |
| ---------------- | ------------------------------------------------ | -------------------------------------------------------- |
| Section          | Heading inside an existing document              | Serves the same reader alongside its neighbouring parts  |
| Reference file   | `references/<topic>.md` or `docs/<topic>.md`     | Distinct sub-domain a reader can use on its own          |
| Reference folder | `references/<domain>/README.md` plus child files | Sub-domain that has grown sub-domains of its own         |
| Own skill or doc | `skills/<name>/` or top-level doc home           | Serves a second consumer or stands as its own domain     |

- **Demote when a folder shrinks.** When a reference folder drops to a single file, fold it back to
  a flat `references/<domain>.md`.
- **Move without stubs.** Update callers to link straight to the new owner so readers land in the
  right place on the first click.

## Length as a signal

Aim for the length the reader's task needs. Length is a signal to look for a second subject, not a
target to hit by compressing sentences or dropping helpful reasoning.

Lines are counted at the house width of **100 columns**, so prose wrapped by hand and long
unwrapped paragraphs are measured on the same scale:

- **Well under 300 lines** is comfortable for most reference pages and guides.
- **Past 300 lines**, look for a domain seam to split and add a table of contents at the top.
- **Past 500 lines**, split at the seam, or record an exemption when the file genuinely holds one
  subject (one reference table, one long procedure, or generated text).
- **`SKILL.md` aims under 200 lines**, because agents often load several skills into the same
  context window.
- **Skill references get a table of contents past 100 lines**, because an agent may read only the
  first part of a file. Other documents get one past 300 lines, because GitHub shows an outline
  beside every rendered file.

Signals that a section has earned its own file:

- A reader uses it on its own without the rest of the document.
- It has become a dictionary-like table, case list, or catalogue of examples.
- It changes for different reasons, or far more often, than the surrounding sections.
- It holds detail only one step needs while sitting in the path every reader reads.
- Adding the next fact means scrolling past unrelated material to find its place.

## Routing to neighbours

Every document should help a reader who arrived looking for something nearby. In the opening lines
or a short routing table, name the document's children and its close neighbours, with a one-line
reason for each link and when to follow it.

A parent describes what its children own and sends readers down to them; it leaves the detail in
the child file.

## Voice and relationship with the reader

The voice fits the document's kind, because readers bring different expectations to each kind:

- **Reference** states neutral, complete facts for someone at work.
- **How-to** gives numbered, action-led steps to reach a real goal.
- **Explanation** reasons through why something works the way it does.
- **Record** says plainly what happened, dated, and stays as written.
- **README** introduces the subject and gets a newcomer started.

Write like a knowledgeable colleague: plain words, present tense, whole sentences, and "you" for
instructions. Start instructions with a verb when it makes the step clearer. Skip filler such as
"please note", "at this time", "simply", "It's easy", and exclamation marks. Readers are often in
a hurry, and clear sentences respect their time.

## Leading with the way that works

State what to do and why it works. Giving the reason lets a reader handle the edge case nobody
wrote down, and builds trust faster than a bare rule.

- **Put exceptions before the step.** When a condition or exception changes the reader's choice,
  state it before the step or command it affects so they decide before acting.
- **Name a known defect where it bites.** When a tool does something wrong today, say so in one line
  at the step it affects, with what to do instead and a link to its ticket. The line goes when the
  fix lands.
- **Explain departures in one place.** When our way differs from what an experienced reader expects,
  write down three things together: what is usual, what we do, and why.
- **State hard limits plainly.** For safety, data loss, money, or credentials, put the limit right
  next to what to do instead. Whenever a tool or check can enforce a hard limit automatically,
  let the tool enforce it and have the doc point to it.

## Where we follow published standards, and where we differ

| Standard               | What we take                                                                                                                                                                                                    | Where we differ and why                                                                                                                                                                          |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Diátaxis               | Four kinds for four reader needs (tutorial, how-to guide, reference, explanation); deep quality over functional quality alone; evolving structure "from the inside" without empty folders.                       | Diátaxis separates the four kinds into separate pages. A small package keeps them as separate sections of one README until one of them earns its own page, avoiding tiny scattered files.      |
| GitLab topic types     | Concept, task (numbered steps, verb + noun), reference (table or list with an intro sentence), troubleshooting last; descriptive titles rather than "Overview" or "Introduction".                               | We follow it as is.                                                                                                                                                                              |
| standard-readme        | Order: title, short description (under 120 characters, matching the package manifest), install, usage, extra sections, API, contributing, license last.                                                         | (1) Package READMEs link to the repo's contributing guide and license, because a repo owns one of each. (2) TOC past 100 lines only in skill references (agents may read only the top); past 300 elsewhere (GitHub renders an outline). |
| Make a README          | When a README grows long, reach for another form of documentation rather than cutting needed information.                                                                                                       | We follow it as is.                                                                                                                                                                              |
| AGENTS.md              | "a README for agents" holding project overview, build and test commands, code style, testing, and security context coding agents need.                                                                          | We follow it as is.                                                                                                                                                                              |
| Google developer style | "conversational, friendly, and respectful without using slang or being overly colloquial or frivolous"; readers "may be in a hurry"; skip filler phrases ("please note", "at this time", "simply", "It's easy"). | "Don't pre-announce anything" holds for docs. Plans live in devnotes, where tracking upcoming work is the point.                                                                                 |
| Microsoft style        | "Lead with what's most important." Sentence case for headings. Start statements with a verb; cut "you can" and "there is".                                                                                      | Microsoft says "Shorter is always better." We size by the reader's task, because cutting structure or the reasoning behind a rule forces the reader to guess.                                    |
| Anthropic, skills      | "Does this paragraph justify its token cost?" Third-person description up to 1,024 characters; references one level deep with a TOC over 100 lines; matching degrees of freedom; evaluating early.              | Anthropic allows a `SKILL.md` body under 500 lines. We aim under 200 lines, because an agent often holds several skills in context at once.                                                      |
| Anthropic, prompting   | Directs the reader toward what to do rather than what not to do, and supplies the context or motivation behind an instruction so the reader can generalize.                                                     | We follow it as is.                                                                                                                                                                              |
