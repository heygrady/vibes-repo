---
title: "Review open tickets against the domain rubric before doing them; put the rubric where tickets are filed"
status: closed
track: standards
created: 2026-11-09
updated: 2026-12-04
---

Owner, 2026-11-09: "We do need to assess the tickets to make sure they're advocating an
improvement. ... fixes to painpoints should not be narrowly focused footgun rules that sweep in
many false positives; fixes should apply broadly and be stable and reliable, not a short-sighted
hack or workaround; usually these tickets are encountering missing policy, bad policy, existing
footgun rules, or various domain violations like mixed, hidden and shadow domains. ... Tickets
are filed by agents that are hitting a snag or are trying to translate operator intent ... not
carefully researched plans unless they do have attached research reports and detailed plans."
Principle in `docs/principles.md` (A ticket is a symptom, not a plan).

## Done when

- [x] Every open ticket reviewed: its diagnosis (missing policy, bad policy, footgun rule, mixed /
      hidden / shadow domain, or a plain bug), whether its proposed fix is broad and stable or a
      narrow rule or workaround, and a verdict (keep, rework, drop, needs research).
- [x] The owner reads the verdicts (owner, 2026-11-09: "yes; not reviewed, will read now and alert you to any feedback"; applied meanwhile); reworked tickets are rewritten to keep the intent; dropped
      ones closed with the reason (owner approved the close-out pass, 2026-12-04).
- [x] The rubric lives where tickets are filed and picked up (work-loop `references/triage.md`
      and the board-upkeep skill's filing step), so a new ticket names its diagnosis.

## Log

- 2026-11-09: filed from the owner's note; review handed to Sonnet, verdicts in the scratchpad
  for the coordinator to check before they go into tickets.
- 2026-11-09: rubric written to work-loop references/devnotes.md (Tickets: "A ticket is a symptom, not a plan"), pointed at from triage.md; board-upkeep files through that reference, so it carries over.
- 2026-11-09: review applied on branch `chore/ticket-review-quick-wins`: 11 reworked, 3 closed as cancelled, the demux merged into repo-doctor-split, 2 closed as completed, 1 new split ticket; scheduler marked needs research; transitive-links and unique-tag-names left for their coder. The rubric's home in work-loop `references/devnotes.md` (the "symptom" rule) landed; `references/triage.md` and the board-upkeep filing step are still open (third box).
- 2026-12-04: closed (completed). Backlog close-out ([triage report](../../reports/261204-backlog-triage.md)): the rubric is in work-loop `references/devnotes.md` ("A ticket is a symptom, not a plan") and `references/triage.md` points at it; board-upkeep files through that reference. The owner approved the close-out pass today, which is the read.
