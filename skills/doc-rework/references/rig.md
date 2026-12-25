# Running the process with workers

This reference covers the mechanics of running [doc-rework](../SKILL.md) with separate workers:
scratch space, briefing, blind comparison, calibration, and helper scripts. Roles live in
[SKILL.md](../SKILL.md#who-does-what).

- For worker sandboxes and launching workers, read [agent-workers](../../agent-workers/SKILL.md).
- For writing briefs and reading worker reports in general, read
  [delegate](../../delegate/SKILL.md).

## Scratch workspace

Workers write drafts, cut lists, and reports under `.local/work/<slug>/`, leaving live files
untouched until the lead reads and installs them (a linked skill takes effect across consumer
repos as soon as its live file changes).

## Briefing the writer

Give the writer everything it needs to write well in one place:

- the purpose card (Reader, Question, Outcome, Tasks, Neighbours);
- the document kind from [kinds.md](kinds.md);
- the approved outline (headings with what the reader gets and the task each one serves);
- the source files, commands, and decision records to draw truth from;
- the output path in `.local/work/<slug>/`;
- a request to hand back a **cut list** alongside the draft: one line per thing left out on
  purpose, grouped, naming where it lives now or `nowhere` (the lead reviews each `nowhere` line
  using the safeguard question in [SKILL.md](../SKILL.md#what-a-good-document-is)).

Leave length to the reader's task rather than giving a word count or line target. Numeric targets
push writers toward compressed sentences or padded filler (the budgets in
[good-documents.md](good-documents.md#length-as-a-signal) are signals to split at a seam, not
compression targets). When starting a substantial rework, run an outline turn first and approve the
outline before asking for prose.

## Briefing the fact checker

Hand the checker the draft and the source files and commands to verify against. Leave the old
document out of the brief so the check verifies truth against the source rather than comparing
against earlier phrasing.

Ask the checker to run the commands and examples it can, propose no prose, and return only two
finding types:

- **wrong:** contradicts the source. Quote both the draft and the source.
- **unsupported:** no source found for the claim.

Each finding says where it appears (file and line or section), and the report ends with the list of
commands executed. What the draft leaves out is the lead's to judge from the cut list, so it stays
out of the checker's brief.

## A batch of documents

A family of documents (every package README in a repo, all skills of one area) reads as one work
when it is planned as one:

1. **Collect the facts first.** A low-tier agent reads the source and writes one fact sheet per
   document: behavior, defaults, a checked example, and what today's text gets wrong. The writer
   then spends its effort on writing. A fact sheet is material to choose from, and most of it stays
   there.
2. **Write one shared brief:** the reader, the shape all siblings share, and which document owns
   each fact that several of them will want to state.
3. **Give siblings to one writer,** so that documents a reader compares have the same outline.
4. **Read every draft as its reader and send one round of notes.** Point at a sentence and say what
   the reader needs there. This round is where the leftovers go: facts that came along because the
   fact sheet had them.

## Blind comparison

Use a blind comparison for policies, skills, and calibration runs where the acceptance rubric alone
is hard to judge.

1. Build the pair with `scripts/rig.py compare` so the two versions are labeled `A` and `B` at
   random, with the mapping saved in a separate key file.
2. Start a fresh reader conversation with only the purpose card—whose **Tasks** the lead wrote or
   checked so both versions get a fair chance—and the two files (`A` and `B`).
3. Ask the reader to perform each task in **Tasks** with both versions, state which version to hand
   over, and explain why.
4. Read the verdict before opening the key file.

A version replaces the old document when it serves the reader better.

## Calibrating the guide

Treat the guide as something you test and tune one change at a time:

1. Pick one document of each major kind.
2. Run the process and compare the result blind against the existing document using that document's
   **Tasks**.
3. Change one thing in the guide when a trial exposes a gap or confusion.
4. Record the trial, the blind verdict, and what changed in the repo's field notes.

## Helper script

`scripts/rig.py` provides three commands for the mechanical steps:

| Command                              | What it does                                                               |
| ------------------------------------ | -------------------------------------------------------------------------- |
| `links <file>... [--as <live path>]` | Reports relative links and anchors that do not resolve; `--as` checks a scratch draft as if it already stood at its live path. |
| `mentions <path>`                    | Lists every file that links to this document, so moves update all callers. |
| `compare <old> <new> --out <folder>` | Writes the blind `A` and `B` pair and stores the key in a separate file.   |

Run `links` on every file you write or move before accepting it, and run `mentions` before moving
or renaming an existing document.
