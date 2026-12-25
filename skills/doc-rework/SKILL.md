---
name: doc-rework
description: Write, review, audit, reorganize, or rewrite Markdown documents so each has a clear purpose, stays on topic, reads in a fitting voice, and guides the reader toward the way that works. Covers skills, AGENTS.md, package docs, READMEs, repo docs, devnotes, and product content policies. Use when writing a new document, reviewing or auditing docs or READMEs, cleaning up or rewriting a grown document, or judging whether content belongs in a file.
---

# Write and rework documents

This skill describes how people and coding agents write, review, and improve Markdown documents so
each one knows why it exists, serves its reader clearly, and stays easy to extend.

## What a good document is

A good document serves one reader and one job, captured before writing in a purpose card:
**Reader**, **Question**, **Outcome**, **Tasks**, and **Neighbours**. The full standard lives in
[references/good-documents.md](references/good-documents.md).

- **The old document is source material, not a contract.** Truth comes from the code, the commands,
  the decision records, and the owner. Leaving something out is a normal editorial decision. One
  safeguard covers what matters: for each item left out that now lives nowhere, the lead asks
  whether losing it would make a reader do something wrong, unsafe, or impossible to undo, or lose
  a decision nobody could reconstruct. If yes, it gets a home, usually in another document;
  everything else stays out.
- **Organization comes before compression.** Size a document to the reader's task. When a document
  grows long, look for a second subject and give it its own document.
- **Lead with the way that works, and say why.** The reason helps readers handle cases nobody wrote
  down. When our practice differs from what an experienced reader expects, say what is usual, what
  we do, and why.

## The process

For a folder of documents, first list every file with its kind, purpose, and a one-line verdict,
settle which document owns each subject, and then work through them starting with the ones most
people read. For a single wrong fact, verify it against the source and fix it directly.

For writing or reworking one document, follow these seven steps in order. A new document has no
sections to review, so step 2 is only the list of what its reader needs:

1. **Purpose.** Learn the subject from its source (code, commands, decisions, owner), then write
   the purpose card—including two or three concrete **Tasks**—and pick the kind from
   [references/kinds.md](references/kinds.md).
2. **Content review.** Build a section table against the purpose card: each section's job for this
   reader, its decision (`keep`, `sharpen`, `merge`, `move`, or `cut`), and a note. List what the
   reader still needs that is missing. See
   [references/content-review.md](references/content-review.md).
3. **Outline.** Write the headings, each with one line on what the reader gets and which task it
   serves. A heading that serves no task belongs to a neighbour, or nowhere. Most of the value is
   decided here, while change is still cheap. The lead approves or corrects the outline.
4. **Write.** Draft to the approved outline, in one voice, from the source. Add a fact from the
   source only when the reader needs it for a task on the card; otherwise leave it in the source or
   send it to the neighbour that owns it. Anything you could not check, and any mistake you found in
   another file, goes in the hand-back to the lead, not in the document. Hand over the draft with a
   **cut list**: one line per thing left out on purpose, grouped, with where it lives now or
   `nowhere`.
5. **Fact check.** Check the draft against the source (rather than the old document) and run the
   commands and examples that can be run. Report only two things: *wrong* (contradicts the source;
   quote both) and *unsupported* (no source found). The checker proposes no prose and is not asked
   about omissions.
6. **Edit.** Fix *wrong* and *unsupported* items. The lead reads the cut list once, asks the
   safeguard question of each `nowhere` line, and places only the items that pass. Then do the
   card's **Tasks** with the draft and mark what you used. What no task touched is the first to go:
   keep it only when you can name the reader who would miss it. Last, read the whole document once
   from top to bottom.
7. **Accept.** Score the document on the rubric below. Replace the old document when the new one
   serves its reader better. For a policy, a skill, or while calibrating, decide with a blind A/B
   comparison using those same tasks.

## Who does what

| Role         | Who                                                   | Owns                                                        |
| ------------ | ----------------------------------------------------- | ----------------------------------------------------------- |
| Writer       | The `helium` worker                                   | Outline, draft, cut list, and applying edit findings        |
| Fact checker | A mid-medium agent (different vendor from the writer) | Checking facts, commands, and examples against the source   |
| Lead         | Main session                                          | Purpose card, outline approval, cut list, acceptance, install |

A separate vendor checks facts so the writer does not review its own work. For a small job (one
document, a few sections), one agent can take the whole pass, keeping the same order of steps.
Scratch folders, briefing, blind comparison, and calibration are in
[references/rig.md](references/rig.md).

## Acceptance rubric

Score each question **yes**, **partly**, or **no**:

1. **Purpose:** Do the title and first lines say who this is for and what it gives them?
2. **Focus:** Does every section do a job for that reader?
3. **Order:** Does what the reader needs first come first, and do the headings alone tell the story?
4. **Truth:** Do the facts, commands, and examples match the source today?
5. **Guidance:** Does it show the way that works, with reasons, and explain where we differ from the
   usual?
6. **Voice:** Does it speak as this kind of document should, plainly and consistently?
7. **Growth:** Does the next fact have one obvious place, and do neighbours get a link instead of a
   copy?

## References

| File                                                       | Read when                                                              |
| ---------------------------------------------------------- | ---------------------------------------------------------------------- |
| [references/good-documents.md](references/good-documents.md) | Applying the standard, sizing a document, or checking how we differ    |
| [references/content-review.md](references/content-review.md) | Running step 2: building the section table and turning finds into edits |
| [references/kinds.md](references/kinds.md)                   | Picking a document's kind, compass, what a good one is, and aging rule |
| [references/rig.md](references/rig.md)                       | Scratch space, briefing, blind comparison, calibration, or scripts     |
