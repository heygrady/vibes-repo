---
title: "cross-repo: the limits of our reach into consumer repos"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

Owner, 2026-11-09: "We don't need to concern ourselves with maintaining those other repos except
where we want to fix up the integration because of a newly launched feature. If they have
off-spec tests... we can file tickets but we should find the limits of our reach into downstream
consumers of our packages and skills."

Prompted by this session's test-tiers change: the follow-up sorted football-scans' and tecmo's
slow tests file by file. A pointer ticket was enough; the sorting is their agents' job.

## Done when

- [x] cross-repo, "Working in the other repo": vibes-repo's reach into a consumer is (a) a
      pointer ticket or a line on an existing one, plus a log line, and (b) the integration
      work for a feature we just launched (the bump, the link, the wiring the new feature needs).
      Their code being off spec under a changed skill is theirs to fix: file it, don't do it.
- [x] AGENTS.md "Changing a skill changes every customer" agrees (a note in the customer's
      ticket, not work in their tree).

## Log

- 2026-11-09: filed from the owner's note; handed to the Sonnet agent already editing cross-repo.
- 2026-11-09: done: cross-repo "Our reach into a consumer repo" bullet and the AGENTS.md customer rule now agree.
- 2026-11-09: all done-when boxes ticked. Closed; board row removed.
