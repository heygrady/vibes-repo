---
title: "scheduler: the link check starts three processes per symlink"
status: open
track: standards
labels: [scheduler]
created: 2026-12-27
updated: 2026-12-27
---

# The scheduler's link check starts three processes per symlink

After every run, `safe_delete` calls `links_under` (`packages/scheduler/src/vibes_scheduler/links.py`), which runs a shell
loop with two `readlink`s for each symlink under the host's root. The 5090 has 45,310 of them (21,072 in
football-scans' environments), and one call takes over 80 seconds. It ran more than once after a single burn-in, so
the caller waited over three minutes with the machine idle (2026-12-27, `block-type-annotate-s5-v35-guides-r2-burnin`).

Measured on the 5090: `find ROOT -type l -printf '%p\t%l\n'` plus one `find ROOT -type l -print0 | xargs -0 realpath -m --`
gives both columns for all 45,310 in 2.7 seconds.

## Done when

- [ ] `links_under` reads all links in one pass, with the same rows for absolute, relative, chained and dangling links.
- [ ] A link that cannot be resolved (a loop) never shifts another link's row: this check decides what may be deleted.
- [ ] One end of a run calls it once, not once per folder or sweep.
- [ ] Football-scans moves to the release that has it.
